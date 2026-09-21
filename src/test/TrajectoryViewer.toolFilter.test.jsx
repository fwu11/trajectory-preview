import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import TrajectoryViewer from '../components/TrajectoryViewer';
import { getTrajectoryToolNames, parseTrajectoryContent } from '../helpers';

const tools = [
  { type: 'function', function: { name: 'terminal' } },
  { name: 'file_editor' },
  { name: 'unused' },
];
const call = (id, name) => ({ id, type: 'function', function: { name, arguments: '{}' } });
const sft = {
  instance_id: 'sft', tools,
  messages: [
    { role: 'system', content: 'Instructions' },
    { role: 'user', content: 'Please use terminal' },
    { role: 'assistant', content: 'Run command', tool_calls: [call('a', 'terminal')] },
    { role: 'tool', tool_call_id: 'a', content: 'Command result' },
    { role: 'assistant', tool_calls: [call('b', 'file_editor')] },
    { role: 'assistant', tool_calls: [call('c', 'terminal'), call('d', 'file_editor')] },
    { role: 'assistant', reasoning_content: 'Mention terminal without calling it' },
  ],
};
const atifCall = (id, name) => ({ tool_call_id: id, function_name: name, arguments: {} });
const harbor = parseTrajectoryContent(JSON.stringify({
  schema_version: 'ATIF-v1.8', session_id: 'harbor', agent: { tool_definitions: tools },
  steps: [
    { source: 'system', message: 'Instructions' },
    { source: 'user', message: 'Please use terminal' },
    { source: 'agent', message: 'Run command', tool_calls: [atifCall('a', 'terminal')],
      observation: { results: [{ source_call_id: 'a', content: 'Command result' }] } },
    { source: 'agent', tool_calls: [atifCall('b', 'file_editor')] },
    { source: 'agent', tool_calls: [atifCall('c', 'terminal'), atifCall('d', 'file_editor')] },
    { source: 'agent', reasoning_content: 'Mention terminal without calling it' },
  ],
}))[0];

const selectTool = (filter, name) => fireEvent.click(within(filter).getByRole('button', {
  name: name === null ? '全部' : '筛选工具：' + name, exact: true,
}));
const dimmedRows = container => [...container.querySelectorAll('.message-container')]
  .map(row => row.classList.contains('message-container--dimmed'));

describe('tool filtering', () => {
  it.each([['SFT', sft], ['Harbor', harbor]])('dims only nonmatching %s messages without changing rows or turn numbers', (_, data) => {
    const { container } = render(<TrajectoryViewer data={data} />);
    const filter = screen.getByRole('group', { name: '按工具筛选 turn' });
    const rows = [...container.querySelectorAll('.message-container')];
    const turnNumbers = [...container.querySelectorAll('.message-index')].map(node => node.textContent);
    expect(rows).toHaveLength(6);
    expect(dimmedRows(container)).toEqual([false, false, false, false, false, false]);
    expect(within(filter).getByRole('button', { name: '全部' })).toHaveAttribute('aria-pressed', 'true');

    selectTool(filter, 'terminal');
    expect(dimmedRows(container)).toEqual([true, true, false, true, false, true]);
    expect(within(filter).getByRole('status')).toHaveTextContent('匹配 2 / 4 个 turn');
    expect(within(filter).getByRole('button', { name: '筛选工具：terminal' })).toHaveAttribute('aria-pressed', 'true');
    selectTool(filter, 'file_editor');
    expect(dimmedRows(container)).toEqual([true, true, true, false, false, true]);
    expect(within(filter).getByRole('button', { name: '筛选工具：terminal' })).toHaveAttribute('aria-pressed', 'false');
    selectTool(filter, 'unused');
    expect(dimmedRows(container)).toEqual([true, true, true, true, true, true]);
    expect(within(filter).getByRole('status')).toHaveTextContent('匹配 0 / 4 个 turn');
    selectTool(filter, null);
    expect(dimmedRows(container)).toEqual([false, false, false, false, false, false]);
    expect(within(filter).queryByRole('status')).not.toBeInTheDocument();
    expect([...container.querySelectorAll('.message-container')]).toEqual(rows);
    expect([...container.querySelectorAll('.message-index')].map(node => node.textContent)).toEqual(turnNumbers);
  });

  it.each([['SFT', sft], ['Harbor', harbor]])('preserves expanded %s tool results and allows expanding dimmed messages', (_, data) => {
    const { container } = render(<TrajectoryViewer data={data} />);
    const filter = screen.getByRole('group', { name: '按工具筛选 turn' });
    const headers = container.querySelectorAll('.message-header');
    fireEvent.click(headers[2]);
    fireEvent.click(container.querySelector('.tool-header'));
    const output = screen.getByText('Command result');
    selectTool(filter, 'file_editor');
    expect(screen.getByText('Command result')).toBe(output);
    expect(headers[2]).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(headers[1]);
    expect(headers[1]).toHaveAttribute('aria-expanded', 'true');
    expect(headers[1].parentElement).toHaveClass('message-container--dimmed');
    fireEvent.click(screen.getByRole('button', { name: '全部展开' }));
    expect(container.querySelectorAll('.message-content')).toHaveLength(6);
    expect(screen.getByText('Command result')).toBe(output);
    selectTool(filter, null);
    expect(container.querySelectorAll('.message-content')).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: '全部折叠' }));
    expect(container.querySelectorAll('.message-content')).toHaveLength(0);
  });

  it('includes actual calls when tool definitions are missing', () => {
    render(<TrajectoryViewer data={{ ...sft, tools: undefined }} />);
    const filter = screen.getByRole('group', { name: '按工具筛选 turn' });
    expect(within(filter).getAllByRole('button').map(button => button.textContent))
      .toEqual(['全部', 'terminal', 'file_editor']);
    selectTool(filter, 'terminal');
    expect(within(filter).getByRole('status')).toHaveTextContent('匹配 2 / 4 个 turn');
  });

  it('deduplicates definition shapes and call names, skipping unnamed tools', () => {
    expect(getTrajectoryToolNames([
      ...tools, { name: 'terminal' }, { function: { name: ' file_editor ' } },
      null, {}, { name: 3 }, { function: { name: ' ' } },
    ], [{ role: 'assistant', tool_calls: [call('a', 'terminal'), call('b', 'extra')] }]))
      .toEqual(['terminal', 'file_editor', 'unused', 'extra']);
  });

  it('omits the filter for trajectories with no tools', () => {
    render(<TrajectoryViewer data={{ messages: [{ role: 'assistant', content: 'Hello' }] }} />);
    expect(screen.queryByRole('group', { name: '按工具筛选 turn' })).not.toBeInTheDocument();
  });

  it('keeps the comparison filter independent of the primary filter', () => {
    render(<>
      <section aria-label="Primary"><TrajectoryViewer data={sft} variant="panel" /></section>
      <section aria-label="Comparison"><TrajectoryViewer data={harbor} variant="panel" /></section>
    </>);
    const primary = screen.getByRole('region', { name: 'Primary' });
    const comparison = screen.getByRole('region', { name: 'Comparison' });
    selectTool(within(primary).getByRole('group'), 'terminal');
    expect(dimmedRows(comparison)).toEqual([false, false, false, false, false, false]);
    selectTool(within(comparison).getByRole('group'), 'file_editor');
    expect(dimmedRows(primary)).toEqual([true, true, false, true, false, true]);
    expect(dimmedRows(comparison)).toEqual([true, true, true, false, false, true]);
  });
});
