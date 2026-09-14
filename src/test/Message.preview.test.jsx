import { describe, expect, it } from 'vitest';
import { fireEvent, render, within } from '@testing-library/react';
import TrajectoryViewer from '../components/TrajectoryViewer';
import { parseTrajectoryContent } from '../helpers';

const renderData = data => render(<TrajectoryViewer data={parseTrajectoryContent(JSON.stringify(data))[0]} />);

describe('collapsed message previews', () => {
  it('starts every SFT role collapsed and prefers message text over reasoning', () => {
    const { container } = renderData({ messages: [
      { role: 'system', content: 'System instructions' },
      { role: 'user', content: 'User task' },
      { role: 'assistant', content: '  Visible message\n\n  with spacing. ', reasoning_content: 'Private reasoning preview' },
      { role: 'assistant', content: ' \n\t', reasoning_content: 'Reasoning\n  without a message.' },
      { role: 'assistant', tool_calls: [{ id: 'call', function: { name: 'terminal', arguments: '{}' } }] },
      { role: 'tool', tool_call_id: 'call', content: 'Output is not a message preview' },
      { role: 'assistant', content: '', reasoning_content: '   ' },
    ] });
    const rows = container.querySelectorAll('.message-container');
    expect(rows).toHaveLength(6);
    for (const row of rows) {
      expect(within(row).getByRole('button')).toHaveAttribute('aria-expanded', 'false');
      expect(row.querySelector('.message-content')).toBeNull();
      expect(row.querySelector('.message-duration')).toBeNull();
    }
    expect([...container.querySelectorAll('.message-preview')].map(node => node.textContent)).toEqual([
      'System instructions', 'User task', 'Visible message with spacing.', 'Reasoning without a message.',
    ]);
    expect(rows[4].querySelector('.message-preview')).toBeNull();
    expect(rows[5].querySelector('.message-preview')).toBeNull();
    expect(container).not.toHaveTextContent('Private reasoning preview');
    expect(container).not.toHaveTextContent('Output is not a message preview');
  });

  it('expands only the selected message and preserves complete reasoning and code line breaks', () => {
    const reasoning = 'First paragraph.\n\n```python\ndef main():\n    return 42\n```\n\n' + 'More details. '.repeat(100);
    const { container } = renderData({ messages: [
      { role: 'assistant', reasoning_content: reasoning },
      { role: 'assistant', content: 'Second answer' },
    ] });
    const [first, second] = container.querySelectorAll('.message-container');
    const preview = first.querySelector('.message-preview').textContent;
    expect(preview).toMatch(/^First paragraph\./);
    expect(preview.length).toBeLessThan(reasoning.length);
    expect(preview).not.toContain('\n');

    fireEvent.click(within(first).getByRole('button'));
    expect(within(first).getByRole('button')).toHaveAttribute('aria-expanded', 'true');
    expect(first.querySelector('.message-preview')).toBeNull();
    expect(first.querySelector('.reasoning-text').textContent).toBe(reasoning);
    expect(second.querySelector('.message-content')).toBeNull();
    fireEvent.click(within(first).getByRole('button'));
    expect(first.querySelector('.message-content')).toBeNull();
    expect(first.querySelector('.message-preview')).toHaveTextContent(preview);
  });

  it('applies the same preview priority to ATIF text parts and leaves tool-only rows empty', () => {
    const { container } = renderData({ schema_version: 'ATIF-v1.8', steps: [
      { source: 'agent', message: [{ type: 'text', text: 'First part' }, { type: 'image', image_url: 'unused' },
        { type: 'text', text: 'Second part' }], reasoning_content: 'Not the preview' },
      { source: 'agent', message: [], reasoning_content: 'Reasoning only' },
      { source: 'agent', tool_calls: [{ tool_call_id: 'call', function_name: 'terminal', arguments: {} }],
        observation: { results: [{ source_call_id: 'call', content: 'Output only' }] } },
    ] });
    const rows = container.querySelectorAll('.message-container');
    expect(rows).toHaveLength(3);
    expect(rows[0].querySelector('.message-preview')).toHaveTextContent('First part Second part');
    expect(rows[1].querySelector('.message-preview')).toHaveTextContent('Reasoning only');
    expect(rows[2].querySelector('.message-preview')).toBeNull();
    expect(within(rows[2]).getByRole('img', { name: '工具调用：1 次' })).toBeInTheDocument();
    expect(container.querySelector('.message-content')).toBeNull();
  });

  it('renders preview markup as escaped text', () => {
    const content = '<img src=x onerror="alert(1)"> <script>alert(1)</script>';
    const { container } = renderData({ messages: [{ role: 'assistant', content }] });
    expect(container.querySelector('.message-preview').textContent).toBe(content);
    expect(container.querySelector('.message-preview img, .message-preview script')).toBeNull();
  });
});
