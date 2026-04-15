'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { inject } = require('../lib/injector');
const vaultLib = require('../lib/vault');

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'envhub-inject-'));
}

function cleanup(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    // ignore
  }
}

const PASSWORD = 'inject-test-pass';

describe('injector', () => {
  it('inject vars into child process', async () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vaultLib.init(dir, PASSWORD);
      vaultLib.add(vaultPath, PASSWORD, 'TEST_VAR', 'hello_from_vault', null);

      // Use node to echo the env var
      const code = await inject({
        vaultPath,
        password: PASSWORD,
        project: null,
        command: ['node', '-e', 'process.exit(process.env.TEST_VAR === "hello_from_vault" ? 0 : 1)'],
      });
      assertEqual(code, 0);
    } finally {
      cleanup(dir);
    }
  });

  it('child process receives correct values', async () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vaultLib.init(dir, PASSWORD);
      vaultLib.add(vaultPath, PASSWORD, 'MY_SECRET', 'abc123xyz', null);

      // Write a temp script that checks the value
      const scriptPath = path.join(dir, 'check.js');
      fs.writeFileSync(scriptPath, `
        if (process.env.MY_SECRET !== 'abc123xyz') {
          process.exit(1);
        }
        process.exit(0);
      `);

      const code = await inject({
        vaultPath,
        password: PASSWORD,
        project: null,
        command: ['node', scriptPath],
      });
      assertEqual(code, 0);
    } finally {
      cleanup(dir);
    }
  });

  it('project-scoped vars override global', async () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vaultLib.init(dir, PASSWORD);
      vaultLib.add(vaultPath, PASSWORD, 'DB_HOST', 'global-host', null);
      vaultLib.add(vaultPath, PASSWORD, 'DB_HOST', 'project-host', 'myapp');

      const code = await inject({
        vaultPath,
        password: PASSWORD,
        project: 'myapp',
        command: ['node', '-e', 'process.exit(process.env.DB_HOST === "project-host" ? 0 : 1)'],
      });
      assertEqual(code, 0);
    } finally {
      cleanup(dir);
    }
  });

  it('existing env vars are preserved', async () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vaultLib.init(dir, PASSWORD);
      vaultLib.add(vaultPath, PASSWORD, 'VAULT_VAR', 'from-vault', null);

      // PATH should still be available
      const code = await inject({
        vaultPath,
        password: PASSWORD,
        project: null,
        command: ['node', '-e', 'process.exit(process.env.PATH ? 0 : 1)'],
      });
      assertEqual(code, 0);
    } finally {
      cleanup(dir);
    }
  });

  it('command exit code is forwarded', async () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vaultLib.init(dir, PASSWORD);

      const code = await inject({
        vaultPath,
        password: PASSWORD,
        project: null,
        command: ['node', '-e', 'process.exit(42)'],
      });
      assertEqual(code, 42);
    } finally {
      cleanup(dir);
    }
  });

  it('rejects when no command given', async () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vaultLib.init(dir, PASSWORD);

      await assertRejects(async () => {
        await inject({
          vaultPath,
          password: PASSWORD,
          project: null,
          command: [],
        });
      }, 'Should reject with empty command');
    } finally {
      cleanup(dir);
    }
  });

  it('multiple vars injected simultaneously', async () => {
    const dir = makeTempDir();
    try {
      const vaultPath = vaultLib.init(dir, PASSWORD);
      vaultLib.add(vaultPath, PASSWORD, 'VAR_A', 'alpha', null);
      vaultLib.add(vaultPath, PASSWORD, 'VAR_B', 'bravo', null);
      vaultLib.add(vaultPath, PASSWORD, 'VAR_C', 'charlie', null);

      const scriptPath = path.join(dir, 'multi.js');
      fs.writeFileSync(scriptPath, `
        const ok = process.env.VAR_A === 'alpha'
          && process.env.VAR_B === 'bravo'
          && process.env.VAR_C === 'charlie';
        process.exit(ok ? 0 : 1);
      `);

      const code = await inject({
        vaultPath,
        password: PASSWORD,
        project: null,
        command: ['node', scriptPath],
      });
      assertEqual(code, 0);
    } finally {
      cleanup(dir);
    }
  });
});
