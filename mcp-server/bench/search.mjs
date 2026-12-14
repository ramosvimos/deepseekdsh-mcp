// Run against the in-process Worker or a fresh local Wrangler server (pass its port).
// Both modes use the real public indexes. Never run this as a timing assertion in CI.
import assert from "node:assert/strict";
import worker from "../src/index.js";

const port = process.argv[2];
if (port) assert.match(port, /^\d+$/);
const endpoint = port ? `http://127.0.0.1:${port}/mcp` : "http://127.0.0.1/mcp";
const cases = [
  ["zh", "MCP"],
  ["en", "docker"],
  ["en", "EADDRINUSE 3080", true],
  ["zh", "怎么配置api密钥"],
  ["zh", "MISSING_CREDENTIAL", true],
  ["en", "codex"],
  ["zh", "飞书插件"],
  ["en", "EACCES", true],
  ["zh", "pnpm zod", true],
  ["en", "custom provider"],
  ["zh", "Windows"],
  ["en", "MCP"],
  ["en", "SSH"],
  ["zh", "Web UI"],
];

const samples = [];
for (const [id, [lang, term, diagnose]] of cases.entries()) {
  const params = {
    name: diagnose ? "diagnose_dsh_error" : "search_dsh_docs",
    arguments: { lang, [diagnose ? "error_text" : "query"]: term },
  };
  const start = performance.now();
  const request = new Request(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params }),
  });
  const response = port ? await fetch(request) : await worker.fetch(request);
  const body = await response.json();
  const ms = performance.now() - start;
  assert.equal(response.status, 200);
  assert.equal(body.id, id);
  assert.match(body.result.content[0].text, /URL: https:\/\/deepseekdsh\.com\//);
  samples.push(ms);
  console.log(lang, term, ms.toFixed(3), "ms");
}

const warm = samples.slice(2).sort((a, b) => a - b);
const mid = warm.length / 2;
console.log({
  mode: port ? "local HTTP" : "in process",
  firstPerLanguageMs: samples.slice(0, 2),
  warmMedianMs: (warm[mid - 1] + warm[mid]) / 2,
  totalMs: samples.reduce((sum, ms) => sum + ms, 0),
});
