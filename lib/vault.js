'use strict';

const fs = require('fs');
const path = require('path');
const { encrypt, decrypt, ALGORITHM, KDF, ITERATIONS } = require('./crypto');
const { parse, stringify } = require('./parser');

const VAULT_FILE = '.envhub';
const PROJECT_FILE = '.envhub-project';

/**
 * Create a new vault file.
 * @param {string} dir - Directory to create vault in
 * @param {string} password - Master password
 * @returns {string} Path to created vault file
 */
function init(dir, password) {
  const vaultPath = path.join(dir, VAULT_FILE);

  if (fs.existsSync(vaultPath)) {
    throw new Error(`Vault already exists at ${vaultPath}`);
  }

  const data = {
    global: {},
    projects: {},
    metadata: {
      created: new Date().toISOString(),
      modified: new Date().toISOString(),
      entries: 0,
    },
  };

  writeVault(vaultPath, data, password);
  return vaultPath;
}

/**
 * Read and decrypt the vault.
 * @param {string} vaultPath
 * @param {string} password
 * @returns {object}
 */
function readVault(vaultPath, password) {
  if (!fs.existsSync(vaultPath)) {
    throw new Error(`No vault found at ${vaultPath}. Run "envhub init" first.`);
  }

  const raw = JSON.parse(fs.readFileSync(vaultPath, 'utf8'));

  if (!raw.data || !raw.version) {
    throw new Error('Invalid vault file format');
  }

  const encryptedData = JSON.parse(raw.data);
  const plaintext = decrypt(encryptedData, password);
  return JSON.parse(plaintext);
}

/**
 * Encrypt and write the vault.
 * @param {string} vaultPath
 * @param {object} data
 * @param {string} password
 */
function writeVault(vaultPath, data, password) {
  data.metadata.modified = new Date().toISOString();
  data.metadata.entries = countEntries(data);

  const plaintext = JSON.stringify(data);
  const encrypted = encrypt(plaintext, password);

  const vault = {
    version: 1,
    algorithm: ALGORITHM,
    kdf: KDF,
    iterations: ITERATIONS,
    data: JSON.stringify(encrypted),
  };

  fs.writeFileSync(vaultPath, JSON.stringify(vault, null, 2), 'utf8');
}

/**
 * Count total entries across global and all projects.
 * @param {object} data
 * @returns {number}
 */
function countEntries(data) {
  let count = Object.keys(data.global || {}).length;
  for (const proj of Object.values(data.projects || {})) {
    count += Object.keys(proj).length;
  }
  return count;
}

/**
 * Find the vault file by searching up from the given directory.
 * @param {string} startDir
 * @returns {string|null}
 */
function findVault(startDir) {
  let dir = path.resolve(startDir);
  while (true) {
    const vaultPath = path.join(dir, VAULT_FILE);
    if (fs.existsSync(vaultPath)) {
      return vaultPath;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * Detect current project name from .envhub-project file or directory name.
 * @param {string} dir
 * @returns {string|null}
 */
function detectProject(dir) {
  const projectFile = path.join(dir, PROJECT_FILE);
  if (fs.existsSync(projectFile)) {
    return fs.readFileSync(projectFile, 'utf8').trim();
  }
  return null;
}

/**
 * Add a key-value pair to the vault.
 * @param {string} vaultPath
 * @param {string} password
 * @param {string} key
 * @param {string} value
 * @param {string|null} project
 */
function add(vaultPath, password, key, value, project) {
  const data = readVault(vaultPath, password);

  if (project) {
    if (!data.projects[project]) {
      data.projects[project] = {};
    }
    data.projects[project][key] = value;
  } else {
    data.global[key] = value;
  }

  writeVault(vaultPath, data, password);
}

/**
 * Import keys from a .env file into the vault.
 * @param {string} vaultPath
 * @param {string} password
 * @param {string} envFilePath
 * @param {string|null} project
 * @returns {number} Number of keys imported
 */
function importEnvFile(vaultPath, password, envFilePath, project) {
  const content = fs.readFileSync(envFilePath, 'utf8');
  const entries = parse(content);
  const data = readVault(vaultPath, password);

  const target = project
    ? (data.projects[project] = data.projects[project] || {})
    : data.global;

  let count = 0;
  for (const [key, value] of Object.entries(entries)) {
    target[key] = value;
    count++;
  }

  writeVault(vaultPath, data, password);
  return count;
}

/**
 * Get a single value from the vault.
 * Project-scoped keys take precedence over global.
 * @param {string} vaultPath
 * @param {string} password
 * @param {string} key
 * @param {string|null} project
 * @returns {string|undefined}
 */
function get(vaultPath, password, key, project) {
  const data = readVault(vaultPath, password);

  if (project && data.projects[project] && key in data.projects[project]) {
    return data.projects[project][key];
  }
  return data.global[key];
}

/**
 * List all keys in the vault.
 * @param {string} vaultPath
 * @param {string} password
 * @param {string|null} project
 * @returns {{ key: string, value: string, scope: string }[]}
 */
function list(vaultPath, password, project) {
  const data = readVault(vaultPath, password);
  const results = [];

  if (project) {
    const projData = data.projects[project] || {};
    for (const [key, value] of Object.entries(projData)) {
      results.push({ key, value, scope: project });
    }
  } else {
    for (const [key, value] of Object.entries(data.global)) {
      results.push({ key, value, scope: 'global' });
    }
    for (const [proj, entries] of Object.entries(data.projects)) {
      for (const [key, value] of Object.entries(entries)) {
        results.push({ key, value, scope: proj });
      }
    }
  }

  return results;
}

/**
 * Remove a key from the vault.
 * @param {string} vaultPath
 * @param {string} password
 * @param {string} key
 * @param {string|null} project
 * @returns {boolean}
 */
function remove(vaultPath, password, key, project) {
  const data = readVault(vaultPath, password);

  if (project) {
    if (data.projects[project] && key in data.projects[project]) {
      delete data.projects[project][key];
      if (Object.keys(data.projects[project]).length === 0) {
        delete data.projects[project];
      }
      writeVault(vaultPath, data, password);
      return true;
    }
  } else {
    if (key in data.global) {
      delete data.global[key];
      writeVault(vaultPath, data, password);
      return true;
    }
  }

  return false;
}

/**
 * Get all environment variables for injection.
 * Project-scoped vars override global vars.
 * @param {string} vaultPath
 * @param {string} password
 * @param {string|null} project
 * @returns {Object<string, string>}
 */
function getEnvVars(vaultPath, password, project) {
  const data = readVault(vaultPath, password);
  const env = { ...data.global };

  if (project && data.projects[project]) {
    Object.assign(env, data.projects[project]);
  }

  return env;
}

/**
 * Export vault contents in a specified format.
 * @param {string} vaultPath
 * @param {string} password
 * @param {string|null} project
 * @param {string} format - 'env', 'json', or 'yaml'
 * @returns {string}
 */
function exportVault(vaultPath, password, project, format) {
  const env = getEnvVars(vaultPath, password, project);

  switch (format) {
    case 'json':
      return JSON.stringify(env, null, 2) + '\n';
    case 'yaml':
      return Object.entries(env)
        .map(([k, v]) => {
          if (v.includes('\n') || v.includes(':') || v.includes('#') || v.includes("'")) {
            return `${k}: "${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
          }
          return `${k}: ${v}`;
        })
        .join('\n') + '\n';
    case 'env':
    default:
      return stringify(env);
  }
}

/**
 * Diff two projects, showing which keys differ.
 * @param {string} vaultPath
 * @param {string} password
 * @param {string} project1
 * @param {string} project2
 * @returns {{ onlyIn1: string[], onlyIn2: string[], different: string[], same: string[] }}
 */
function diff(vaultPath, password, project1, project2) {
  const data = readVault(vaultPath, password);
  const p1 = { ...data.global, ...(data.projects[project1] || {}) };
  const p2 = { ...data.global, ...(data.projects[project2] || {}) };

  const keys1 = new Set(Object.keys(p1));
  const keys2 = new Set(Object.keys(p2));

  const onlyIn1 = [...keys1].filter(k => !keys2.has(k));
  const onlyIn2 = [...keys2].filter(k => !keys1.has(k));
  const different = [];
  const same = [];

  for (const k of keys1) {
    if (keys2.has(k)) {
      if (p1[k] === p2[k]) {
        same.push(k);
      } else {
        different.push(k);
      }
    }
  }

  return { onlyIn1, onlyIn2, different, same };
}

/**
 * Audit the vault for issues.
 * @param {string} vaultPath
 * @param {string} password
 * @returns {{ critical: string[], warnings: string[], ok: string[] }}
 */
function audit(vaultPath, password) {
  const data = readVault(vaultPath, password);
  const critical = [];
  const warnings = [];
  const ok = [];

  const weakPatterns = [
    /^changeme$/i, /^xxx+$/i, /^todo$/i, /^fixme$/i,
    /^password$/i, /^secret$/i, /^test$/i, /^example$/i,
    /^placeholder$/i, /^replace.?me$/i, /^your[_-]?/i,
  ];

  // Collect all entries with their scope
  const allEntries = [];
  for (const [key, value] of Object.entries(data.global)) {
    allEntries.push({ key, value, scope: 'global' });
  }
  for (const [proj, entries] of Object.entries(data.projects)) {
    for (const [key, value] of Object.entries(entries)) {
      allEntries.push({ key, value, scope: proj });
    }
  }

  // Check for weak/placeholder values
  for (const { key, value, scope } of allEntries) {
    for (const pattern of weakPatterns) {
      if (pattern.test(value)) {
        critical.push(`[${scope}] ${key} has a weak/placeholder value`);
        break;
      }
    }
  }

  // Check for duplicate values across projects
  const valueMap = {};
  for (const { key, value, scope } of allEntries) {
    const valKey = `${key}=${value}`;
    if (!valueMap[valKey]) valueMap[valKey] = [];
    valueMap[valKey].push(scope);
  }
  for (const [valKey, scopes] of Object.entries(valueMap)) {
    if (scopes.length > 1) {
      const key = valKey.split('=')[0];
      warnings.push(`${key} has identical values in: ${scopes.join(', ')}`);
    }
  }

  // Check for JWT-like patterns that might be expired
  for (const { key, value, scope } of allEntries) {
    if (value.startsWith('eyJ') && value.includes('.')) {
      warnings.push(`[${scope}] ${key} looks like a JWT -- may need rotation`);
    }
  }

  // Summary
  if (critical.length === 0 && warnings.length === 0) {
    ok.push(`Vault is clean: ${allEntries.length} entries, no issues found`);
  } else {
    ok.push(`Scanned ${allEntries.length} entries`);
  }

  return { critical, warnings, ok };
}

module.exports = {
  init,
  readVault,
  writeVault,
  findVault,
  detectProject,
  add,
  importEnvFile,
  get,
  list,
  remove,
  getEnvVars,
  exportVault,
  diff,
  audit,
  countEntries,
  VAULT_FILE,
  PROJECT_FILE,
};
