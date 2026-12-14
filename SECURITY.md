# Security Policy

## Scope & Guarantees

- **Read-only**: All MCP tools, resources, prompts, and Agent Skill CLI commands perform read-only HTTP GET requests against public `https://deepseekdsh.com` endpoints or pure in-memory JSON-to-YAML conversion.
- **Origin allowlist**: Document reading (`read_dsh_doc`, `dsh://doc/{+path}`, and `query-dsh.mjs read`) strictly rejects non-`https://deepseekdsh.com` hosts, protocol-relative URLs, and non-HTTPS schemes.
- **Credential hygiene**: `convert_mcp_to_dsh_yaml` rejects embedded URL credentials and replaces environment variables and header tokens with `${credential:...}` placeholders.
- **No user data caching**: Only the two public site search indices (`en`, `zh`) are cached in Worker memory.

## Reporting a Vulnerability

If you discover a security issue (for example, an SSRF bypass, credential leak in YAML conversion, or Worker DoS vector):

1. **Do not** open a public issue with exploit details.
2. Report privately via [GitHub Security Advisories](https://github.com/ramosvimos/deepseekdsh-mcp/security/advisories/new).
3. Include reproduction steps, expected vs. actual behavior, and affected files.

We aim to acknowledge reports within 72 hours and ship a fix promptly.
