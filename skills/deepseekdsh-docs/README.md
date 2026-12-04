# deepseekdsh-docs (Agent Skill)

Official-style bilingual Agent Skill for **[DeepSeekDSH (deepseekdsh.com)](https://deepseekdsh.com)** — lets DeepSeek Harness (DSH), Claude Code, Codex, Cursor, and Antigravity search live DSH setup guides, diagnose exact terminal errors, and verify release channels with canonical citations.

## Install

### Option 1: One-line install via `skills` CLI

```bash
npx skills add ramosvimos/deepseekdsh-mcp --skill deepseekdsh-docs
```

### Option 2: Manual copy (DSH / Claude Code / Codex / Cursor)

Copy the `skills/deepseekdsh-docs/` folder into your agent's skills directory:

- **DeepSeek Harness (DSH)**: `~/.dsh/skills/deepseekdsh-docs/`
- **Claude Code**: `~/.claude/skills/deepseekdsh-docs/`
- **Codex / Universal Agents**: `~/.agents/skills/deepseekdsh-docs/`

## Local CLI test (Node.js >= 18, zero dependencies)

```bash
node scripts/query-dsh.mjs search "docker" --lang zh
node scripts/query-dsh.mjs diagnose "EADDRINUSE 3080" --lang en
node scripts/query-dsh.mjs read /zh/guides/docker
node scripts/query-dsh.mjs releases --lang zh
```

## Privacy & Independence

- Read-only queries against public `https://deepseekdsh.com` pages and search indices.
- No API keys, accounts, or user telemetry required.
- DeepSeekDSH is an independent community guide, unaffiliated with DeepSeek.
