import { convertMcpConfig } from "./converter.js";

const SITE_ORIGIN = "https://deepseekdsh.com";
const SERVER_INFO = {
  name: "deepseekdsh-mcp",
  version: "1.0.0",
};
const PROTOCOL_VERSION = "2025-03-26";
const USER_AGENT = "deepseekdsh-mcp/1.0 (+https://deepseekdsh.com/tools/agent-skill-mcp)";

const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "Content-Type, Accept, Mcp-Session-Id",
};

const TOOLS = [
  {
    name: "search_dsh_docs",
    description:
      "Search DeepSeekDSH (deepseekdsh.com) bilingual documentation, setup guides, provider configs, Docker, scheduled tasks, and tools. Always returns canonical https://deepseekdsh.com URLs.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search keywords (e.g. 'docker', 'scheduled tasks', 'configure deepseek api', 'skills').",
        },
        lang: {
          type: "string",
          enum: ["zh", "en"],
          default: "zh",
          description: "Documentation language: 'zh' (Simplified Chinese) or 'en' (English).",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 10,
          default: 5,
          description: "Maximum number of results to return.",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "diagnose_dsh_error",
    description:
      "Match a DeepSeek Harness (DSH) terminal error message (such as EADDRINUSE, EACCES, MISSING_CREDENTIAL, unknown tool, pnpm zod) to the exact troubleshooting and fix guide on deepseekdsh.com.",
    inputSchema: {
      type: "object",
      properties: {
        error_text: {
          type: "string",
          description: "Exact error text, error code, or symptom from the terminal or Web UI.",
        },
        lang: {
          type: "string",
          enum: ["zh", "en"],
          default: "zh",
          description: "Preferred guide language: 'zh' or 'en'.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 8,
          default: 5,
        },
      },
      required: ["error_text"],
    },
  },
  {
    name: "get_dsh_release_status",
    description:
      "Fetch the latest DeepSeek Harness (DSH) CLI npm channels (latest, next, alpha) and Desktop release notes from deepseekdsh.com/releases.",
    inputSchema: {
      type: "object",
      properties: {
        lang: {
          type: "string",
          enum: ["zh", "en"],
          default: "zh",
          description: "Release notes language: 'zh' or 'en'.",
        },
      },
    },
  },
  {
    name: "convert_mcp_to_dsh_yaml",
    description:
      "Convert a standard Claude Desktop or Cursor MCP JSON config ({ mcpServers: { ... } }) into a safe DeepSeek Harness (DSH) cordis.patch.yml profile snippet with ${credential:...} placeholders.",
    inputSchema: {
      type: "object",
      properties: {
        mcp_json: {
          type: "string",
          description: "Raw JSON string containing a top-level mcpServers object.",
        },
      },
      required: ["mcp_json"],
    },
  },
];

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
    },
  });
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
  const q = String(query || "").trim().toLowerCase();
  const tokens = tokenize(q);
  const title = String(item.title || "").toLowerCase();
  const desc = String(item.description || "").toLowerCase();
  const category = String(item.category || "").toLowerCase();
  const href = String(item.href || "").toLowerCase();
  const keywords = Array.isArray(item.keywords) ? item.keywords.join(" ").toLowerCase() : "";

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
      href.includes("/errors/") || href.endsWith("/errors") || href.includes("/troubleshooting");
    if (isErrorPage && score > 0) score += 18;
  }
  return score;
}

function decodeEntities(str) {
  return str
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}

function extractMainText(html, maxChars = 4200) {
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const raw = (mainMatch ? mainMatch[1] : html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, "")
    .replace(/<footer\b[^>]*>[\s\S]*?<\/footer>/gi, "")
    .replace(/<nav\b[^>]*>[\s\S]*?<\/nav>/gi, "")
    .replace(/<(h[1-6]|p|li|tr|div|section|article|pre|blockquote)\b[^>]*>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/t[hd]>/gi, " | ")
    .replace(/<[^>]+>/g, " ");

  const text = decodeEntities(raw)
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean)
    .join("\n");

  return text.length > maxChars ? `${text.slice(0, maxChars)}\n...` : text;
}

async function fetchJson(url) {
  const res = await fetch(url, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
    cf: { cacheTtl: 300, cacheEverything: true },
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (Array.isArray(data)) return data;
  if (data && Array.isArray(data.value)) return data.value;
  return null;
}

async function loadSearchIndex(lang) {
  const safeLang = lang === "en" ? "en" : "zh";
  const [primary, extra] = await Promise.all([
    fetchJson(`${SITE_ORIGIN}/_d/site_search/${safeLang}`),
    fetchJson(`${SITE_ORIGIN}/_d/site_search/${safeLang}_extra`).catch(() => null),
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

function formatResultsText(query, lang, results, fallbackPath) {
  if (results.length === 0) {
    return `No matches found on ${SITE_ORIGIN} (${lang}) for "${query}".\nFallback guide: ${SITE_ORIGIN}${fallbackPath}`;
  }
  const lines = [`DeepSeekDSH (${lang}) matches for "${query}":`, ""];
  for (const [idx, r] of results.entries()) {
    lines.push(`${idx + 1}. ${r.title}${r.category ? ` [${r.category}]` : ""}`);
    lines.push(`   URL: ${r.url}`);
    if (r.description) lines.push(`   Summary: ${r.description}`);
  }
  return lines.join("\n");
}

async function callTool(name, args = {}) {
  const lang = args.lang === "en" ? "en" : "zh";

  if (name === "search_dsh_docs" || name === "diagnose_dsh_error") {
    const isError = name === "diagnose_dsh_error";
    const query = String(isError ? args.error_text || "" : args.query || "").trim();
    if (!query) {
      return {
        isError: true,
        content: [{ type: "text", text: `Missing required parameter: ${isError ? "error_text" : "query"}.` }],
      };
    }
    const limit = Math.min(Math.max(Number(args.limit) || 5, 1), isError ? 8 : 10);
    const index = await loadSearchIndex(lang);
    const ranked = index
      .map((item) => ({ item, score: scoreItem(item, query, { errorBoost: isError }) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ item }) => ({
        title: item.title,
        url: `${SITE_ORIGIN}${item.href.startsWith("/") ? item.href : `/${item.href}`}`,
        category: item.category || "",
        description: item.description || "",
      }));

    const fallback = lang === "en" ? "/troubleshooting" : "/zh/troubleshooting";
    return {
      content: [{ type: "text", text: formatResultsText(query, lang, ranked, fallback) }],
    };
  }

  if (name === "get_dsh_release_status") {
    const path = lang === "en" ? "/releases" : "/zh/releases";
    const url = `${SITE_ORIGIN}${path}`;
    const res = await fetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "text/html" },
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    if (!res.ok) {
      return {
        isError: true,
        content: [{ type: "text", text: `Failed to fetch ${url} (HTTP ${res.status}).` }],
      };
    }
    const html = await res.text();
    const summary = extractMainText(html, 4200);
    return {
      content: [{ type: "text", text: `Source: ${url}\n\n${summary}` }],
    };
  }

  if (name === "convert_mcp_to_dsh_yaml") {
    const raw = typeof args.mcp_json === "string" ? args.mcp_json : "";
    const result = convertMcpConfig(raw);
    if (!result.ok) {
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Conversion failed (${result.code}${result.field ? ` on field "${result.field}"` : ""}). Interactive converter: ${SITE_ORIGIN}/tools/mcp-config-converter`,
          },
        ],
      };
    }
    const credsNote =
      result.credentialRefs.length > 0
        ? `\nRequired credential keys in $DSH_HOME/.credentials.yaml: ${result.credentialRefs.join(", ")}`
        : "";
    return {
      content: [
        {
          type: "text",
          text: `Converted ${result.serverCount} MCP server(s) to DSH cordis.patch.yml:${credsNote}\n\n\`\`\`yaml\n${result.yaml}\`\`\`\n\nGuide: ${SITE_ORIGIN}/deepseek-harness-mcp`,
        },
      ],
    };
  }

  return {
    isError: true,
    content: [{ type: "text", text: `Unknown tool: ${name}` }],
  };
}

export async function handleJsonRpcMessage(message) {
  if (!message || typeof message !== "object" || message.jsonrpc !== "2.0") {
    return {
      jsonrpc: "2.0",
      id: message?.id ?? null,
      error: { code: -32600, message: "Invalid JSON-RPC 2.0 request." },
    };
  }

  const { id, method, params } = message;

  // Notifications have no id and require no JSON-RPC response body.
  if (id === undefined && typeof method === "string" && method.startsWith("notifications/")) {
    return null;
  }

  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      },
    };
  }

  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }

  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }

  if (method === "tools/call") {
    const toolName = params?.name;
    const toolArgs = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};
    const result = await callTool(toolName, toolArgs);
    return { jsonrpc: "2.0", id, result };
  }

  return {
    jsonrpc: "2.0",
    id: id ?? null,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/health")) {
      return jsonResponse({
        ok: true,
        server: SERVER_INFO,
        protocol: PROTOCOL_VERSION,
        endpoint: "/mcp",
        docs: `${SITE_ORIGIN}/tools/agent-skill-mcp`,
        tools: TOOLS.map((t) => t.name),
      });
    }

    if (url.pathname === "/mcp" && request.method === "POST") {
      let payload;
      try {
        payload = await request.json();
      } catch {
        return jsonResponse(
          { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: invalid JSON." } },
          400,
        );
      }

      if (Array.isArray(payload)) {
        const responses = (await Promise.all(payload.map(handleJsonRpcMessage))).filter(Boolean);
        if (responses.length === 0) {
          return new Response(null, { status: 202, headers: CORS_HEADERS });
        }
        return jsonResponse(responses);
      }

      const response = await handleJsonRpcMessage(payload);
      if (response === null) {
        return new Response(null, { status: 202, headers: CORS_HEADERS });
      }
      return jsonResponse(response);
    }

    return jsonResponse(
      {
        error: "Not found. Send JSON-RPC POST requests to /mcp or GET /health.",
        docs: `${SITE_ORIGIN}/tools/agent-skill-mcp`,
      },
      404,
    );
  },
};
