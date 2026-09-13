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
