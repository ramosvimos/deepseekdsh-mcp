# DeepSeekDSH Remote MCP Server (Cloudflare Worker)

Zero-dependency Streamable HTTP MCP server exposing 4 read-only tools backed by live [deepseekdsh.com](https://deepseekdsh.com) data:

- `search_dsh_docs` — Search bilingual EN/ZH DeepSeek Harness guides and return canonical `https://deepseekdsh.com` URLs.
- `diagnose_dsh_error` — Match pasted terminal errors (`EADDRINUSE`, `EACCES`, `MISSING_CREDENTIAL`, `unknown tool`, `pnpm zod`) to exact fix guides.
- `get_dsh_release_status` — Read the latest DSH CLI channels (`latest`/`next`/`alpha`) and Desktop release notes.
- `convert_mcp_to_dsh_yaml` — Convert Claude Desktop / Cursor MCP JSON into safe DSH `cordis.patch.yml` YAML with `${credential:...}` placeholders.

## Local test

```bash
cd mcp-server
npm test
```

## Deploy to Cloudflare Workers

```bash
cd mcp-server
npx wrangler login
npx wrangler deploy
```

After deploying, bind `mcp.deepseekdsh.com` as a Custom Domain in Cloudflare Workers (or uncomment `routes` in `wrangler.toml` and re-run `npx wrangler deploy`).

## Connect from MCP clients

### Cursor / Claude Desktop (`mcpServers` JSON)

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

### DeepSeek Harness (`cordis.patch.yml`)

```yaml
- insert:
    - id: "mcp-deepseekdsh"
      name: "@deepseek-ai/dsh-mcp-client"
      config:
        serverName: "deepseekdsh"
        transport: "streamable-http"
        url: "https://mcp.deepseekdsh.com/mcp"
```
