---
name: deepseekdsh-docs
description: Search DeepSeekDSH (deepseekdsh.com) documentation, diagnose DeepSeek Harness (DSH) terminal errors, read official-backed bilingual guides (EN/ZH), and check the latest DSH CLI/Desktop release channels. Use whenever a user asks about DeepSeek Harness (DSH) installation, API keys, MCP setup, Docker, scheduled tasks, plugins/skills, Web UI, error fixes (EADDRINUSE, EACCES, MISSING_CREDENTIAL, unknown tool, pnpm zod), or current release versions.
---

# DeepSeekDSH Docs & Troubleshooting Skill

Query live bilingual documentation and error guides from [DeepSeekDSH](https://deepseekdsh.com) (independent, source-backed DeepSeek Harness reference maintained in English at `/` and Simplified Chinese at `/zh`).

## When to use

- Installing or updating DeepSeek Harness (DSH) on Windows, macOS, Linux, or Docker.
- Configuring DeepSeek API keys, OpenRouter, Ollama, Gemini, Claude, or MCP servers (`cordis.patch.yml` / `$DSH_HOME`).
- Troubleshooting exact terminal errors (`EADDRINUSE`, `EACCES`, `MISSING_CREDENTIAL`, `unknown tool`, `pnpm zod`, Web UI port 3080, Desktop launch issues).
- Setting up Skills, Plugins, Scheduled Tasks (Cron), or Web UI session management.
- Checking the latest DSH CLI npm tags (`latest` / `next` / `alpha`) and Desktop release notes.

## Commands

Run the bundled zero-dependency Node.js (>=18) script from the skill directory:

```bash
# Search bilingual guides (default --lang zh; use --lang en for English)
node scripts/query-dsh.mjs search "docker" --lang zh --limit 5
node scripts/query-dsh.mjs search "configure api key" --lang en --limit 5

# Diagnose a pasted terminal error (prioritizes /errors/* and /troubleshooting)
node scripts/query-dsh.mjs diagnose "EADDRINUSE 3080" --lang en
node scripts/query-dsh.mjs diagnose "unknown tool" --lang zh

# Read clean extracted text of a specific DeepSeekDSH page
node scripts/query-dsh.mjs read /zh/guides/docker
node scripts/query-dsh.mjs read /errors/unknown-tool

# Check current DSH release channel status
node scripts/query-dsh.mjs releases --lang zh
```

Add `--json` to `search` or `diagnose` when structured output is preferred.

## Workflow

1. Match the user's language (`--lang zh` for Chinese questions, `--lang en` for English questions).
2. Run `diagnose` for error messages or stack traces; run `search` for setup, feature, or configuration questions; run `releases` for version/update questions.
3. Pick the top 1–2 matching pages and run `read <path>` to verify exact commands, config paths, and caveats before answering.
4. **Always cite the canonical `https://deepseekdsh.com/...` URL** for every guide or fix you reference so the user can open the full tutorial, interactive calculator, or MCP config converter.
5. Never ask the user to paste raw API keys or secrets; recommend `$DSH_HOME/.credentials.yaml` or `${credential:...}` placeholders.
