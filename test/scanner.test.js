'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { findEnvFiles, findDuplicateKeys, findLeakedSecrets, scan, isEnvFile } = require('../lib/scanner');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'envhub-scan-'));
}

function cleanup(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    // ignore
  }
}

describe('scanner', () => {
  it('find .env files in directory tree', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, '.env'), 'KEY=val\n');
      const sub = path.join(dir, 'subdir');
      fs.mkdirSync(sub);
      fs.writeFileSync(path.join(sub, '.env.production'), 'PROD=true\n');
      const files = findEnvFiles(dir);
      assertEqual(files.length, 2);
    } finally {
      cleanup(dir);
    }
  });

  it('skip node_modules', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, '.env'), 'KEY=val\n');
      const nm = path.join(dir, 'node_modules', 'pkg');
      fs.mkdirSync(nm, { recursive: true });
      fs.writeFileSync(path.join(nm, '.env'), 'SHOULD_SKIP=true\n');
      const files = findEnvFiles(dir);
      assertEqual(files.length, 1);
      assert(!files[0].includes('node_modules'), 'Should not include node_modules');
    } finally {
      cleanup(dir);
    }
  });

  it('detect duplicate keys across files', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, '.env'), 'API_KEY=abc\nDB=localhost\n');
      const sub = path.join(dir, 'sub');
      fs.mkdirSync(sub);
      fs.writeFileSync(path.join(sub, '.env'), 'API_KEY=def\nCACHE=redis\n');
      const files = findEnvFiles(dir);
      const dups = findDuplicateKeys(files);
      assert(dups.length >= 1, 'Should find at least 1 duplicate key');
      const apiKeyDup = dups.find(d => d.key === 'API_KEY');
      assert(apiKeyDup, 'API_KEY should be a duplicate');
      assertEqual(apiKeyDup.files.length, 2);
    } finally {
      cleanup(dir);
    }
  });

  it('detect high-entropy strings (potential leaked secrets)', () => {
    const dir = makeTempDir();
    try {
      // Create a JS file with a high-entropy string that looks like a secret
      const code = `const config = {\n  api_key: "aB3dE7fG9hJ2kL5mN8pQ1rS4tU6vW0xY"\n};\n`;
      fs.writeFileSync(path.join(dir, 'config.js'), code);
      const leaks = findLeakedSecrets(dir);
      assert(leaks.length >= 1, 'Should detect at least 1 potential leak');
      assert(leaks[0].file.includes('config.js'), 'Should reference config.js');
    } finally {
      cleanup(dir);
    }
  });

  it('report correct file counts', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, '.env'), 'A=1\n');
      fs.writeFileSync(path.join(dir, '.env.local'), 'B=2\n');
      fs.writeFileSync(path.join(dir, '.env.production'), 'C=3\n');
      const result = scan(dir);
      assertEqual(result.envFiles.length, 3);
    } finally {
      cleanup(dir);
    }
  });

  it('isEnvFile correctly identifies .env patterns', () => {
    assert(isEnvFile('.env'), '.env should match');
    assert(isEnvFile('.env.local'), '.env.local should match');
    assert(isEnvFile('.env.production'), '.env.production should match');
    assert(!isEnvFile('env'), 'env should not match');
    assert(!isEnvFile('config.js'), 'config.js should not match');
    assert(!isEnvFile('.envrc'), '.envrc should not match');
  });

  it('full scan returns all sections', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, '.env'), 'KEY=val\n');
      const result = scan(dir);
      assert('envFiles' in result, 'Should have envFiles');
      assert('duplicates' in result, 'Should have duplicates');
      assert('leaks' in result, 'Should have leaks');
      assert(Array.isArray(result.envFiles), 'envFiles should be an array');
    } finally {
      cleanup(dir);
    }
  });
});
