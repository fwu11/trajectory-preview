import { createReadStream, realpathSync, statSync } from 'node:fs';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

export const TRAJECTORY_DATA_API = '/api/trajectory-data';

const SUPPORTED_EXTENSIONS = new Set(['.json', '.jsonl']);
const EVALUATION_FILENAMES = new Set(['trajectory.json', 'recovered_trajectory.json']);
const naturalOrder = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

function evaluationRunPath(absolutePath) {
  const parent = path.dirname(absolutePath);
  return path.basename(parent) === 'agent' ? path.dirname(parent) : parent;
}

function evaluationMetadata(rootPath, absolutePath) {
  const runPath = evaluationRunPath(absolutePath);
  return {
    displayName: path.basename(runPath),
    runPath: toClientPath(path.relative(rootPath, runPath)),
    variant: path.basename(absolutePath) === 'trajectory.json' ? 'original' : 'recovered',
  };
}

const isSupportedFile = (filePath) =>
  SUPPORTED_EXTENSIONS.has(path.extname(filePath).toLowerCase());

const isWithin = (rootPath, candidatePath) => {
  const relative = path.relative(rootPath, candidatePath);
  return (
    relative === '' ||
    (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
  );
};

const toClientPath = (relativePath) => relativePath.split(path.sep).join('/');

const toFileMetadata = (rootPath, absolutePath, fileStats) => ({
  path: toClientPath(path.relative(rootPath, absolutePath)),
  name: path.basename(absolutePath),
  size: fileStats.size,
  modifiedAt: fileStats.mtime.toISOString(),
  modifiedTime: fileStats.mtimeMs,
});

async function collectTrajectoryFiles(rootPath, files, mode) {
  const directories = [rootPath];
  // Bound filesystem concurrency, and never parse trajectory bodies during discovery.
  while (directories.length > 0) {
    await Promise.all(directories.splice(0, 8).map(async (currentPath) => {
      let entries;
      try {
        entries = await readdir(currentPath, { withFileTypes: true });
      } catch (error) {
        if (currentPath !== rootPath && ['ENOENT', 'EACCES', 'EPERM'].includes(error.code)) return;
        throw error;
      }
      for (const entry of entries) {
        const absolutePath = path.join(currentPath, entry.name);
        // Do not follow nested symlinks: the configured root is the read allowlist.
        if (entry.isSymbolicLink()) continue;
        if (entry.isDirectory()) {
          directories.push(absolutePath);
          continue;
        }
        const supported = mode === 'evaluation'
          ? EVALUATION_FILENAMES.has(entry.name) : isSupportedFile(entry.name);
        if (!entry.isFile() || !supported) continue;
        try {
          const fileStats = await stat(absolutePath);
          files.push({
            ...toFileMetadata(rootPath, absolutePath, fileStats),
            ...(mode === 'evaluation' ? evaluationMetadata(rootPath, absolutePath) : {}),
          });
        } catch (error) {
          if (!['ENOENT', 'EACCES', 'EPERM'].includes(error.code)) throw error;
        }
      }
    }));
  }
}

export function createTrajectoryDataSource(configuredPath, { mode = 'files' } = {}) {
  if (!configuredPath) {
    return {
      enabled: false,
      label: '',
      kind: null,
      mode,
      async listFiles() {
        return [];
      },
      async resolveFile() {
        return null;
      },
      async readReward() {
        return null;
      },
    };
  }

  const requestedPath = path.resolve(configuredPath);
  const dataPath = realpathSync(requestedPath);
  const dataStats = statSync(dataPath);
  if (mode === 'evaluation' && !dataStats.isDirectory()) {
    throw new Error('Evaluation data path must be a directory: ' + requestedPath);
  }

  if (!dataStats.isDirectory() && !dataStats.isFile()) {
    throw new Error(`Trajectory data path must be a file or directory: ${requestedPath}`);
  }

  if (dataStats.isFile() && !isSupportedFile(dataPath)) {
    throw new Error(`Trajectory data file must end in .json or .jsonl: ${requestedPath}`);
  }

  const singleFilePath = dataStats.isFile() ? dataPath : null;
  const rootPath = singleFilePath ? path.dirname(singleFilePath) : dataPath;

  return {
    enabled: true,
    label: path.basename(dataPath),
    kind: singleFilePath ? 'file' : 'directory',
    mode,

    async listFiles() {
      const files = [];

      if (singleFilePath) {
        const fileStats = await stat(singleFilePath);
        files.push(toFileMetadata(rootPath, singleFilePath, fileStats));
      } else {
        await collectTrajectoryFiles(rootPath, files, mode);
      }

      return files
        .sort((left, right) => {
          if (mode === 'evaluation') {
            return naturalOrder.compare(left.runPath, right.runPath)
              || Number(left.variant === 'recovered') - Number(right.variant === 'recovered')
              || naturalOrder.compare(left.path, right.path)
              || left.path.localeCompare(right.path);
          }
          if (right.modifiedTime !== left.modifiedTime) {
            return right.modifiedTime - left.modifiedTime;
          }
          return left.path.localeCompare(right.path);
        })
        .map(({ path: filePath, name, size, modifiedAt, displayName, runPath, variant }) => ({
          path: filePath,
          name,
          size,
          modifiedAt,
          ...(mode === 'evaluation' ? { displayName, runPath, variant } : {}),
        }));
    },

    async resolveFile(clientPath) {
      if (typeof clientPath !== 'string' || clientPath.length === 0) return null;

      const platformPath = clientPath.replace(/[\\/]+/g, path.sep);
      const candidatePath = path.resolve(rootPath, platformPath);
      if (!isWithin(rootPath, candidatePath)) return null;

      let resolvedPath;
      try {
        resolvedPath = await realpath(candidatePath);
      } catch {
        return null;
      }

      if (!isWithin(rootPath, resolvedPath)) return null;
      if (singleFilePath && resolvedPath !== singleFilePath) return null;
      if (!isSupportedFile(resolvedPath)) return null;
      if (mode === 'evaluation' && !EVALUATION_FILENAMES.has(path.basename(resolvedPath))) return null;

      let fileStats;
      try {
        fileStats = await stat(resolvedPath);
      } catch {
        return null;
      }

      if (!fileStats.isFile()) return null;
      return { absolutePath: resolvedPath, stats: fileStats };
    },

    async readReward(clientPath) {
      if (mode !== 'evaluation') return null;
      const trajectory = await this.resolveFile(clientPath);
      if (!trajectory) return null;

      // Read only this run's result, never a parent job's aggregate result.
      const resultPath = path.join(evaluationRunPath(trajectory.absolutePath), 'result.json');
      if (!isWithin(rootPath, resultPath)) return { reward: null };
      try {
        const resolvedPath = await realpath(resultPath);
        if (!isWithin(rootPath, resolvedPath)) return { reward: null };
        const result = JSON.parse(await readFile(resolvedPath, 'utf8'));
        const reward = result?.verifier_result?.rewards?.reward;
        return { reward: typeof reward === 'number' && Number.isFinite(reward) ? reward : null };
      } catch {
        // A run may still be running, or its result may be incomplete/unreadable.
        return { reward: null };
      }
    },
  };
}

const sendJson = (request, response, statusCode, payload) => {
  const body = JSON.stringify(payload);
  response.statusCode = statusCode;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Content-Length', Buffer.byteLength(body));
  response.end(request.method === 'HEAD' ? undefined : body);
};

export function createTrajectoryDataMiddleware(source, logger = console) {
  return (request, response, next) => {
    const requestUrl = new URL(request.url, 'http://localhost');
    if (!requestUrl.pathname.startsWith(TRAJECTORY_DATA_API)) {
      next();
      return;
    }

    const handleRequest = async () => {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        response.setHeader('Allow', 'GET, HEAD');
        sendJson(request, response, 405, { error: 'Method not allowed.' });
        return;
      }

      if (requestUrl.pathname === TRAJECTORY_DATA_API) {
        const files = source.enabled ? await source.listFiles() : [];
        sendJson(request, response, 200, {
          enabled: source.enabled,
          label: source.label,
          kind: source.kind,
          mode: source.mode,
          files,
        });
        return;
      }

      if (requestUrl.pathname === `${TRAJECTORY_DATA_API}/file`) {
        if (!source.enabled) {
          sendJson(request, response, 404, { error: 'No server data path is configured.' });
          return;
        }

        const requestedFile = requestUrl.searchParams.get('path');
        const file = await source.resolveFile(requestedFile);
        if (!file) {
          sendJson(request, response, 404, { error: 'Trajectory file not found.' });
          return;
        }

        response.statusCode = 200;
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.setHeader('Cache-Control', 'no-store');
        response.setHeader('X-Content-Type-Options', 'nosniff');
        response.setHeader('Content-Length', file.stats.size);

        if (request.method === 'HEAD') {
          response.end();
          return;
        }

        const stream = createReadStream(file.absolutePath);
        stream.on('error', (error) => {
          logger.error(`[trajectory-data] Failed to read ${requestedFile}: ${error.message}`);
          if (!response.headersSent) {
            sendJson(request, response, 500, { error: 'Unable to read trajectory file.' });
          } else {
            response.destroy(error);
          }
        });
        stream.pipe(response);
        return;
      }

      if (requestUrl.pathname === `${TRAJECTORY_DATA_API}/reward`) {
        const result = source.enabled
          ? await source.readReward(requestUrl.searchParams.get('path')) : null;
        if (!result) {
          sendJson(request, response, 404, { error: 'Evaluation trajectory not found.' });
          return;
        }
        sendJson(request, response, 200, result);
        return;
      }

      sendJson(request, response, 404, { error: 'Not found.' });
    };

    handleRequest().catch((error) => {
      logger.error(`[trajectory-data] ${error.stack || error.message}`);
      if (!response.headersSent) {
        sendJson(request, response, 500, { error: 'Unable to access trajectory data.' });
      } else {
        response.destroy(error);
      }
    });
  };
}

export function trajectoryDataPlugin({ dataPath, evalDir } = {}) {
  if (dataPath && evalDir) {
    throw new Error('Evaluation and SFT data sources are mutually exclusive.');
  }
  const configuredPath = evalDir || dataPath;
  const source = createTrajectoryDataSource(configuredPath, {
    mode: evalDir ? 'evaluation' : 'files',
  });
  let logger = console;

  return {
    name: 'trajectory-data-api',

    configResolved(config) {
      logger = config.logger;
      if (source.enabled) {
        logger.info(
          `[trajectory-data] Read-only ${source.kind} enabled: ${path.resolve(configuredPath)}`,
        );
      }
    },

    configureServer(server) {
      server.middlewares.use(createTrajectoryDataMiddleware(source, logger));
    },

    configurePreviewServer(server) {
      server.middlewares.use(createTrajectoryDataMiddleware(source, logger));
    },
  };
}
