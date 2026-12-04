# DeepSeekDSH Agent Skill & MCP Server

[![Site](https://img.shields.io/badge/docs-deepseekdsh.com-2563eb)](https://deepseekdsh.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/runtime%20deps-0-brightgreen)](#)

Open-source **Agent Skill** (`deepseekdsh-docs`) and **Cloudflare Worker Streamable HTTP MCP Server** for **[DeepSeekDSH (deepseekdsh.com)](https://deepseekdsh.com)** — letting DeepSeek Harness (DSH), Claude Code, OpenAI Codex, Cursor, Claude Desktop, and Antigravity search live bilingual (EN/ZH) setup guides, diagnose exact terminal errors, check CLI/Desktop release channels, and safely convert MCP JSON into DSH YAML.

> **Independent project:** DeepSeekDSH is maintained independently by Linkong and is unaffiliated with or endorsed by DeepSeek. All tools are read-only, require no API keys or accounts, and cite canonical `https://deepseekdsh.com` pages.

---

## Features / 核心能力

| Capability | Skill CLI (`query-dsh.mjs`) | Remote MCP Tool (`POST /mcp`) | What it does |
| --- | --- | --- | --- |
| **Bilingual Doc Search** | `search <query> --lang zh\|en` | `search_dsh_docs` | Queries live EN/ZH DeepSeekDSH search indices and returns ranked canonical URLs. |
| **Terminal Error Diagnosis** | `diagnose <error> --lang zh\|en` | `diagnose_dsh_error` | Prioritizes exact fix pages (`EADDRINUSE`, `EACCES`, `MISSING_CREDENTIAL`, `unknown tool`, `pnpm zod`). |
| **Release Channel Status** | `releases --lang zh\|en` | `get_dsh_release_status` | Reads the latest `latest` / `next` / `alpha` CLI npm tags and Desktop release notes. |
| **MCP JSON → DSH YAML** | Browser tool / MCP | `convert_mcp_to_dsh_yaml` | Converts Claude Desktop / Cursor `mcpServers` JSON into safe `cordis.patch.yml` with `${credential:...}` placeholders. |

---

## 1. Install the Agent Skill (`deepseekdsh-docs`)

Works with **DeepSeek Harness (DSH)**, **Claude Code**, **Codex**, **Cursor**, and **Antigravity** (requires Node.js >= 18, zero npm dependencies):

```bash
npx skills add ramosvimos/deepseekdsh-mcp --skill deepseekdsh-docs
```

Or copy `skills/deepseekdsh-docs/` manually into `~/.dsh/skills/`, `~/.claude/skills/`, or `~/.agents/skills/`.

### Quick CLI smoke test

```bash
node skills/deepseekdsh-docs/scripts/query-dsh.mjs search "docker" --lang zh
node skills/deepseekdsh-docs/scripts/query-dsh.mjs diagnose "EADDRINUSE 3080" --lang en
node skills/deepseekdsh-docs/scripts/query-dsh.mjs read /zh/deepseek-harness-mcp
node skills/deepseekdsh-docs/scripts/query-dsh.mjs releases --lang zh
```

---

## 2. Deploy or Connect the Remote MCP Server

`mcp-server/` is a zero-dependency **Cloudflare Worker** implementing MCP Streamable HTTP (`POST /mcp`, `GET /health`, CORS).

### Deploy to Cloudflare Workers

```bash
cd mcp-server
npx wrangler login
npx wrangler deploy
```

Bind a custom domain (e.g. `mcp.deepseekdsh.com`) in Cloudflare Workers or uncomment `routes` in `mcp-server/wrangler.toml`.

### Client configuration

#### Cursor / Claude Desktop

```json
{
  "mcpServers": {
    "deepseekdsh": {
      "type": "http",
      "url": "https://mcp.deepseekdsh.com/mcp"
    }
  }
}
```

#### DeepSeek Harness (`$DSH_HOME/profiles/<name>/cordis.patch.yml`)

```yaml
- insert:
    - id: "mcp-deepseekdsh"
      name: "@deepseek-ai/dsh-mcp-client"
      config:
        serverName: "deepseekdsh"
        transport: "streamable-http"
        url: "https://mcp.deepseekdsh.com/mcp"
```

---

## Local Tests

```bash
npm test
```

## Links

- Documentation & Guides: [https://deepseekdsh.com](https://deepseekdsh.com) ([中文版](https://deepseekdsh.com/zh))
- Browser MCP Config Converter: [https://deepseekdsh.com/tools/mcp-config-converter](https://deepseekdsh.com/tools/mcp-config-converter)
- Machine-readable site index: [https://deepseekdsh.com/llms.txt](https://deepseekdsh.com/llms.txt)
