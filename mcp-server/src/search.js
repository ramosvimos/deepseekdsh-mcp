export const SITE_ORIGIN = "https://deepseekdsh.com";
export const INDEX_TTL_SECONDS = 60;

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

// Only the two public, language-specific indexes survive between requests.
// Search text and pasted diagnostics never enter the cache.
const searchIndexes = new Map();

export function clearSearchIndexCache() {
  searchIndexes.clear();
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

export function expandSynonyms(tokens) {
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

export function prepareItem(item) {
  const href = String(item.href || "").toLowerCase();
  return {
    item,
    href,
    title: String(item.title || "").toLowerCase(),
    desc: String(item.description || "").toLowerCase(),
    category: String(item.category || "").toLowerCase(),
    keywords: Array.isArray(item.keywords) ? item.keywords.join(" ").toLowerCase() : "",
    isErrorPage:
      href.includes("/errors/") ||
      href.endsWith("/errors") ||
      href.includes("/troubleshooting") ||
      href.includes("/community-errors"),
  };
}

export function scoreItem(
  { title, desc, category, href, keywords, isErrorPage },
  { phrase, tokens, synonyms, signatures, errorBoost },
) {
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
    if (category.includes(token)) score += 3;
  }

  for (const syn of synonyms) {
    if (title.includes(syn)) score += 5;
    if (href.includes(syn)) score += 4;
    if (keywords.includes(syn)) score += 4;
    if (desc.includes(syn)) score += 2;
  }

  if (errorBoost && isErrorPage && score > 0) score += 20;
  return score;
}

export function indexExpiry(headers) {
  const policy = headers.get("cache-control") || "";
  if (/\b(?:no-store|no-cache|private)\b/i.test(policy)) return 0;
  const maxAge = policy.match(/\bmax-age\s*=\s*"?(\d+)/i);
  const ttl = Math.min(INDEX_TTL_SECONDS, Number(maxAge?.[1] ?? INDEX_TTL_SECONDS));
  const age = Math.max(0, Number(headers.get("age") || 0));
  return Date.now() + (ttl - age) * 1000;
}

async function fetchIndexPart(url, userAgent) {
  const res = await fetch(url, {
    headers: { "user-agent": userAgent, accept: "application/json" },
    cf: { cacheEverything: true },
  });
  if (!res.ok) return null;
  const expiresAt = indexExpiry(res.headers);
  const data = await res.json();
  const items = Array.isArray(data) ? data : data?.value;
  return Array.isArray(items) ? { items, expiresAt } : null;
}

export async function loadSearchIndex(lang, userAgent) {
  const safeLang = lang === "en" ? "en" : "zh";
  const cached = searchIndexes.get(safeLang);
  if (cached && cached.expiresAt > Date.now()) return cached.items;

  const url = `${SITE_ORIGIN}/_d/site_search/${safeLang}`;
  const [primary, extra] = await Promise.all([
    fetchIndexPart(url, userAgent),
    fetchIndexPart(`${url}_extra`, userAgent).catch(() => null),
  ]);

  const seen = new Set();
  const merged = [];
  for (const part of [primary, extra]) {
    if (!part) continue;
    for (const item of part.items) {
      if (!item || typeof item.href !== "string" || seen.has(item.href)) continue;
      seen.add(item.href);
      merged.push(prepareItem(item));
    }
  }

  // A partial response can still serve this call, but must be retried next time.
  if (primary && extra && merged.length) {
    const expiresAt = Math.min(primary.expiresAt, extra.expiresAt);
    if (expiresAt > Date.now()) searchIndexes.set(safeLang, { items: merged, expiresAt });
  }
  return merged;
}

export function rankIndex(index, query, { errorBoost = false, limit = 5, category = "" } = {}) {
  const cleaned = errorBoost ? stripTerminalNoise(query) : String(query || "").trim();
  const phrase = cleaned.toLowerCase();
  const tokens = tokenize(cleaned, { dropStackNoise: errorBoost });
  const synonyms = expandSynonyms(tokens);
  const signatures = errorBoost ? extractErrorSignatures(query) : [];
  const catFilter = String(category || "").trim().toLowerCase();

  const matches = [];
  for (const entry of index) {
    if (catFilter && !entry.category.includes(catFilter)) continue;
    const score = scoreItem(entry, { phrase, tokens, synonyms, signatures, errorBoost });
    if (score > 0) matches.push({ item: entry.item, score });
  }

  return {
    signatures,
    results: matches
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ item, score }) => ({
        title: item.title,
        path: item.href.startsWith("/") ? item.href : `/${item.href}`,
        url: `${SITE_ORIGIN}${item.href.startsWith("/") ? item.href : `/${item.href}`}`,
        category: item.category || "",
        description: item.description || "",
        score,
      })),
  };
}

export function formatSearchResultsText(query, lang, results, fallbackPath, { fallbackLangNote = "", signatures = [] } = {}) {
  if (results.length === 0) {
    return `No matches found on ${SITE_ORIGIN} (${lang}) for "${query}".\nFallback guide: ${SITE_ORIGIN}${fallbackPath}`;
  }
  const lines = [`DeepSeekDSH (${lang}) matches for "${query}":`];
  if (fallbackLangNote) lines.push(fallbackLangNote);
  if (signatures.length > 0) lines.push(`Detected error signatures: ${signatures.join(", ")}`);
  lines.push("");
  for (const [idx, r] of results.entries()) {
    lines.push(`${idx + 1}. ${r.title}${r.category ? ` [${r.category}]` : ""}`);
    lines.push(`   URL: ${r.url}`);
    if (r.description) lines.push(`   Summary: ${r.description}`);
  }
  return lines.join("\n");
}
