#!/usr/bin/env node
/**
 * DeepSeekDSH live documentation & config CLI (self-contained, zero deps, Node >= 18).
 * Queries public https://deepseekdsh.com indices/pages and converts MCP JSON -> DSH YAML.
 */
import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const SITE_ORIGIN = "https://deepseekdsh.com";
const USER_AGENT = "deepseekdsh-docs-skill/2.0 (+https://deepseekdsh.com/tools/agent-skill-mcp)";

const CJK_RUN_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu;
const LATIN_TOKEN_RE = /[a-z0-9][a-z0-9_.-]*/gi;
const ANSI_ESCAPE_RE = /\u001b\[[0-9;]*[a-zA-Z]/g;

const ERROR_SIGNATURES = [
  { pattern: /eaddrinuse|address already in use/i, slugs: ["port-3080-in-use", "eaddrinuse", "3080"] },
  { pattern: /127\.0\.0\.1:3080|localhost:3080/i, slugs: ["localhost-3080-not-opening", "port-3080-in-use", "3080"] },
  { pattern: /eacces|eperm|permission denied/i, slugs: ["workspace-permission-denied", "eacces", "permission"] },
  { pattern: /missing_credential|missing credential|apikeyenv/i, slugs: ["missing-credential", "missing_credential"] },
  { pattern: /unknown_model|unknown model|model not found/i, slugs: ["unknown-model", "unknown_model"] },
  { pattern: /unknown tool/i, slugs: ["unknown-tool", "unknown tool"] },
  { pattern: /\b401\b|authentication failed|unauthorized|invalid api key/i, slugs: ["authentication-failed-401", "401"] },
  { pattern: /npm\.ps1|running scripts is disabled|executionpolicy/i, slugs: ["powershell-script-execution-disabled", "npm.ps1"] },
  { pattern: /cannot find package ['"]?zod['"]?|pnpm[^\n]*zod|typert/i, slugs: ["pnpm-zod", "zod", "pnpm"] },
  { pattern: /['"]?node['"]?\s+is not recognized|node:\s+command not found/i, slugs: ["node-not-recognized"] },
  { pattern: /['"]?n(?:pm|px)['"]?\s+is not recognized|n(?:pm|px):\s+command not found/i, slugs: ["npm-npx-not-recognized"] },
  { pattern: /browser did not open|xdg-open|ssh.*3080/i, slugs: ["browser-did-not-open"] },
  { pattern: /select model|composer disabled|input box disabled/i, slugs: ["select-model-composer-disabled"] },
];

const SYNONYM_MAP = new Map([
  ["apikey", ["api", "credential", "key"]],
  ["api-key", ["api", "credential", "key"]],
  ["密钥", ["api", "credential", "配置"]],
  ["端口", ["3080", "eaddrinuse", "port"]],
  ["wsl", ["windows"]],
  ["mac", ["macos"]],
  ["osx", ["macos"]],
  ["cron", ["scheduled", "schedule"]],
  ["定时", ["scheduled", "cron"]],
  ["计划任务", ["scheduled", "cron"]],
  ["飞书", ["feishu", "lark"]],
  ["feishu", ["lark", "飞书"]],
  ["lark", ["feishu", "飞书"]],
  ["微信", ["wechat"]],
  ["tg", ["telegram"]],
  ["桌面", ["desktop"]],
  ["桌面版", ["desktop"]],
  ["无头", ["headless", "cli"]],
  ["插件", ["plugin", "plugins"]],
  ["技能", ["skill", "skills"]],
  ["费用", ["cost", "pricing"]],
  ["价格", ["cost", "pricing"]],
  ["成本", ["cost", "pricing"]],
  ["yaml", ["cordis", "mcp"]],
  ["cordis.patch.yml", ["mcp", "yaml"]],
]);

const STACK_STOPWORDS = new Set([
  "at", "error", "node", "internal", "modules", "cjs", "esm", "loader", "js", "mjs",
  "ts", "tsx", "line", "column", "file", "async", "object", "function", "anonymous",
  "the", "and", "for", "with", "from", "that", "this", "not", "are", "was", "have",
]);

const NAMED_ENTITIES = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  rarr: "→",
  larr: "←",
  copy: "©",
};

export function printHelp() {
  console.log(`DeepSeekDSH Docs & Config CLI v2.0.0

Usage:
  node query-dsh.mjs search <query> [--lang zh|en] [--category <name>] [--limit 5] [--json]
  node query-dsh.mjs diagnose <error> [--lang zh|en] [--limit 5] [--include-top] [--json]
  node query-dsh.mjs read <path-or-url> [--section <heading>] [--max-chars 6000] [--json]
  node query-dsh.mjs releases [--lang zh|en] [--max-chars 4800] [--json]
  node query-dsh.mjs topics [--lang zh|en] [--json]
  node query-dsh.mjs convert [<json>] [--file <path>] [--json]

Examples:
  node query-dsh.mjs search "怎么配置api密钥" --lang zh
  node query-dsh.mjs diagnose "Error: listen EADDRINUSE: address already in use 127.0.0.1:3080" --lang en --include-top
  node query-dsh.mjs read /zh/deepseek-harness-mcp --section "Streamable HTTP"
  node query-dsh.mjs convert --file claude_desktop_config.json
`);
}

export function parseArgs(argv) {
  const flags = {
    lang: "zh",
    limit: 5,
    json: false,
    maxChars: 6000,
    section: "",
    category: "",
    file: "",
    includeTop: false,
    help: false,
  };
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--lang" && argv[i + 1]) {
      flags.lang = argv[++i].toLowerCase() === "en" ? "en" : "zh";
    } else if (arg === "--limit" && argv[i + 1]) {
      const n = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(n) && n > 0 && n <= 20) flags.limit = n;
    } else if (arg === "--max-chars" && argv[i + 1]) {
      const n = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(n) && n >= 500 && n <= 30000) flags.maxChars = n;
    } else if (arg === "--section" && argv[i + 1]) {
      flags.section = argv[++i];
    } else if (arg === "--category" && argv[i + 1]) {
      flags.category = argv[++i];
    } else if (arg === "--file" && argv[i + 1]) {
      flags.file = argv[++i];
    } else if (arg === "--include-top") {
      flags.includeTop = true;
    } else if (arg === "--json") {
      flags.json = true;
    } else if (arg === "-h" || arg === "--help") {
      flags.help = true;
    } else {
      positional.push(arg);
    }
  }
  return { flags, positional };
}

export function decodeEntities(str) {
  return String(str || "")
    .replace(/&([a-z]+);/gi, (full, name) => NAMED_ENTITIES[name.toLowerCase()] ?? full)
    .replace(/&#x([0-9a-f]+);/gi, (full, hex) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    })
    .replace(/&#([0-9]+);/g, (full, dec) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
    });
}

export function stripTerminalNoise(text) {
  return String(text || "")
    .replace(ANSI_ESCAPE_RE, "")
    .replace(/^\s*at\s+.*$/gm, " ")
    .replace(/(?:node:internal|file:\/\/)[^\s)]+/g, " ")
    .replace(/[A-Za-z]:\\[^\s:)]+(?::\d+:\d+)?/g, " ")
    .replace(/\/[^\s:)]+\.(?:m?js|cjs|ts|tsx)(?::\d+:\d+)?/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractErrorSignatures(text) {
  const clean = String(text || "").replace(ANSI_ESCAPE_RE, "");
  const found = new Set();
  for (const { pattern, slugs } of ERROR_SIGNATURES) {
    if (pattern.test(clean)) {
      for (const slug of slugs) found.add(slug.toLowerCase());
    }
  }
  return [...found];
}

export function tokenize(text, { dropStackNoise = false } = {}) {
  const raw = String(text || "").replace(ANSI_ESCAPE_RE, "").toLowerCase();
  const tokens = new Set();

  for (const match of raw.matchAll(LATIN_TOKEN_RE)) {
    const token = match[0].replace(/^[._-]+|[._-]+$/g, "");
    if (!token) continue;
    if (dropStackNoise && (STACK_STOPWORDS.has(token) || /^\d{1,2}$/.test(token))) continue;
    tokens.add(token);
    if (token.includes(".") || token.includes("-") || token.includes("_")) {
      for (const part of token.split(/[._-]+/)) {
        if (part.length >= 2 && !(dropStackNoise && STACK_STOPWORDS.has(part))) {
          tokens.add(part);
        }
      }
    }
  }

  for (const match of raw.matchAll(CJK_RUN_RE)) {
    const run = match[0];
    if (run.length <= 6) tokens.add(run);
    if (run.length >= 2) {
      for (let i = 0; i < run.length - 1; i += 1) {
        tokens.add(run.slice(i, i + 2));
      }
    } else {
      tokens.add(run);
    }
  }

  return [...tokens].slice(0, 48);
}

function expandSynonyms(tokens) {
  const expanded = new Set();
  for (const token of tokens) {
    const aliases = SYNONYM_MAP.get(token);
    if (!aliases) continue;
    for (const alias of aliases) {
      if (!tokens.includes(alias)) expanded.add(alias);
    }
  }
  return [...expanded];
}

export function rankItems(items, query, { errorBoost = false, limit = 5, category = "" } = {}) {
  const cleaned = errorBoost ? stripTerminalNoise(query) : String(query || "").trim();
  const phrase = cleaned.toLowerCase();
  const tokens = tokenize(cleaned, { dropStackNoise: errorBoost });
  const synonyms = expandSynonyms(tokens);
  const signatures = errorBoost ? extractErrorSignatures(query) : [];
  const catFilter = String(category || "").trim().toLowerCase();

  const matches = [];
  for (const item of items) {
    const title = String(item.title || "").toLowerCase();
    const desc = String(item.description || "").toLowerCase();
    const cat = String(item.category || "").toLowerCase();
    const href = String(item.href || "").toLowerCase();
    const keywords = Array.isArray(item.keywords) ? item.keywords.join(" ").toLowerCase() : "";
    if (catFilter && !cat.includes(catFilter)) continue;

    let score = 0;
    if (phrase && phrase.length <= 120) {
      if (title.includes(phrase)) score += 32;
      if (href.includes(phrase)) score += 26;
      if (keywords.includes(phrase)) score += 22;
      if (desc.includes(phrase)) score += 14;
    }
    for (const sig of signatures) {
      if (href.includes(sig)) score += 42;
      if (title.includes(sig)) score += 30;
      if (keywords.includes(sig)) score += 24;
      if (desc.includes(sig)) score += 14;
    }
    for (const token of tokens) {
      if (title.includes(token)) score += 10;
      if (href.includes(token)) score += 8;
      if (keywords.includes(token)) score += 7;
      if (desc.includes(token)) score += 4;
      if (cat.includes(token)) score += 3;
    }
    for (const syn of synonyms) {
      if (title.includes(syn)) score += 5;
      if (href.includes(syn)) score += 4;
      if (keywords.includes(syn)) score += 4;
      if (desc.includes(syn)) score += 2;
    }
    if (errorBoost && score > 0) {
      const isErrorPage =
        href.includes("/errors/") ||
        href.endsWith("/errors") ||
        href.includes("/troubleshooting") ||
        href.includes("/community-errors");
      if (isErrorPage) score += 20;
    }
    if (score > 0) matches.push({ item, score });
  }

  return {
    signatures,
    results: matches
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ item, score }) => ({
        title: item.title,
        url: formatUrl(item.href),
        path: item.href.startsWith("/") ? item.href : `/${item.href}`,
        category: item.category || "",
        description: item.description || "",
        score,
      })),
  };
}

function formatUrl(href) {
  if (href.startsWith("http://") || href.startsWith("https://")) return href;
  return `${SITE_ORIGIN}${href.startsWith("/") ? href : `/${href}`}`;
}

export function normalizeSiteUrl(input) {
  const raw = String(input || "").trim();
  if (!raw) throw new Error("Missing path or URL (e.g. '/zh/guides/docker').");
  let url;
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    url = new URL(raw);
  } else if (raw.startsWith("//")) {
    throw new Error("Protocol-relative URLs are not allowed.");
  } else {
    url = new URL(raw.startsWith("/") ? raw : `/${raw}`, SITE_ORIGIN);
  }
  if (url.origin !== SITE_ORIGIN) {
    throw new Error(`Only ${SITE_ORIGIN} URLs are supported (received ${url.origin}).`);
  }
  url.hash = "";
  return url.toString();
}

function cleanInlineHtml(fragment) {
  return fragment
    .replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, code) => `\`${code.replace(/<[^>]+>/g, "").trim()}\``)
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
      const text = label.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
      if (!text) return "";
      if (href.startsWith("#") || href.startsWith("javascript:")) return text;
      const resolved = href.startsWith("/") ? `${SITE_ORIGIN}${href}` : href;
      return `[${text}](${resolved})`;
    })
    .replace(/<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_, inner) => `**${inner.replace(/<[^>]+>/g, "").trim()}**`)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export function extractMarkdownPage(html, { maxChars = 6000, section = "" } = {}) {
  const source = String(html || "");
  const titleMatch = source.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/\s+/g, " ").trim()) : "";

  const mainMatch = source.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  let body = (mainMatch ? mainMatch[1] : source)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, "")
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, "")
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, "")
    .replace(/<aside\b[^>]*>[\s\S]*?<\/aside>/gi, "")
    .replace(/<button\b[^>]*>[\s\S]*?<\/button>/gi, "");

  const codeBlocks = [];
  body = body.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/gi, (_, preInner) => {
    const langMatch = preInner.match(/<code\b[^>]*class=["'][^"']*language-([a-z0-9_-]+)/i);
    const lang = langMatch ? langMatch[1] : "";
    const codeText = decodeEntities(preInner.replace(/<[^>]+>/g, "")).replace(/^\n+|\n+$/g, "");
    const idx = codeBlocks.length;
    codeBlocks.push(`\n\`\`\`${lang}\n${codeText}\n\`\`\`\n`);
    return `\n__CODE_BLOCK_${idx}__\n`;
  });

  body = body.replace(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, level, inner) => {
    const text = cleanInlineHtml(inner);
    return text ? `\n\n${"#".repeat(Number(level))} ${text}\n\n` : "\n";
  });

  body = body.replace(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi, (_, rowInner) => {
    const cells = [...rowInner.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((m) =>
      cleanInlineHtml(m[1]).replace(/\|/g, "\\|"),
    );
    return cells.length ? `\n| ${cells.join(" | ")} |\n` : "\n";
  });

  body = body.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_, inner) => {
    const text = cleanInlineHtml(inner);
    return text ? `\n- ${text}\n` : "\n";
  });
  body = body.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => {
    const text = cleanInlineHtml(inner);
    return text ? `\n> ${text}\n` : "\n";
  });

  body = body
    .replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (_, inner) => {
      const text = cleanInlineHtml(inner);
      return text ? `\n${text}\n` : "\n";
    })
    .replace(/<(?:div|section|article|dt|dd|header)\b[^>]*>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  let markdown = decodeEntities(body)
    .split("\n")
    .map((line) => (line.startsWith("__CODE_BLOCK_") ? line.trim() : line.replace(/[ \t]+/g, " ").trim()))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  markdown = markdown.replace(/__CODE_BLOCK_(\d+)__/g, (_, i) => codeBlocks[Number(i)] || "").replace(/\n{3,}/g, "\n\n").trim();

  const sectionQuery = String(section || "").trim().toLowerCase();
  let matchedSection = null;
  if (sectionQuery) {
    const lines = markdown.split("\n");
    let startIdx = -1;
    let startLevel = 7;
    for (let i = 0; i < lines.length; i += 1) {
      const h = lines[i].match(/^(#{1,6})\s+(.+)$/);
      if (h && h[2].toLowerCase().includes(sectionQuery)) {
        startIdx = i;
        startLevel = h[1].length;
        matchedSection = h[2].trim();
        break;
      }
    }
    if (startIdx >= 0) {
      let endIdx = lines.length;
      for (let i = startIdx + 1; i < lines.length; i += 1) {
        const h = lines[i].match(/^(#{1,6})\s+/);
        if (h && h[1].length <= startLevel) {
          endIdx = i;
          break;
        }
      }
      markdown = lines.slice(startIdx, endIdx).join("\n").trim();
    }
  }

  const truncated = markdown.length > maxChars;
  const text = truncated ? `${markdown.slice(0, maxChars)}\n...` : markdown;
  return { title, text, truncated, matchedSection };
}

// --- Self-contained MCP JSON -> DSH cordis.patch.yml converter ---
const MAX_INPUT_LENGTH = 128_000;
const MAX_SERVERS = 32;
const SERVER_NAME = /^[A-Za-z0-9_-]{1,32}$/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const URL_SECRET_KEY = /^(?:key|api[_-]?key|(?:access|refresh|auth|id)[_-]?token|token|password|secret|authorization|auth|signature|sig|x-amz-signature)$/i;
const CONFIG_FIELDS = ["type", "transport", "command", "args", "cwd", "env", "url", "headers"];

function isRecord(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function isString(v) {
  return typeof v === "string" && !/[\u0000\uD800-\uDFFF]/u.test(v);
}
function yamlString(v) {
  return JSON.stringify(v).replace(/[\u007F-\u009F\u2028\u2029]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
}
function parseTransport(v) {
  if (v === "stdio") return "stdio";
  if (v === "http" || v === "streamable-http") return "streamable-http";
  return undefined;
}

export function convertMcpConfig(input) {
  if (typeof input !== "string") return { ok: false, code: "invalid_json" };
  if (input.length > MAX_INPUT_LENGTH) return { ok: false, code: "input_too_large" };
  if (!input.trim()) return { ok: false, code: "empty_input" };

  let parsed;
  try {
    parsed = JSON.parse(input.trim());
  } catch {
    return { ok: false, code: "invalid_json" };
  }
  if (!isRecord(parsed) || !isRecord(parsed.mcpServers)) return { ok: false, code: "invalid_root" };

  const servers = Object.entries(parsed.mcpServers);
  if (servers.length === 0) return { ok: false, code: "empty_servers" };
  if (servers.length > MAX_SERVERS) return { ok: false, code: "too_many_servers" };

  const lines = ["- insert:"];
  const allRefs = new Set();

  for (const [serverIdx, [name, value]] of servers.entries()) {
    const err = (code, field) => ({ ok: false, code, serverIndex: serverIdx + 1, ...(field ? { field } : {}) });
    if (!SERVER_NAME.test(name)) return err("invalid_name");
    if (!isRecord(value)) return err("invalid_server");
    const unknown = Object.keys(value).find((k) => !CONFIG_FIELDS.includes(k));
    if (unknown) return err("unsupported_field", unknown);

    const type = parseTransport(value.type);
    const transportField = parseTransport(value.transport);
    if (value.type !== undefined && !type) return err("unsupported_transport", "type");
    if (value.transport !== undefined && !transportField) return err("unsupported_transport", "transport");
    if (type && transportField && type !== transportField) return err("mixed_transport");
    if (value.command !== undefined && value.url !== undefined) return err("mixed_transport");

    const transport = transportField ?? type ?? (value.url === undefined ? "stdio" : "streamable-http");
    const credentialRefs = new Set();
    const sLines = [
      `    - id: ${yamlString(`mcp-${name}`)}`,
      '      name: "@deepseek-ai/dsh-mcp-client"',
      "      config:",
      `        serverName: ${yamlString(name)}`,
      `        transport: ${yamlString(transport)}`,
    ];

    const appendText = (field, text, indent) => {
      const literal = text.replace(/\$\{credential:([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, ref) => {
        credentialRefs.add(ref);
        return "";
      });
      if (literal.includes("${credential:")) return err("invalid_credential_reference", field);
      sLines.push(indent + yamlString(text));
      return undefined;
    };

    const appendRefs = (field, hints) => {
      if (hints === undefined) return undefined;
      const isEnv = field === "env";
      const invalid = err(isEnv ? "invalid_env" : "invalid_headers", field);
      if (!isRecord(hints)) return invalid;
      const entries = Object.entries(hints);
      if (entries.length === 0) return undefined;
      sLines.push(`        ${field}:`);
      const refName = name.replace(/_/g, "__").replace(/-/g, "_D");
      for (const [idx, [k, hint]] of entries.entries()) {
        if (!(isEnv ? ENV_NAME : HEADER_NAME).test(k) || !isString(hint)) return invalid;
        if (!isEnv && /[\r\n]/.test(hint)) return invalid;
        const auth = !isEnv && /^(?:proxy-)?authorization$/i.test(k);
        const scheme = auth ? /^(Bearer|Basic)[\t ]+(.+)$/i.exec(hint) : null;
        const body = scheme?.[2] ?? hint;
        const ref = /^\$\{(?:(?:credential|env):)?([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(body)?.[1];
        if (!ref && body.startsWith("${credential:")) return err("invalid_credential_reference", field);
        const fName = k.toUpperCase().replace(/[^A-Z0-9_]/g, "_").slice(0, 40);
        const placeholder = ref ?? `MCP_${refName}_${field.toUpperCase()}_${idx + 1}_${fName}`;
        const out = hint === "" ? "" : `${scheme ? `${scheme[1]} ` : ""}\${credential:${placeholder}}`;
        const fail = appendText(field, out, `          ${yamlString(k)}: `);
        if (fail) return fail;
      }
      return undefined;
    };

    if (transport === "stdio") {
      if (value.url !== undefined || value.headers !== undefined) return err("mixed_transport");
      if (!isString(value.command) || !value.command.trim()) return err("invalid_command", "command");
      const cf = appendText("command", value.command, "        command: ");
      if (cf) return cf;
      if (value.args !== undefined) {
        if (!Array.isArray(value.args) || !value.args.every(isString)) return err("invalid_args", "args");
        sLines.push(value.args.length === 0 ? "        args: []" : "        args:");
        for (const a of value.args) {
          const af = appendText("args", a, "          - ");
          if (af) return af;
        }
      }
      if (value.cwd !== undefined) {
        if (!isString(value.cwd) || !value.cwd.trim()) return err("invalid_cwd", "cwd");
        const dw = appendText("cwd", value.cwd, "        cwd: ");
        if (dw) return dw;
      }
      const ef = appendRefs("env", value.env);
      if (ef) return ef;
    } else {
      if (value.command !== undefined || value.args !== undefined || value.cwd !== undefined || value.env !== undefined) {
        return err("mixed_transport");
      }
      if (!isString(value.url) || !/^https?:\/\/[^/?#]/i.test(value.url) || /[\s\\#]/.test(value.url)) {
        return err("invalid_url", "url");
      }
      let parsedUrl;
      try {
        parsedUrl = new URL(value.url);
      } catch {
        return err("invalid_url", "url");
      }
      if (
        parsedUrl.username ||
        parsedUrl.password ||
        [...parsedUrl.searchParams].some(
          ([k, v]) => URL_SECRET_KEY.test(k) && !/^\$\{credential:[A-Za-z_][A-Za-z0-9_]*\}$/.test(v),
        )
      ) {
        return err("url_credentials", "url");
      }
      const uf = appendText("url", value.url, "        url: ");
      if (uf) return uf;
      const hf = appendRefs("headers", value.headers);
      if (hf) return hf;
    }

    if (credentialRefs.size > 0) {
      sLines.splice(2, 0, '      inject: ["credentials"]');
      sLines.push("        expandTemplates: true");
    }
    for (const line of sLines) lines.push(line);
    for (const r of credentialRefs) allRefs.add(r);
  }

  const refs = [...allRefs];
  return {
    ok: true,
    yaml: lines.join("\n") + "\n",
    serverCount: servers.length,
    credentialRefs: refs,
    credentialsTemplate: refs.length ? refs.map((r) => `${r}: "<replace-with-your-secret>"`).join("\n") + "\n" : "",
  };
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.value)) return data.value;
  return null;
}

async function loadIndex(lang) {
  const [primary, extra] = await Promise.all([
    fetchJson(`${SITE_ORIGIN}/_d/site_search/${lang}`),
    fetchJson(`${SITE_ORIGIN}/_d/site_search/${lang}_extra`).catch(() => null),
  ]);
  const seen = new Set();
  const merged = [];
  for (const list of [primary, extra]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item.href !== "string" || seen.has(item.href)) continue;
      seen.add(item.href);
      merged.push(item);
    }
  }
  return merged;
}

async function fetchDoc(target, { maxChars = 6000, section = "" } = {}) {
  const url = normalizeSiteUrl(target);
  const res = await fetch(url, {
    headers: { "user-agent": USER_AGENT, accept: "text/html" },
  });
  if (!res.ok) throw new Error(`Failed to fetch ${url} (HTTP ${res.status}).`);
  const html = await res.text();
  return { url, ...extractMarkdownPage(html, { maxChars, section }) };
}

async function cmdSearch(query, flags, { errorBoost = false } = {}) {
  if (!query) {
    console.error("Missing query string.");
    process.exit(1);
  }
  const items = await loadIndex(flags.lang);
  let { results: ranked, signatures } = rankItems(items, query, {
    errorBoost,
    limit: flags.limit,
    category: errorBoost ? "" : flags.category,
  });
  let activeLang = flags.lang;
  let fallbackUsed = false;

  if (ranked.length === 0 && !flags.category) {
    const altLang = flags.lang === "en" ? "zh" : "en";
    const altItems = await loadIndex(altLang);
    const alt = rankItems(altItems, query, { errorBoost, limit: flags.limit });
    if (alt.results.length > 0) {
      ranked = alt.results;
      signatures = alt.signatures;
      activeLang = altLang;
      fallbackUsed = true;
    }
  }

  let topGuide = null;
  if (errorBoost && flags.includeTop && ranked.length > 0) {
    try {
      topGuide = await fetchDoc(ranked[0].path, { maxChars: 4200 });
    } catch {
      topGuide = null;
    }
  }

  if (flags.json) {
    console.log(
      JSON.stringify(
        {
          query,
          lang: activeLang,
          fallbackUsed,
          signatures,
          count: ranked.length,
          results: ranked,
          ...(topGuide ? { topGuide } : {}),
        },
        null,
        2,
      ),
    );
    return;
  }

  if (ranked.length === 0) {
    console.log(`No matches found on ${SITE_ORIGIN} (${flags.lang}) for "${query}".`);
    console.log(`Fallback guide: ${SITE_ORIGIN}/${flags.lang === "zh" ? "zh/troubleshooting" : "troubleshooting"}`);
    return;
  }

  console.log(`DeepSeekDSH results for "${query}" (${activeLang}):`);
  if (fallbackUsed) console.log(`(No direct matches in '${flags.lang}'; showing fallback matches from '${activeLang}'.)`);
  if (signatures.length > 0) console.log(`Detected error signatures: ${signatures.join(", ")}`);
  console.log("");
  for (const [idx, r] of ranked.entries()) {
    console.log(`${idx + 1}. ${r.title}${r.category ? ` [${r.category}]` : ""}`);
    console.log(`   URL: ${r.url}`);
    if (r.description) console.log(`   Summary: ${r.description}`);
  }
  if (topGuide) {
    console.log(`\n---\n\n## Top Fix Guide: ${topGuide.title || ranked[0].title}\nSource: ${topGuide.url}\n\n${topGuide.text}`);
  }
}

async function cmdRead(target, flags) {
  if (!target) {
    console.error("Missing path or URL (e.g. /zh/guides/docker).");
    process.exit(1);
  }
  const doc = await fetchDoc(target, { maxChars: flags.maxChars, section: flags.section });
  if (flags.json) {
    console.log(JSON.stringify(doc, null, 2));
    return;
  }
  console.log(`# ${doc.title || doc.url}`);
  console.log(`Source: ${doc.url}`);
  if (flags.section) {
    console.log(
      doc.matchedSection
        ? `Section: ${doc.matchedSection}`
        : `Section filter "${flags.section}" did not match a heading; returning full page.`,
    );
  }
  console.log("");
  console.log(doc.text);
  if (doc.truncated) {
    console.log(`\n[Truncated at ${flags.maxChars} chars — full guide: ${doc.url}]`);
  }
}

async function cmdTopics(flags) {
  const items = await loadIndex(flags.lang);
  const counts = new Map();
  for (const item of items) {
    const cat = item.category || "Uncategorized";
    counts.set(cat, (counts.get(cat) || 0) + 1);
  }
  const categories = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([category, count]) => ({ category, count }));

  if (flags.json) {
    console.log(JSON.stringify({ lang: flags.lang, totalPages: items.length, categories }, null, 2));
    return;
  }
  console.log(`DeepSeekDSH topics (${flags.lang}, ${items.length} pages):\n`);
  for (const c of categories) {
    console.log(`- ${c.category} (${c.count})`);
  }
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function cmdConvert(inlineJson, flags) {
  let raw = inlineJson;
  if (flags.file) {
    raw = readFileSync(flags.file, "utf8");
  } else if (!raw && !process.stdin.isTTY) {
    raw = await readStdin();
  }
  const result = convertMcpConfig(raw);
  if (flags.json) {
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exit(1);
    return;
  }
  if (!result.ok) {
    console.error(`Conversion failed (${result.code}${result.field ? ` on field "${result.field}"` : ""}).`);
    console.error(`Interactive converter: ${SITE_ORIGIN}/tools/mcp-config-converter`);
    process.exit(1);
  }
  console.log(`# Converted ${result.serverCount} MCP server(s) to DSH cordis.patch.yml`);
  console.log(result.yaml);
  if (result.credentialRefs.length > 0) {
    console.log(`# Add these keys to $DSH_HOME/.credentials.yaml:\n${result.credentialsTemplate}`);
  }
}

async function main() {
  const { flags, positional } = parseArgs(process.argv.slice(2));
  const [command, ...rest] = positional;

  if (flags.help || !command) {
    printHelp();
    return;
  }

  if (command === "search") {
    await cmdSearch(rest.join(" ").trim(), flags, { errorBoost: false });
  } else if (command === "diagnose") {
    await cmdSearch(rest.join(" ").trim(), flags, { errorBoost: true });
  } else if (command === "read") {
    await cmdRead(rest[0], flags);
  } else if (command === "releases") {
    const path = flags.lang === "en" ? "/releases" : "/zh/releases";
    await cmdRead(path, { ...flags, maxChars: Math.min(flags.maxChars, 4800) });
  } else if (command === "topics") {
    await cmdTopics(flags);
  } else if (command === "convert") {
    await cmdConvert(rest.join(" ").trim(), flags);
  } else {
    console.error(`Unknown command: ${command}`);
    printHelp();
    process.exit(1);
  }
}

function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return import.meta.url === pathToFileURL(process.argv[1]).href;
  }
}

if (isExecutedDirectly()) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
