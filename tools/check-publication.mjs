/**
 * Fails when the encrypted site data opens with the public demo passphrase. Run before each push.
 * Usage: node tools/check-publication.mjs [--data docs/data]
 */
import { runCli } from './lib/cli.mjs';
import { assertPublishable } from './lib/publication-check.mjs';

await runCli({
  name: 'check-publication',
  options: { data: { type: 'string', default: 'docs/data' } },
  run: ({ data }) => assertPublishable({ dataDir: data }),
});
