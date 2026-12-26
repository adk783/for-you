/**
 * Last gate before publication: is the encrypted data really closed to the public?
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { MANIFEST_FILE_NAME, validateManifest } from '../../docs/js/core/content-schema.js';
import { DecryptionError, decryptBytes, deriveKey } from '../../docs/js/core/crypto.js';
import { DEMO_PASSPHRASE } from './demo-content.mjs';
import { readJsonFile } from './text-file.mjs';

async function canOpen(passphrase, salt, encryptedBytes) {
  try {
    await decryptBytes(await deriveKey(passphrase, salt), encryptedBytes);
    return true;
  } catch (error) {
    if (error instanceof DecryptionError) {
      return false;
    }
    throw error;
  }
}

/**
 * Refuses a build that opens with the demo passphrase, which everyone can read in this repository.
 * @param {{ dataDir: string }} options Folder with the manifest and the bundle.
 * @returns {Promise<void>}
 * @throws {Error} When the data opens with the demo passphrase, or is missing or unreadable.
 */
export async function assertPublishable({ dataDir }) {
  const manifest = await readJsonFile(join(dataDir, MANIFEST_FILE_NAME));
  const { salt, bundleFile } = validateManifest(manifest);
  const encryptedBytes = await readFile(join(dataDir, bundleFile));
  if (await canOpen(DEMO_PASSPHRASE, salt, encryptedBytes)) {
    throw new Error(
      `${join(dataDir, bundleFile)} opens with the public demo passphrase: do not publish it. ` +
        'Run "npm run build:content" with the real passphrase first.',
    );
  }
}
