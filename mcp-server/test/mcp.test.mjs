import test from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import worker, { handleJsonRpcMessage } from "../src/index.js";
import { clearSearchIndexCache } from "../src/search.js";
import { startStdioServer } from "../src/stdio.js";

function rpc(id, method, params) {
  return { jsonrpc: "2.0", ...(id !== undefined ? { id } : {}), method, ...(params !== undefined ? { params } : {}) };
}

function searchMessage(id, lang, term, extra = {}, diagnose = false) {
  return rpc(id, "tools/call", {
    name: diagnose ? "diagnose_dsh_error" : "search_dsh_docs",
    arguments: { lang, [diagnose ? "error_text" : "query"]: term, ...extra },
  });
}

test("HTTP transport endpoints: GET/HEAD health, CORS, 405 on GET /mcp, 204 on DELETE /mcp", async () => {
  const healthRes = await worker.fetch(new Request("https://mcp.deepseekdsh.com/health"));
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.ok, true);
  assert.equal(health.endpoint, "/mcp");
  assert.equal(health.tools.length, 5);
  assert.ok(health.tools.includes("read_dsh_doc"));
  assert.ok(health.resources.includes("dsh://llms.txt"));
  assert.ok(health.prompts.includes("troubleshoot_dsh_error"));

  const headRes = await worker.fetch(new Request("https://mcp.deepseekdsh.com/health", { method: "HEAD" }));
  assert.equal(headRes.status, 200);
  assert.equal(await headRes.text(), "");

  const optRes = await worker.fetch(new Request("https://mcp.deepseekdsh.com/mcp", { method: "OPTIONS" }));
  assert.equal(optRes.status, 204);
  assert.match(optRes.headers.get("access-control-allow-headers"), /MCP-Protocol-Version/);

  const getMcp = await worker.fetch(new Request("https://mcp.deepseekdsh.com/mcp", { method: "GET" }));
  assert.equal(getMcp.status, 405);
  assert.match(getMcp.headers.get("allow"), /POST/);

  const delMcp = await worker.fetch(new Request("https://mcp.deepseekdsh.com/mcp", { method: "DELETE" }));
  assert.equal(delMcp.status, 204);

  const notFound = await worker.fetch(new Request("https://mcp.deepseekdsh.com/nope"));
  assert.equal(notFound.status, 404);
});

test("JSON-RPC 2.0 handshake, version negotiation, notifications, empty batch, and errors", async () => {
  const init2025 = await handleJsonRpcMessage(rpc(1, "initialize", { protocolVersion: "2025-03-26" }));
  assert.equal(init2025.result.protocolVersion, "2025-03-26");
  assert.equal(init2025.result.serverInfo.name, "deepseekdsh-mcp");
  assert.ok(init2025.result.capabilities.tools);
  assert.ok(init2025.result.capabilities.resources);
  assert.ok(init2025.result.capabilities.prompts);
  assert.match(init2025.result.instructions, /deepseekdsh\.com/);

  const init2024 = await handleJsonRpcMessage(rpc(2, "initialize", { protocolVersion: "2024-11-05" }));
  assert.equal(init2024.result.protocolVersion, "2024-11-05");

  const notif = await handleJsonRpcMessage(rpc(undefined, "notifications/initialized"));
  assert.equal(notif, null);

  const notifHttp = await worker.fetch(
    new Request("https://mcp.deepseekdsh.com/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
    }),
  );
  assert.equal(notifHttp.status, 202);

  const emptyBatch = await worker.fetch(
    new Request("https://mcp.deepseekdsh.com/mcp", {
      method: "POST",
      body: "[]",
    }),
  );
  assert.equal(emptyBatch.status, 400);
  const emptyBatchBody = await emptyBatch.json();
  assert.equal(emptyBatchBody.error.code, -32600);

  const badJson = await worker.fetch(
    new Request("https://mcp.deepseekdsh.com/mcp", { method: "POST", body: "{not json" }),
  );
  assert.equal(badJson.status, 400);
  assert.equal((await badJson.json()).error.code, -32700);

  const oversized = await worker.fetch(
    new Request("https://mcp.deepseekdsh.com/mcp", { method: "POST", body: "a".repeat(300_000) }),
  );
  assert.equal(oversized.status, 413);

  const list = await handleJsonRpcMessage(rpc(3, "tools/list"));
  assert.equal(list.result.tools.length, 5);
  for (const tool of list.result.tools) {
    assert.equal(tool.annotations?.readOnlyHint, true, `${tool.name} should declare readOnlyHint: true`);
    assert.equal(tool.annotations?.destructiveHint, false);
  }
});

test("CJK queries without spaces, synonym expansion, category filter, and cross-lang fallback", async (t) => {
  clearSearchIndexCache();
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.endsWith("/zh")) {
      return Response.json([
        {
          href: "/zh/guides/api-keys",
          title: "配置 DeepSeek API 密钥",
          description: "使用 .credentials.yaml 安全保存 API Key。",
          category: "入门安装",
          keywords: ["API Key", "MISSING_CREDENTIAL"],
        },
        {
          href: "/zh/deepseek-harness-feishu",
          title: "飞书插件配置指南",
          description: "使用 dsh-im 接入飞书机器人。",
          category: "社区插件",
          keywords: ["Feishu", "Lark"],
        },
      ]);
    }
    if (url.endsWith("/en")) {
      return Response.json([
        {
          href: "/benchmarks/coding-ai",
          title: "Coding AI Benchmark 2026",
          description: "Reproducible DSH coding benchmark across DeepSeek, GPT, Claude, and Gemini.",
          category: "Benchmarks",
          keywords: ["benchmark", "coding"],
        },
      ]);
    }
    return Response.json([]);
  });

  // Chinese query with no spaces
  const zhRes = await handleJsonRpcMessage(searchMessage(1, "zh", "怎么配置api密钥"));
  assert.match(zhRes.result.content[0].text, /\/zh\/guides\/api-keys/);

  // Synonym query ("lark" -> hits "飞书")
  const synRes = await handleJsonRpcMessage(searchMessage(2, "zh", "lark"));
  assert.match(synRes.result.content[0].text, /\/zh\/deepseek-harness-feishu/);

  // Category filter
  const catRes = await handleJsonRpcMessage(searchMessage(3, "zh", "api", { category: "社区插件" }));
  assert.match(catRes.result.content[0].text, /No matches found/);

  // Cross-language fallback: zh index has no "benchmark", automatically checks en
  const fallbackRes = await handleJsonRpcMessage(searchMessage(4, "zh", "benchmark"));
  assert.match(fallbackRes.result.content[0].text, /fallback matches from 'en'/);
  assert.match(fallbackRes.result.content[0].text, /\/benchmarks\/coding-ai/);
});

test("diagnose_dsh_error strips stack-trace noise and optionally inlines the #1 Markdown fix guide", async (t) => {
  clearSearchIndexCache();
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url.endsWith("/en")) {
      return Response.json([
        {
          href: "/guides/docker",
          title: "Docker Guide",
          description: "Run Node.js server in Docker container",
          category: "Guides",
        },
        {
          href: "/errors/port-3080-in-use",
          title: "EADDRINUSE: address already in use 127.0.0.1:3080 — Fix",
          description: "Identify listening process or start DSH on another port.",
          category: "Errors",
          keywords: ["EADDRINUSE", "3080"],
        },
      ]);
    }
    if (url.endsWith("/en_extra")) return Response.json([]);
    if (url === "https://deepseekdsh.com/errors/port-3080-in-use") {
      return new Response(
        `<html><head><title>Fix EADDRINUSE 3080</title></head><body><main>
          <h1>EADDRINUSE on 127.0.0.1:3080</h1>
          <p>Check the listening process:</p>
          <pre><code class="language-bash">lsof -i :3080</code></pre>
        </main></body></html>`,
        { headers: { "content-type": "text/html" } },
      );
    }
    return new Response("Not Found", { status: 404 });
  });

  const stackTrace = [
    "\u001b[31mError: listen EADDRINUSE: address already in use 127.0.0.1:3080\u001b[0m",
    "    at Server.setupListenHandle [as _listen2] (node:net:1898:16)",
    "    at listenInCluster (node:net:1946:12)",
    "    at /Users/dev/project/node_modules/dsh/dist/server.mjs:42:11",
  ].join("\n");

  const diag = await handleJsonRpcMessage(searchMessage(1, "en", stackTrace, { include_top_guide: true }, true));
  const text = diag.result.content[0].text;
  assert.equal(diag.result.isError, undefined);
  assert.match(text, /Detected error signatures:.*port-3080-in-use/);
  assert.match(text, /1\. EADDRINUSE: address already in use/);
  assert.match(text, /## Top Fix Guide:/);
  assert.match(text, /```bash\nlsof -i :3080\n```/);
});

test("read_dsh_doc extracts structured Markdown with section filtering and blocks SSRF origins", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    assert.equal(url, "https://deepseekdsh.com/zh/deepseek-harness-mcp");
    return new Response(
      `<!doctype html><html><head><title>DSH MCP &amp; Setup</title></head><body>
        <nav>Skip Nav</nav>
        <main>
          <h1>DSH MCP Setup</h1>
          <h2>Stdio Transport</h2>
          <p>Use <code>stdio</code> for local servers.</p>
          <h2>Streamable HTTP</h2>
          <p>Edit <code>$DSH_HOME/profiles/&lt;name&gt;/cordis.patch.yml</code>. See <a href="/tools/agent-skill-mcp">the guide</a>.</p>
          <pre><code class="language-yaml">- insert:\n    - id: "mcp-deepseekdsh"</code></pre>
          <table><tr><th>Field</th><th>Value</th></tr><tr><td>url</td><td>https://mcp.deepseekdsh.com/mcp</td></tr></table>
          <h2>Troubleshooting</h2>
          <p>Restart your profile.</p>
        </main>
        <footer>Skip Footer</footer>
      </body></html>`,
      { headers: { "content-type": "text/html" } },
    );
  });

  const ok = await handleJsonRpcMessage(
    rpc(1, "tools/call", {
      name: "read_dsh_doc",
      arguments: { path_or_url: "/zh/deepseek-harness-mcp", section: "Streamable HTTP" },
    }),
  );
  const md = ok.result.content[0].text;
  assert.equal(ok.result.isError, undefined);
  assert.match(md, /# DSH MCP & Setup/);
  assert.match(md, /Section: Streamable HTTP/);
  assert.match(md, /`\$DSH_HOME\/profiles\/<name>\/cordis\.patch\.yml`/);
  assert.match(md, /\[the guide\]\(https:\/\/deepseekdsh\.com\/tools\/agent-skill-mcp\)/);
  assert.match(md, /```yaml\n- insert:/);
  assert.match(md, /\| Field \| Value \|/);
  assert.doesNotMatch(md, /Skip Nav|Skip Footer|Restart your profile/);

  // SSRF / foreign host rejection
  for (const badTarget of ["https://evil.example/secret", "//evil.example/a", "file:///etc/passwd", "http://169.254.169.254/latest"]) {
    const blocked = await handleJsonRpcMessage(
      rpc(2, "tools/call", { name: "read_dsh_doc", arguments: { path_or_url: badTarget } }),
    );
    assert.equal(blocked.result.isError, true, `Expected ${badTarget} to be blocked`);
  }
});

test("MCP resources and prompts work end-to-end", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) => {
    if (url === "https://deepseekdsh.com/llms.txt") {
      return new Response("# DeepSeekDSH\n- Guide A\n", { headers: { "content-type": "text/plain" } });
    }
    if (url === "https://deepseekdsh.com/guides/docker") {
      return new Response("<html><head><title>Docker</title></head><body><main><h1>Docker</h1><p>Run DSH.</p></main></body></html>");
    }
    return new Response("Not Found", { status: 404 });
  });

  const resList = await handleJsonRpcMessage(rpc(1, "resources/list"));
  assert.equal(resList.result.resources.length, 3);

  const tplList = await handleJsonRpcMessage(rpc(2, "resources/templates/list"));
  assert.equal(tplList.result.resourceTemplates[0].uriTemplate, "dsh://doc/{+path}");

  const llms = await handleJsonRpcMessage(rpc(3, "resources/read", { uri: "dsh://llms.txt" }));
  assert.match(llms.result.contents[0].text, /# DeepSeekDSH/);

  const docRes = await handleJsonRpcMessage(rpc(4, "resources/read", { uri: "dsh://doc/guides/docker" }));
  assert.match(docRes.result.contents[0].text, /# Docker/);

  const badRes = await handleJsonRpcMessage(rpc(5, "resources/read", { uri: "https://evil.com/x" }));
  assert.equal(badRes.error.code, -32602);

  const promptList = await handleJsonRpcMessage(rpc(6, "prompts/list"));
  assert.equal(promptList.result.prompts.length, 3);

  const prompt = await handleJsonRpcMessage(
    rpc(7, "prompts/get", {
      name: "troubleshoot_dsh_error",
      arguments: { error_text: "MISSING_CREDENTIAL", os: "macOS", lang: "en" },
    }),
  );
  assert.match(prompt.result.messages[0].content.text, /MISSING_CREDENTIAL/);
  assert.match(prompt.result.messages[0].content.text, /macOS/);

  const badPrompt = await handleJsonRpcMessage(rpc(8, "prompts/get", { name: "troubleshoot_dsh_error", arguments: {} }));
  assert.equal(badPrompt.error.code, -32602);
});

test("a batch shares public indexes per language while ranking each request independently", async (t) => {
  clearSearchIndexCache();
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url) => {
    requests.push(url);
    const key = new URL(url).pathname.split("/").pop();
    const path = key.startsWith("zh") ? "/zh" : "";
    const first = { href: path + "/setup/mcp", title: "MCP setup" };
    return Response.json(
      key.endsWith("_extra")
        ? { value: [{ ...first, title: "Duplicate MCP" }, { href: path + "/errors/mcp", title: "MCP error" }] }
        : [first, { href: path + "/tools", title: "Tools", keywords: ["Docker"] }],
    );
  });
  const payload = [searchMessage(1, "zh", "mcp"), searchMessage(2, "zh", "MCP", {}, true), searchMessage(3, "en", "docker")];
  const res = await worker.fetch(new Request("https://example.com/mcp", { method: "POST", body: JSON.stringify(payload) }));
  const results = await res.json();
  assert.deepEqual(results.map((item) => item.id), [1, 2, 3]);
  const [setup, error, tools] = results.map((item) => item.result.content[0].text);
  assert.match(setup, /1\. MCP setup\n.*\/zh\/setup/);
  assert.doesNotMatch(setup, /Duplicate/);
  assert.match(error, /1\. MCP error\n.*\/zh\/errors\/mcp/);
  assert.match(tools, /deepseekdsh\.com\/tools/);
  const next = await handleJsonRpcMessage(searchMessage(4, "zh", "docker"));
  assert.match(next.result.content[0].text, /\/zh\/tools/);
  assert.deepEqual(
    requests.sort(),
    ["en", "en_extra", "zh", "zh_extra"].map((key) => `https://deepseekdsh.com/_d/site_search/${key}`),
  );
});

test("both index parts must remain fresh and the local lifetime is at most 60 seconds", async (t) => {
  clearSearchIndexCache();
  let now = 100_000;
  t.mock.method(Date, "now", () => now);
  let version = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    if (!url.endsWith("_extra")) version++;
    const aging = version === 1 && url.endsWith("_extra");
    return Response.json(url.endsWith("_extra") ? [] : [{ href: "/guide", title: "Guide " + version }], {
      headers: { "cache-control": aging ? "public, max-age=10" : "public, max-age=300", age: aging ? "8" : "0" },
    });
  });
  const search = async () => (await handleJsonRpcMessage(searchMessage(1, "en", "guide"))).result.content[0].text;
  assert.match(await search(), /Guide 1/);
  now += 1999;
  assert.match(await search(), /Guide 1/);
  now += 1;
  assert.match(await search(), /Guide 2/);
  now += 60_000;
  assert.match(await search(), /Guide 3/);
});

test("incomplete and uncacheable feeds are retried without poisoning later searches", async (t) => {
  clearSearchIndexCache();
  let attempts = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    if (!url.endsWith("_extra")) return Response.json([{ href: "/setup", title: "MCP setup" }]);
    attempts++;
    if (attempts === 1) throw new Error("offline");
    if (attempts === 2) return new Response(null, { status: 502 });
    if (attempts === 3) return Response.json({ invalid: true });
    return Response.json([{ href: "/extra", title: "MCP extra " + attempts }], {
      headers: { "cache-control": attempts === 4 ? "no-store" : "public, max-age=60" },
    });
  });
  const search = async () => (await handleJsonRpcMessage(searchMessage(1, "en", "mcp"))).result.content[0].text;
  for (let i = 0; i < 3; i++) assert.match(await search(), /MCP setup/);
  assert.match(await search(), /extra 4/);
  assert.match(await search(), /extra 5/);
  assert.match(await search(), /extra 5/);
  assert.equal(attempts, 5);
});

test("local stdio transport processes newline-delimited JSON-RPC messages", async () => {
  const input = new PassThrough();
  const output = new PassThrough();
  const chunks = [];
  output.on("data", (chunk) => chunks.push(chunk.toString("utf8")));

  const server = startStdioServer({ input, output });
  input.write(`${JSON.stringify(rpc(1, "initialize", { protocolVersion: "2025-03-26" }))}\n`);
  input.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
  input.write(`${JSON.stringify(rpc(2, "ping"))}\n`);
  input.write("{bad json\n");
  input.end();

  await new Promise((resolve) => input.once("end", resolve));
  await server.waitIdle();
  server.close();

  const lines = chunks.join("").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 3); // notification emits no response
  assert.equal(lines[0].id, 1);
  assert.equal(lines[0].result.serverInfo.name, "deepseekdsh-mcp");
  assert.equal(lines[1].id, 2);
  assert.deepEqual(lines[1].result, {});
  assert.equal(lines[2].error.code, -32700);
});
