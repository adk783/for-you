/**
 * Key derivation and authenticated encryption (SPEC.md section 4.4).
 * Built on Web Crypto only, so the same code runs in Node and in browsers.
 *
 * Encrypted layout: 12 random IV bytes, then the AES-GCM ciphertext and its 16-byte tag.
 */
import { normalizePassphrase } from './passphrase.js';

export const PBKDF2_ITERATIONS = 600_000;
export const PBKDF2_HASH = 'SHA-256';
export const SALT_LENGTH_BYTES = 16;
export const IV_LENGTH_BYTES = 12;
export const AUTH_TAG_LENGTH_BYTES = 16;

const KDF_ALGORITHM = 'PBKDF2';
const CIPHER_ALGORITHM = 'AES-GCM';
const KEY_LENGTH_BITS = 256;
const AUTHENTICATION_FAILURE_NAME = 'OperationError';

/** Thrown when data does not authenticate: wrong key or modified bytes. */
export class DecryptionError extends Error {
  name = 'DecryptionError';
}

function randomBytes(length) {
  return globalThis.crypto.getRandomValues(new Uint8Array(length));
}

/**
 * Creates a random salt for one build of the site.
 * @returns {Uint8Array} Salt to publish in the manifest.
 */
export function generateSalt() {
  return randomBytes(SALT_LENGTH_BYTES);
}

/**
 * Derives the site key from a passphrase, which is normalized here so no caller can forget to.
 * @param {string} passphrase Passphrase as typed.
 * @param {Uint8Array} salt Salt of the build.
 * @returns {Promise<CryptoKey>} Non-extractable AES-256-GCM key.
 */
export async function deriveKey(passphrase, salt) {
  const { subtle } = globalThis.crypto;
  const passphraseBytes = new TextEncoder().encode(normalizePassphrase(passphrase));
  const baseKey = await subtle.importKey('raw', passphraseBytes, KDF_ALGORITHM, false, ['deriveKey']);
  return subtle.deriveKey(
    { name: KDF_ALGORITHM, hash: PBKDF2_HASH, salt, iterations: PBKDF2_ITERATIONS },
    baseKey,
    { name: CIPHER_ALGORITHM, length: KEY_LENGTH_BITS },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Encrypts bytes under a fresh random IV.
 * @param {CryptoKey} key Key from deriveKey.
 * @param {Uint8Array} plainBytes Data to protect.
 * @returns {Promise<Uint8Array>} IV followed by ciphertext and tag.
 */
export async function encryptBytes(key, plainBytes) {
  const iv = randomBytes(IV_LENGTH_BYTES);
  const cipherBytes = await globalThis.crypto.subtle.encrypt(
    { name: CIPHER_ALGORITHM, iv },
    key,
    plainBytes,
  );
  const encryptedBytes = new Uint8Array(IV_LENGTH_BYTES + cipherBytes.byteLength);
  encryptedBytes.set(iv);
  encryptedBytes.set(new Uint8Array(cipherBytes), IV_LENGTH_BYTES);
  return encryptedBytes;
}

/**
 * Decrypts and authenticates bytes produced by encryptBytes.
 * @param {CryptoKey} key Key from deriveKey.
 * @param {Uint8Array} encryptedBytes IV followed by ciphertext and tag.
 * @returns {Promise<Uint8Array>} The original data.
 * @throws {RangeError} When the data is too short to be an encrypted file.
 * @throws {DecryptionError} When authentication fails: wrong key or modified data.
 */
export async function decryptBytes(key, encryptedBytes) {
  if (encryptedBytes.length < IV_LENGTH_BYTES + AUTH_TAG_LENGTH_BYTES) {
    throw new RangeError('Encrypted data is truncated');
  }
  const iv = encryptedBytes.subarray(0, IV_LENGTH_BYTES);
  const cipherBytes = encryptedBytes.subarray(IV_LENGTH_BYTES);
  try {
    const plainBytes = await globalThis.crypto.subtle.decrypt(
      { name: CIPHER_ALGORITHM, iv },
      key,
      cipherBytes,
    );
    return new Uint8Array(plainBytes);
  } catch (error) {
    if (error.name === AUTHENTICATION_FAILURE_NAME) {
      throw new DecryptionError('Data does not authenticate with this key', { cause: error });
    }
    throw error;
  }
}

/**
 * Encodes a short byte array as base64.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function encodeBase64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}

/**
 * Decodes base64 text.
 * @param {string} text
 * @returns {Uint8Array}
 * @throws {DOMException} InvalidCharacterError when the text is not base64.
 */
export function decodeBase64(text) {
  return Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
}
