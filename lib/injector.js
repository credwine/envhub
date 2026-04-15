'use strict';

const { spawn } = require('child_process');
const { getEnvVars, findVault, detectProject } = require('./vault');

/**
 * Inject vault secrets into a child process's environment and run the command.
 * @param {object} options
 * @param {string} options.vaultPath - Path to the vault file
 * @param {string} options.password - Master password
 * @param {string|null} options.project - Project scope (null for auto-detect or global)
 * @param {string[]} options.command - Command and arguments to run
 * @param {object} [options.extraEnv] - Additional env vars to merge
 * @returns {Promise<number>} Exit code of the child process
 */
function inject({ vaultPath, password, project, command, extraEnv }) {
  if (!command || command.length === 0) {
    return Promise.reject(new Error('No command specified'));
  }

  const vaultEnv = getEnvVars(vaultPath, password, project);

  // Merge: process.env < vault vars < extraEnv
  const env = {
    ...process.env,
    ...vaultEnv,
    ...(extraEnv || {}),
  };

  const [cmd, ...args] = command;

  // On Windows, we need shell for non-absolute commands, but shell: true
  // can break argument escaping. Use the full command string on Windows
  // to let cmd.exe handle it properly.
  const isWin = process.platform === 'win32';
  const spawnOpts = {
    env,
    stdio: 'inherit',
  };

  let spawnCmd = cmd;
  let spawnArgs = args;

  if (isWin) {
    // Use shell with the entire command as a single string to avoid
    // argument splitting issues with special characters
    spawnOpts.shell = false;
    // Resolve 'node' to process.execPath for reliable spawning
    if (cmd === 'node' || cmd === 'node.exe') {
      spawnCmd = process.execPath;
    }
  }

  return new Promise((resolve, reject) => {
    const child = spawn(spawnCmd, spawnArgs, spawnOpts);

    child.on('error', (err) => {
      reject(new Error(`Failed to start command: ${err.message}`));
    });

    child.on('close', (code) => {
      resolve(code || 0);
    });
  });
}

/**
 * Auto-detect project and vault, then inject.
 * @param {object} options
 * @param {string} options.password
 * @param {string|null} options.project
 * @param {string[]} options.command
 * @param {string} [options.cwd]
 * @returns {Promise<number>}
 */
function autoInject({ password, project, command, cwd }) {
  const dir = cwd || process.cwd();
  const vaultPath = findVault(dir);

  if (!vaultPath) {
    return Promise.reject(new Error('No vault found. Run "envhub init" first.'));
  }

  // Auto-detect project if not specified
  if (!project) {
    project = detectProject(dir);
  }

  return inject({ vaultPath, password, project, command });
}

module.exports = { inject, autoInject };
