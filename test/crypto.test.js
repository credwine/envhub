'use strict';

const { encrypt, decrypt } = require('../lib/crypto');

describe('crypto', () => {
  it('encrypt then decrypt returns original', () => {
    const plaintext = 'hello world secret value';
    const password = 'test-password-123';
    const encrypted = encrypt(plaintext, password);
    const decrypted = decrypt(encrypted, password);
    assertEqual(decrypted, plaintext);
  });

  it('different passwords produce different ciphertext', () => {
    const plaintext = 'same-secret';
    const enc1 = encrypt(plaintext, 'password-one');
    const enc2 = encrypt(plaintext, 'password-two');
    assert(enc1.ciphertext !== enc2.ciphertext, 'Ciphertext should differ with different passwords');
  });

  it('wrong password fails to decrypt', () => {
    const encrypted = encrypt('my secret', 'correct-password');
    assertThrows(() => {
      decrypt(encrypted, 'wrong-password');
    }, 'Should throw with wrong password');
  });

  it('empty string encrypts and decrypts', () => {
    const password = 'test-pass';
    const encrypted = encrypt('', password);
    const decrypted = decrypt(encrypted, password);
    assertEqual(decrypted, '');
  });

  it('long values (10KB+) work', () => {
    const longText = 'A'.repeat(10240);
    const password = 'long-value-test';
    const encrypted = encrypt(longText, password);
    const decrypted = decrypt(encrypted, password);
    assertEqual(decrypted.length, 10240);
    assertEqual(decrypted, longText);
  });

  it('salt is unique per encryption', () => {
    const encrypted1 = encrypt('test', 'pass');
    const encrypted2 = encrypt('test', 'pass');
    assert(encrypted1.salt !== encrypted2.salt, 'Salt should be unique per encryption');
  });

  it('IV is unique per encryption', () => {
    const encrypted1 = encrypt('test', 'pass');
    const encrypted2 = encrypt('test', 'pass');
    assert(encrypted1.iv !== encrypted2.iv, 'IV should be unique per encryption');
  });

  it('tampered ciphertext fails authentication', () => {
    const encrypted = encrypt('my secret', 'password');
    // Tamper with the ciphertext
    const buf = Buffer.from(encrypted.ciphertext, 'base64');
    buf[0] = buf[0] ^ 0xFF;
    encrypted.ciphertext = buf.toString('base64');
    assertThrows(() => {
      decrypt(encrypted, 'password');
    }, 'Should throw with tampered ciphertext');
  });

  it('tampered auth tag fails authentication', () => {
    const encrypted = encrypt('my secret', 'password');
    // Tamper with the auth tag
    const buf = Buffer.from(encrypted.authTag, 'base64');
    buf[0] = buf[0] ^ 0xFF;
    encrypted.authTag = buf.toString('base64');
    assertThrows(() => {
      decrypt(encrypted, 'password');
    }, 'Should throw with tampered auth tag');
  });

  it('handles unicode content', () => {
    const plaintext = 'secret: cafe\u0301 \u2603 \u{1F600} \u00E9\u00E8\u00EA';
    const password = 'unicode-test';
    const encrypted = encrypt(plaintext, password);
    const decrypted = decrypt(encrypted, password);
    assertEqual(decrypted, plaintext);
  });
});
