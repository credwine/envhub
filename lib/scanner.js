'use strict';

const fs = require('fs');
const path = require('path');
const { parse } = require('./parser');
const { shannonEntropy } = require('./utils');

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.svn', '.hg', 'dist', 'build',
  'vendor', '__pycache__', '.tox', '.venv', 'venv',
  'coverage', '.nyc_output', '.cache',
]);

const ENV_PATTERNS = [
  /^\.env$/,
  /^\.env\..+$/,
  /^\.env\.local$/,
  /^\.env\.development$/,
  /^\.env\.production$/,
  /^\.env\.test$/,
  /^\.env\.staging$/,
];

const HIGH_ENTROPY_THRESHOLD = 4.0;
const MIN_SECRET_LENGTH = 8;

/**
 * Check if a filename looks like a .env file.
 * @param {string} filename
 * @returns {boolean}
 */
function isEnvFile(filename) {
  return ENV_PATTERNS.some(p => p.test(filename));
}

/**
 * Recursively scan a directory for .env files.
 * @param {string} dir
 * @param {string[]} [results=[]]
 * @returns {string[]}
 */
function findEnvFiles(dir, results) {
  results = results || [];

  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    return results;
  }

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      findEnvFiles(path.join(dir, entry.name), results);
    } else if (entry.isFile() && isEnvFile(entry.name)) {
      results.push(path.join(dir, entry.name));
    }
  }

  return results;
}

/**
 * Find duplicate keys across multiple .env files.
 * @param {string[]} envFiles
 * @returns {{ key: string, files: string[] }[]}
 */
function findDuplicateKeys(envFiles) {
  const keyMap = {};

  for (const filePath of envFiles) {
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      const entries = parse(content);
      for (const key of Object.keys(entries)) {
        if (!keyMap[key]) keyMap[key] = [];
        keyMap[key].push(filePath);
      }
    } catch (err) {
      // Skip unreadable files
    }
  }

  return Object.entries(keyMap)
    .filter(([, files]) => files.length > 1)
    .map(([key, files]) => ({ key, files }));
}

/**
 * Scan non-.env files for high-entropy strings that look like leaked secrets.
 * @param {string} dir
 * @param {number} [maxFiles=100]
 * @returns {{ file: string, line: number, snippet: string }[]}
 */
function findLeakedSecrets(dir, maxFiles) {
  maxFiles = maxFiles || 100;
  const results = [];
  const codeExtensions = new Set([
    '.js', '.ts', '.py', '.rb', '.go', '.java', '.php',
    '.yaml', '.yml', '.json', '.toml', '.xml', '.cfg', '.ini',
    '.sh', '.bash', '.zsh',
  ]);

  const secretKeyPatterns = [
    /(?:api[_-]?key|apikey|secret|token|password|passwd|auth|credential|private[_-]?key)\s*[:=]\s*['"]?([^'"\s]+)/gi,
  ];

  let fileCount = 0;

  function scan(scanDir) {
    if (fileCount >= maxFiles) return;

    let entries;
    try {
      entries = fs.readdirSync(scanDir, { withFileTypes: true });
    } catch (err) {
      return;
    }

    for (const entry of entries) {
      if (fileCount >= maxFiles) return;

      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        scan(path.join(scanDir, entry.name));
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (!codeExtensions.has(ext)) continue;
        if (isEnvFile(entry.name)) continue;

        fileCount++;
        const filePath = path.join(scanDir, entry.name);

        try {
          const content = fs.readFileSync(filePath, 'utf8');
          const lines = content.split(/\r?\n/);

          for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            for (const pattern of secretKeyPatterns) {
              pattern.lastIndex = 0;
              let match;
              while ((match = pattern.exec(line)) !== null) {
                const value = match[1];
                if (value.length >= MIN_SECRET_LENGTH && shannonEntropy(value) >= HIGH_ENTROPY_THRESHOLD) {
                  results.push({
                    file: filePath,
                    line: i + 1,
                    snippet: line.trim().slice(0, 100),
                  });
                }
              }
            }
          }
        } catch (err) {
          // Skip unreadable files
        }
      }
    }
  }

  scan(dir);
  return results;
}

/**
 * Full scan report for a directory.
 * @param {string} dir
 * @returns {{ envFiles: string[], duplicates: { key: string, files: string[] }[], leaks: { file: string, line: number, snippet: string }[] }}
 */
function scan(dir) {
  const envFiles = findEnvFiles(dir);
  const duplicates = findDuplicateKeys(envFiles);
  const leaks = findLeakedSecrets(dir);

  return { envFiles, duplicates, leaks };
}

module.exports = {
  findEnvFiles,
  findDuplicateKeys,
  findLeakedSecrets,
  scan,
  isEnvFile,
  HIGH_ENTROPY_THRESHOLD,
};
