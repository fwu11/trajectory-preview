import { useCallback, useEffect, useRef, useState } from 'react';
import { isATIF, parseTrajectoryContent } from '../helpers';

const EMPTY_SOURCE = { enabled: false, mode: 'files', label: '', files: [] };
const version = (file) => String(file.size) + ':' + file.modifiedAt;
const CACHE_LIMIT = 20;

export default function useServerTrajectories(onLoaded, onError) {
  const [source, setSource] = useState(EMPTY_SOURCE);
  const [active, setActive] = useState(false);
  const [selectedPath, setSelectedPath] = useState('');
  const [fileLoading, setFileLoading] = useState(false);
  const [indexLoading, setIndexLoading] = useState(false);
  const [fileError, setFileError] = useState('');
  const [indexError, setIndexError] = useState('');
  const sourceRef = useRef(EMPTY_SOURCE);
  const selectedRef = useRef('');
  const fileRequest = useRef(null);
  const indexRequest = useRef(null);
  const cache = useRef(new Map());

  const loadFile = useCallback(async (filePath) => {
    const file = sourceRef.current.files.find(entry => entry.path === filePath);
    if (!file) return;
    const mode = sourceRef.current.mode;
    fileRequest.current?.abort();
    const controller = new AbortController();
    fileRequest.current = controller;
    selectedRef.current = filePath;
    setSelectedPath(filePath);
    setActive(true);
    setFileLoading(true);
    setFileError('');

    try {
      const cached = cache.current.get(filePath);
      let trajectories;
      if (cached?.version === version(file)) {
        trajectories = cached.trajectories;
      } else {
        const response = await fetch('/api/trajectory-data/file?path=' + encodeURIComponent(filePath), {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Server returned ' + response.status + '.');
        const content = await response.text();
        if (controller.signal.aborted) return;
        trajectories = parseTrajectoryContent(content, filePath);
        if (trajectories.length === 0) throw new Error('This file contains no trajectories.');
      }
      if (controller.signal.aborted) return;
      cache.current.delete(filePath);
      cache.current.set(filePath, { version: version(file), trajectories });
      while (cache.current.size > CACHE_LIMIT) cache.current.delete(cache.current.keys().next().value);

      if (mode === 'evaluation' && trajectories.some(isATIF)) {
        let reward = null;
        try {
          // Recheck even for cached trajectories: verification can finish later.
          const response = await fetch('/api/trajectory-data/reward?path=' + encodeURIComponent(filePath), {
            signal: controller.signal,
          });
          if (response.ok) {
            const result = await response.json();
            if (typeof result.reward === 'number' && Number.isFinite(result.reward)) reward = result.reward;
          }
        } catch {
          // Missing results must not prevent reading the trajectory or imply failure.
        }
        if (controller.signal.aborted) return;
        trajectories = trajectories.map(data => isATIF(data) ? { ...data, _harborReward: reward } : data);
      }
      onLoaded(trajectories, file, mode);
    } catch (error) {
      if (!controller.signal.aborted) {
        setFileError(filePath + ': ' + error.message);
        onError('Failed to load "' + filePath + '": ' + error.message);
      }
    } finally {
      if (fileRequest.current === controller) {
        fileRequest.current = null;
        setFileLoading(false);
      }
    }
  }, [onLoaded, onError]);

  const refresh = useCallback(async () => {
    indexRequest.current?.abort();
    const controller = new AbortController();
    indexRequest.current = controller;
    setIndexLoading(true);
    setIndexError('');
    try {
      const response = await fetch('/api/trajectory-data', { signal: controller.signal });
      const contentType = response.headers.get('content-type') || '';
      // Static hosting has no directory API and may return the SPA fallback.
      if (response.status === 404 || !contentType.includes('application/json')) return;
      if (!response.ok) throw new Error('Server returned ' + response.status + '.');
      const manifest = await response.json();
      if (controller.signal.aborted || !manifest.enabled) return;
      const nextSource = {
        enabled: true,
        mode: manifest.mode === 'evaluation' ? 'evaluation' : 'files',
        label: manifest.label || 'Server data',
        files: Array.isArray(manifest.files) ? manifest.files : [],
      };
      sourceRef.current = nextSource;
      setSource(nextSource);
      setActive(true);
      const currentFiles = new Map(nextSource.files.map(file => [file.path, version(file)]));
      for (const [filePath, cached] of cache.current) {
        if (currentFiles.get(filePath) !== cached.version) cache.current.delete(filePath);
      }
      const selected = nextSource.files.find(file => file.path === selectedRef.current)
        || nextSource.files[0];
      if (selected) {
        await loadFile(selected.path);
      } else {
        fileRequest.current?.abort();
        fileRequest.current = null;
        selectedRef.current = '';
        setSelectedPath('');
        setFileLoading(false);
        setFileError('');
        onLoaded([], null, nextSource.mode);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setIndexError(error.message);
        onError('Failed to discover server trajectories: ' + error.message);
      }
    } finally {
      if (indexRequest.current === controller) {
        indexRequest.current = null;
        setIndexLoading(false);
      }
    }
  }, [loadFile, onLoaded, onError]);

  const detach = useCallback(() => {
    fileRequest.current?.abort();
    indexRequest.current?.abort();
    fileRequest.current = null;
    indexRequest.current = null;
    selectedRef.current = '';
    setSelectedPath('');
    setActive(false);
    setFileLoading(false);
    setIndexLoading(false);
    setFileError('');
    setIndexError('');
  }, []);

  useEffect(() => {
    refresh();
    return () => {
      fileRequest.current?.abort();
      indexRequest.current?.abort();
    };
  }, [refresh]);

  return {
    source, active, selectedPath, fileLoading, indexLoading, fileError, indexError,
    loadFile, refresh, detach,
  };
}
