'use strict';

const crypto = require('crypto');

const ALGORITHM = 'aes-256-gcm';
const KDF = 'pbkdf2-sha512';
const ITERATIONS = 100000;
const KEY_LENGTH = 32;
const SALT_LENGTH = 32;
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;

/**
 * Derive an encryption key from a password and salt using PBKDF2.
 * @param {string} password
 * @param {Buffer} salt
 * @returns {Buffer}
 */
function deriveKey(password, salt) {
  return crypto.pbkdf2Sync(password, salt, ITERATIONS, KEY_LENGTH, 'sha512');
}

/**
 * Encrypt plaintext with a password.
 * Returns an object containing salt, iv, authTag, and ciphertext -- all base64-encoded.
 * @param {string} plaintext
 * @param {string} password
 * @returns {{ salt: string, iv: string, authTag: string, ciphertext: string }}
 */
function encrypt(plaintext, password) {
  const salt = crypto.randomBytes(SALT_LENGTH);
  const iv = crypto.randomBytes(IV_LENGTH);
  const key = deriveKey(password, salt);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

/**
 * Decrypt ciphertext with a password.
 * @param {{ salt: string, iv: string, authTag: string, ciphertext: string }} encrypted
 * @param {string} password
 * @returns {string} decrypted plaintext
 * @throws {Error} if password is wrong or data is tampered
 */
function decrypt(encrypted, password) {
  const salt = Buffer.from(encrypted.salt, 'base64');
  const iv = Buffer.from(encrypted.iv, 'base64');
  const authTag = Buffer.from(encrypted.authTag, 'base64');
  const ciphertext = Buffer.from(encrypted.ciphertext, 'base64');
  const key = deriveKey(password, salt);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: AUTH_TAG_LENGTH });
  decipher.setAuthTag(authTag);

  try {
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch (err) {
    throw new Error('Decryption failed: wrong password or corrupted data');
  }
}

module.exports = {
  encrypt,
  decrypt,
  deriveKey,
  ALGORITHM,
  KDF,
  ITERATIONS,
  KEY_LENGTH,
  SALT_LENGTH,
  IV_LENGTH,
};
