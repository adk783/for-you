import assert from 'node:assert/strict';
import { before, test } from 'node:test';

import {
  AUTH_TAG_LENGTH_BYTES,
  DecryptionError,
  IV_LENGTH_BYTES,
  PBKDF2_ITERATIONS,
  SALT_LENGTH_BYTES,
  decodeBase64,
  decryptBytes,
  deriveKey,
  encodeBase64,
  encryptBytes,
  generateSalt,
} from '../../docs/js/core/crypto.js';

const PASSPHRASE = 'Rain on the old square';
const salt = generateSalt();
const plaintext = new TextEncoder().encode('a private sentence');
let key;

before(async () => {
  key = await deriveKey(PASSPHRASE, salt);
});

test('uses the parameters of the published format', () => {
  assert.equal(PBKDF2_ITERATIONS, 600_000);
  assert.equal(SALT_LENGTH_BYTES, 16);
  assert.equal(IV_LENGTH_BYTES, 12);
  assert.equal(salt.length, SALT_LENGTH_BYTES);
});

test('derives a non-extractable AES-256-GCM key', async () => {
  assert.equal(key.extractable, false);
  assert.equal(key.algorithm.name, 'AES-GCM');
  assert.equal(key.algorithm.length, 256);
  await assert.rejects(globalThis.crypto.subtle.exportKey('raw', key));
});

test('decrypts what it encrypted', async () => {
  const encrypted = await encryptBytes(key, plaintext);
  assert.equal(encrypted.length, IV_LENGTH_BYTES + plaintext.length + AUTH_TAG_LENGTH_BYTES);
  assert.deepEqual(await decryptBytes(key, encrypted), plaintext);
});

test('derives an equivalent key from a differently typed passphrase', async () => {
  const encrypted = await encryptBytes(key, plaintext);
  const retypedKey = await deriveKey('  RAIN on the old, squáre! ', salt);
  assert.deepEqual(await decryptBytes(retypedKey, encrypted), plaintext);
});

test('fails with an authentication error for a wrong passphrase', async () => {
  const encrypted = await encryptBytes(key, plaintext);
  const wrongKey = await deriveKey('Rain on the new square', salt);
  await assert.rejects(decryptBytes(wrongKey, encrypted), DecryptionError);
});

test('fails with an authentication error for another salt', async () => {
  const encrypted = await encryptBytes(key, plaintext);
  const otherKey = await deriveKey(PASSPHRASE, generateSalt());
  await assert.rejects(decryptBytes(otherKey, encrypted), DecryptionError);
});

test('detects tampering anywhere: IV, ciphertext or tag', async () => {
  const encrypted = await encryptBytes(key, plaintext);
  for (const index of [0, IV_LENGTH_BYTES, encrypted.length - 1]) {
    const tampered = encrypted.slice();
    tampered[index] ^= 1;
    await assert.rejects(decryptBytes(key, tampered), DecryptionError);
  }
});

test('reports truncated data as malformed rather than as a wrong passphrase', async () => {
  await assert.rejects(decryptBytes(key, new Uint8Array(IV_LENGTH_BYTES)), RangeError);
});

test('encrypts the same data differently every time', async () => {
  const [first, second] = await Promise.all([
    encryptBytes(key, plaintext),
    encryptBytes(key, plaintext),
  ]);
  assert.notDeepEqual(first.slice(0, IV_LENGTH_BYTES), second.slice(0, IV_LENGTH_BYTES));
  assert.notDeepEqual(first.slice(IV_LENGTH_BYTES), second.slice(IV_LENGTH_BYTES));
});

test('round-trips bytes through base64', () => {
  const bytes = Uint8Array.of(0, 1, 127, 128, 255);
  assert.deepEqual(decodeBase64(encodeBase64(bytes)), bytes);
});
