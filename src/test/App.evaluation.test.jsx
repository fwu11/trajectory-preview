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
    const sidebar = screen.getByRole('complementary', { name: '测评轨迹列表' });
    expect(within(sidebar).getAllByText('run__a')).toHaveLength(2);
    expect(within(sidebar).getByText('恢复')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fireEvent.click(within(sidebar).getByTitle(files[1].path));
    expect(await screen.findByText('Content 1')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: '搜索任务、运行名或路径' }), { target: { value: 'run__b' } });
    expect(screen.getByText('Content 1')).toBeInTheDocument();
    expect(within(sidebar).queryByTitle(files[0].path)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '下一条轨迹' }));
    expect(await screen.findByText('Content 2')).toBeInTheDocument();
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

  it('preserves JSONL upload navigation and comparison uploads', async () => {
    mockSource();
    const { container } = render(<App />);
    await screen.findByText('Content 0');
    const sft = [
      { instance_id: 'sft-first', messages: [{ role: 'assistant', content: 'SFT first message' }] },
      { instance_id: 'sft-second', messages: [{ role: 'assistant', content: 'SFT second message' }] },
    ];
    fireEvent.change(container.querySelector('input[type=file]'), {
      target: { files: [new File([sft.map(JSON.stringify).join('\n')], 'training.jsonl', { type: 'application/json' })] },
    });
    await screen.findByText('SFT first message');
    expect(screen.queryByRole('complementary', { name: '测评轨迹列表' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next trajectory' }));
    expect(screen.getByText('SFT second message')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Open comparison panel' }));
    await waitFor(() => expect(container.querySelector('.comparison-panel input[type=file]')).not.toBeNull());
    fireEvent.change(container.querySelector('.comparison-panel input[type=file]'), {
      target: { files: [new File([JSON.stringify(atif('comparison'))], 'trajectory.json', { type: 'application/json' })] },
    });
    expect(await screen.findByText('Content comparison')).toBeInTheDocument();
    expect(screen.getByText('SFT second message')).toBeInTheDocument();
  });
});
