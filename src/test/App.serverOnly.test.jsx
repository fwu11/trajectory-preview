import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import App from '../App';

const sft = [
  { instance_id: 'sft-first', messages: [{ role: 'assistant', content: 'First SFT answer' }] },
  { instance_id: 'sft-second', messages: [{ role: 'assistant', content: 'Second SFT answer' }] },
];
const atif = {
  schema_version: 'ATIF-v1.8', session_id: 'evaluation-record',
  agent: { name: 'test-agent', version: '1' },
  steps: [{ source: 'agent', message: 'Evaluation answer', reasoning_content: 'Evaluation reasoning' }],
};
const sourceFiles = [
  { path: 'training.jsonl', size: 1, modifiedAt: '1' },
  { path: 'trajectory.json', size: 2, modifiedAt: '1' },
];
function mockSource({ enabled = true, files = sourceFiles, contents = {} } = {}) {
  const fetchMock = vi.fn(async url => {
    if (url === '/api/trajectory-data') {
      return { ok: true, status: 200, headers: { get: () => 'application/json' },
        json: async () => ({ enabled, mode: 'files', label: 'Server samples', files }) };
    }
    const path = new URL(url, 'http://localhost').searchParams.get('path');
    const content = contents[path] ?? (path === 'training.jsonl'
      ? sft.map(value => JSON.stringify(value)).join('\n') : JSON.stringify(atif));
    return { ok: true, status: 200, text: async () => content };
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
function dropFile(target) {
  const file = new File([JSON.stringify({ messages: [{ role: 'user', content: 'Should not be imported' }] })],
    'local.json', { type: 'application/json' });
  const dataTransfer = { files: [file], types: ['Files'], dropEffect: 'copy' };
  expect(fireEvent.dragOver(target, { dataTransfer })).toBe(false);
  expect(dataTransfer.dropEffect).toBe('none');
  expect(fireEvent.drop(target, { dataTransfer })).toBe(false);
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('server-only browsing', () => {
  it('shows source guidance without file pickers and prevents dropped files from opening', async () => {
    const fetchMock = mockSource({ enabled: false, files: [] });
    const readFile = vi.spyOn(FileReader.prototype, 'readAsText');
    const { container } = render(<App />);
    expect(await screen.findByRole('heading', { name: '未配置数据源' })).toBeInTheDocument();
    expect(screen.getByText(/--data-path/)).toBeInTheDocument();
    expect(container.querySelectorAll('input[type=file]')).toHaveLength(0);
    expect(screen.queryByText(/Drag 'n' drop/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open comparison panel' })).not.toBeInTheDocument();
    dropFile(document.body);
    expect(readFile).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Should not be imported')).not.toBeInTheDocument();
  });

  it('keeps JSONL row navigation and pins the selected row independently of the primary pane', async () => {
    const fetchMock = mockSource();
    const readFile = vi.spyOn(FileReader.prototype, 'readAsText');
    const { container } = render(<App />);
    await screen.findByText('First SFT answer');
    const mainSidebar = container.querySelector('.sidebar-host--main');
    fireEvent.click(within(mainSidebar).getByRole('button', { name: 'Next trajectory' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open comparison panel' }));
    const comparison = container.querySelector('.comparison-panel');
    expect(within(comparison).getByText('Second SFT answer')).toBeInTheDocument();
    expect(container.querySelectorAll('input[type=file]')).toHaveLength(0);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fireEvent.click(within(mainSidebar).getByRole('button', { name: 'Previous trajectory' }));
    expect(within(container.querySelector('.primary-pane')).getByText('First SFT answer')).toBeInTheDocument();
    expect(within(comparison).getByText('Second SFT answer')).toBeInTheDocument();
    dropFile(comparison);
    expect(readFile).not.toHaveBeenCalled();
    expect(within(comparison).getByText('Second SFT answer')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Use primary trajectory for comparison' }));
    expect(within(comparison).getByText('First SFT answer')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('shows explicit assistant loss masks between the turn and preview only for SFT JSONL files', async () => {
    const record = { messages: [
      { role: 'user', content: 'Task prompt', loss_mask: 1 },
      { role: 'assistant', content: 'Retained action', loss_mask: 0 },
      { role: 'assistant', content: 'New action', loss_mask: 1 },
      { role: 'assistant', content: 'Action without a mask' },
    ] };
    const jsonl = JSON.stringify(record) + '\n';
    const json = JSON.stringify({ ...record, instance_id: 'standalone-json' });
    mockSource({
      files: [
        { path: 'sample.jsonl', size: jsonl.length, modifiedAt: '1' },
        { path: 'sample.json', size: json.length, modifiedAt: '1' },
      ],
      contents: { 'sample.jsonl': jsonl, 'sample.json': json },
    });
    render(<App />);

    const retainedPreview = await screen.findByText('Retained action');
    expect(retainedPreview.closest('button')).toHaveTextContent(/Turn 1\s*loss mask=0\s*Retained action/);
    expect(screen.getByText('New action').closest('button')).toHaveTextContent(/Turn 2\s*loss mask=1\s*New action/);
    expect(screen.getAllByText(/^loss mask=/)).toHaveLength(2);

    fireEvent.change(screen.getByRole('combobox', { name: 'Server trajectory file' }), {
      target: { value: 'sample.json' },
    });
    expect(await screen.findByText('standalone-json')).toBeInTheDocument();
    expect(screen.queryByText(/^loss mask=/)).not.toBeInTheDocument();
  });

  it('keeps a pinned SFT collection when another server file is loaded and detects each format', async () => {
    mockSource();
    const { container } = render(<App />);
    await screen.findByText('First SFT answer');
    fireEvent.click(screen.getByRole('button', { name: 'Open comparison panel' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Server trajectory file' }), {
      target: { value: 'trajectory.json' },
    });
    const primary = container.querySelector('.primary-pane');
    const comparison = container.querySelector('.comparison-panel');
    expect(await within(primary).findByText('Evaluation answer')).toBeInTheDocument();
    expect(within(primary).getByRole('region', { name: 'ATIF 轨迹信息' })).toBeInTheDocument();
    expect(within(primary).queryByLabelText('Harbor reward')).not.toBeInTheDocument();
    expect(within(comparison).getByText('First SFT answer')).toBeInTheDocument();
    expect(within(comparison).queryByRole('region', { name: 'ATIF 轨迹信息' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Use primary trajectory for comparison' }));
    expect(within(comparison).getByText('Evaluation answer')).toBeInTheDocument();
    expect(within(comparison).getByRole('region', { name: 'ATIF 轨迹信息' })).toBeInTheDocument();
  });

  it('does not pin stale content when reading a newly selected file fails', async () => {
    const fetchMock = mockSource();
    const { container } = render(<App />);
    await screen.findByText('First SFT answer');
    fireEvent.click(screen.getByRole('button', { name: 'Open comparison panel' }));
    fetchMock.mockImplementationOnce(async () => ({ ok: false, status: 500 }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Server trajectory file' }), {
      target: { value: 'trajectory.json' },
    });
    expect(await screen.findByRole('heading', { name: '无法读取轨迹' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Use primary trajectory for comparison' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Open comparison panel' })).not.toBeInTheDocument();
    expect(within(container.querySelector('.comparison-panel')).getByText('First SFT answer')).toBeInTheDocument();
  });

  it('supports retrying an unavailable index without exposing uploads', async () => {
    const fetchMock = mockSource();
    fetchMock.mockRejectedValueOnce(new Error('Connection unavailable'));
    const { container } = render(<App />);
    expect(await screen.findByRole('heading', { name: '无法读取数据源' })).toBeInTheDocument();
    expect(container.querySelector('input[type=file]')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '重试' }));
    expect(await screen.findByText('First SFT answer')).toBeInTheDocument();
  });
});
