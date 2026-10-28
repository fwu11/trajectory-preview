import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import TrajectoryViewer from '../components/TrajectoryViewer';
import { parseTrajectoryContent } from '../helpers';

const rawTrajectory = () => ({
  schema_version: 'ATIF-v1.5',
  session_id: 'harbor-session',
  agent: {
    name: 'openhands-sdk', version: '1.41.0', model_name: 'openai/deepseek-V4-pro-H-hz',
    tool_definitions: [{ type: 'function', function: { name: 'terminal', description: 'Execute a command' } }],
  },
  final_metrics: { total_prompt_tokens: 299088, total_completion_tokens: 14975, total_cached_tokens: 265216 },
  steps: [
    { source: 'system', message: 'System instructions', timestamp: '2026-09-08T17:23:27.517651' },
    { source: 'user', message: 'Task description' },
    { source: 'agent', message: '', reasoning_content: 'Inspect the code first.',
      tool_calls: [{ tool_call_id: 'one', function_name: 'terminal', arguments: { command: 'ls' } }] },
    { source: 'agent', message: 'Run both checks.',
      tool_calls: [
        { tool_call_id: 'two', function_name: 'terminal', arguments: { command: 'pwd' } },
        { tool_call_id: 'three', function_name: 'terminal', arguments: { command: 'ls' } },
      ] },
    { source: 'agent', message: 'Finished.', reasoning_content: 'Checks passed.',
      timestamp: '2026-09-08T17:28:22.865793' },
  ],
});
const parse = data => parseTrajectoryContent(JSON.stringify(data))[0];

describe('ATIF viewer details', () => {
  it('displays the run reward, keeps missing results unknown and hides it on SFT', () => {
    const { rerender } = render(<TrajectoryViewer data={{ ...parse(rawTrajectory()), _harborReward: 1 }} />);
    expect(screen.getByLabelText('Harbor reward')).toHaveTextContent('reward=1');
    expect(screen.getByLabelText('Harbor reward')).toHaveClass('harbor-reward--pass');
    rerender(<TrajectoryViewer data={{ ...parse(rawTrajectory()), _harborReward: 0 }} />);
    expect(screen.getByLabelText('Harbor reward')).toHaveTextContent('reward=0');
    expect(screen.getByLabelText('Harbor reward')).toHaveClass('harbor-reward--fail');
    rerender(<TrajectoryViewer data={{ ...parse(rawTrajectory()), _harborReward: null }} />);
    expect(screen.getByLabelText('Harbor reward')).toHaveTextContent('reward=未知');
    rerender(<TrajectoryViewer data={{ _harborReward: 1, messages: [{ role: 'assistant', content: 'SFT answer' }] }} />);
    expect(screen.queryByLabelText('Harbor reward')).not.toBeInTheDocument();
  });

  it('shows agent, model, recorded time, duration and three token totals below the existing summary', () => {
    const { container } = render(<TrajectoryViewer data={parse(rawTrajectory())} />);
    const header = container.querySelector('.viewer-header');
    expect(within(header).getByText('3 turns')).toBeInTheDocument();
    expect(within(header).getByText('1 tool')).toBeInTheDocument();
    const metadata = screen.getByRole('region', { name: 'ATIF 轨迹信息' });
    expect(metadata.previousElementSibling).toHaveClass('meta');
    expect(within(metadata).getByText('openhands-sdk · v1.41.0')).toBeInTheDocument();
    expect(within(metadata).getByText('openai/deepseek-V4-pro-H-hz')).toBeInTheDocument();
    expect(within(metadata).getByText('2026-09-08 17:23:27')).toHaveAttribute('datetime', '2026-09-08T17:23:27.517651');
    expect(within(metadata).getByText('4m 55s')).toBeInTheDocument();
    expect(within(metadata).getByText('299,088')).toBeInTheDocument();
    expect(within(metadata).getByText('14,975')).toBeInTheDocument();
    expect(within(metadata).getByText('265,216')).toBeInTheDocument();
  });

  it('shows only the content types present on each step, including collapsed steps and call counts', () => {
    const { container } = render(<TrajectoryViewer data={parse(rawTrajectory())} />);
    const messages = container.querySelectorAll('.message-container');
    expect(within(messages[0]).getByRole('img', { name: '包含消息文本' })).toBeInTheDocument();
    expect(messages[0].querySelector('.message-preview')).toHaveTextContent('System instructions');
    expect(messages[0].querySelector('.message-content')).toBeNull();
    expect(within(messages[1]).getAllByRole('img')).toHaveLength(1);
    expect(within(messages[2]).queryByRole('img', { name: '包含消息文本' })).not.toBeInTheDocument();
    expect(within(messages[2]).getByRole('img', { name: '包含 Reasoning' })).toBeInTheDocument();
    expect(within(messages[2]).getByRole('img', { name: '工具调用：1 次' })).toBeInTheDocument();
    expect(within(messages[3]).getByRole('img', { name: '包含消息文本' })).toBeInTheDocument();
    expect(within(messages[3]).queryByRole('img', { name: '包含 Reasoning' })).not.toBeInTheDocument();
    expect(within(messages[3]).getByRole('img', { name: '工具调用：2 次' })).toHaveTextContent('2');
    expect(within(messages[4]).getAllByRole('img')).toHaveLength(2);

    fireEvent.click(messages[2].querySelector('.message-header'));
    expect(messages[2].querySelector('.reasoning-text')).toHaveTextContent('Inspect the code first.');
    fireEvent.click(messages[2].querySelector('.message-header'));
    expect(messages[2].querySelector('.reasoning-text')).toBeNull();
    expect(messages[2].querySelector('.message-preview')).toHaveTextContent('Inspect the code first.');
    expect(within(messages[2]).getByRole('img', { name: '包含 Reasoning' })).toBeInTheDocument();
    expect(within(messages[2]).getByRole('img', { name: '工具调用：1 次' })).toBeInTheDocument();
    expect(screen.getByText('3 turns')).toBeInTheDocument();
  });

  it('does not add metadata or content icons when switching from ATIF to SFT', () => {
    const { container, rerender } = render(<TrajectoryViewer data={parse(rawTrajectory())} variant="panel" showTitle={false} />);
    expect(screen.getByRole('region', { name: 'ATIF 轨迹信息' })).toBeInTheDocument();
    const sft = {
      instance_id: 'sft-record',
      agent: rawTrajectory().agent,
      final_metrics: rawTrajectory().final_metrics,
      messages: [{ role: 'assistant', content: 'SFT answer', reasoning_content: 'SFT reasoning',
        tool_calls: [{ id: 'sft-call', function: { name: 'terminal', arguments: '{}' } }] }],
    };
    rerender(<TrajectoryViewer data={parse(sft)} variant="panel" showTitle={false} />);
    expect(screen.queryByRole('region', { name: 'ATIF 轨迹信息' })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('img')).toHaveLength(0);
    fireEvent.click(container.querySelector('.message-header'));
    expect(screen.getByText('SFT answer')).toBeInTheDocument();
    expect(screen.getByText('SFT reasoning')).toBeInTheDocument();
    expect(screen.getByText('1 turns')).toBeInTheDocument();
  });

  it('hides unavailable summaries and distinguishes missing token totals from zero', () => {
    const raw = { schema_version: 'ATIF-v1.8', steps: [{ source: 'agent', message: '   ', reasoning_content: '  ' }] };
    const { rerender } = render(<TrajectoryViewer data={parse(raw)} />);
    expect(screen.queryByRole('region', { name: 'ATIF 轨迹信息' })).not.toBeInTheDocument();
    expect(screen.queryAllByRole('img')).toHaveLength(0);
    raw.final_metrics = { total_prompt_tokens: 0 };
    rerender(<TrajectoryViewer data={parse(raw)} />);
    const metadata = screen.getByRole('region', { name: 'ATIF 轨迹信息' });
    expect(within(metadata).getByText('0')).toBeInTheDocument();
    expect(within(metadata).getAllByText('—')).toHaveLength(2);
    expect(within(metadata).queryByText('Duration:')).not.toBeInTheDocument();
  });
});
