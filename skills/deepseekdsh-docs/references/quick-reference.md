# DeepSeekDSH Quick Reference

Instant offline lookup for common DeepSeek Harness (DSH) paths and canonical DeepSeekDSH URLs. Always run `scripts/query-dsh.mjs read <path>` when you need exact, version-current CLI commands or flags.

## Common `$DSH_HOME` Layout

- Default home: `~/.dsh` (override via `DSH_HOME`)
- Secrets store: `$DSH_HOME/.credentials.yaml`
- Profile patches (MCP / plugins): `$DSH_HOME/profiles/<profile-name>/cordis.patch.yml`
- Agent Skills directory: `$DSH_HOME/skills/<skill-name>/`
- Default Web UI address: `http://127.0.0.1:3080`

## High-Frequency Canonical Guides

| Topic | English URL | Simplified Chinese URL |
| --- | --- | --- |
| Start / Install Hub | `https://deepseekdsh.com/tutorials` | `https://deepseekdsh.com/zh/tutorials` |
| Desktop Download | `https://deepseekdsh.com/desktop` | `https://deepseekdsh.com/zh/desktop` |
| MCP Setup (`cordis.patch.yml`) | `https://deepseekdsh.com/deepseek-harness-mcp` | `https://deepseekdsh.com/zh/deepseek-harness-mcp` |
| Release Channels & Versions | `https://deepseekdsh.com/releases` | `https://deepseekdsh.com/zh/releases` |
| Headless CLI & CI Mode | `https://deepseekdsh.com/deepseek-harness-headless` | `https://deepseekdsh.com/zh/deepseek-harness-headless` |
| Interactive MCP Converter | `https://deepseekdsh.com/tools/mcp-config-converter` | `https://deepseekdsh.com/zh/tools/mcp-config-converter` |
| Machine-Readable Site Index | `https://deepseekdsh.com/llms.txt` | — |

## Top Terminal Error Slugs

| Error Signature | Canonical Fix Path (prefix `/zh` for Chinese) |
| --- | --- |
| `EADDRINUSE` / port `3080` | `/errors/port-3080-in-use` |
| `127.0.0.1:3080` not opening | `/errors/localhost-3080-not-opening` |
| `MISSING_CREDENTIAL` / `apiKeyEnv` | `/errors/missing-credential` |
| `401` Authentication Failed | `/errors/authentication-failed-401` |
| `UNKNOWN_MODEL` | `/errors/unknown-model` |
| `unknown tool` | `/errors/unknown-tool` |
| `EACCES` / Workspace permission denied | `/errors/workspace-permission-denied` |
| `pnpm` cannot find `zod` | `/errors/pnpm-zod` |
| `npm.ps1` execution disabled | `/errors/powershell-script-execution-disabled` |
| `'node'` not recognized | `/errors/node-not-recognized` |
| `'npm'` / `'npx'` not recognized | `/errors/npm-npx-not-recognized` |
| Browser did not open / SSH | `/errors/browser-did-not-open` |
| Select model / input box disabled | `/errors/select-model-composer-disabled` |
