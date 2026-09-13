#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { parseDataOptions } from '../server/dataOptions.js';

const { viteArgs, dataPath, evalDir } = parseDataOptions(process.argv.slice(2), process.env);
const childEnvironment = { ...process.env };
if (dataPath) childEnvironment.TRAJECTORY_DATA_PATH = dataPath;
if (evalDir) childEnvironment.TRAJECTORY_EVAL_DIR = evalDir;

if (viteArgs.includes('--help')) {
  console.log('Data options: --data-path <file-or-directory> (alias: --data-dir), or --eval-dir <directory>');
}

const viteExecutable = fileURLToPath(
  new URL('../node_modules/vite/bin/vite.js', import.meta.url),
);

const child = spawn(process.execPath, [viteExecutable, ...viteArgs], {
  env: childEnvironment,
  stdio: 'inherit',
});

child.on('error', (error) => {
  console.error(`Failed to start Vite: ${error.message}`);
  process.exitCode = 1;
});

child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
