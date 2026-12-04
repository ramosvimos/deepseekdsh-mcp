#!/usr/bin/env node
/**
 * DeepSeekDSH live documentation query CLI (zero external dependencies, Node >= 18).
 * Queries https://deepseekdsh.com public search index and documentation pages.
 */

const SITE_ORIGIN = "https://deepseekdsh.com";
const USER_AGENT = "deepseekdsh-docs-skill/1.0 (+https://deepseekdsh.com/tools/agent-skill-mcp)";

function printHelp() {
  console.log(`Usage:
  node query-dsh.mjs search <query> [--lang zh|en] [--limit 5] [--json]
  node query-dsh.mjs diagnose <error> [--lang zh|en] [--limit 5] [--json]
  node query-dsh.mjs read <path-or-url> [--max-chars 6000]
  node query-dsh.mjs releases [--lang zh|en] [--max-chars 4500]
`);
}

function parseArgs(argv) {
  const flags = { lang: "zh", limit: 5, json: false, maxChars: 6000 };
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

function tokenize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_-]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function scoreItem(item, query, { errorBoost = false } = {}) {
  const q = query.trim().toLowerCase();
  const tokens = tokenize(q);
  const title = String(item.title || "").toLowerCase();
  const desc = String(item.description || "").toLowerCase();
  const category = String(item.category || "").toLowerCase();
  const href = String(item.href || "").toLowerCase();
  const keywords = Array.isArray(item.keywords)
    ? item.keywords.join(" ").toLowerCase()
    : "";

  let score = 0;
  if (q) {
    if (title.includes(q)) score += 30;
    if (href.includes(q)) score += 24;
    if (keywords.includes(q)) score += 20;
    if (desc.includes(q)) score += 14;
  }

  for (const token of tokens) {
    if (title.includes(token)) score += 10;
    if (href.includes(token)) score += 8;
    if (keywords.includes(token)) score += 7;
    if (desc.includes(token)) score += 4;
    if (category.includes(token)) score += 3;
  }

  if (errorBoost) {
    const isErrorPage =
      href.includes("/errors/") ||
      href.endsWith("/errors") ||
      href.includes("/troubleshooting");
    if (isErrorPage && score > 0) score += 18;
  }

  return score;
}

function formatUrl(href) {
  if (href.startsWith("http://") || href.startsWith("https://")) return href;
  return `${SITE_ORIGIN}${href.startsWith("/") ? href : `/${href}`}`;
}

function decodeEntities(str) {
  return str
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function extractReadablePage(html) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeEntities(titleMatch[1].replace(/\s+/g, " ").trim()) : "";

  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  let body = mainMatch ? mainMatch[1] : html;

  body = body
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, "")
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, "")
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, "")
    .replace(/<(h[1-6]|p|li|tr|div|section|article|pre|blockquote|dt|dd)\b[^>]*>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/t[hd]>/gi, " | ")
    .replace(/<[^>]+>/g, " ");

  const text = decodeEntities(body)
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");

  return { title, text };
}

function normalizeSiteUrl(input) {
  let url;
  if (input.startsWith("http://") || input.startsWith("https://")) {
    url = new URL(input);
  } else {
    url = new URL(input.startsWith("/") ? input : `/${input}`, SITE_ORIGIN);
  }
  if (url.origin !== SITE_ORIGIN) {
    throw new Error(`Only ${SITE_ORIGIN} URLs are supported (received ${url.origin}).`);
  }
  return url.toString();
}

async function cmdSearch(query, flags, { errorBoost = false } = {}) {
  if (!query) {
    console.error("Missing query string.");
    process.exit(1);
  }
  const items = await loadIndex(flags.lang);
  const ranked = items
    .map((item) => ({ item, score: scoreItem(item, query, { errorBoost }) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, flags.limit)
    .map(({ item, score }) => ({
      title: item.title,
      url: formatUrl(item.href),
      path: item.href,
      category: item.category || "",
      description: item.description || "",
      score,
    }));

  if (flags.json) {
    console.log(JSON.stringify({ query, lang: flags.lang, count: ranked.length, results: ranked }, null, 2));
    return;
  }

  if (ranked.length === 0) {
    console.log(`No matches found on ${SITE_ORIGIN} (${flags.lang}) for "${query}".`);
    console.log(`Tip: try switching --lang (${flags.lang === "zh" ? "en" : "zh"}) or check ${SITE_ORIGIN}/${flags.lang === "zh" ? "zh/troubleshooting" : "troubleshooting"}.`);
    return;
  }

  console.log(`DeepSeekDSH results for "${query}" (${flags.lang}):\n`);
  for (const [idx, r] of ranked.entries()) {
    console.log(`${idx + 1}. ${r.title}${r.category ? ` [${r.category}]` : ""}`);
    console.log(`   URL: ${r.url}`);
    if (r.description) console.log(`   Summary: ${r.description}`);
  }
}

async function cmdRead(target, flags) {
  if (!target) {
    console.error("Missing path or URL (e.g. /zh/guides/docker).");
    process.exit(1);
  }
  const url = normalizeSiteUrl(target);
  const res = await fetch(url, {
    headers: { "user-agent": USER_AGENT, accept: "text/html" },
  });
  if (!res.ok) {
    console.error(`Failed to fetch ${url} (HTTP ${res.status}).`);
    process.exit(1);
  }
  const html = await res.text();
  const { title, text } = extractReadablePage(html);
  const clipped =
    text.length > flags.maxChars
      ? `${text.slice(0, flags.maxChars)}\n\n[Truncated at ${flags.maxChars} chars — full guide: ${url}]`
      : text;

  console.log(`# ${title || url}`);
  console.log(`Source: ${url}\n`);
  console.log(clipped);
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
    await cmdRead(path, { ...flags, maxChars: Math.min(flags.maxChars, 4500) });
  } else {
    console.error(`Unknown command: ${command}`);
    printHelp();
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
