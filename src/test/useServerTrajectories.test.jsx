import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import useServerTrajectories from '../hooks/useServerTrajectories';

const entry = (name) => ({
  path: name + '/agent/trajectory.json', displayName: name, variant: 'original',
  size: 10, modifiedAt: '2026-01-01',
});
const reply = (text) => ({ ok: true, status: 200, text: async () => text });
const content = (id) => JSON.stringify({ instance_id: id, messages: [{ role: 'assistant', content: id }] });
function setup(initialFiles) {
  let files = initialFiles;
  const bodies = new Map(initialFiles.map(file => [file.path, content(file.displayName)]));
  const fetchMock = vi.fn(async (url) => {
    if (url === '/api/trajectory-data') {
      return { ok: true, status: 200, headers: { get: () => 'application/json' },
        json: async () => ({ enabled: true, mode: 'evaluation', label: 'jobs', files }) };
    }
    const requested = new URL(url, 'http://localhost').searchParams.get('path');
    return reply(bodies.get(requested));
  });
  vi.stubGlobal('fetch', fetchMock);
  const loaded = vi.fn();
  const errors = vi.fn();
  const { result } = renderHook(() => useServerTrajectories(loaded, errors));
  const reads = () => fetchMock.mock.calls.filter(([url]) => url.includes('/file?'));
  return { result, loaded, errors, fetchMock, reads, bodies, setFiles: next => { files = next; } };
}
afterEach(() => vi.unstubAllGlobals());

describe('server trajectory loading', () => {
  it('rechecks a finished Harbor reward for cached content and keeps pinned snapshots independent', async () => {
    const file = entry('harbor-run');
    const state = setup([file]);
    state.bodies.set(file.path, JSON.stringify({ schema_version: 'ATIF-v1.8', steps: [
      { source: 'agent', message: 'Harbor answer' },
    ] }));
    let reward = null;
    const defaultFetch = state.fetchMock.getMockImplementation();
    state.fetchMock.mockImplementation((url, options) => url.includes('/reward?')
      ? Promise.resolve({ ok: true, json: async () => ({ reward }) }) : defaultFetch(url, options));
    await waitFor(() => expect(state.loaded).toHaveBeenCalledTimes(1));
    const pinned = state.loaded.mock.lastCall[0][0];
    expect(pinned._harborReward).toBeNull();
    reward = 1;
    await act(() => state.result.current.refresh());
    expect(state.loaded.mock.lastCall[0][0]._harborReward).toBe(1);
    expect(state.reads()).toHaveLength(1);
    expect(pinned._harborReward).toBeNull();
    reward = 0;
    await act(() => state.result.current.loadFile(file.path));
    expect(state.loaded.mock.lastCall[0][0]._harborReward).toBe(0);
    expect(state.reads()).toHaveLength(1);
    expect(state.errors).not.toHaveBeenCalled();
  });

  it('still opens a Harbor trajectory when its result request fails', async () => {
    const file = entry('harbor-run');
    const state = setup([file]);
    state.bodies.set(file.path, JSON.stringify({ schema_version: 'ATIF-v1.8', steps: [] }));
    const defaultFetch = state.fetchMock.getMockImplementation();
    state.fetchMock.mockImplementation((url, options) => url.includes('/reward?')
      ? Promise.reject(new Error('Result unavailable')) : defaultFetch(url, options));
    await waitFor(() => expect(state.loaded).toHaveBeenCalledTimes(1));
    expect(state.loaded.mock.lastCall[0][0]._harborReward).toBeNull();
    expect(state.result.current.fileError).toBe('');
    expect(state.errors).not.toHaveBeenCalled();
  });

  it('ignores a late reward from a previously selected run', async () => {
    const files = [entry('slow-run'), entry('current-run')];
    const state = setup(files);
    for (const file of files) {
      state.bodies.set(file.path, JSON.stringify({ schema_version: 'ATIF-v1.8', session_id: file.displayName, steps: [] }));
    }
    let resolveSlow;
    const slowResult = new Promise(resolve => { resolveSlow = resolve; });
    const defaultFetch = state.fetchMock.getMockImplementation();
    state.fetchMock.mockImplementation((url, options) => {
      if (!url.includes('/reward?')) return defaultFetch(url, options);
      return url.includes(encodeURIComponent(files[0].path)) ? slowResult
        : Promise.resolve({ ok: true, json: async () => ({ reward: 0 }) });
    });
    await waitFor(() => expect(state.fetchMock.mock.calls.some(([url]) => url.includes('/reward?'))).toBe(true));
    await act(() => state.result.current.loadFile(files[1].path));
    await act(async () => { resolveSlow({ ok: true, json: async () => ({ reward: 1 }) }); });
    expect(state.loaded).toHaveBeenCalledTimes(1);
    expect(state.loaded.mock.lastCall[0][0]).toMatchObject({ instance_id: 'current-run', _harborReward: 0 });
  });

  it('loads only the selected file and evicts the oldest of more than 20 cached trajectories', async () => {
    const files = Array.from({ length: 21 }, (_, index) => entry('run-' + index));
    const state = setup(files);
    await waitFor(() => expect(state.loaded).toHaveBeenCalledTimes(1));
    expect(state.reads()).toHaveLength(1);
    expect(state.fetchMock.mock.calls.some(([url]) => url.includes('/reward?'))).toBe(false);
    for (const file of files.slice(1)) {
      await act(() => state.result.current.loadFile(file.path));
    }
    expect(state.reads()).toHaveLength(21);
    await act(() => state.result.current.loadFile(files[1].path));
    expect(state.reads()).toHaveLength(21);
    await act(() => state.result.current.loadFile(files[0].path));
    expect(state.reads()).toHaveLength(22);
  });

  it('preserves selection on refresh, invalidates changed files and removes deleted files', async () => {
    const a = entry('run-a');
    const b = entry('run-b');
    const state = setup([a, b]);
    await waitFor(() => expect(state.loaded).toHaveBeenCalledTimes(1));
    await act(() => state.result.current.loadFile(b.path));
    await act(() => state.result.current.refresh());
    expect(state.result.current.selectedPath).toBe(b.path);
    expect(state.reads()).toHaveLength(2);

    state.bodies.set(b.path, content('updated-b'));
    state.setFiles([a, { ...b, modifiedAt: '2026-01-02' }]);
    await act(() => state.result.current.refresh());
    expect(state.reads()).toHaveLength(3);
    expect(state.loaded.mock.lastCall[0][0].instance_id).toBe('updated-b');

    state.setFiles([a]);
    await act(() => state.result.current.refresh());
    expect(state.result.current.selectedPath).toBe(a.path);
    expect(state.result.current.source.files).toHaveLength(1);

    state.setFiles([]);
    await act(() => state.result.current.refresh());
    expect(state.result.current.selectedPath).toBe('');
    expect(state.loaded.mock.lastCall).toEqual([[], null, 'evaluation']);
  });

  it('ignores a late response after a different trajectory was selected', async () => {
    const files = ['a', 'b', 'c'].map(entry);
    const state = setup(files);
    await waitFor(() => expect(state.loaded).toHaveBeenCalledTimes(1));
    let resolveSlow;
    const slow = new Promise(resolve => { resolveSlow = resolve; });
    state.fetchMock.mockImplementationOnce(() => slow);
    let pending;
    act(() => { pending = state.result.current.loadFile(files[1].path); });
    const oldSignal = state.fetchMock.mock.lastCall[1].signal;
    await act(() => state.result.current.loadFile(files[2].path));
    await act(async () => { resolveSlow(reply(content('late-b'))); await pending; });
    expect(oldSignal.aborted).toBe(true);
    expect(state.result.current.selectedPath).toBe(files[2].path);
    expect(state.loaded.mock.lastCall[0][0].instance_id).toBe('c');
    expect(state.loaded.mock.calls.some(([data]) => data[0]?.instance_id === 'late-b')).toBe(false);
  });

  it('keeps the index usable after a malformed file and retries it without caching errors', async () => {
    const files = ['good', 'bad'].map(entry);
    const state = setup(files);
    await waitFor(() => expect(state.loaded).toHaveBeenCalledTimes(1));
    state.bodies.set(files[1].path, '{broken');
    await act(() => state.result.current.loadFile(files[1].path));
    expect(state.result.current.fileError).toContain(files[1].path);
    expect(state.result.current.source.files).toHaveLength(2);
    state.bodies.set(files[1].path, content('repaired'));
    await act(() => state.result.current.loadFile(files[1].path));
    expect(state.result.current.fileError).toBe('');
    expect(state.loaded.mock.lastCall[0][0].instance_id).toBe('repaired');
  });

  it('detaches local uploads from in-flight server responses', async () => {
    const files = ['a', 'b'].map(entry);
    const state = setup(files);
    await waitFor(() => expect(state.loaded).toHaveBeenCalledTimes(1));
    let resolveSlow;
    state.fetchMock.mockImplementationOnce(() => new Promise(resolve => { resolveSlow = resolve; }));
    let pending;
    act(() => { pending = state.result.current.loadFile(files[1].path); });
    act(() => state.result.current.detach());
    await act(async () => { resolveSlow(reply(content('late'))); await pending; });
    expect(state.result.current.active).toBe(false);
    expect(state.loaded).toHaveBeenCalledTimes(1);
    expect(state.result.current.fileLoading).toBe(false);
  });
});
