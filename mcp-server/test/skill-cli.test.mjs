import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { convertMcpConfig as mcpConvert } from "../src/converter.js";
import { extractMarkdownPage as mcpExtractMarkdown } from "../src/markdown.js";
import {
  convertMcpConfig as skillConvert,
  extractMarkdownPage as skillExtractMarkdown,
  normalizeSiteUrl,
  parseArgs,
  rankItems,
} from "../../skills/deepseekdsh-docs/scripts/query-dsh.mjs";

const SKILL_DIR = new URL("../../skills/deepseekdsh-docs/", import.meta.url);
const CLI_PATH = fileURLToPath(new URL("../../skills/deepseekdsh-docs/scripts/query-dsh.mjs", import.meta.url));

test("Agent Skill script stays 100% self-contained (zero non-builtin imports)", () => {
  const source = readFileSync(CLI_PATH, "utf8");
  const imports = [...source.matchAll(/^\s*import\s+[\s\S]*?\s+from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
  for (const specifier of imports) {
    assert.ok(specifier.startsWith("node:"), `Skill script must only import Node built-ins, found: ${specifier}`);
  }
});

test("SKILL.md has valid YAML frontmatter matching skill name", () => {
  const skillMd = readFileSync(new URL("SKILL.md", SKILL_DIR), "utf8");
  const fm = skillMd.match(/^---\n([\s\S]*?)\n---/);
  assert.ok(fm, "SKILL.md must begin with YAML frontmatter");
  assert.match(fm[1], /^name:\s*deepseekdsh-docs$/m);
  assert.match(fm[1], /^description:\s*.+/m);
});

test("Skill CLI search, error diagnosis, Markdown extraction, and converter stay in parity with MCP server", () => {
  const sampleItems = [
    {
      href: "/zh/guides/api-keys",
      title: "配置 DeepSeek API 密钥",
      description: "使用 .credentials.yaml 配置密钥。",
      category: "入门安装",
    },
    {
      href: "/errors/port-3080-in-use",
      title: "EADDRINUSE 127.0.0.1:3080 Fix",
      description: "Fix port 3080 conflict.",
      category: "Errors",
    },
  ];

  const cjk = rankItems(sampleItems, "怎么配置api密钥");
  assert.equal(cjk.results[0].path, "/zh/guides/api-keys");

  const diag = rankItems(sampleItems, "Error: listen EADDRINUSE: address already in use 127.0.0.1:3080\n  at Server.listen (node:net:1:1)", {
    errorBoost: true,
  });
  assert.equal(diag.results[0].path, "/errors/port-3080-in-use");

  const html = "<title>Test</title><main><h1>Heading</h1><pre><code class=\"language-bash\">echo hi</code></pre></main>";
  assert.deepEqual(skillExtractMarkdown(html), mcpExtractMarkdown(html));

  const sampleJson = JSON.stringify({
    mcpServers: {
      docs: { type: "http", url: "https://mcp.deepseekdsh.com/mcp" },
      gh: { command: "npx", args: ["-y", "mcp-gh"], env: { TOKEN: "secret" } },
    },
  });
  const a = skillConvert(sampleJson);
  const b = mcpConvert(sampleJson);
  assert.equal(a.ok, true);
  assert.equal(a.yaml, b.yaml);
  assert.deepEqual(a.credentialRefs, b.credentialRefs);
});

test("Skill CLI argument parsing, origin safety, and subprocess execution work offline", () => {
  const parsed = parseArgs(["read", "/zh/guides/docker", "--section", "Install", "--max-chars", "2500", "--json"]);
  assert.deepEqual(parsed.positional, ["read", "/zh/guides/docker"]);
  assert.equal(parsed.flags.section, "Install");
  assert.equal(parsed.flags.maxChars, 2500);
  assert.equal(parsed.flags.json, true);

  assert.equal(normalizeSiteUrl("/zh/guides/docker#top"), "https://deepseekdsh.com/zh/guides/docker");
  assert.throws(() => normalizeSiteUrl("https://evil.example/a"), /Only https:\/\/deepseekdsh\.com/);

  const helpOut = execFileSync(process.execPath, [CLI_PATH, "--help"], { encoding: "utf8" });
  assert.match(helpOut, /Usage:/);
  assert.match(helpOut, /convert/);

  const convertOut = execFileSync(
    process.execPath,
    [CLI_PATH, "convert", '{"mcpServers":{"deepseekdsh":{"type":"http","url":"https://mcp.deepseekdsh.com/mcp"}}}', "--json"],
    { encoding: "utf8" },
  );
  const parsedConvert = JSON.parse(convertOut);
  assert.equal(parsedConvert.ok, true);
  assert.match(parsedConvert.yaml, /streamable-http/);
});
