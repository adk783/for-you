/**
 * Renders one montage (pictures and clips over music) from its edit file, next to that file.
 * Usage: node tools/build-montage.mjs --edit private/montages/first-trip.json [--source private] [--preview]
 */
import { resolve } from 'node:path';

import { runCli } from './lib/cli.mjs';
import { RENDER_PROFILE, renderMontage } from './lib/montage-render.mjs';

await runCli({
  name: 'build-montage',
  options: {
    edit: { type: 'string' },
    source: { type: 'string', default: 'private' },
    preview: { type: 'boolean', default: false },
  },
  run: ({ edit, source, preview }, logger) => renderMontage({
    editPath: resolve(edit),
    sourceDir: resolve(source),
    profile: preview ? RENDER_PROFILE.PREVIEW : RENDER_PROFILE.FINAL,
    logger,
  }),
});
