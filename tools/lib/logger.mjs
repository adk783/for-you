/**
 * Structured logging for the command line tools: one JSON object per line on stderr.
 * Callers must never pass the passphrase, the key, personal texts or coordinates.
 */

function writeToStderr(line) {
  process.stderr.write(line);
}

/**
 * Creates a logger for one tool.
 * @param {string} moduleName Value of the `module` field.
 * @param {(line: string) => void} [writeLine] Output, replaceable for tests.
 * @returns {Record<'info'|'warning'|'error', (msg: string, ctx?: object) => void>}
 */
export function createLogger(moduleName, writeLine = writeToStderr) {
  const logAt = (level) => (msg, ctx = {}) => {
    const entry = { ts: new Date().toISOString(), level, module: moduleName, msg, ctx };
    writeLine(`${JSON.stringify(entry)}\n`);
  };
  return { info: logAt('INFO'), warning: logAt('WARNING'), error: logAt('ERROR') };
}
