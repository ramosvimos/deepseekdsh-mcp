# Contributing to `deepseekdsh-mcp`

Contributions, bug reports, and documentation improvements are welcome!

## Core Engineering Principles

1. **Zero runtime dependencies**: Both `mcp-server/` and `skills/deepseekdsh-docs/` run on standard Web APIs + Node.js `>= 18` built-ins with no external npm packages.
2. **Self-contained Agent Skill**: `skills/deepseekdsh-docs/` is installed standalone via `npx skills add ramosvimos/deepseekdsh-mcp --skill deepseekdsh-docs`. Never import files outside `skills/deepseekdsh-docs/` from `query-dsh.mjs` (enforced by automated tests).
3. **Read-only & secret-safe**: Never add tools that mutate local files, execute shell commands, or emit raw user API keys/tokens.
4. **Offline deterministic tests**: `npm test` must pass without network access. Live checks belong in `npm run test:live`.

## Local Workflow

```bash
# Run all offline unit, protocol, converter, and Skill parity tests
npm test

# Optional: run live search & CLI smoke tests against deepseekdsh.com
npm run test:live

# Optional: inspect the local stdio MCP server interactively
npx @modelcontextprotocol/inspector node mcp-server/src/stdio.js
```

## Pull Request Checklist

- [ ] `npm test` passes locally on Node.js >= 18
- [ ] New MCP tools/resources/prompts are documented in `README.md` and `README.zh-CN.md`
- [ ] Any search, Markdown extraction, or converter changes preserve parity between `mcp-server/` and `skills/deepseekdsh-docs/`
- [ ] No raw secrets or personal credentials are committed
