import { afterEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ToolsInfo from '../components/ToolsInfo';

afterEach(() => vi.restoreAllMocks());

describe('ToolsInfo Component', () => {
  it('renders nothing when tools prop is undefined', () => {
    const { container } = render(<ToolsInfo tools={undefined} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing when tools array is empty', () => {
    const { container } = render(<ToolsInfo tools={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('displays correct count for single tool', () => {
    const tools = [
      {
        type: 'function',
        function: {
          name: 'bash',
          description: 'Execute commands',
        },
      },
    ];
    render(<ToolsInfo tools={tools} />);
    expect(screen.getByText('1 tool')).toBeInTheDocument();
  });

  it('displays correct count for multiple tools', () => {
    const tools = [
      {
        type: 'function',
        function: {
          name: 'bash',
          description: 'Execute commands',
        },
      },
      {
        type: 'function',
        function: {
          name: 'read_file',
          description: 'Read files',
        },
      },
      {
        type: 'function',
        function: {
          name: 'write_file',
          description: 'Write files',
        },
      },
    ];
    render(<ToolsInfo tools={tools} />);
    expect(screen.getByText('3 tools')).toBeInTheDocument();
  });

  it('displays tool names in the popup on hover', () => {
    const tools = [
      {
        type: 'function',
        function: {
          name: 'bash',
          description: 'Execute commands',
        },
      },
    ];
    const { container } = render(<ToolsInfo tools={tools} />);
    expect(container.querySelector('.tools-popup')).toBeNull();
    fireEvent.mouseEnter(container.querySelector('.tools-info'));
    expect(container.querySelector('.tools-popup')).toHaveTextContent('bash');
    fireEvent.mouseLeave(container.querySelector('.tools-info'));
    expect(container.querySelector('.tools-popup')).toBeNull();
  });

  it('displays tool descriptions in tooltip', () => {
    const tools = [
      {
        type: 'function',
        function: {
          name: 'bash',
          description: 'Execute commands',
        },
      },
    ];
    const { container } = render(<ToolsInfo tools={tools} />);
    fireEvent.mouseEnter(container.querySelector('.tools-info'));
    fireEvent.mouseEnter(container.querySelector('.tool-item'));
    const tooltip = container.querySelector('.tool-description-tooltip');
    expect(tooltip).toHaveTextContent('Execute commands');
  });

  it('keeps the complete long description available in its tooltip', () => {
    const longDescription = 'A'.repeat(250);
    const tools = [
      {
        type: 'function',
        function: {
          name: 'bash',
          description: longDescription,
        },
      },
    ];
    const { container } = render(<ToolsInfo tools={tools} />);
    fireEvent.mouseEnter(container.querySelector('.tools-info'));
    fireEvent.mouseEnter(container.querySelector('.tool-item'));
    expect(container.querySelector('.tool-description-tooltip')).toHaveTextContent(longDescription);
  });

  it('handles malformed tool objects gracefully', () => {
    const tools = [
      {
        type: 'function',
        function: {
          name: 'bash',
          description: 'Execute commands',
        },
      },
      {
        // Missing function property
        type: 'function',
      },
      {
        type: 'function',
        function: {
          // Missing description
          name: 'read_file',
        },
      },
    ];
    const { container } = render(<ToolsInfo tools={tools} />);
    // Should still render with count (3 tools total, even if some are malformed)
    expect(screen.getByText('3 tools')).toBeInTheDocument();
    fireEvent.mouseEnter(container.querySelector('.tools-info'));
    // Should render the valid tool name
    expect(screen.getByText('bash')).toBeInTheDocument();
    // Should render fallback for malformed tools
    expect(screen.getByText('Unknown tool')).toBeInTheDocument();
    expect(screen.getByText('read_file')).toBeInTheDocument();
    fireEvent.mouseEnter(container.querySelectorAll('.tool-item')[1]);
    expect(container.querySelector('.tool-description-tooltip')).toHaveTextContent('No description available');
  });

  it('renders multiple tools and switches their descriptions on hover', () => {
    const tools = [
      {
        type: 'function',
        function: {
          name: 'bash',
          description: 'Execute commands',
        },
      },
      {
        type: 'function',
        function: {
          name: 'read_file',
          description: 'Read files',
        },
      },
    ];
    const { container } = render(<ToolsInfo tools={tools} />);
    fireEvent.mouseEnter(container.querySelector('.tools-info'));
    expect(container.querySelector('.tools-popup')).toHaveTextContent('bash');
    expect(container.querySelector('.tools-popup')).toHaveTextContent('read_file');
    const items = container.querySelectorAll('.tool-item');
    fireEvent.mouseEnter(items[0]);
    expect(container.querySelector('.tool-description-tooltip')).toHaveTextContent('Execute commands');
    fireEvent.mouseEnter(items[1]);
    expect(container.querySelector('.tool-description-tooltip')).toHaveTextContent('Read files');
  });

  it('keeps the popup and a description locked after the pointer leaves and unlocks by clicking again', () => {
    const tools = [{ name: 'terminal', description: 'Run a command' }];
    const { container } = render(<ToolsInfo tools={tools} />);
    fireEvent.mouseEnter(container.querySelector('.tools-info'));
    fireEvent.click(screen.getByText('1 tool'));
    const item = container.querySelector('.tool-item');
    fireEvent.mouseEnter(item);
    fireEvent.click(item);
    fireEvent.mouseLeave(item);
    fireEvent.mouseLeave(container.querySelector('.tools-info'));
    expect(container.querySelector('.tools-popup')).toBeInTheDocument();
    expect(container.querySelector('.tool-description-tooltip')).toHaveTextContent('Run a command');
    fireEvent.click(screen.getByText('1 tool'));
    expect(container.querySelector('.tools-popup')).toBeNull();
    expect(container.querySelector('.tool-description-tooltip')).toBeNull();
  });

  it('closes a locked popup and description when clicking outside', () => {
    const { container } = render(<ToolsInfo tools={[{ name: 'terminal', description: 'Run a command' }]} />);
    fireEvent.click(screen.getByText('1 tool'));
    fireEvent.click(container.querySelector('.tool-item'));
    expect(container.querySelector('.tool-description-tooltip')).toBeInTheDocument();
    fireEvent.mouseDown(document.body);
    expect(container.querySelector('.tools-popup')).toBeNull();
    expect(container.querySelector('.tool-description-tooltip')).toBeNull();
  });

  it.each([undefined, null, [], {}])('cleans up listeners and resets popup state when tools become %j and recover', emptyTools => {
    const tools = [{ name: 'terminal', description: 'Run a command' }];
    const addListener = vi.spyOn(document, 'addEventListener');
    const removeListener = vi.spyOn(document, 'removeEventListener');
    const { container, rerender } = render(<ToolsInfo tools={tools} />);
    fireEvent.click(screen.getByText('1 tool'));
    fireEvent.click(container.querySelector('.tool-item'));
    expect(container.querySelector('.tool-description-tooltip')).toBeInTheDocument();
    const listeners = addListener.mock.calls.filter(([event]) => event === 'mousedown').map(([, handler]) => handler);
    expect(listeners.length).toBeGreaterThan(0);

    rerender(<ToolsInfo tools={emptyTools} />);
    expect(container.firstChild).toBeNull();
    for (const handler of listeners) expect(removeListener).toHaveBeenCalledWith('mousedown', handler);

    rerender(<ToolsInfo tools={tools} />);
    expect(screen.getByText('1 tool')).toBeInTheDocument();
    expect(container.querySelector('.tools-popup')).toBeNull();
    expect(container.querySelector('.tool-description-tooltip')).toBeNull();
    fireEvent.mouseEnter(container.querySelector('.tools-info'));
    expect(container.querySelector('.tools-popup')).toBeInTheDocument();
    fireEvent.mouseLeave(container.querySelector('.tools-info'));
    expect(container.querySelector('.tools-popup')).toBeNull();
  });

  it('preserves the open popup when the nonempty tool list updates', () => {
    const { container, rerender } = render(<ToolsInfo tools={[{ name: 'terminal' }]} />);
    fireEvent.click(screen.getByText('1 tool'));
    rerender(<ToolsInfo tools={[{ name: 'terminal' }, { name: 'read_file' }]} />);
    expect(screen.getByText('2 tools')).toBeInTheDocument();
    expect(container.querySelector('.tools-popup')).toHaveTextContent('read_file');
  });

  it('chooses below or above from available space when opened by hover or click', () => {
    vi.stubGlobal('innerHeight', 800);
    try {
      const { container } = render(<ToolsInfo tools={[{ name: 'terminal' }]} />);
      const trigger = container.querySelector('.tools-info');
      const measure = vi.spyOn(trigger, 'getBoundingClientRect');
      measure.mockReturnValue({ top: 100, bottom: 120 });
      fireEvent.mouseEnter(trigger);
      expect(container.querySelector('.tools-popup')).toHaveClass('below');
      fireEvent.mouseLeave(trigger);
      measure.mockReturnValue({ top: 650, bottom: 670 });
      fireEvent.click(screen.getByText('1 tool'));
      expect(container.querySelector('.tools-popup')).toHaveClass('above');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('positions a tool description beside its popup and aligned with its tool row', () => {
    const { container } = render(<ToolsInfo tools={[{ name: 'terminal', description: 'Run a command' }]} />);
    fireEvent.mouseEnter(container.querySelector('.tools-info'));
    const popup = container.querySelector('.tools-popup');
    const item = container.querySelector('.tool-item');
    vi.spyOn(popup, 'getBoundingClientRect').mockReturnValue({ right: 260 });
    vi.spyOn(item, 'getBoundingClientRect').mockReturnValue({ top: 180 });
    fireEvent.mouseEnter(item);
    expect(container.querySelector('.tool-description-tooltip')).toHaveStyle({ left: '272px', top: '180px' });
  });

  it('removes its document listener when unmounted with a locked popup', () => {
    const addListener = vi.spyOn(document, 'addEventListener');
    const removeListener = vi.spyOn(document, 'removeEventListener');
    const { unmount } = render(<ToolsInfo tools={[{ name: 'terminal' }]} />);
    fireEvent.click(screen.getByText('1 tool'));
    const [, handler] = addListener.mock.calls.find(([event]) => event === 'mousedown');
    unmount();
    expect(removeListener).toHaveBeenCalledWith('mousedown', handler);
  });
});
