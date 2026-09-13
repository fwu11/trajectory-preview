import path from 'node:path';

const FLAGS = new Map([
  ['--data-path', 'dataPath'],
  ['--data-dir', 'dataPath'],
  ['--eval-dir', 'evalDir'],
]);

export function parseDataOptions(args, environment = {}) {
  const values = {};
  const viteArgs = [];
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    const separator = argument.indexOf('=');
    const flag = separator < 0 ? argument : argument.slice(0, separator);
    if (!FLAGS.has(flag)) {
      viteArgs.push(argument);
      continue;
    }
    const value = separator < 0 ? args[++index] : argument.slice(separator + 1);
    if (!value || value.startsWith('--')) {
      throw new Error(flag + ' requires a file or directory path.');
    }
    values[FLAGS.get(flag)] = value;
  }
  const dataPath = values.dataPath || environment.TRAJECTORY_DATA_PATH;
  const evalDir = values.evalDir || environment.TRAJECTORY_EVAL_DIR;
  if (dataPath && evalDir) {
    throw new Error('Evaluation and SFT data sources are mutually exclusive. Use either --eval-dir / TRAJECTORY_EVAL_DIR or --data-path / --data-dir / TRAJECTORY_DATA_PATH.');
  }
  return {
    viteArgs,
    dataPath: dataPath ? path.resolve(dataPath) : undefined,
    evalDir: evalDir ? path.resolve(evalDir) : undefined,
  };
}
