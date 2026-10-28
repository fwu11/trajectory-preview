// @vitest-environment node

import { mkdtemp, mkdir, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createTrajectoryDataSource } from './trajectoryData.js';

const temporaryDirectories = [];

async function createTemporaryDirectory() {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'trajectory-data-test-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true })
    )
  );
});

describe('createTrajectoryDataSource', () => {
  it('recursively lists JSON files with the newest file first', async () => {
    const root = await createTemporaryDirectory();
    const nested = path.join(root, 'nested');
    await mkdir(nested);

    const olderFile = path.join(root, 'older.json');
    const newerFile = path.join(nested, 'newer.jsonl');
    await writeFile(olderFile, '{"instance_id":"older"}');
    await writeFile(newerFile, '{"instance_id":"newer"}\n');
    await writeFile(path.join(root, 'ignored.txt'), 'not a trajectory');
    await utimes(olderFile, new Date('2026-01-01'), new Date('2026-01-01'));
    await utimes(newerFile, new Date('2026-02-01'), new Date('2026-02-01'));

    const source = createTrajectoryDataSource(root);
    const files = await source.listFiles();

    expect(files.map((file) => file.path)).toEqual(['nested/newer.jsonl', 'older.json']);
    expect(files[0]).toMatchObject({ name: 'newer.jsonl' });
  });

  it('supports a single JSON file as the configured path', async () => {
    const root = await createTemporaryDirectory();
    const filePath = path.join(root, 'only.json');
    await writeFile(filePath, '{"instance_id":"only"}');

    const source = createTrajectoryDataSource(filePath);
    const files = await source.listFiles();
    const resolved = await source.resolveFile('only.json');

    expect(source.kind).toBe('file');
    expect(files).toHaveLength(1);
    expect(resolved?.absolutePath).toBe(filePath);
  });

  it('rejects traversal and symlink escapes outside the configured directory', async () => {
    const root = await createTemporaryDirectory();
    const outside = await createTemporaryDirectory();
    const outsideFile = path.join(outside, 'outside.json');
    await writeFile(outsideFile, '{"instance_id":"outside"}');
    await symlink(outsideFile, path.join(root, 'link.json'));

    const source = createTrajectoryDataSource(root);

    expect(await source.resolveFile('../outside.json')).toBeNull();
    expect(await source.resolveFile('link.json')).toBeNull();
    expect(await source.listFiles()).toEqual([]);
  });
});

describe('evaluation trajectory discovery', () => {
  it('discovers only existing canonical files, keeps variants and naturally orders runs', async () => {
    const root = await createTemporaryDirectory();
    const candidates = [
      'deep/task10/run__a/agent/trajectory.json',
      'deep/task2/run__a/agent/recovered_trajectory.json',
      'deep/task2/run__a/agent/trajectory.json',
      'deep/task2/run__b/recovered_trajectory.json',
    ];
    const unrelated = ['deep/task2/run__missing/result.json', 'config.json',
      'deep/task2/run__a/agent/trajectory.cont-1.json', 'recovery_trajecotry.json'];
    for (const name of [...candidates, ...unrelated]) {
      const file = path.join(root, name);
      await mkdir(path.dirname(file), { recursive: true });
      // Discovery must not read or validate file contents.
      await writeFile(file, 'not parsed while indexing');
    }
    const source = createTrajectoryDataSource(root, { mode: 'evaluation' });
    const files = await source.listFiles();
    expect(files.map(file => file.path)).toEqual([candidates[2], candidates[1], candidates[3], candidates[0]]);
    expect(files[0]).toMatchObject({ displayName: 'run__a', runPath: 'deep/task2/run__a', variant: 'original' });
    expect(files[1].variant).toBe('recovered');
    expect(files[2].displayName).toBe('run__b');
    expect(source.mode).toBe('evaluation');
    expect(await source.resolveFile('config.json')).toBeNull();
    expect(await source.resolveFile(candidates[1])).not.toBeNull();
  });

  it('returns an empty collection for runs with no trajectory and rejects a file root', async () => {
    const root = await createTemporaryDirectory();
    await mkdir(path.join(root, 'task/run__missing/agent'), { recursive: true });
    await writeFile(path.join(root, 'result.json'), '{}');
    expect(await createTrajectoryDataSource(root, { mode: 'evaluation' }).listFiles()).toEqual([]);
    expect(() => createTrajectoryDataSource(path.join(root, 'result.json'), { mode: 'evaluation' }))
      .toThrow(/must be a directory/);
  });

  it('does not traverse symlinked runs or expose files outside the configured root', async () => {
    const root = await createTemporaryDirectory();
    const outside = await createTemporaryDirectory();
    await writeFile(path.join(outside, 'trajectory.json'), '{}');
    await symlink(outside, path.join(root, 'linked-run'));
    await symlink(path.join(outside, 'trajectory.json'), path.join(root, 'trajectory.json'));
    const source = createTrajectoryDataSource(root, { mode: 'evaluation' });
    expect(await source.listFiles()).toEqual([]);
    expect(await source.resolveFile('linked-run/trajectory.json')).toBeNull();
    expect(await source.resolveFile('trajectory.json')).toBeNull();
  });
});

describe('Harbor run rewards', () => {
  async function writeRun(root, name, result, filename = 'agent/trajectory.json') {
    const trajectory = path.join(name, filename);
    await mkdir(path.dirname(path.join(root, trajectory)), { recursive: true });
    await writeFile(path.join(root, trajectory), '{}');
    if (result !== undefined) {
      await writeFile(path.join(root, name, 'result.json'), JSON.stringify(result));
    }
    return trajectory;
  }

  it('reads 1 and 0 from the selected run for original, recovered and run-level trajectories', async () => {
    const root = await createTemporaryDirectory();
    const original = await writeRun(root, 'task/pass__a', { verifier_result: { rewards: { reward: 1 } } });
    const recovered = await writeRun(root, 'task/pass__a', undefined, 'agent/recovered_trajectory.json');
    const failed = await writeRun(root, 'task/fail__b', { verifier_result: { rewards: { reward: 0 } } }, 'trajectory.json');
    const source = createTrajectoryDataSource(root, { mode: 'evaluation' });
    expect(await source.readReward(original)).toEqual({ reward: 1 });
    expect(await source.readReward(recovered)).toEqual({ reward: 1 });
    expect(await source.readReward(failed)).toEqual({ reward: 0 });
    expect(await source.readReward('task/pass__a/result.json')).toBeNull();
    expect(await createTrajectoryDataSource(root).readReward(original)).toBeNull();
  });

  it('keeps missing, null, malformed and nonnumeric results unknown without using the job result', async () => {
    const root = await createTemporaryDirectory();
    await writeFile(path.join(root, 'result.json'), JSON.stringify({ verifier_result: { rewards: { reward: 1 } } }));
    const source = createTrajectoryDataSource(root, { mode: 'evaluation' });
    for (const [name, result] of [
      ['missing', undefined], ['pending', { verifier_result: null }],
      ['null', { verifier_result: { rewards: { reward: null } } }],
      ['string', { verifier_result: { rewards: { reward: '0' } } }],
      ['other-metric', { verifier_result: { rewards: { score: 1 } } }],
    ]) {
      const file = await writeRun(root, name, result);
      expect(await source.readReward(file)).toEqual({ reward: null });
    }
    const file = await writeRun(root, 'partial');
    await writeFile(path.join(root, 'partial/result.json'), '{"verifier_result":');
    expect(await source.readReward(file)).toEqual({ reward: null });
  });

  it('does not follow a result symlink outside the allowed evaluation directory', async () => {
    const root = await createTemporaryDirectory();
    const outside = await createTemporaryDirectory();
    const file = await writeRun(root, 'task/run');
    const outsideResult = path.join(outside, 'result.json');
    await writeFile(outsideResult, JSON.stringify({ verifier_result: { rewards: { reward: 1 } } }));
    await symlink(outsideResult, path.join(root, 'task/run/result.json'));
    const source = createTrajectoryDataSource(root, { mode: 'evaluation' });
    expect(await source.readReward(file)).toEqual({ reward: null });
    expect(await source.readReward('../trajectory.json')).toBeNull();
  });
});
