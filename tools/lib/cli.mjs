/**
 * Shared behaviour of the command line tools: arguments, start and end logs, exit code.
 */
import { parseArgs } from 'node:util';

import { createLogger } from './logger.mjs';

const FAILURE_EXIT_CODE = 1;

function readOptions(options) {
  const { values } = parseArgs({ options });
  for (const [name, { type, default: defaultValue }] of Object.entries(options)) {
    const isRequired = type === 'string' && defaultValue === undefined;
    if (isRequired && values[name] === undefined) {
      throw new Error(`Missing argument --${name}`);
    }
  }
  return values;
}

/**
 * Runs a tool: parses arguments, logs start and end, and turns any failure
 * into one ERROR line and a non-zero exit code.
 *
 * @param {Object} tool
 * @param {string} tool.name Name used in the logs.
 * @param {import('node:util').ParseArgsOptionsConfig} tool.options
 *   Text options without a default value are required.
 * @param {(values: object, logger: object) => Promise<object>} tool.run
 *   Does the work and resolves with a summary that is safe to log.
 * @returns {Promise<void>}
 */
export async function runCli({ name, options, run }) {
  const logger = createLogger(name);
  try {
    const values = readOptions(options);
    logger.info('start');
    logger.info('done', await run(values, logger));
  } catch (error) {
    logger.error(error.message, { error: error.name });
    process.exitCode = FAILURE_EXIT_CODE;
  }
}
