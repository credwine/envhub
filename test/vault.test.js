'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const vault = require('../lib/vault');
const { stringify } = require('../lib/parser');

// Helper: create a temp directory for each test
function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'envhub-test-'));
}

function cleanup(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    // ignore
  }
}

const PASSWORD = 'test-master-password-42';

describe('vault', () => {
  it('init creates vault file', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      assert(fs.existsSync(vaultPath), 'Vault file should exist');
      const raw = JSON.parse(fs.readFileSync(vaultPath, 'utf8'));
      assertEqual(raw.version, 1);
      assertEqual(raw.algorithm, 'aes-256-gcm');
      assertEqual(raw.kdf, 'pbkdf2-sha512');
      assertEqual(raw.iterations, 100000);
    } finally {
      cleanup(dir);
    }
  });

  it('init throws if vault already exists', () => {
    const dir = makeTempDir();
    try {
      vault.init(dir, PASSWORD);
      assertThrows(() => vault.init(dir, PASSWORD), 'Should throw when vault exists');
    } finally {
      cleanup(dir);
    }
  });

  it('add key to global scope', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      vault.add(vaultPath, PASSWORD, 'API_KEY', 'secret123', null);
      const data = vault.readVault(vaultPath, PASSWORD);
      assertEqual(data.global.API_KEY, 'secret123');
    } finally {
      cleanup(dir);
    }
  });

  it('add key to project scope', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      vault.add(vaultPath, PASSWORD, 'DB_URL', 'postgres://prod', 'myapp');
      const data = vault.readVault(vaultPath, PASSWORD);
      assertEqual(data.projects.myapp.DB_URL, 'postgres://prod');
    } finally {
      cleanup(dir);
    }
  });

  it('get key from global', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      vault.add(vaultPath, PASSWORD, 'SECRET', 'value42', null);
      const result = vault.get(vaultPath, PASSWORD, 'SECRET', null);
      assertEqual(result, 'value42');
    } finally {
      cleanup(dir);
    }
  });

  it('get key from project falls back to global', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      vault.add(vaultPath, PASSWORD, 'SHARED', 'global-val', null);
      const result = vault.get(vaultPath, PASSWORD, 'SHARED', 'myapp');
      assertEqual(result, 'global-val');
    } finally {
      cleanup(dir);
    }
  });

  it('get project-scoped key overrides global', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      vault.add(vaultPath, PASSWORD, 'DB', 'global-db', null);
      vault.add(vaultPath, PASSWORD, 'DB', 'project-db', 'myapp');
      const result = vault.get(vaultPath, PASSWORD, 'DB', 'myapp');
      assertEqual(result, 'project-db');
    } finally {
      cleanup(dir);
    }
  });

  it('list keys returns correct count', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      vault.add(vaultPath, PASSWORD, 'K1', 'v1', null);
      vault.add(vaultPath, PASSWORD, 'K2', 'v2', null);
      vault.add(vaultPath, PASSWORD, 'K3', 'v3', 'proj');
      const all = vault.list(vaultPath, PASSWORD, null);
      assertEqual(all.length, 3);
      const projOnly = vault.list(vaultPath, PASSWORD, 'proj');
      assertEqual(projOnly.length, 1);
    } finally {
      cleanup(dir);
    }
  });

  it('remove key', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      vault.add(vaultPath, PASSWORD, 'TEMP', 'delete-me', null);
      const removed = vault.remove(vaultPath, PASSWORD, 'TEMP', null);
      assert(removed, 'remove should return true');
      const result = vault.get(vaultPath, PASSWORD, 'TEMP', null);
      assertEqual(result, undefined);
    } finally {
      cleanup(dir);
    }
  });

  it('remove nonexistent key returns false', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      const removed = vault.remove(vaultPath, PASSWORD, 'NOPE', null);
      assert(!removed, 'remove should return false for nonexistent key');
    } finally {
      cleanup(dir);
    }
  });

  it('import from .env file', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      const envPath = path.join(dir, '.env');
      fs.writeFileSync(envPath, 'KEY1=val1\nKEY2=val2\nKEY3=val3\n');
      const count = vault.importEnvFile(vaultPath, PASSWORD, envPath, null);
      assertEqual(count, 3);
      assertEqual(vault.get(vaultPath, PASSWORD, 'KEY1', null), 'val1');
      assertEqual(vault.get(vaultPath, PASSWORD, 'KEY2', null), 'val2');
    } finally {
      cleanup(dir);
    }
  });

  it('import from .env file with project scope', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      const envPath = path.join(dir, '.env');
      fs.writeFileSync(envPath, 'DB=prod-db\nAPI=prod-api\n');
      vault.importEnvFile(vaultPath, PASSWORD, envPath, 'production');
      assertEqual(vault.get(vaultPath, PASSWORD, 'DB', 'production'), 'prod-db');
    } finally {
      cleanup(dir);
    }
  });

  it('export to .env format', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      vault.add(vaultPath, PASSWORD, 'HOST', 'localhost', null);
      vault.add(vaultPath, PASSWORD, 'PORT', '3000', null);
      const output = vault.exportVault(vaultPath, PASSWORD, null, 'env');
      assert(output.includes('HOST=localhost'), 'Should contain HOST');
      assert(output.includes('PORT=3000'), 'Should contain PORT');
    } finally {
      cleanup(dir);
    }
  });

  it('export to JSON format', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      vault.add(vaultPath, PASSWORD, 'KEY', 'value', null);
      const output = vault.exportVault(vaultPath, PASSWORD, null, 'json');
      const parsed = JSON.parse(output);
      assertEqual(parsed.KEY, 'value');
    } finally {
      cleanup(dir);
    }
  });

  it('export to YAML format', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      vault.add(vaultPath, PASSWORD, 'SERVER', 'myhost', null);
      const output = vault.exportVault(vaultPath, PASSWORD, null, 'yaml');
      assert(output.includes('SERVER: myhost'), 'Should contain YAML key-value');
    } finally {
      cleanup(dir);
    }
  });

  it('diff shows differences between projects', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      vault.add(vaultPath, PASSWORD, 'SHARED', 'same', null);
      vault.add(vaultPath, PASSWORD, 'DB', 'dev-db', 'dev');
      vault.add(vaultPath, PASSWORD, 'DB', 'prod-db', 'prod');
      vault.add(vaultPath, PASSWORD, 'DEBUG', 'true', 'dev');
      const result = vault.diff(vaultPath, PASSWORD, 'dev', 'prod');
      assert(result.different.includes('DB'), 'DB should differ');
      assert(result.onlyIn1.includes('DEBUG'), 'DEBUG should be only in dev');
      assert(result.same.includes('SHARED'), 'SHARED should be same');
    } finally {
      cleanup(dir);
    }
  });

  it('audit detects weak values', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      vault.add(vaultPath, PASSWORD, 'PASSWORD', 'changeme', null);
      vault.add(vaultPath, PASSWORD, 'TOKEN', 'TODO', null);
      const result = vault.audit(vaultPath, PASSWORD);
      assert(result.critical.length >= 2, 'Should have at least 2 critical issues');
    } finally {
      cleanup(dir);
    }
  });

  it('findVault searches up directory tree', () => {
    const dir = makeTempDir();
    const subDir = path.join(dir, 'a', 'b', 'c');
    try {
      fs.mkdirSync(subDir, { recursive: true });
      vault.init(dir, PASSWORD);
      const found = vault.findVault(subDir);
      assertEqual(found, path.join(dir, '.envhub'));
    } finally {
      cleanup(dir);
    }
  });

  it('metadata tracks entry count', () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vault.init(dir, PASSWORD);
      vault.add(vaultPath, PASSWORD, 'A', '1', null);
      vault.add(vaultPath, PASSWORD, 'B', '2', null);
      vault.add(vaultPath, PASSWORD, 'C', '3', 'proj');
      const data = vault.readVault(vaultPath, PASSWORD);
      assertEqual(data.metadata.entries, 3);
    } finally {
      cleanup(dir);
    }
  });
});
