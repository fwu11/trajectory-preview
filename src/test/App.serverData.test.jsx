import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from '../App';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('server trajectory data', () => {
  it('discovers and automatically loads the first server file', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (url === '/api/trajectory-data') {
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json; charset=utf-8' },
          json: async () => ({
            enabled: true,
            label: 'sft-data',
            files: [{ path: 'latest.json', name: 'latest.json' }],
          }),
        };
      }

      if (url === '/api/trajectory-data/file?path=latest.json') {
        return {
          ok: true,
          status: 200,
          text: async () => JSON.stringify({
            instance_id: 'server-trajectory',
            messages: [{ role: 'assistant', content: 'Loaded automatically' }],
          }),
        };
      }

      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    expect(await screen.findByText('server-trajectory')).toBeInTheDocument();
    expect(screen.getByText('Loaded automatically')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Server trajectory file' })).toHaveValue(
      'latest.json'
    );
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/trajectory-data/file?path=latest.json',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });
});
