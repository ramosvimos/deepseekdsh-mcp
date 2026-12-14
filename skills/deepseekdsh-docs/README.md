# `deepseekdsh-docs` (Agent Skill)

Self-contained, zero-dependency bilingual Agent Skill for **[DeepSeekDSH (deepseekdsh.com)](https://deepseekdsh.com)** — empowering DeepSeek Harness (DSH), Claude Code, OpenAI Codex, Cursor, and Antigravity to search live DSH setup guides, diagnose pasted stack traces, extract clean Markdown sections, verify release channels, and safely convert MCP JSON configs into `cordis.patch.yml`.

## Install

### Option 1: One-line install via `skills` CLI

```bash
npx skills add ramosvimos/deepseekdsh-mcp --skill deepseekdsh-docs
```

### Option 2: Manual copy

Copy `skills/deepseekdsh-docs/` into your agent's skills directory:

- **DeepSeek Harness (DSH)**: `~/.dsh/skills/deepseekdsh-docs/`
- **Claude Code**: `~/.claude/skills/deepseekdsh-docs/`
- **Codex / Antigravity / Universal Agents**: `~/.agents/skills/deepseekdsh-docs/`

## Local CLI Smoke Test (Node.js >= 18, zero dependencies)

```bash
node scripts/query-dsh.mjs search "怎么配置api密钥" --lang zh
node scripts/query-dsh.mjs diagnose "EADDRINUSE 127.0.0.1:3080" --lang en --include-top
node scripts/query-dsh.mjs read /zh/deepseek-harness-mcp --section "Streamable HTTP"
node scripts/query-dsh.mjs releases --lang zh
node scripts/query-dsh.mjs topics --lang en
node scripts/query-dsh.mjs convert '{"mcpServers":{"deepseekdsh":{"type":"http","url":"https://mcp.deepseekdsh.com/mcp"}}}'
```

## Privacy & Independence

- Read-only queries against public `https://deepseekdsh.com` pages and search indices.
- No API keys, accounts, or telemetry required.
- DeepSeekDSH is an independent community guide maintained by Linkong, unaffiliated with DeepSeek.
