import { describe, expect, it } from 'vitest';
import { getATIFMetadata } from '../atifMetadata';
import { parseTrajectoryContent } from '../helpers';

const makeTrajectory = () => ({
  schema_version: 'ATIF-v1.5',
  session_id: 'code-from-image__example',
  agent: { name: 'openhands-sdk', version: '1.41.0', model_name: 'openai/deepseek-V4-pro-H-hz' },
  steps: [
    { source: 'system', message: 'Instructions', timestamp: '2026-09-08T17:23:27.517651' },
    { source: 'agent', message: 'Done', timestamp: '2026-09-08T17:28:22.865793' },
  ],
  final_metrics: {
    total_prompt_tokens: 299088,
    total_completion_tokens: 14975,
    total_cached_tokens: 265216,
  },
});

describe('ATIF run metadata', () => {
  it.each(['1.5', '1.6', '1.7', '1.8'])('retains v%s metadata through the shared parser', version => {
    const raw = makeTrajectory();
    raw.schema_version = 'ATIF-v' + version;
    const snapshot = structuredClone(raw);
    const [parsed] = parseTrajectoryContent(JSON.stringify(raw));
    expect(getATIFMetadata(parsed)).toEqual({
      agentName: 'openhands-sdk',
      agentVersion: '1.41.0',
      modelName: 'openai/deepseek-V4-pro-H-hz',
      startedAt: '2026-09-08T17:23:27.517651',
      startedLabel: '2026-09-08 17:23:27',
      duration: '4m 55s',
      tokens: { prompt: 299088, completion: 14975, cached: 265216 },
    });
    expect(raw).toEqual(snapshot);
  });

  it('uses timezone offsets for duration while showing the recorded start clock', () => {
    const data = makeTrajectory();
    data.steps[0].timestamp = '2026-09-08T23:00:00+08:00';
    data.steps[1].timestamp = '2026-09-08T15:05:00Z';
    expect(getATIFMetadata(data)).toMatchObject({
      startedLabel: '2026-09-08 23:00:00 +08:00',
      duration: '5m 0s',
    });
  });

  it('preserves zero tokens and does not invent missing or malformed totals', () => {
    const data = makeTrajectory();
    data.final_metrics = { total_prompt_tokens: 0, total_completion_tokens: -1, total_cached_tokens: '25' };
    expect(getATIFMetadata(data).tokens).toEqual({ prompt: 0, completion: null, cached: null });
    delete data.final_metrics;
    expect(getATIFMetadata(data).tokens).toEqual({ prompt: null, completion: null, cached: null });
  });

  it('ignores invalid timestamps and requires two valid comparable timestamps for duration', () => {
    const data = makeTrajectory();
    data.steps.unshift({ source: 'system', timestamp: 'not-a-date' });
    expect(getATIFMetadata(data).duration).toBe('4m 55s');
    data.steps.pop();
    expect(getATIFMetadata(data)).toMatchObject({ startedLabel: '2026-09-08 17:23:27', duration: null });
    data.steps = [{ timestamp: null }, { timestamp: 'not-a-date' }];
    expect(getATIFMetadata(data)).toMatchObject({ startedAt: null, duration: null });
  });

  it('does not show a duration for reversed or mixed unzoned and zoned timestamps', () => {
    const data = makeTrajectory();
    data.steps.reverse();
    expect(getATIFMetadata(data).duration).toBeNull();
    data.steps.reverse();
    data.steps[1].timestamp += 'Z';
    expect(getATIFMetadata(data).duration).toBeNull();
  });

  it.each([
    ['2026-09-08T17:23:27', '0s'],
    ['2026-09-08T17:23:27.500', '<1s'],
    ['2026-09-08T18:25:30', '1h 2m 3s'],
  ])('formats duration ending at %s', (end, expected) => {
    const data = makeTrajectory();
    data.steps[0].timestamp = '2026-09-08T17:23:27';
    data.steps[1].timestamp = end;
    expect(getATIFMetadata(data).duration).toBe(expected);
  });

  it('does not classify SFT data as ATIF based on incidental metadata fields', () => {
    const data = makeTrajectory();
    delete data.schema_version;
    data.messages = [{ role: 'assistant', content: 'SFT content' }];
    data._atif = true;
    expect(getATIFMetadata(data)).toBeNull();
    expect(getATIFMetadata(null)).toBeNull();
  });
});
