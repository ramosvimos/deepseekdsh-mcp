# Changelog

All notable changes to this project are documented in this file.

## [2.1.0] - 2026-12-20

### Added
- **Native DeepSeek Harness (`dsh.bundle`) support**: install directly inside DSH Desktop / Web **Plugins → + Add plugin** (`github:ramosvimos/deepseekdsh-mcp`) or via `dsh plugin --profile web add github:ramosvimos/deepseekdsh-mcp` with zero external dependencies and no `allowBuilds` prompt.
- **Automatic dual mounting (`cordis.patch.yml`)**: mounts the keyless `https://mcp.deepseekdsh.com/mcp` Streamable HTTP MCP server (`@deepseek-ai/dsh-mcp-client`) and registers the bundled `deepseekdsh-docs` Skill (`deepseekdsh-mcp/dsh-skill`) on `ctx.skills` simultaneously, plus localized Chinese & English plugin metadata (`locale/zh.json`, `locale/en.json`).

## [2.0.0] - 2026-12-14

### Added
- **`read_dsh_doc` MCP tool** with HTML-to-Markdown conversion (preserving headings, fenced code blocks, tables, inline code, and links), optional `section` heading extraction, and strict `https://deepseekdsh.com` origin allowlisting.
- **MCP Resources & Resource Templates**: `dsh://llms.txt`, `dsh://releases/en`, `dsh://releases/zh`, and `dsh://doc/{+path}`.
- **MCP Prompts**: `troubleshoot_dsh_error`, `setup_dsh_environment`, and `migrate_mcp_to_dsh`.
- **MCP `2025-03-26` Tool Annotations** (`readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`) and server `instructions` in `initialize`.
- **Local stdio MCP transport** (`mcp-server/src/stdio.js` / `npm run mcp:stdio`) compatible with MCP Inspector and stdio-only clients.
- **CJK bigram tokenization, domain synonyms, and cross-language fallback** so Chinese queries without spaces (e.g. `"怎么配置api密钥"`) and bilingual aliases rank accurately.
- **Stack-trace-aware error diagnosis** that strips ANSI escapes and stack frame noise, detects DSH error signatures, and supports `include_top_guide: true` for one-shot diagnosis.
- **`.credentials.yaml` template generation** and actionable error messages in `convert_mcp_to_dsh_yaml`.
- **Skill CLI parity commands**: added `convert`, `topics`, `--section`, `--category`, `--include-top`, and `--json` across all subcommands, plus an offline `references/quick-reference.md` cheat sheet.
- **Cache-aware Worker search index** (max 60s TTL respecting `Cache-Control` / `Age`, request-scoped batch deduplication, and non-poisoning retry on partial/uncacheable feeds).
- **MCP Registry descriptor (`server.json`)**, bilingual `README.md` + `README.zh-CN.md`, multi-Node GitHub Actions CI (`18`/`20`/`22`), and comprehensive offline test suite (17 test cases).

### Fixed
- `HEAD /` and `HEAD /health` now return `200 OK` instead of `404`.
- `GET /mcp` now returns `405 Method Not Allowed` with `Allow: POST, DELETE, OPTIONS` per Streamable HTTP guidance.
- `DELETE /mcp` now returns `204 No Content`.
- Empty JSON-RPC batches (`[]`) now return `-32600 Invalid Request` instead of `202 Accepted`.
- `CORS_HEADERS` now permits `MCP-Protocol-Version` and `Last-Event-ID`.
- Preserved HTML-encoded angle brackets (e.g. `<name>` in `$DSH_HOME/profiles/<name>/cordis.patch.yml`) during Markdown extraction.

## [1.0.0] - 2026-12-04

### Added
- Initial release of `deepseekdsh-docs` Agent Skill and Cloudflare Worker Streamable HTTP MCP server with `search_dsh_docs`, `diagnose_dsh_error`, `get_dsh_release_status`, and `convert_mcp_to_dsh_yaml`.
