# envhub

[![MIT License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org)

**One encrypted vault replaces all your scattered .env files.**

envhub is a zero-dependency CLI tool that stores all your secrets in a single AES-256-GCM encrypted vault and injects them into any process on demand. No more copying `.env` files between machines, no more secrets committed to git, no more "which .env has the production database URL?"

## Install

```bash
npm install -g envhub
```

## Quick Start

```bash
# Create an encrypted vault in your project
envhub init

# Add secrets
envhub add DATABASE_URL=postgres://localhost:5432/mydb
envhub add API_KEY=sk-live-abc123 --project production

# Import an existing .env file
envhub add --from .env --project myapp

# Run your app with secrets injected
envhub inject --project myapp -- node server.js

# See what you have stored
envhub list --show
```

## Commands

### `envhub init`

Creates a new `.envhub` encrypted vault in the current directory. You will be prompted for a master password.

```bash
envhub init
```

### `envhub add`

Add a secret to the vault, optionally scoped to a project.

```bash
envhub add KEY=VALUE
envhub add DATABASE_URL=postgres://prod-host/db --project production
envhub add --from .env                          # import all keys from a file
envhub add --from .env.local --project staging  # import scoped to a project
```

### `envhub get`

Retrieve a single value. Output is pipe-friendly (just the raw value, no formatting).

```bash
envhub get API_KEY
envhub get API_KEY --project production
envhub get DB_HOST | pbcopy   # copy to clipboard
```

### `envhub list`

List all stored keys. Values are masked by default.

```bash
envhub list
envhub list --project myapp
envhub list --show            # reveal values
envhub list --json            # machine-readable output
```

### `envhub remove`

Remove a key from the vault.

```bash
envhub remove OLD_KEY
envhub remove OLD_KEY --project staging
```

### `envhub inject`

Run any command with vault secrets injected as environment variables. This is the core workflow: your secrets stay encrypted at rest and only exist in memory for the lifetime of the child process.

```bash
envhub inject -- node server.js
envhub inject --project production -- python manage.py runserver
envhub inject -- docker-compose up
```

Project auto-detection: if a `.envhub-project` file exists in the current directory, envhub uses that project name automatically.

### `envhub scan`

Recursively scan a directory for `.env` files, duplicate keys, and potential leaked secrets in source code.

```bash
envhub scan
envhub scan ./projects
envhub scan --fix             # import all found .env files into the vault
```

### `envhub audit`

Check your vault for security issues: weak/placeholder values, duplicate entries, JWT tokens that may need rotation.

```bash
envhub audit
envhub audit --json
```

### `envhub export`

Export vault contents to stdout in `.env`, JSON, or YAML format.

```bash
envhub export > .env
envhub export --project production --format json > config.json
envhub export --format yaml
```

### `envhub diff`

Compare secrets between two projects. Values are masked; only key presence and difference is shown.

```bash
envhub diff staging production
```

## Global Options

| Flag | Description |
|------|-------------|
| `--help` | Show help |
| `--version` | Show version |
| `--json` | Machine-readable JSON output |
| `--quiet` | Suppress non-essential output |
| `--project P` | Scope operation to a project |

## CI/CD Usage

Set the `ENVHUB_PASSWORD` environment variable to skip the interactive password prompt:

```bash
export ENVHUB_PASSWORD="your-master-password"
envhub inject --project production -- ./deploy.sh
```

Works with GitHub Actions, GitLab CI, Jenkins, CircleCI, and any other CI system.

## Why envhub?

| Feature | dotenv | HashiCorp Vault | 1Password CLI | **envhub** |
|---------|--------|-----------------|---------------|------------|
| Zero dependencies | Yes | No | No | **Yes** |
| Encrypted at rest | No | Yes | Yes | **Yes** |
| Single file vault | N/A | No | No | **Yes** |
| Project scoping | No | Yes | Yes | **Yes** |
| .env import/export | N/A | No | No | **Yes** |
| Secret scanning | No | No | No | **Yes** |
| Vault auditing | No | Yes | No | **Yes** |
| Self-hosted | N/A | Yes | No | **Yes** |
| Setup time | 1 min | 30+ min | 10 min | **1 min** |
| Cost | Free | Free/$$ | $$$  | **Free** |
| Requires server | No | Yes | Yes (cloud) | **No** |

## Security Model

- **Encryption:** AES-256-GCM (authenticated encryption). Tampering is detected and rejected.
- **Key Derivation:** PBKDF2 with SHA-512, 100,000 iterations, 32-byte random salt.
- **Per-operation randomness:** Every encryption uses a fresh 12-byte IV and 32-byte salt. Even identical values produce different ciphertext.
- **No password storage:** The master password is never written to disk. You must provide it for every operation (or set `ENVHUB_PASSWORD` for automation).
- **Vault format:** A single `.envhub` JSON file containing the encrypted blob. Add it to `.gitignore` or commit it safely since without the password it is indistinguishable from random data.
- **Memory safety:** Secrets exist in process memory only during command execution. No temp files, no swap-friendly buffers.

## Vault File Format

The `.envhub` file is JSON:

```json
{
  "version": 1,
  "algorithm": "aes-256-gcm",
  "kdf": "pbkdf2-sha512",
  "iterations": 100000,
  "data": "<encrypted payload>"
}
```

The decrypted payload contains:

```json
{
  "global": { "KEY": "value" },
  "projects": {
    "myapp": { "KEY": "project-specific-value" }
  },
  "metadata": {
    "created": "2026-04-14T...",
    "modified": "2026-04-14T...",
    "entries": 42
  }
}
```

## Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b my-feature`
3. Make your changes (zero external dependencies, Node.js built-ins only)
4. Run tests: `npm test`
5. Commit and push: `git push origin my-feature`
6. Open a pull request

All tests must pass. No external test frameworks are used. The test runner is `test/run.js`.

## License

[MIT](LICENSE) - Corey Redwine
