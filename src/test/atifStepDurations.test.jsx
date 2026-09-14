import { describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { getATIFStepDurations } from '../atifMetadata';
import { parseTrajectoryContent } from '../helpers';
import TrajectoryViewer from '../components/TrajectoryViewer';

const trajectory = (timestamps, version = '1.8') => ({
  schema_version: 'ATIF-v' + version,
  steps: timestamps.map(timestamp => ({ source: 'agent', timestamp })),
});

describe('ATIF step durations', () => {
  it.each(['1.5', '1.6', '1.7', '1.8'])('matches the recorded Harbor intervals for ATIF v%s', version => {
    const data = trajectory([
      '2026-09-10T05:42:11.952566', '2026-09-10T05:42:12.002028',
      '2026-09-10T05:56:01.892988', '2026-09-10T05:56:22.415076',
      '2026-09-10T05:57:15.566360', '2026-09-10T05:57:57.609201',
      '2026-09-10T06:10:52.912661', '2026-09-10T06:11:52.500496',
    ], version);
    expect(getATIFStepDurations(data)).toEqual([null, '0.05s', '13m 50s', '20.5s', '53.2s', '42.0s', '12m 55s', '59.6s']);
  });

  it('does not bridge gaps or show negative, invalid or mixed-zone intervals', () => {
    const data = trajectory([
      '2026-09-10T00:00:00', undefined, '2026-09-10T00:00:02',
      '2026-09-10T00:00:03', 'invalid', '2026-09-10T00:00:05',
      '2026-09-10T00:00:04', '2026-09-10T00:00:05Z', '2026-09-10T08:00:06+08:00',
    ]);
    expect(getATIFStepDurations(data)).toEqual([null, null, null, '1.00s', null, null, null, null, '1.00s']);
  });

  it.each([
    ['2026-09-10T00:00:00', '<0.01s'],
    ['2026-09-10T00:00:00.005', '<0.01s'],
    ['2026-09-10T00:00:03.921', '3.92s'],
    ['2026-09-10T00:01:59.900', '2m 0s'],
    ['2026-09-10T01:02:03', '1h 2m 3s'],
  ])('formats short intervals and carries rounded seconds at %s', (timestamp, expected) => {
    expect(getATIFStepDurations(trajectory(['2026-09-10T00:00:00', timestamp]))).toEqual([null, expected]);
  });

  it('keeps duration on the original step when tool results are merged into a message', () => {
    const data = trajectory(['2026-09-10T00:00:00', '2026-09-10T00:00:01', '2026-09-10T00:00:03']);
    data.steps[0].source = 'system';
    data.steps[1].message = 'Run a tool';
    data.steps[1].tool_calls = [{ tool_call_id: 'call', function_name: 'terminal', arguments: {} }];
    data.steps[1].observation = { results: [
      { source_call_id: 'call', content: 'First output' },
      { source_call_id: 'call', content: 'Second output' },
      { content: 'Standalone observation' },
    ] };
    const parsed = parseTrajectoryContent(JSON.stringify(data))[0];
    const { container, rerender } = render(<TrajectoryViewer data={parsed} />);
    const rows = container.querySelectorAll('.message-container');
    expect(rows).toHaveLength(3);
    expect(rows[0].querySelector('.message-duration')).toBeNull();
    expect(rows[1].querySelector('.message-duration')).toHaveTextContent('1.00s');
    expect(rows[2].querySelector('.message-duration')).toHaveTextContent('2.00s');
    fireEvent.click(rows[1].querySelector('.message-header'));
    expect(rows[1]).toHaveTextContent('Standalone observation');
    expect(rows[1].querySelector('.message-duration')).toHaveTextContent('1.00s');
    expect(container.querySelector('.turn-count')).toHaveTextContent('2 turns');

    // Incidental SFT timestamps or internal-looking fields must not enable evaluation timing.
    const sft = { messages: [
      { role: 'assistant', content: 'SFT row', _atifStepIndex: 1, timestamp: '2026-09-10T00:00:01' },
    ], steps: data.steps, _atif: true };
    expect(getATIFStepDurations(sft)).toBeNull();
    rerender(<TrajectoryViewer data={sft} />);
    expect(container.querySelector('.message-duration')).toBeNull();
  });
});
