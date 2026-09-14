import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import OutputBlock from '../components/OutputBlock';
import TrajectoryViewer from '../components/TrajectoryViewer';
import { normalizeATIF } from '../helpers';

describe('terminal output', () => {
  it('renders light-theme ANSI colors, escapes HTML and strips private modes', () => {
    const { container } = render(<OutputBlock content={'\x1b[?2004l\x1b[32mPASS <img src=x onerror=alert(1)>\x1b[0m'} />);
    const output = container.querySelector('.ansi-output');
    expect(output).toHaveTextContent('PASS <img src=x onerror=alert(1)>');
    expect(output).not.toHaveTextContent('?2004l');
    expect(output.querySelector('img')).toBeNull();
    expect(output.querySelector('span').style.color).toBe('rgb(22, 101, 52)');
  });

  it('strips private modes without requiring ANSI colors and handles structured output', () => {
    const { container, rerender } = render(<OutputBlock content={'\x1b[?2004lplain output\x1b[?2004h'} />);
    expect(container).toHaveTextContent('plain output');
    expect(container).not.toHaveTextContent('?2004');
    rerender(<OutputBlock content={{ status: 'done' }} />);
    expect(container).toHaveTextContent('"status": "done"');
  });

  it('does not carry ANSI color between different output blocks', () => {
    const { container } = render(<><OutputBlock content={'\x1b[31mred'} /><OutputBlock content={'\x1b[32mgreen'} /></>);
    const colors = [...container.querySelectorAll('.ansi-output span')].map(span => span.style.color);
    expect(colors).toEqual(['rgb(185, 28, 28)', 'rgb(22, 101, 52)']);
  });

  it('displays independent observations without adding assistant turns', () => {
    const data = normalizeATIF({
      schema_version: 'ATIF-v1.6', session_id: 'feedback',
      steps: [{ source: 'agent', message: 'done', observation: { results: [{ content: 'standalone feedback' }] } }],
    });
    render(<TrajectoryViewer data={data} />);
    expect(screen.queryByText('standalone feedback')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('assistant'));
    expect(screen.getByText('standalone feedback')).toBeInTheDocument();
    expect(screen.getByText('1 turns')).toBeInTheDocument();
    fireEvent.click(screen.getByText('assistant'));
    expect(screen.queryByText('standalone feedback')).not.toBeInTheDocument();
  });
});
