---
name: deepseekdsh-docs
description: Search live bilingual DeepSeekDSH (deepseekdsh.com) documentation, diagnose DeepSeek Harness (DSH) terminal errors and stack traces, read structured Markdown guides, check CLI/Desktop release channels, and safely convert Claude/Cursor MCP JSON configs to DSH cordis.patch.yml. Use whenever a user asks about DeepSeek Harness (DSH) installation, API keys, providers (DeepSeek/OpenRouter/Ollama/Gemini/Claude), MCP setup, Docker, IM plugins (Feishu/Telegram/Discord/WeChat/WhatsApp), scheduled tasks, headless CI mode, Web UI, error fixes (EADDRINUSE, EACCES, MISSING_CREDENTIAL, UNKNOWN_MODEL, 401, unknown tool, pnpm zod, npm.ps1), or DSH release versions. Do NOT trigger for unrelated Linux dsh (Dancer's Shell) or general DeepSeek API SDK coding unrelated to DeepSeek Harness.
---

# DeepSeekDSH Docs, Diagnostics & MCP Config Skill

Query live bilingual documentation (English at `/` and Simplified Chinese at `/zh`) from **[DeepSeekDSH](https://deepseekdsh.com)** — an independent, source-backed DeepSeek Harness (DSH) community guide maintained by Linkong (unaffiliated with DeepSeek).

## Command Routing Table

Run the bundled zero-dependency Node.js (`>= 18`) script from this skill directory:

| User intent | Command |
| --- | --- |
| Terminal error, error code, or pasted stack trace | `node scripts/query-dsh.mjs diagnose "<error>" --lang zh\|en --include-top` |
| Setup, provider, Docker, IM plugin, Web UI, or feature question | `node scripts/query-dsh.mjs search "<query>" --lang zh\|en --limit 5` |
| Verify exact commands/config from a known guide or specific section | `node scripts/query-dsh.mjs read <path-or-url> [--section "<heading>"]` |
| Latest DSH CLI (`latest`/`next`/`alpha`) or Desktop release status | `node scripts/query-dsh.mjs releases --lang zh\|en` |
| Convert Claude Desktop / Cursor `mcpServers` JSON to DSH YAML | `node scripts/query-dsh.mjs convert --file <mcp.json>` |
| Browse available documentation categories | `node scripts/query-dsh.mjs topics --lang zh\|en` |

Add `--json` to any command when structured machine-readable output is preferred.

## Recommended Workflow

1. **Match language**: Use `--lang zh` for Chinese questions and `--lang en` for English questions (the CLI automatically falls back to the alternate language if a query has zero direct hits).
2. **Diagnose errors in one shot**: For pasted terminal errors or stack traces, pass `--include-top` to `diagnose` to fetch both the ranked error list and the clean Markdown of the #1 fix guide in a single command.
3. **Verify before answering**: For setup or config questions, run `search` and then `read <path>` on the top 1–2 results (use `--section` for long pages) so every CLI flag, file path, and YAML block matches the live guide.
4. **Convert MCP configs safely**: Never hand-translate `mcpServers` JSON with raw tokens. Run `convert` to generate safe `cordis.patch.yml` with `${credential:...}` placeholders and a `.credentials.yaml` skeleton.
5. **Quick offline lookup**: See [references/quick-reference.md](references/quick-reference.md) for common `$DSH_HOME` paths and top error URLs before making extra calls.

## Rules & Safety

- **Always cite canonical URLs**: Include the exact `https://deepseekdsh.com/...` URL for every guide, error page, or tool referenced.
- **Never request or echo raw API keys**: Always recommend storing secrets in `$DSH_HOME/.credentials.yaml` and referencing them via `${credential:KEY_NAME}` with `inject: ["credentials"]` and `expandTemplates: true`.
- **Stay transparent on scope**: DeepSeekDSH is an independent community guide; never present it as an official DeepSeek support channel.

## Examples

```bash
# Chinese search without spaces (CJK bigram aware)
node scripts/query-dsh.mjs search "怎么配置api密钥" --lang zh

# Diagnose a pasted Node.js error and inline the #1 fix guide
node scripts/query-dsh.mjs diagnose "Error: listen EADDRINUSE: address already in use 127.0.0.1:3080" --lang en --include-top

# Read only one section of a long guide
node scripts/query-dsh.mjs read /zh/deepseek-harness-mcp --section "Streamable HTTP"

# Convert Claude Desktop / Cursor JSON to safe DSH cordis.patch.yml
node scripts/query-dsh.mjs convert '{"mcpServers":{"docs":{"type":"http","url":"https://mcp.deepseekdsh.com/mcp"}}}'
```
