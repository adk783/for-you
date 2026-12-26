/**
 * Drafts content.json from the GPS position and date of the photos.
 * Usage: node tools/propose-places.mjs --photos private/photos --out private/content.json [--force]
 */
import { runCli } from './lib/cli.mjs';
import { proposePlaces } from './lib/place-proposal.mjs';

await runCli({
  name: 'propose-places',
  options: {
    photos: { type: 'string' },
    out: { type: 'string' },
    force: { type: 'boolean', default: false },
  },
  run: async ({ photos, out, force }, logger) => {
    const { photoCount, placeCount } = await proposePlaces({
      photosDir: photos,
      outFile: out,
      canOverwrite: force,
      logger,
    });
    return { photoCount, placeCount };
  },
});
