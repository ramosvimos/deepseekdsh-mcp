import test from "node:test";
import assert from "node:assert/strict";
import { convertMcpConfig } from "../src/converter.js";

test("converts stdio MCP config and scrubs raw env secrets into credential placeholders", () => {
  const raw = JSON.stringify({
    mcpServers: {
      github: {
        command: "npx",
        args: ["-y", "@modelcontextprotocol/server-github"],
        env: {
          GITHUB_PERSONAL_ACCESS_TOKEN: "ghp_super_secret_token_12345",
        },
      },
    },
  });

  const res = convertMcpConfig(raw);
  assert.equal(res.ok, true);
  assert.equal(res.serverCount, 1);
  assert.equal(res.credentialRefs.length, 1);
  assert.doesNotMatch(res.yaml, /ghp_super_secret_token_12345/);
  assert.match(res.yaml, /inject: \["credentials"\]/);
  assert.match(res.yaml, /expandTemplates: true/);
  assert.match(res.yaml, /\$\{credential:MCP_github_ENV_1_GITHUB_PERSONAL_ACCESS_TOKEN\}/);
  assert.match(res.credentialsTemplate, /MCP_github_ENV_1_GITHUB_PERSONAL_ACCESS_TOKEN:/);
});

test("converts streamable-http MCP config and preserves Bearer scheme and existing credential refs", () => {
  const raw = JSON.stringify({
    mcpServers: {
      deepseekdsh: {
        type: "http",
        url: "https://mcp.deepseekdsh.com/mcp",
      },
      custom_api: {
        type: "streamable-http",
        url: "https://api.example.com/mcp",
        headers: {
          Authorization: "Bearer ${credential:MY_API_TOKEN}",
          "X-Api-Key": "raw-secret-key",
        },
      },
    },
  });

  const res = convertMcpConfig(raw);
  assert.equal(res.ok, true);
  assert.equal(res.serverCount, 2);
  assert.deepEqual(res.credentialRefs, ["MY_API_TOKEN", "MCP_custom__api_HEADERS_2_X_API_KEY"]);
  assert.match(res.yaml, /"Authorization": "Bearer \$\{credential:MY_API_TOKEN\}"/);
  assert.doesNotMatch(res.yaml, /raw-secret-key/);
});

test("rejects embedded URL credentials, mixed transports, and unknown fields with clear messages", () => {
  const urlAuth = convertMcpConfig(
    JSON.stringify({ mcpServers: { s: { type: "http", url: "https://user:pass@example.com/mcp" } } }),
  );
  assert.equal(urlAuth.ok, false);
  assert.equal(urlAuth.code, "url_credentials");
  assert.ok(urlAuth.message);

  const urlQuerySecret = convertMcpConfig(
    JSON.stringify({ mcpServers: { s: { type: "http", url: "https://example.com/mcp?api_key=sk-live-123" } } }),
  );
  assert.equal(urlQuerySecret.ok, false);
  assert.equal(urlQuerySecret.code, "url_credentials");

  const urlQuerySafe = convertMcpConfig(
    JSON.stringify({ mcpServers: { s: { type: "http", url: "https://example.com/mcp?api_key=${credential:MY_KEY}" } } }),
  );
  assert.equal(urlQuerySafe.ok, true);
  assert.deepEqual(urlQuerySafe.credentialRefs, ["MY_KEY"]);

  const mixed = convertMcpConfig(
    JSON.stringify({ mcpServers: { s: { command: "npx", url: "https://example.com/mcp" } } }),
  );
  assert.equal(mixed.ok, false);
  assert.equal(mixed.code, "mixed_transport");

  const unknown = convertMcpConfig(
    JSON.stringify({ mcpServers: { s: { command: "npx", dangerFlag: true } } }),
  );
  assert.equal(unknown.ok, false);
  assert.equal(unknown.code, "unsupported_field");
  assert.equal(unknown.field, "dangerFlag");
});
