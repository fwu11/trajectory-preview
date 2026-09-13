// @vitest-environment node
import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { parseDataOptions } from './dataOptions.js';

describe('data source CLI options', () => {
  it('passes preview and Vite flags through and resolves evaluation directories', () => {
    expect(parseDataOptions(['preview', '--eval-dir', './some path', '--host', '127.0.0.1'])).toEqual({
      viteArgs: ['preview', '--host', '127.0.0.1'], dataPath: undefined,
      evalDir: path.resolve('some path'),
    });
    expect(parseDataOptions(['--eval-dir=./jobs']).evalDir).toBe(path.resolve('jobs'));
  });

  it('supports SFT aliases and environment configuration', () => {
    expect(parseDataOptions(['--data-dir=./sft']).dataPath).toBe(path.resolve('sft'));
    expect(parseDataOptions([], { TRAJECTORY_EVAL_DIR: './jobs' }).evalDir).toBe(path.resolve('jobs'));
    expect(parseDataOptions(['--eval-dir=./new'], { TRAJECTORY_EVAL_DIR: './old' }).evalDir).toBe(path.resolve('new'));
  });

  it.each([
    [['--eval-dir=jobs', '--data-path=sft'], {}],
    [['--eval-dir=jobs'], { TRAJECTORY_DATA_PATH: 'sft' }],
    [['--data-dir=sft'], { TRAJECTORY_EVAL_DIR: 'jobs' }],
    [[], { TRAJECTORY_EVAL_DIR: 'jobs', TRAJECTORY_DATA_PATH: 'sft' }],
  ])('rejects conflicting source configurations', (args, environment) => {
    expect(() => parseDataOptions(args, environment)).toThrow(/mutually exclusive/);
  });

  it.each([['--eval-dir'], ['--eval-dir='], ['--data-path', '--host']])('rejects missing arguments: %s', (...args) => {
    expect(() => parseDataOptions(args)).toThrow(/requires/);
  });
});
