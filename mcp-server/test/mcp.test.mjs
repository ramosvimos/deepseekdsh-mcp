import test from "node:test";
import assert from "node:assert/strict";
import worker, { handleJsonRpcMessage } from "../src/index.js";

test("GET /health returns server info and 4 tools", async () => {
  const res = await worker.fetch(new Request("https://mcp.deepseekdsh.com/health"));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.endpoint, "/mcp");
  assert.deepEqual(body.tools, [
    "search_dsh_docs",
    "diagnose_dsh_error",
    "get_dsh_release_status",
    "convert_mcp_to_dsh_yaml",
  ]);
});

test("POST /mcp initialize and tools/list", async () => {
  const init = await handleJsonRpcMessage({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1.0" } },
  });
  assert.equal(init.result.serverInfo.name, "deepseekdsh-mcp");

  const list = await handleJsonRpcMessage({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert.equal(list.result.tools.length, 4);
});

test("convert_mcp_to_dsh_yaml converts stdio and remote servers safely", async () => {
  const input = JSON.stringify({
    mcpServers: {
      docs: {
        type: "http",
        url: "https://mcp.deepseekdsh.com/mcp",
        headers: { Authorization: "Bearer super-secret-token" },
      },
    },
  });
  const resp = await handleJsonRpcMessage({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "convert_mcp_to_dsh_yaml", arguments: { mcp_json: input } },
  });
  assert.equal(resp.result.isError, undefined);
  const text = resp.result.content[0].text;
  assert.match(text, /transport: "streamable-http"/);
  assert.match(text, /\$\{credential:/);
  assert.doesNotMatch(text, /super-secret-token/);
});

test("search_dsh_docs and diagnose_dsh_error hit live deepseekdsh.com", async () => {
  const searchResp = await handleJsonRpcMessage({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "search_dsh_docs", arguments: { query: "mcp", lang: "zh", limit: 3 } },
  });
  assert.equal(searchResp.result.isError, undefined);
  assert.match(searchResp.result.content[0].text, /https:\/\/deepseekdsh\.com\/zh\//);

  const diagResp = await handleJsonRpcMessage({
    jsonrpc: "2.0",
    id: 5,
    method: "tools/call",
    params: { name: "diagnose_dsh_error", arguments: { error_text: "EADDRINUSE 3080", lang: "en", limit: 3 } },
  });
  assert.equal(diagResp.result.isError, undefined);
  assert.match(diagResp.result.content[0].text, /https:\/\/deepseekdsh\.com\/errors\//);
});
