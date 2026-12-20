<div align="center">

# DeepSeekDSH Agent Skill & Local MCP Server

**Zero-dependency, bilingual (EN/ZH) documentation search, stack-trace error diagnosis, Markdown guide reader, release tracker, and safe MCP-to-DSH YAML converter for [DeepSeek Harness (DSH)](https://deepseekdsh.com) — runs 100% locally on your machine.**

[![CI](https://github.com/ramosvimos/deepseekdsh-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/ramosvimos/deepseekdsh-mcp/actions/workflows/ci.yml)
[![MCP Protocol](https://img.shields.io/badge/MCP-2025--03--26-6366f1.svg)](https://modelcontextprotocol.io)
[![Zero Dependencies](https://img.shields.io/badge/runtime%20deps-0-16a34a.svg)](#)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-339933.svg)](#)
[![Docs](https://img.shields.io/badge/docs-deepseekdsh.com-2563eb.svg)](https://deepseekdsh.com)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)

**English** | [简体中文](./README.zh-CN.md)

</div>

---

> **Independent project:** [DeepSeekDSH](https://deepseekdsh.com) is an independent bilingual community guide maintained by Linkong, unaffiliated with or endorsed by DeepSeek. Every tool is **100% read-only**, requires **no API keys or accounts**, runs **locally with zero runtime dependencies**, and cites canonical `https://deepseekdsh.com` URLs.

## Why DeepSeekDSH Skill & Local MCP?

AI coding assistants frequently hallucinate outdated DeepSeek Harness (`dsh`) CLI flags, wrong `cordis.patch.yml` schemas, or unsafe plaintext API keys. Installing this Agent Skill or local stdio MCP server gives your agent:

- **Live bilingual search (EN & ZH)** with CJK bigram matching (Chinese queries without spaces like `"怎么配置api密钥"` work out of the box), domain synonyms, category filters, and automatic cross-language fallback.
- **Stack-trace-aware error diagnosis** that strips ANSI codes and Node.js frame noise, detects exact DSH error signatures (`EADDRINUSE`, `EACCES`, `MISSING_CREDENTIAL`, `UNKNOWN_MODEL`, `401`, `unknown tool`, `pnpm zod`, `npm.ps1`), and optionally inlines the #1 fix guide in a single round-trip.
- **Clean HTML-to-Markdown page reader** (`read_dsh_doc` & `dsh://doc/{+path}`) preserving headings, fenced code blocks, tables, inline code, and section extraction — with a strict `https://deepseekdsh.com` origin allowlist.
- **Safe MCP JSON → DSH YAML conversion** that scrubs raw tokens/headers into `${credential:...}` placeholders and generates a ready-to-fill `$DSH_HOME/.credentials.yaml` skeleton.
- **Sub-millisecond warm search** (`< 1 ms` median after index warmup) via cache-aware in-memory indexing and request-scoped batch deduplication.

---

## Architecture

```mermaid
flowchart LR
  Clients["AI Clients<br/>DSH · Claude Code · Cursor<br/>VS Code · Codex · Antigravity"]

  Clients -->|"Agent Skill CLI<br/>npx skills add"| Skill["Self-Contained Skill<br/>skills/deepseekdsh-docs"]
  Clients -->|"Local Stdio MCP<br/>JSON-RPC 2.0"| Stdio["Local Stdio Server<br/>mcp-server/src/stdio.js"]
  Clients -.->|"Optional Self-Hosted<br/>Streamable HTTP"| Worker["Your Cloudflare Worker<br/>mcp-server/src/index.js"]

  Stdio --> Core["Zero-Dep Core<br/>Search · Stack-Trace Diagnose<br/>Markdown Extractor · YAML Converter"]
  Worker --> Core
  Skill -->|"Parity Engine"| Site

  Core -->|"Read-only HTTPS<br/>Origin Allowlist"| Site["deepseekdsh.com<br/>EN/ZH Search Index · Guides · llms.txt"]
```

---

## Choose Your Integration

| Mode | Best For | Install / Run | Requirements |
| --- | --- | --- | --- |
| **1. DSH Native Plugin Bundle** *(Recommended for DSH Desktop/Web)* | Mounts both the remote MCP server and `deepseekdsh-docs` Skill via **Plugins → + Add plugin** | Paste `github:ramosvimos/deepseekdsh-mcp` (or `dsh plugin --profile web add github:ramosvimos/deepseekdsh-mcp`) | DeepSeek Harness |
| **2. Agent Skill (`deepseekdsh-docs`)** *(Recommended across agents)* | DeepSeek Harness, Claude Code, Codex, Cursor, Antigravity | `npx skills add ramosvimos/deepseekdsh-mcp --skill deepseekdsh-docs` | Node.js >= 18 |
| **3. Local Stdio MCP Server** | Claude Desktop, Claude Code, Cursor, VS Code, DSH, MCP Inspector | `node mcp-server/src/stdio.js` | Node.js >= 18 |
| **4. Remote Streamable HTTP MCP** | Connect directly to `https://mcp.deepseekdsh.com/mcp` or self-host on Cloudflare Workers | `https://mcp.deepseekdsh.com/mcp` (`cd mcp-server && npx wrangler deploy`) | Streamable HTTP client |

---

## 1. Install the Agent Skill (`deepseekdsh-docs`)

Works with **DeepSeek Harness (DSH)**, **Claude Code**, **OpenAI Codex**, **Cursor**, and **Antigravity** (100% self-contained, Node.js >= 18, zero npm dependencies):

```bash
npx skills add ramosvimos/deepseekdsh-mcp --skill deepseekdsh-docs
```

Or copy `skills/deepseekdsh-docs/` manually into `~/.dsh/skills/`, `~/.claude/skills/`, or `~/.agents/skills/`.

### CLI Quick Start

```bash
# Bilingual & CJK search (works without spaces)
node skills/deepseekdsh-docs/scripts/query-dsh.mjs search "怎么配置api密钥" --lang zh

# Diagnose a pasted stack trace and inline the #1 fix guide
node skills/deepseekdsh-docs/scripts/query-dsh.mjs diagnose "EADDRINUSE 127.0.0.1:3080" --lang en --include-top

# Read clean Markdown for a guide or a single section
node skills/deepseekdsh-docs/scripts/query-dsh.mjs read /zh/deepseek-harness-mcp --section "Streamable HTTP"

# Check CLI (latest/next/alpha) & Desktop release channels
node skills/deepseekdsh-docs/scripts/query-dsh.mjs releases --lang zh

# List all documentation categories
node skills/deepseekdsh-docs/scripts/query-dsh.mjs topics --lang en

# Safely convert Claude Desktop / Cursor MCP JSON into DSH cordis.patch.yml
node skills/deepseekdsh-docs/scripts/query-dsh.mjs convert --file claude_desktop_config.json
```

Add `--json` to any subcommand for structured JSON output.

---

## 2. Run the Local Stdio MCP Server

No remote server or hosting required — clone once and run directly with Node.js >= 18 (zero `npm install` needed):

```bash
git clone https://github.com/ramosvimos/deepseekdsh-mcp.git
```

Replace `/path/to/deepseekdsh-mcp` below with your cloned directory.

### DeepSeek Harness (`$DSH_HOME/profiles/<name>/cordis.patch.yml`)

```yaml
- insert:
    - id: "mcp-deepseekdsh"
      name: "@deepseek-ai/dsh-mcp-client"
      config:
        serverName: "deepseekdsh"
        transport: "stdio"
        command: "node"
        args:
          - "/path/to/deepseekdsh-mcp/mcp-server/src/stdio.js"
```

### Claude Code

```bash
claude mcp add deepseekdsh -- node /path/to/deepseekdsh-mcp/mcp-server/src/stdio.js
```

### OpenAI Codex

```bash
codex mcp add deepseekdsh -- node /path/to/deepseekdsh-mcp/mcp-server/src/stdio.js
```

<details>
<summary><strong>Cursor / Claude Desktop / Windsurf (<code>mcpServers</code> JSON)</strong></summary>

```json
{
  "mcpServers": {
    "deepseekdsh": {
      "command": "node",
      "args": ["/path/to/deepseekdsh-mcp/mcp-server/src/stdio.js"]
    }
  }
}
```

</details>

<details>
<summary><strong>VS Code / GitHub Copilot (<code>.vscode/mcp.json</code>)</strong></summary>

```json
{
  "servers": {
    "deepseekdsh": {
      "type": "stdio",
      "command": "node",
      "args": ["/path/to/deepseekdsh-mcp/mcp-server/src/stdio.js"]
    }
  }
}
```

</details>

<details>
<summary><strong>Interactive debugging with MCP Inspector</strong></summary>

```bash
npx @modelcontextprotocol/inspector node /path/to/deepseekdsh-mcp/mcp-server/src/stdio.js
```

</details>

---

## 3. Optional: Self-Host on Your Own Cloudflare Workers

If you want a private Streamable HTTP endpoint (`POST /mcp`, `GET /health`, CORS) on your own Cloudflare account:

```bash
cd deepseekdsh-mcp/mcp-server
npx wrangler login
npx wrangler deploy
```

Then connect any Streamable HTTP client to your deployed URL `https://<your-worker>.workers.dev/mcp` (or bind a custom domain in `mcp-server/wrangler.toml`).

---

## MCP Capabilities Reference

All 5 tools declare MCP `2025-03-26` annotations (`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`).

### Tools

| Tool | Key Arguments | What It Does |
| --- | --- | --- |
| `search_dsh_docs` | `query`, `lang?` (`zh`\|`en`), `category?`, `limit?` | Searches live EN/ZH indices with CJK bigram matching, synonym expansion, and cross-language fallback. |
| `read_dsh_doc` | `path_or_url`, `section?`, `max_chars?` | Fetches any `deepseekdsh.com` page as clean Markdown (headings, fenced code blocks, tables, links) with optional heading-section filtering. |
| `diagnose_dsh_error` | `error_text`, `lang?`, `limit?`, `include_top_guide?` | Strips terminal/stack-trace noise, extracts exact DSH error signatures, ranks fix pages, and optionally inlines the #1 fix guide. |
| `get_dsh_release_status` | `lang?` (`zh`\|`en`) | Returns the latest DSH CLI npm channels (`latest`, `next`, `alpha`) and Desktop release notes as clean Markdown. |
| `convert_mcp_to_dsh_yaml` | `mcp_json` | Converts `mcpServers` JSON into safe `cordis.patch.yml` YAML with `${credential:...}` placeholders + a `.credentials.yaml` template. |

### Resources & Resource Templates

| URI / Template | MIME Type | Description |
| --- | --- | --- |
| `dsh://llms.txt` | `text/plain` | Full machine-readable DeepSeekDSH site index. |
| `dsh://releases/en` | `text/markdown` | Latest DSH CLI & Desktop releases (English). |
| `dsh://releases/zh` | `text/markdown` | Latest DSH CLI & Desktop releases (Simplified Chinese). |
| `dsh://doc/{+path}` | `text/markdown` | Read any DeepSeekDSH page directly as an MCP Resource (e.g. `dsh://doc/guides/docker`). |

### Prompts

| Prompt | Arguments | Description |
| --- | --- | --- |
| `troubleshoot_dsh_error` | `error_text`, `os?`, `lang?` | Guided stack-trace diagnosis workflow using `diagnose_dsh_error` and `read_dsh_doc`. |
| `setup_dsh_environment` | `os`, `provider?`, `lang?` | Step-by-step OS & provider onboarding workflow with live release verification. |
| `migrate_mcp_to_dsh` | `mcp_json`, `lang?` | Safe migration workflow from Claude/Cursor JSON to DSH `cordis.patch.yml`. |

---

## Development & Testing

Offline unit tests run with **zero network calls** and **zero `npm install`**:

```bash
# Run full offline unit, protocol, converter & Skill parity test suite
npm test

# Run live smoke test & search latency benchmark against deepseekdsh.com
npm run test:live

# Start local stdio MCP server
npm run mcp:stdio

# Start local Cloudflare Worker dev server (optional self-hosting)
npm run mcp:dev
```

---

## Security & Privacy

- **Local-first & read-only**: Runs on your machine with zero write operations, zero accounts, and zero API keys.
- **Strict SSRF protection**: `read_dsh_doc` and `dsh://doc/{+path}` enforce an exact `https://deepseekdsh.com` origin allowlist and reject protocol-relative or foreign URLs.
- **Secret scrubbing**: `convert_mcp_to_dsh_yaml` rejects embedded URL credentials (`https://user:pass@...`, `?api_key=...`) and replaces raw env/header secrets with `${credential:...}` placeholders.
- **Privacy-preserving cache**: Only the two public language search indices (`en`, `zh`) are cached in memory (max 60s, honoring `Cache-Control` and `Age`); user search queries and pasted error logs are never cached.
- See [SECURITY.md](./SECURITY.md) for responsible disclosure.

---

## Repository Structure

```text
.
├── mcp-server/
│   ├── src/
│   │   ├── stdio.js          # Local stdio JSON-RPC 2.0 MCP server (recommended)
│   │   ├── index.js          # Core MCP 2025-03-26 handler + optional Cloudflare Worker HTTP entrypoint
│   │   ├── search.js         # CJK bigram search, synonyms, stack-trace signature extractor & TTL cache
│   │   ├── markdown.js       # HTML <main> -> structured Markdown converter & origin allowlist
│   │   └── converter.js      # Safe MCP JSON -> DSH cordis.patch.yml converter
│   ├── test/
│   │   ├── mcp.test.mjs      # Protocol, HTTP, tools, resources, prompts, cache & stdio tests
│   │   ├── converter.test.mjs# Security & edge-case tests for YAML conversion
│   │   └── skill-cli.test.mjs# Self-contained check, SKILL.md validation & Skill/MCP parity tests
│   ├── bench/search.mjs      # Live search latency benchmark
│   └── wrangler.toml         # Optional Cloudflare Workers self-hosting configuration
├── skills/deepseekdsh-docs/
│   ├── SKILL.md              # Agent Skill instructions & routing table
│   ├── references/
│   │   └── quick-reference.md# Offline $DSH_HOME paths & top error slug cheat sheet
│   └── scripts/query-dsh.mjs # 100% self-contained zero-dependency CLI
├── server.json               # MCP server descriptor
└── .github/workflows/        # Multi-Node CI (18/20/22) & weekly live smoke check
```

## Links

- Documentation & Guides: [https://deepseekdsh.com](https://deepseekdsh.com) ([中文版](https://deepseekdsh.com/zh))
- Agent Skill & MCP Setup Guide: [https://deepseekdsh.com/tools/agent-skill-mcp](https://deepseekdsh.com/tools/agent-skill-mcp)
- Browser MCP Config Converter: [https://deepseekdsh.com/tools/mcp-config-converter](https://deepseekdsh.com/tools/mcp-config-converter)
- Machine-Readable Site Index: [https://deepseekdsh.com/llms.txt](https://deepseekdsh.com/llms.txt)
- Changelog: [CHANGELOG.md](./CHANGELOG.md) · Contributing: [CONTRIBUTING.md](./CONTRIBUTING.md)

## License

[MIT](./LICENSE)
