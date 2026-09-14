import { describe, expect, it } from 'vitest';
import { isATIF, normalizeATIF, parseTrajectoryContent, processMessages } from '../helpers';

const makeTrajectory = (version = '1.5') => ({
  schema_version: 'ATIF-v' + version,
  session_id: 'session-original',
  agent: { tool_definitions: [{ type: 'function', function: { name: 'terminal' } }] },
  steps: [
    { source: 'system', message: 'system prompt' },
    { source: 'user', message: [{ type: 'text', text: 'task prompt' }, { type: 'image', image_url: 'unused' }] },
    {
      source: 'agent', message: 'working', reasoning_content: 'reasoning',
      tool_calls: [{ tool_call_id: 'same-id', function_name: 'terminal', arguments: { command: 'pwd' } }],
      observation: { results: [
        { source_call_id: 'same-id', content: 'first result' },
        { source_call_id: 'same-id', content: [{ type: 'text', text: 'second result' }] },
        { source_call_id: 'unknown', content: 'unassociated feedback' },
      ] },
    },
    {
      source: 'agent', message: 'next step',
      tool_calls: [{ tool_call_id: 'same-id', function_name: 'terminal', arguments: '{"command":"ls"}' }],
      observation: { results: [{ source_call_id: 'same-id', content: 'another step result' }] },
    },
    { source: 'agent', message: 'done', observation: { results: [{ content: 'independent observation' }] } },
  ],
});

describe('ATIF normalization', () => {
  it.each(['1.5', '1.6', '1.7', '1.8'])('reads ATIF v%s through the public JSON parser', version => {
    const raw = makeTrajectory(version);
    const snapshot = structuredClone(raw);
    const [parsed] = parseTrajectoryContent(JSON.stringify(raw, null, 2));
    expect(parsed.instance_id).toBe('session-original');
    expect(parsed.tools).toEqual(raw.agent.tool_definitions);
    const displayed = processMessages(parsed.messages);
    expect(displayed.map(message => message.role)).toEqual(['system', 'user', 'assistant', 'assistant', 'assistant']);
    expect(displayed[1].content).toBe('task prompt');
    expect(displayed[2]).toMatchObject({ reasoning_content: 'reasoning', observations: ['unassociated feedback'] });
    expect(displayed[2].tool_calls[0].output.content).toBe('first result\n\nsecond result');
    expect(displayed[3].tool_calls[0].output.content).toBe('another step result');
    expect(displayed[4].observations).toEqual(['independent observation']);
    expect(raw).toEqual(snapshot);
  });

  it('preserves system feedback without inventing an assistant turn', () => {
    const data = makeTrajectory();
    data.steps = [{ source: 'system', message: 'reset', observation: { results: [{ content: 'environment reset' }] } }];
    const displayed = processMessages(normalizeATIF(data).messages);
    expect(displayed).toEqual([{ role: 'system', content: 'reset', _atifStepIndex: 0, observations: ['environment reset'] }]);
  });

  it('supports mixed JSONL and preserves ordinary SFT objects', () => {
    const normal = { instance_id: 'sft', messages: [{ role: 'assistant', content: 'sft content' }] };
    const parsed = parseTrajectoryContent([normal, makeTrajectory('1.8')].map(JSON.stringify).join('\n') + '\n');
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual(normal);
    expect(parsed[1]._atif).toBe(true);
    expect(parseTrajectoryContent(JSON.stringify(normal))).toEqual([normal]);
  });

  it('rejects non-trajectory JSON and malformed files, and handles empty input', () => {
    expect(parseTrajectoryContent(' \n ')).toEqual([]);
    expect(() => parseTrajectoryContent('{"config":true}')).toThrow(/messages or ATIF/);
    expect(() => parseTrajectoryContent('null')).toThrow(/messages or ATIF/);
    expect(() => parseTrajectoryContent('{"messages":[]}\n{bad}')).toThrow(/line 2/);
    expect(isATIF({ schema_version: 'other', steps: [] })).toBe(false);
  });
});
