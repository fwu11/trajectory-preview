import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import App from '../App';

const files = [
  { path: '00/task/run__a/agent/trajectory.json', displayName: 'run__a', variant: 'original', size: 1, modifiedAt: '1' },
  { path: '00/task/run__a/agent/recovered_trajectory.json', displayName: 'run__a', variant: 'recovered', size: 2, modifiedAt: '1' },
  { path: '01/task/run__b/agent/trajectory.json', displayName: 'run__b', variant: 'original', size: 3, modifiedAt: '1' },
];
const atif = (id) => ({ schema_version: 'ATIF-v1.5', session_id: 'session-' + id,
  steps: [{ source: 'agent', message: 'Content ' + id }] });
function mockSource(entries = files) {
  const fetchMock = vi.fn(async (url) => {
    if (url === '/api/trajectory-data') {
      return { ok: true, status: 200, headers: { get: () => 'application/json' },
        json: async () => ({ enabled: true, mode: 'evaluation', label: 'evaluation-jobs', files: entries }) };
    }
    const path = new URL(url, 'http://localhost').searchParams.get('path');
    const index = entries.findIndex(file => file.path === path);
    if (url.includes('/reward?')) {
      return { ok: true, status: 200, json: async () => ({ reward: index === 2 ? 0 : 1 }) };
    }
    return { ok: true, status: 200, text: async () => JSON.stringify(atif(index)) };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
afterEach(() => vi.unstubAllGlobals());

describe('evaluation browsing', () => {
  it('uses run names, lists both variants and navigates filtered results without losing the current view', async () => {
    const fetchMock = mockSource();
    render(<App />);
    expect(await screen.findByText('Content 0')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'run__a' })).toBeInTheDocument();
    expect(screen.getByText('session-0')).toBeInTheDocument();
    expect(screen.getByLabelText('Harbor reward')).toHaveTextContent('reward=1');
    const sidebar = screen.getByRole('complementary', { name: '测评轨迹列表' });
    expect(within(sidebar).getAllByText('run__a')).toHaveLength(2);
    expect(within(sidebar).getByText('恢复')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);

    fireEvent.click(within(sidebar).getByTitle(files[1].path));
    expect(await screen.findByText('Content 1')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: '搜索任务、运行名或路径' }), { target: { value: 'run__b' } });
    expect(screen.getByText('Content 1')).toBeInTheDocument();
    expect(within(sidebar).queryByTitle(files[0].path)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '下一条轨迹' }));
    expect(await screen.findByText('Content 2')).toBeInTheDocument();
    expect(screen.getByLabelText('Harbor reward')).toHaveTextContent('reward=0');
    expect(screen.getByRole('button', { name: '下一条轨迹' })).toBeDisabled();
  });

  it('keeps the sidebar visible when a file cannot be parsed and allows selecting another', async () => {
    const fetchMock = mockSource();
    render(<App />);
    await screen.findByText('Content 0');
    fetchMock.mockImplementationOnce(async () => ({ ok: true, text: async () => '{"config":true}' }));
    fireEvent.click(screen.getByTitle(files[1].path));
    expect(await screen.findByRole('heading', { name: '无法读取轨迹' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: '测评轨迹列表' })).toBeInTheDocument();
    expect(screen.queryByText('Content 0')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTitle(files[2].path));
    expect(await screen.findByText('Content 2')).toBeInTheDocument();
  });

  it('shows an empty file collection without missing-run entries', async () => {
    mockSource([]);
    render(<App />);
    expect(await screen.findByRole('heading', { name: '未找到轨迹文件' })).toBeInTheDocument();
    const sidebar = screen.getByRole('complementary', { name: '测评轨迹列表' });
    expect(within(sidebar).getByText('0')).toBeInTheDocument();
    expect(sidebar.querySelectorAll('.sidebar-item')).toHaveLength(0);
  });

  it('pins the current evaluation for comparison without an upload entry point', async () => {
    const fetchMock = mockSource();
    const { container } = render(<App />);
    await screen.findByText('Content 0');
    fireEvent.click(screen.getByRole('button', { name: 'Open comparison panel' }));
    const comparison = container.querySelector('.comparison-panel');
    expect(within(comparison).getByText('Content 0')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(container.querySelector('input[type=file]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Replace primary trajectory' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByTitle(files[1].path));
    expect(await within(container.querySelector('.primary-pane')).findByText('Content 1')).toBeInTheDocument();
    expect(within(comparison).getByText('Content 0')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use primary trajectory for comparison' }));
    expect(within(comparison).getByText('Content 1')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(5);

    fireEvent.click(screen.getByRole('button', { name: 'Close comparison panel' }));
    await waitFor(() => expect(container.querySelector('.comparison-panel')).toBeNull());
    expect(screen.getByText('Content 1')).toBeInTheDocument();
  });
});
