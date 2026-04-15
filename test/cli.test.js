'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync, execSync } = require('child_process');

const CLI = path.join(__dirname, '..', 'bin', 'envhub.js');
const NODE = process.execPath;

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'envhub-cli-'));
}

function cleanup(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (e) {
    // ignore
  }
}

function run(args, options) {
  options = options || {};
  const env = { ...process.env, ENVHUB_PASSWORD: 'cli-test-pass', ...options.env };
  try {
    const result = execFileSync(NODE, [CLI, ...args], {
      cwd: options.cwd || process.cwd(),
      env,
      encoding: 'utf8',
      timeout: 15000,
    });
    return { stdout: result, exitCode: 0 };
  } catch (err) {
    return { stdout: err.stdout || '', stderr: err.stderr || '', exitCode: err.status || 1 };
  }
}

describe('cli', () => {
  it('envhub --help shows usage', () => {
    const result = run(['--help']);
    assertEqual(result.exitCode, 0);
    assert(result.stdout.includes('envhub'), 'Should mention envhub');
    assert(result.stdout.includes('COMMANDS'), 'Should list commands');
    assert(result.stdout.includes('init'), 'Should mention init command');
  });

  it('envhub --version shows version', () => {
    const result = run(['--version']);
    assertEqual(result.exitCode, 0);
    assert(result.stdout.trim() === '1.0.0', 'Should show version 1.0.0');
  });

  it('envhub init creates vault', () => {
    const dir = makeTempDir();
    try {
      const result = run(['init'], { cwd: dir });
      assertEqual(result.exitCode, 0);
      assert(fs.existsSync(path.join(dir, '.envhub')), 'Vault file should exist');
    } finally {
      cleanup(dir);
    }
  });

  it('envhub add then envhub get round-trip', () => {
    const dir = makeTempDir();
    try {
      run(['init'], { cwd: dir });
      run(['add', 'MY_KEY=my_value'], { cwd: dir });
      const result = run(['get', 'MY_KEY'], { cwd: dir });
      assertEqual(result.exitCode, 0);
      assert(result.stdout.includes('my_value'), 'Should return the stored value');
    } finally {
      cleanup(dir);
    }
  });

  it('envhub list shows keys', () => {
    const dir = makeTempDir();
    try {
      run(['init'], { cwd: dir });
      run(['add', 'KEY_A=val_a'], { cwd: dir });
      run(['add', 'KEY_B=val_b'], { cwd: dir });
      const result = run(['list'], { cwd: dir });
      assertEqual(result.exitCode, 0);
      assert(result.stdout.includes('KEY_A'), 'Should list KEY_A');
      assert(result.stdout.includes('KEY_B'), 'Should list KEY_B');
    } finally {
      cleanup(dir);
    }
  });

  it('envhub remove deletes key', () => {
    const dir = makeTempDir();
    try {
      run(['init'], { cwd: dir });
      run(['add', 'TEMP_KEY=temp_val'], { cwd: dir });
      const removeResult = run(['remove', 'TEMP_KEY'], { cwd: dir });
      assertEqual(removeResult.exitCode, 0);
      const getResult = run(['get', 'TEMP_KEY'], { cwd: dir });
      assert(getResult.exitCode !== 0, 'get should fail after remove');
    } finally {
      cleanup(dir);
    }
  });

  it('envhub inject runs command with vars', () => {
    const dir = makeTempDir();
    try {
      run(['init'], { cwd: dir });
      run(['add', 'INJECTED=works'], { cwd: dir });
      const result = run(
        ['inject', '--', 'node', '-e', 'console.log(process.env.INJECTED)'],
        { cwd: dir }
      );
      assertEqual(result.exitCode, 0);
      assert(result.stdout.includes('works'), 'Should output the injected value');
    } finally {
      cleanup(dir);
    }
  });

  it('envhub scan finds .env files', () => {
    const dir = makeTempDir();
    try {
      fs.writeFileSync(path.join(dir, '.env'), 'SCAN_KEY=scan_val\n');
      const sub = path.join(dir, 'subproject');
      fs.mkdirSync(sub);
      fs.writeFileSync(path.join(sub, '.env.local'), 'LOCAL_KEY=local_val\n');
      const result = run(['scan', dir], { cwd: dir });
      assertEqual(result.exitCode, 0);
      assert(result.stdout.includes('.env'), 'Should mention .env files');
      assert(result.stdout.includes('2'), 'Should find 2 files');
    } finally {
      cleanup(dir);
    }
  });

  it('envhub export outputs correct format', () => {
    const dir = makeTempDir();
    try {
      run(['init'], { cwd: dir });
      run(['add', 'EXPORT_KEY=export_val'], { cwd: dir });

      // Test env format
      const envResult = run(['export'], { cwd: dir });
      assertEqual(envResult.exitCode, 0);
      assert(envResult.stdout.includes('EXPORT_KEY=export_val'), 'Should output .env format');

      // Test JSON format
      const jsonResult = run(['export', '--format', 'json'], { cwd: dir });
      assertEqual(jsonResult.exitCode, 0);
      const parsed = JSON.parse(jsonResult.stdout);
      assertEqual(parsed.EXPORT_KEY, 'export_val');
    } finally {
      cleanup(dir);
    }
  });

  it('envhub add --from imports .env file', () => {
    const dir = makeTempDir();
    try {
      run(['init'], { cwd: dir });
      const envFile = path.join(dir, 'import.env');
      fs.writeFileSync(envFile, 'IMP_A=1\nIMP_B=2\nIMP_C=3\n');
      const result = run(['add', '--from', envFile], { cwd: dir });
      assertEqual(result.exitCode, 0);
      assert(result.stdout.includes('3'), 'Should import 3 keys');

      const getResult = run(['get', 'IMP_B'], { cwd: dir });
      assert(getResult.stdout.includes('2'), 'Should retrieve imported value');
    } finally {
      cleanup(dir);
    }
  });

  it('envhub audit reports issues', () => {
    const dir = makeTempDir();
    try {
      run(['init'], { cwd: dir });
      run(['add', 'WEAK_PASS=changeme'], { cwd: dir });
      const result = run(['audit'], { cwd: dir });
      assert(result.stdout.includes('weak') || result.stdout.includes('placeholder') || result.stdout.includes('CRITICAL'),
        'Should report weak value');
    } finally {
      cleanup(dir);
    }
  });

  it('envhub diff compares projects', () => {
    const dir = makeTempDir();
    try {
      run(['init'], { cwd: dir });
      run(['add', 'DB=dev-db', '--project', 'dev'], { cwd: dir });
      run(['add', 'DB=prod-db', '--project', 'prod'], { cwd: dir });
      run(['add', 'DEBUG=true', '--project', 'dev'], { cwd: dir });
      const result = run(['diff', 'dev', 'prod'], { cwd: dir });
      assertEqual(result.exitCode, 0);
      assert(result.stdout.includes('DB'), 'Should show DB diff');
      assert(result.stdout.includes('DEBUG'), 'Should show DEBUG as only in dev');
    } finally {
      cleanup(dir);
    }
  });

  it('envhub --json flag produces JSON output', () => {
    const dir = makeTempDir();
    try {
      run(['init'], { cwd: dir });
      run(['add', 'JSON_KEY=json_val'], { cwd: dir });
      const result = run(['list', '--json'], { cwd: dir });
      assertEqual(result.exitCode, 0);
      const parsed = JSON.parse(result.stdout);
      assert(Array.isArray(parsed), 'JSON output should be an array');
      assert(parsed.length >= 1, 'Should have at least 1 entry');
      assertEqual(parsed[0].key, 'JSON_KEY');
    } finally {
      cleanup(dir);
    }
  });

  it('envhub list --project filters correctly', () => {
    const dir = makeTempDir();
    try {
      run(['init'], { cwd: dir });
      run(['add', 'GLOBAL=g', ], { cwd: dir });
      run(['add', 'PROJ_KEY=pv', '--project', 'alpha'], { cwd: dir });
      const result = run(['list', '--project', 'alpha'], { cwd: dir });
      assertEqual(result.exitCode, 0);
      assert(result.stdout.includes('PROJ_KEY'), 'Should list project key');
      assert(!result.stdout.includes('GLOBAL'), 'Should not list global key');
    } finally {
      cleanup(dir);
    }
  });

  it('unknown command shows error', () => {
    const result = run(['foobar']);
    assert(result.exitCode !== 0, 'Should exit with error');
  });
});
