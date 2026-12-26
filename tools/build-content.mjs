/**
 * Builds the encrypted site data.
 * Usage: node tools/build-content.mjs --source private --out docs/data [--allow-demo-passphrase]
 *
 * --allow-demo-passphrase builds content other than the demo with the public demo passphrase.
 * For local tests only: `npm run check:publication` refuses the result.
 */
import { runCli } from './lib/cli.mjs';
import { buildContent } from './lib/content-build.mjs';

await runCli({
  name: 'build-content',
  options: {
    source: { type: 'string' },
    out: { type: 'string' },
    'allow-demo-passphrase': { type: 'boolean', default: false },
  },
  run: ({ source, out, 'allow-demo-passphrase': isDemoPassphraseAllowed }, logger) =>
    buildContent({ sourceDir: source, outDir: out, isDemoPassphraseAllowed, logger }),
});
