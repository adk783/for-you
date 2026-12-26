/**
 * Generates the invented source folder used for local runs.
 * Usage: node tools/make-demo-content.mjs [--out demo]
 */
import { runCli } from './lib/cli.mjs';
import { writeDemoContent } from './lib/demo-content.mjs';

await runCli({
  name: 'make-demo-content',
  options: { out: { type: 'string', default: 'demo' } },
  run: ({ out }) => writeDemoContent({ outDir: out }),
});
