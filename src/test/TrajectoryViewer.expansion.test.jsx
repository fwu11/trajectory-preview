import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import TrajectoryViewer from '../components/TrajectoryViewer';
import { parseTrajectoryContent } from '../helpers';

const sft = {
  instance_id: 'sft',
  messages: [
    { role: 'system', content: 'Instructions' },
    { role: 'user', content: 'Task description' },
    { role: 'assistant', reasoning_content: 'Reasoning text' },
  ],
};
const atif = parseTrajectoryContent(JSON.stringify({
  schema_version: 'ATIF-v1.8', session_id: 'harbor',
  steps: [
    { source: 'system', message: 'Instructions', timestamp: '2026-09-21T10:00:00' },
    { source: 'user', message: 'Task description', timestamp: '2026-09-21T10:00:01' },
    { source: 'agent', reasoning_content: 'Reasoning text', timestamp: '2026-09-21T10:00:03' },
  ],
}))[0];

describe('expand and collapse all messages', () => {
  it.each([['SFT', sft], ['Harbor', atif]])('toggles every %s message while preserving collapsed previews', (_, data) => {
    const { container } = render(<TrajectoryViewer data={data} />);
    const previews = [...container.querySelectorAll('.message-preview')].map(node => node.textContent);
    expect(container.querySelectorAll('.message-content')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: '全部展开' }));
    expect(container.querySelectorAll('.message-content')).toHaveLength(3);
    expect(container.querySelectorAll('.message-header[aria-expanded=true]')).toHaveLength(3);
    expect(container.querySelector('.reasoning-text')).toHaveTextContent('Reasoning text');
    expect(container.querySelectorAll('.message-preview')).toHaveLength(0);
    expect(screen.getByRole('button', { name: '全部折叠' })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: '全部折叠' }));
    expect(container.querySelectorAll('.message-content')).toHaveLength(0);
    expect([...container.querySelectorAll('.message-preview')].map(node => node.textContent)).toEqual(previews);
    expect(screen.getByRole('button', { name: '全部展开' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps individual controls working and expands the remaining messages from a mixed state', () => {
    const { container } = render(<TrajectoryViewer data={sft} />);
    const headers = container.querySelectorAll('.message-header');
    fireEvent.click(headers[1]);
    expect(container.querySelectorAll('.message-content')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '全部展开' }));
    expect(container.querySelectorAll('.message-content')).toHaveLength(3);
    fireEvent.click(headers[0]);
    expect(container.querySelectorAll('.message-content')).toHaveLength(2);
    expect(headers[0]).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('button', { name: '全部展开' }));
    expect(container.querySelectorAll('.message-content')).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: '全部折叠' }));
    expect(container.querySelectorAll('.message-content')).toHaveLength(0);
  });

  it('controls each comparison pane independently', () => {
    render(<>
      <section aria-label="Primary"><TrajectoryViewer data={sft} variant="panel" /></section>
      <section aria-label="Comparison"><TrajectoryViewer data={atif} variant="panel" /></section>
    </>);
    const primary = screen.getByRole('region', { name: 'Primary' });
    const comparison = screen.getByRole('region', { name: 'Comparison' });
    fireEvent.click(within(primary).getByRole('button', { name: '全部展开' }));
    expect(primary.querySelectorAll('.message-content')).toHaveLength(3);
    expect(comparison.querySelectorAll('.message-content')).toHaveLength(0);
    fireEvent.click(within(comparison).getByRole('button', { name: '全部展开' }));
    fireEvent.click(within(primary).getByRole('button', { name: '全部折叠' }));
    expect(primary.querySelectorAll('.message-content')).toHaveLength(0);
    expect(comparison.querySelectorAll('.message-content')).toHaveLength(3);
  });

  it('does not show an expansion control for an empty trajectory', () => {
    render(<TrajectoryViewer data={{ messages: [] }} />);
    expect(screen.queryByRole('button', { name: '全部展开' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '全部折叠' })).not.toBeInTheDocument();
  });
});
