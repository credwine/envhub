#!/usr/bin/env node
'use strict';

const path = require('path');
const fs = require('fs');
const vault = require('../lib/vault');
const { inject } = require('../lib/injector');
const { scan } = require('../lib/scanner');
const { parse } = require('../lib/parser');
const {
  parseArgs, success, error, warning, info, dim, bold,
  askPassword, maskValue, formatTable,
} = require('../lib/utils');

const VERSION = require('../package.json').version;

const HELP = `
${bold('envhub')} v${VERSION} -- Universal secret manager

${bold('USAGE')}
  envhub <command> [options]

${bold('COMMANDS')}
  init                          Create a new encrypted vault
  add KEY=VALUE [--project P]   Add a secret to the vault
  add --from .env [--project P] Import secrets from a .env file
  get KEY [--project P]         Retrieve a single secret
  list [--project P] [--show]   List all keys (values masked by default)
  remove KEY [--project P]      Remove a key from the vault
  inject [--project P] -- CMD   Run a command with secrets injected
  scan [directory]              Scan for .env files and leaked secrets
  audit                         Audit vault for issues
  export [--project P] [--format F]  Export vault (env, json, yaml)
  diff PROJECT1 PROJECT2        Compare two projects

${bold('OPTIONS')}
  --help       Show help
  --version    Show version
  --json       Machine-readable JSON output
  --quiet      Suppress non-essential output
  --project P  Scope to a specific project

${bold('ENVIRONMENT')}
  ENVHUB_PASSWORD   Master password (for CI/CD, skips interactive prompt)

${bold('EXAMPLES')}
  envhub init
  envhub add DATABASE_URL=postgres://localhost/mydb
  envhub add --from .env --project myapp
  envhub inject --project myapp -- node server.js
  envhub scan ./projects
  envhub export --project myapp --format json
`;

async function main() {
  const { command, args, flags, trailing } = parseArgs(process.argv);

  if (flags.version) {
    console.log(VERSION);
    return 0;
  }

  if (flags.help || !command) {
    console.log(HELP);
    return 0;
  }

  const quiet = !!flags.quiet;
  const jsonOutput = !!flags.json;

  try {
    switch (command) {
      case 'init':
        return await cmdInit(flags, quiet, jsonOutput);
      case 'add':
        return await cmdAdd(args, flags, quiet, jsonOutput);
      case 'get':
        return await cmdGet(args, flags, quiet, jsonOutput);
      case 'list':
        return await cmdList(flags, quiet, jsonOutput);
      case 'remove':
        return await cmdRemove(args, flags, quiet, jsonOutput);
      case 'inject':
        return await cmdInject(flags, trailing, quiet);
      case 'scan':
        return await cmdScan(args, flags, quiet, jsonOutput);
      case 'audit':
        return await cmdAudit(flags, quiet, jsonOutput);
      case 'export':
        return await cmdExport(flags, quiet);
      case 'diff':
        return await cmdDiff(args, flags, quiet, jsonOutput);
      default:
        console.error(error(`Unknown command: ${command}`));
        console.error('Run "envhub --help" for usage.');
        return 1;
    }
  } catch (err) {
    if (jsonOutput) {
      console.log(JSON.stringify({ error: err.message }));
    } else {
      console.error(error(`Error: ${err.message}`));
    }
    return 1;
  }
}

async function getPassword(prompt) {
  const pw = await askPassword(prompt);
  if (!pw) throw new Error('Password cannot be empty');
  return pw;
}

function getVaultPath() {
  const vaultPath = vault.findVault(process.cwd());
  if (!vaultPath) {
    throw new Error('No vault found. Run "envhub init" first.');
  }
  return vaultPath;
}

async function cmdInit(flags, quiet, jsonOutput) {
  const password = await getPassword('Create master password: ');

  if (!process.env.ENVHUB_PASSWORD) {
    const confirm = await askPassword('Confirm password: ');
    if (password !== confirm) {
      throw new Error('Passwords do not match');
    }
  }

  const vaultPath = vault.init(process.cwd(), password);

  if (jsonOutput) {
    console.log(JSON.stringify({ status: 'created', path: vaultPath }));
  } else if (!quiet) {
    console.log(success('Vault created: ') + dim(vaultPath));
    console.log(info('Add your first secret: envhub add KEY=VALUE'));
  }
  return 0;
}

async function cmdAdd(args, flags, quiet, jsonOutput) {
  const vaultPath = getVaultPath();
  const password = await getPassword('Password: ');
  const project = flags.project || null;

  // Import from file
  if (flags.from) {
    const envPath = path.resolve(flags.from);
    if (!fs.existsSync(envPath)) {
      throw new Error(`File not found: ${envPath}`);
    }
    const count = vault.importEnvFile(vaultPath, password, envPath, project);
    if (jsonOutput) {
      console.log(JSON.stringify({ status: 'imported', count, file: envPath, project }));
    } else if (!quiet) {
      console.log(success(`Imported ${count} keys from ${envPath}`));
    }
    return 0;
  }

  // Add individual key=value
  const kvArg = args[0];
  if (!kvArg || !kvArg.includes('=')) {
    throw new Error('Usage: envhub add KEY=VALUE or envhub add --from .env');
  }

  const eqIndex = kvArg.indexOf('=');
  const key = kvArg.slice(0, eqIndex);
  const value = kvArg.slice(eqIndex + 1);

  vault.add(vaultPath, password, key, value, project);

  if (jsonOutput) {
    console.log(JSON.stringify({ status: 'added', key, project }));
  } else if (!quiet) {
    const scope = project ? ` (project: ${project})` : ' (global)';
    console.log(success(`Added ${key}`) + dim(scope));
  }
  return 0;
}

async function cmdGet(args, flags, quiet, jsonOutput) {
  const key = args[0];
  if (!key) throw new Error('Usage: envhub get KEY [--project P]');

  const vaultPath = getVaultPath();
  const password = await getPassword('Password: ');
  const project = flags.project || null;

  const value = vault.get(vaultPath, password, key, project);
  if (value === undefined) {
    throw new Error(`Key not found: ${key}`);
  }

  if (jsonOutput) {
    console.log(JSON.stringify({ key, value, project }));
  } else {
    // Pipe-friendly: just the value
    process.stdout.write(value);
    if (process.stdout.isTTY) process.stdout.write('\n');
  }
  return 0;
}

async function cmdList(flags, quiet, jsonOutput) {
  const vaultPath = getVaultPath();
  const password = await getPassword('Password: ');
  const project = flags.project || null;
  const showValues = !!flags.show;

  const entries = vault.list(vaultPath, password, project);

  if (jsonOutput) {
    const output = entries.map(e => ({
      key: e.key,
      value: showValues ? e.value : maskValue(e.value),
      scope: e.scope,
    }));
    console.log(JSON.stringify(output, null, 2));
    return 0;
  }

  if (entries.length === 0) {
    console.log(info('No entries found.'));
    return 0;
  }

  const rows = entries.map(e => [
    e.key,
    showValues ? e.value : maskValue(e.value),
    e.scope,
  ]);

  console.log(formatTable(['Key', 'Value', 'Scope'], rows));
  console.log(dim(`\n${entries.length} entries total`));
  return 0;
}

async function cmdRemove(args, flags, quiet, jsonOutput) {
  const key = args[0];
  if (!key) throw new Error('Usage: envhub remove KEY [--project P]');

  const vaultPath = getVaultPath();
  const password = await getPassword('Password: ');
  const project = flags.project || null;

  const removed = vault.remove(vaultPath, password, key, project);

  if (jsonOutput) {
    console.log(JSON.stringify({ status: removed ? 'removed' : 'not_found', key, project }));
  } else if (!quiet) {
    if (removed) {
      console.log(success(`Removed ${key}`));
    } else {
      console.log(warning(`Key not found: ${key}`));
    }
  }
  return removed ? 0 : 1;
}

async function cmdInject(flags, trailing, quiet) {
  if (!trailing || trailing.length === 0) {
    throw new Error('Usage: envhub inject [--project P] -- <command>');
  }

  const vaultPath = getVaultPath();
  const password = await getPassword('Password: ');
  let project = flags.project || null;

  if (!project) {
    project = vault.detectProject(process.cwd());
  }

  if (!quiet) {
    const scope = project ? `project: ${project}` : 'global';
    console.error(info(`Injecting secrets (${scope}) into: ${trailing.join(' ')}`));
  }

  const code = await inject({
    vaultPath,
    password,
    project,
    command: trailing,
  });

  return code;
}

async function cmdScan(args, flags, quiet, jsonOutput) {
  const dir = args[0] ? path.resolve(args[0]) : process.cwd();
  const result = scan(dir);

  if (jsonOutput) {
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  console.log(bold('Scan Results'));
  console.log('');

  // .env files found
  console.log(info(`Found ${result.envFiles.length} .env file(s):`));
  for (const f of result.envFiles) {
    console.log(`  ${f}`);
  }

  // Duplicates
  if (result.duplicates.length > 0) {
    console.log('');
    console.log(warning(`Found ${result.duplicates.length} duplicate key(s) across files:`));
    for (const dup of result.duplicates) {
      console.log(`  ${dup.key} in:`);
      for (const f of dup.files) {
        console.log(`    - ${f}`);
      }
    }
  }

  // Leaked secrets
  if (result.leaks.length > 0) {
    console.log('');
    console.log(error(`Found ${result.leaks.length} potential leaked secret(s):`));
    for (const leak of result.leaks) {
      console.log(`  ${leak.file}:${leak.line}`);
      console.log(`    ${dim(leak.snippet)}`);
    }
  }

  // Fix suggestion
  if (result.envFiles.length > 0 && !flags.fix) {
    console.log('');
    console.log(dim('Tip: run "envhub scan --fix" to import all .env files into the vault'));
  }

  // Fix mode
  if (flags.fix && result.envFiles.length > 0) {
    const vaultPath = vault.findVault(process.cwd());
    if (!vaultPath) {
      console.log(warning('No vault found. Run "envhub init" first.'));
      return 1;
    }

    const password = await getPassword('Password: ');
    let totalImported = 0;
    for (const envFile of result.envFiles) {
      const count = vault.importEnvFile(vaultPath, password, envFile, null);
      totalImported += count;
      console.log(success(`  Imported ${count} keys from ${envFile}`));
    }
    console.log(success(`\nTotal: ${totalImported} keys imported into vault`));
  }

  return 0;
}

async function cmdAudit(flags, quiet, jsonOutput) {
  const vaultPath = getVaultPath();
  const password = await getPassword('Password: ');

  const result = vault.audit(vaultPath, password);

  if (jsonOutput) {
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  console.log(bold('Vault Audit'));
  console.log('');

  if (result.critical.length > 0) {
    console.log(error('CRITICAL:'));
    for (const msg of result.critical) {
      console.log(error(`  [!] ${msg}`));
    }
  }

  if (result.warnings.length > 0) {
    console.log(warning('WARNINGS:'));
    for (const msg of result.warnings) {
      console.log(warning(`  [~] ${msg}`));
    }
  }

  for (const msg of result.ok) {
    console.log(success(`  [ok] ${msg}`));
  }

  return result.critical.length > 0 ? 1 : 0;
}

async function cmdExport(flags, quiet) {
  const vaultPath = getVaultPath();
  const password = await getPassword('Password: ');
  const project = flags.project || null;
  const format = flags.format || 'env';

  if (!['env', 'json', 'yaml'].includes(format)) {
    throw new Error(`Unknown format: ${format}. Use env, json, or yaml.`);
  }

  const output = vault.exportVault(vaultPath, password, project, format);
  process.stdout.write(output);
  return 0;
}

async function cmdDiff(args, flags, quiet, jsonOutput) {
  if (args.length < 2) {
    throw new Error('Usage: envhub diff PROJECT1 PROJECT2');
  }

  const vaultPath = getVaultPath();
  const password = await getPassword('Password: ');
  const [p1, p2] = args;

  const result = vault.diff(vaultPath, password, p1, p2);

  if (jsonOutput) {
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  console.log(bold(`Diff: ${p1} vs ${p2}`));
  console.log('');

  if (result.onlyIn1.length > 0) {
    console.log(warning(`Only in ${p1}:`));
    for (const k of result.onlyIn1) {
      console.log(`  ${k}`);
    }
  }

  if (result.onlyIn2.length > 0) {
    console.log(warning(`Only in ${p2}:`));
    for (const k of result.onlyIn2) {
      console.log(`  ${k}`);
    }
  }

  if (result.different.length > 0) {
    console.log(error('Different values:'));
    for (const k of result.different) {
      console.log(`  ${k}`);
    }
  }

  if (result.same.length > 0) {
    console.log(success(`Same in both (${result.same.length} keys):`));
    for (const k of result.same) {
      console.log(dim(`  ${k}`));
    }
  }

  return 0;
}

main()
  .then((code) => process.exit(code || 0))
  .catch((err) => {
    console.error(error(`Fatal: ${err.message}`));
    process.exit(1);
  });
