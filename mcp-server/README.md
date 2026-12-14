# DeepSeekDSH MCP Server (Local Stdio + Optional Self-Hosted Cloudflare Worker)

Zero-dependency MCP `2025-03-26` server exposing **5 read-only tools**, **3 resources + 1 resource template**, and **3 guided prompts** backed by live [deepseekdsh.com](https://deepseekdsh.com) data.

## Capabilities

- **Tools** (all annotated `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`):
  - `search_dsh_docs` — Bilingual EN/ZH search with CJK bigram matching, synonyms, category filter, and cross-language fallback.
  - `read_dsh_doc` — Fetch any `https://deepseekdsh.com` page as structured Markdown with optional `section` filtering.
  - `diagnose_dsh_error` — Stack-trace-aware error signature matching with optional `include_top_guide: true`.
  - `get_dsh_release_status` — Latest CLI npm channels (`latest`/`next`/`alpha`) and Desktop release notes.
  - `convert_mcp_to_dsh_yaml` — Safe MCP JSON → DSH `cordis.patch.yml` + `.credentials.yaml` skeleton.
- **Resources**: `dsh://llms.txt`, `dsh://releases/en`, `dsh://releases/zh`, and template `dsh://doc/{+path}`.
- **Prompts**: `troubleshoot_dsh_error`, `setup_dsh_environment`, `migrate_mcp_to_dsh`.

## Run Locally via Stdio (Recommended)

```bash
cd mcp-server
npm test                                               # Offline unit & protocol tests
npm run stdio                                          # Run over local stdin/stdout
npx @modelcontextprotocol/inspector node src/stdio.js  # Interactive MCP Inspector
npm run bench                                          # Live search latency benchmark
```

## Optional: Self-Host on Your Own Cloudflare Workers

If you want to host a Streamable HTTP endpoint (`POST /mcp`, `GET /health`, CORS) on your own Cloudflare account:

```bash
cd mcp-server
npx wrangler login
npx wrangler deploy
```

### HTTP Endpoints (Self-Hosted Worker)

- `POST /mcp` — Streamable HTTP JSON-RPC 2.0 endpoint (supports single requests, batches, and `202` notifications)
- `DELETE /mcp` — Stateless session termination (`204`)
- `GET /mcp` — Returns `405 Method Not Allowed` with `Allow: POST, DELETE, OPTIONS`
- `GET /health` & `HEAD /health` — Server status, protocol versions, and capabilities discovery
- `OPTIONS *` — CORS preflight (allows `Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID`)
