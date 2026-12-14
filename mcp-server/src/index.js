import { convertMcpConfig } from "./converter.js";
import { extractMarkdownPage, normalizeSiteUrl } from "./markdown.js";
import {
  SITE_ORIGIN,
  formatSearchResultsText,
  loadSearchIndex,
  rankIndex,
} from "./search.js";

export const SERVER_INFO = {
  name: "deepseekdsh-mcp",
  version: "2.0.0",
};

export const SUPPORTED_PROTOCOL_VERSIONS = ["2025-03-26", "2024-11-05"];
export const PROTOCOL_VERSION = SUPPORTED_PROTOCOL_VERSIONS[0];
const USER_AGENT = `deepseekdsh-mcp/${SERVER_INFO.version} (+${SITE_ORIGIN}/tools/agent-skill-mcp)`;
const REPO_URL = "https://github.com/ramosvimos/deepseekdsh-mcp";
const MAX_REQUEST_BYTES = 262_144; // 256 KiB

const SERVER_INSTRUCTIONS = [
  "DeepSeekDSH MCP provides read-only access to live bilingual (EN/ZH) documentation, troubleshooting guides, release channels, and MCP-to-DSH config conversion for DeepSeek Harness (DSH).",
  "Workflow: use diagnose_dsh_error for terminal errors or stack traces, search_dsh_docs for setup/feature questions, and read_dsh_doc to verify exact commands and config snippets before answering.",
  "Always cite the canonical https://deepseekdsh.com/... URL for every referenced page, and never ask users for raw API keys (use ${credential:...} placeholders).",
].join(" ");

const CORS_HEADERS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
  "access-control-expose-headers": "Mcp-Session-Id, MCP-Protocol-Version",
};

const READ_ONLY_WEB_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

const READ_ONLY_PURE_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

export const TOOLS = [
  {
    name: "search_dsh_docs",
    title: "Search DeepSeekDSH Documentation",
    description:
      "Search DeepSeekDSH (deepseekdsh.com) bilingual EN/ZH documentation, setup guides, provider configs, Docker, IM plugins, scheduled tasks, and tools. Supports CJK queries without spaces, domain synonyms, optional category filtering, and automatic cross-language fallback. Always returns canonical https://deepseekdsh.com URLs.",
    annotations: READ_ONLY_WEB_ANNOTATIONS,
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Search keywords in English or Chinese (e.g. 'docker', '怎么配置api密钥', 'feishu', 'scheduled tasks').",
        },
        lang: {
          type: "string",
          enum: ["zh", "en"],
          default: "zh",
          description: "Preferred documentation language: 'zh' (Simplified Chinese) or 'en' (English).",
        },
        category: {
          type: "string",
          description: "Optional category substring filter (e.g. '入门安装', 'Errors', 'Guides').",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: 10,
          default: 5,
          description: "Maximum number of results to return (1–10).",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "read_dsh_doc",
    title: "Read DeepSeekDSH Guide Page",
    description:
      "Fetch a specific https://deepseekdsh.com documentation, error-fix, or tool page and return clean structured Markdown preserving headings, fenced code blocks, tables, and links. Only allows https://deepseekdsh.com paths or URLs.",
    annotations: READ_ONLY_WEB_ANNOTATIONS,
    inputSchema: {
      type: "object",
      properties: {
        path_or_url: {
          type: "string",
          description: "Site path or canonical URL (e.g. '/zh/deepseek-harness-mcp', '/errors/port-3080-in-use', or 'https://deepseekdsh.com/guides/docker').",
        },
        section: {
          type: "string",
          description: "Optional heading substring to extract only a specific section of the page.",
        },
        max_chars: {
          type: "integer",
          minimum: 500,
          maximum: 20000,
          default: 6000,
          description: "Maximum characters of Markdown to return (500–20000).",
        },
      },
      required: ["path_or_url"],
    },
  },
  {
    name: "diagnose_dsh_error",
    title: "Diagnose DeepSeek Harness Terminal Error",
    description:
      "Analyze a DeepSeek Harness (DSH) error message or full multi-line stack trace (e.g. EADDRINUSE, EACCES, MISSING_CREDENTIAL, UNKNOWN_MODEL, 401, unknown tool, pnpm zod, npm.ps1) and match it to exact troubleshooting and fix guides on deepseekdsh.com. Set include_top_guide=true to inline the top fix guide in a single round-trip.",
    annotations: READ_ONLY_WEB_ANNOTATIONS,
    inputSchema: {
      type: "object",
      properties: {
        error_text: {
          type: "string",
          description: "Exact error message, error code, symptom, or pasted multi-line terminal stack trace.",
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
          description: "Maximum number of matching guides to list (1–8).",
        },
        include_top_guide: {
          type: "boolean",
          default: false,
          description: "If true, automatically fetches and appends the clean Markdown content of the #1 matching fix guide.",
        },
      },
      required: ["error_text"],
    },
  },
  {
    name: "get_dsh_release_status",
    title: "Get DSH CLI & Desktop Release Status",
    description:
      "Fetch the latest DeepSeek Harness (DSH) CLI npm release channels (latest, next, alpha) and Desktop release notes from deepseekdsh.com/releases as clean Markdown.",
    annotations: READ_ONLY_WEB_ANNOTATIONS,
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
    title: "Convert MCP JSON to DSH YAML",
    description:
      "Safely convert a Claude Desktop, Cursor, or VS Code MCP JSON config ({ mcpServers: { ... } }) into a DeepSeek Harness (DSH) cordis.patch.yml profile snippet with ${credential:...} placeholders and a ready-to-fill .credentials.yaml skeleton. Never exposes raw secrets in YAML.",
    annotations: READ_ONLY_PURE_ANNOTATIONS,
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

export const RESOURCES = [
  {
    uri: "dsh://llms.txt",
    name: "DeepSeekDSH Machine-Readable Index (llms.txt)",
    description: "Complete curated index of all English DeepSeekDSH guides, error pages, benchmarks, and tools.",
    mimeType: "text/plain",
  },
  {
    uri: "dsh://releases/en",
    name: "DeepSeek Harness Release Channels (EN)",
    description: "Latest CLI npm tags (latest/next/alpha) and Desktop release notes in English.",
    mimeType: "text/markdown",
  },
  {
    uri: "dsh://releases/zh",
    name: "DeepSeek Harness 发布频道状态 (ZH)",
    description: "Latest CLI npm tags (latest/next/alpha) and Desktop release notes in Simplified Chinese.",
    mimeType: "text/markdown",
  },
];

export const RESOURCE_TEMPLATES = [
  {
    uriTemplate: "dsh://doc/{+path}",
    name: "DeepSeekDSH Documentation Page",
    description: "Read any DeepSeekDSH page as clean Markdown (e.g. dsh://doc/guides/docker or dsh://doc/zh/deepseek-harness-mcp).",
    mimeType: "text/markdown",
  },
];

export const PROMPTS = [
  {
    name: "troubleshoot_dsh_error",
    description: "Diagnose a DeepSeek Harness error or stack trace using live DeepSeekDSH fix guides.",
    arguments: [
      { name: "error_text", description: "Pasted terminal error message or stack trace", required: true },
      { name: "os", description: "Operating system (macOS, Windows, Linux, or Docker)", required: false },
      { name: "lang", description: "Response language: zh or en (default: zh)", required: false },
    ],
  },
  {
    name: "setup_dsh_environment",
    description: "Walk through installing and configuring DeepSeek Harness for a specific OS and model provider.",
    arguments: [
      { name: "os", description: "Target OS (Windows, macOS, Linux, or Docker)", required: true },
      { name: "provider", description: "Model provider (DeepSeek, OpenRouter, Ollama, Gemini, Claude)", required: false },
      { name: "lang", description: "Response language: zh or en (default: zh)", required: false },
    ],
  },
  {
    name: "migrate_mcp_to_dsh",
    description: "Safely migrate an existing Claude Desktop or Cursor mcpServers JSON config into DSH cordis.patch.yml.",
    arguments: [
      { name: "mcp_json", description: "Existing mcpServers JSON config (redact secrets before pasting)", required: true },
      { name: "lang", description: "Response language: zh or en (default: zh)", required: false },
    ],
  },
];

function jsonResponse(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function getIndex(lang, batchIndexes) {
  const safeLang = lang === "en" ? "en" : "zh";
  const pending = batchIndexes?.get(safeLang) ?? loadSearchIndex(safeLang, USER_AGENT);
  batchIndexes?.set(safeLang, pending);
  return pending;
}

async function fetchDocMarkdown(pathOrUrl, { maxChars = 6000, section = "" } = {}) {
  const url = normalizeSiteUrl(pathOrUrl);
  const res = await fetch(url, {
    headers: { "user-agent": USER_AGENT, accept: "text/html" },
    cf: { cacheTtl: 300, cacheEverything: true },
  });
  if (!res.ok) {
    return { ok: false, url, status: res.status };
  }
  const html = await res.text();
  const extracted = extractMarkdownPage(html, { maxChars, section });
  return { ok: true, url, ...extracted };
}

async function callTool(name, args = {}, batchIndexes) {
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

    const limit = Math.min(Math.max(Number.parseInt(args.limit, 10) || 5, 1), isError ? 8 : 10);
    const category = isError ? "" : String(args.category || "").trim();
    const index = await getIndex(lang, batchIndexes);
    let { results: ranked, signatures } = rankIndex(index, query, { errorBoost: isError, limit, category });
    let activeLang = lang;
    let fallbackLangNote = "";

    // Automatic cross-language fallback when preferred language returns no hits
    if (ranked.length === 0 && !category) {
      const altLang = lang === "en" ? "zh" : "en";
      const altIndex = await getIndex(altLang, batchIndexes);
      const alt = rankIndex(altIndex, query, { errorBoost: isError, limit });
      if (alt.results.length > 0) {
        ranked = alt.results;
        signatures = alt.signatures;
        activeLang = altLang;
        fallbackLangNote = `(No direct matches in '${lang}'; showing fallback matches from '${altLang}'.)`;
      }
    }

    const fallback = lang === "en" ? "/troubleshooting" : "/zh/troubleshooting";
    let text = formatSearchResultsText(query, activeLang, ranked, fallback, { fallbackLangNote, signatures });

    if (isError && args.include_top_guide === true && ranked.length > 0) {
      try {
        const doc = await fetchDocMarkdown(ranked[0].path, { maxChars: 4200 });
        if (doc.ok && doc.text) {
          text += `\n\n---\n\n## Top Fix Guide: ${doc.title || ranked[0].title}\nSource: ${doc.url}\n\n${doc.text}`;
        }
      } catch {
        // Keep search results even if top-guide inline fetch fails.
      }
    }

    return {
      content: [{ type: "text", text }],
    };
  }

  if (name === "read_dsh_doc") {
    const rawTarget = typeof args.path_or_url === "string" ? args.path_or_url.trim() : "";
    if (!rawTarget) {
      return {
        isError: true,
        content: [{ type: "text", text: "Missing required parameter: path_or_url." }],
      };
    }
    const maxChars = Math.min(Math.max(Number.parseInt(args.max_chars, 10) || 6000, 500), 20000);
    const section = typeof args.section === "string" ? args.section.trim() : "";
    let doc;
    try {
      doc = await fetchDocMarkdown(rawTarget, { maxChars, section });
    } catch (err) {
      return {
        isError: true,
        content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }],
      };
    }
    if (!doc.ok) {
      return {
        isError: true,
        content: [{ type: "text", text: `Failed to fetch ${doc.url} (HTTP ${doc.status}).` }],
      };
    }
    const headerLines = [
      `# ${doc.title || doc.url}`,
      `Source: ${doc.url}`,
    ];
    if (section) {
      headerLines.push(
        doc.matchedSection
          ? `Section: ${doc.matchedSection}`
          : `Section filter "${section}" did not match a heading; returning full page.`,
      );
    }
    const footer = doc.truncated ? `\n\n[Truncated at ${maxChars} chars — full guide: ${doc.url}]` : "";
    return {
      content: [{ type: "text", text: `${headerLines.join("\n")}\n\n${doc.text}${footer}` }],
    };
  }

  if (name === "get_dsh_release_status") {
    const path = lang === "en" ? "/releases" : "/zh/releases";
    const doc = await fetchDocMarkdown(path, { maxChars: 4800 });
    if (!doc.ok) {
      return {
        isError: true,
        content: [{ type: "text", text: `Failed to fetch ${doc.url} (HTTP ${doc.status}).` }],
      };
    }
    return {
      content: [{ type: "text", text: `Source: ${doc.url}\n\n${doc.text}` }],
    };
  }

  if (name === "convert_mcp_to_dsh_yaml") {
    const raw = typeof args.mcp_json === "string" ? args.mcp_json : "";
    const result = convertMcpConfig(raw);
    if (!result.ok) {
      const detail = result.field ? ` on field "${result.field}"` : "";
      return {
        isError: true,
        content: [
          {
            type: "text",
            text: `Conversion failed (${result.code}${detail}): ${result.message}\nInteractive converter: ${SITE_ORIGIN}/tools/mcp-config-converter`,
          },
        ],
      };
    }
    const credsBlock =
      result.credentialRefs.length > 0
        ? `\nRequired credential keys in \`$DSH_HOME/.credentials.yaml\`: ${result.credentialRefs.join(", ")}\n\n\`\`\`yaml\n${result.credentialsTemplate}\`\`\``
        : "";
    return {
      content: [
        {
          type: "text",
          text: `Converted ${result.serverCount} MCP server(s) to DSH \`cordis.patch.yml\`:\n\n\`\`\`yaml\n${result.yaml}\`\`\`${credsBlock}\n\nGuide: ${SITE_ORIGIN}/deepseek-harness-mcp`,
        },
      ],
    };
  }

  return {
    isError: true,
    content: [{ type: "text", text: `Unknown tool: ${name}` }],
  };
}

async function readResource(uri) {
  if (typeof uri !== "string" || !uri.startsWith("dsh://")) {
    return { error: { code: -32602, message: `Unsupported resource URI: ${uri}` } };
  }

  if (uri === "dsh://llms.txt") {
    const url = `${SITE_ORIGIN}/llms.txt`;
    const res = await fetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "text/plain" },
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    if (!res.ok) {
      return { error: { code: -32002, message: `Failed to fetch ${url} (HTTP ${res.status}).` } };
    }
    return {
      result: {
        contents: [{ uri, mimeType: "text/plain", text: await res.text() }],
      },
    };
  }

  if (uri === "dsh://releases/en" || uri === "dsh://releases/zh") {
    const path = uri.endsWith("/en") ? "/releases" : "/zh/releases";
    const doc = await fetchDocMarkdown(path, { maxChars: 6000 });
    if (!doc.ok) {
      return { error: { code: -32002, message: `Failed to fetch ${doc.url} (HTTP ${doc.status}).` } };
    }
    return {
      result: {
        contents: [{ uri, mimeType: "text/markdown", text: `Source: ${doc.url}\n\n${doc.text}` }],
      },
    };
  }

  if (uri.startsWith("dsh://doc/")) {
    const rawPath = decodeURIComponent(uri.slice("dsh://doc/".length));
    let doc;
    try {
      doc = await fetchDocMarkdown(rawPath.startsWith("/") ? rawPath : `/${rawPath}`, { maxChars: 8000 });
    } catch (err) {
      return { error: { code: -32602, message: err instanceof Error ? err.message : String(err) } };
    }
    if (!doc.ok) {
      return { error: { code: -32002, message: `Resource not found at ${doc.url} (HTTP ${doc.status}).` } };
    }
    return {
      result: {
        contents: [{ uri, mimeType: "text/markdown", text: `# ${doc.title || doc.url}\nSource: ${doc.url}\n\n${doc.text}` }],
      },
    };
  }

  return { error: { code: -32002, message: `Resource not found: ${uri}` } };
}

function getPrompt(name, args = {}) {
  const lang = args.lang === "en" ? "en" : "zh";
  const langLabel = lang === "en" ? "English" : "Simplified Chinese";

  if (name === "troubleshoot_dsh_error") {
    const errorText = String(args.error_text || "").trim();
    if (!errorText) {
      return { error: { code: -32602, message: "Missing required prompt argument: error_text." } };
    }
    const osNote = args.os ? ` on ${args.os}` : "";
    return {
      result: {
        description: "Guided DeepSeek Harness error diagnosis",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                `I hit this DeepSeek Harness (DSH) error${osNote}. Please reply in ${langLabel}.`,
                `1. Call \`diagnose_dsh_error\` with \`lang="${lang}"\` and \`include_top_guide=true\`.`,
                `2. If needed, call \`read_dsh_doc\` on a second matching guide to verify exact commands.`,
                `3. Give me the root cause, exact step-by-step fix commands, and cite the canonical https://deepseekdsh.com URLs.`,
                "",
                "Error output:",
                "```",
                errorText,
                "```",
              ].join("\n"),
            },
          },
        ],
      },
    };
  }

  if (name === "setup_dsh_environment") {
    const os = String(args.os || "").trim();
    if (!os) {
      return { error: { code: -32602, message: "Missing required prompt argument: os." } };
    }
    const provider = args.provider ? ` with provider "${args.provider}"` : "";
    return {
      result: {
        description: "Guided DeepSeek Harness installation and provider configuration",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                `Help me install and configure DeepSeek Harness (DSH) on ${os}${provider}. Please reply in ${langLabel}.`,
                `1. Use \`search_dsh_docs\` (lang="${lang}") and \`read_dsh_doc\` to verify exact installation prerequisites and commands for ${os}.`,
                `2. Use \`get_dsh_release_status\` (lang="${lang}") to check the current recommended CLI/Desktop version.`,
                `3. Never ask me to paste raw API keys; show safe \`$DSH_HOME/.credentials.yaml\` or \`\${credential:...}\` examples and cite the canonical DeepSeekDSH URLs.`,
              ].join("\n"),
            },
          },
        ],
      },
    };
  }

  if (name === "migrate_mcp_to_dsh") {
    const mcpJson = String(args.mcp_json || "").trim();
    if (!mcpJson) {
      return { error: { code: -32602, message: "Missing required prompt argument: mcp_json." } };
    }
    return {
      result: {
        description: "Guided MCP JSON to DSH cordis.patch.yml migration",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: [
                `Convert my MCP JSON config into a safe DeepSeek Harness \`cordis.patch.yml\` snippet and reply in ${langLabel}.`,
                `1. Call \`convert_mcp_to_dsh_yaml\` on the JSON below.`,
                `2. Read \`${lang === "en" ? "/deepseek-harness-mcp" : "/zh/deepseek-harness-mcp"}\` with \`read_dsh_doc\` to confirm where \`cordis.patch.yml\` and \`.credentials.yaml\` live and how to restart the profile.`,
                `3. Show the final YAML, the credential keys to add, and how to verify MCP tool discovery.`,
                "",
                "```json",
                mcpJson,
                "```",
              ].join("\n"),
            },
          },
        ],
      },
    };
  }

  return { error: { code: -32602, message: `Unknown prompt: ${name}` } };
}

export async function handleJsonRpcMessage(message, batchIndexes) {
  if (!message || typeof message !== "object" || Array.isArray(message) || message.jsonrpc !== "2.0") {
    return {
      jsonrpc: "2.0",
      id: message?.id ?? null,
      error: { code: -32600, message: "Invalid JSON-RPC 2.0 request." },
    };
  }

  const { id, method, params } = message;
  const isNotification = !Object.prototype.hasOwnProperty.call(message, "id") || id === undefined;

  // JSON-RPC 2.0 notifications have no id and MUST NOT receive a response body.
  if (isNotification && typeof method === "string") {
    return null;
  }

  if (typeof method !== "string" || !method) {
    return {
      jsonrpc: "2.0",
      id: id ?? null,
      error: { code: -32600, message: "Missing or invalid method." },
    };
  }

  if (method === "initialize") {
    const requestedVersion = typeof params?.protocolVersion === "string" ? params.protocolVersion : "";
    const negotiatedVersion = SUPPORTED_PROTOCOL_VERSIONS.includes(requestedVersion)
      ? requestedVersion
      : PROTOCOL_VERSION;
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: negotiatedVersion,
        capabilities: {
          tools: { listChanged: false },
          resources: { subscribe: false, listChanged: false },
          prompts: { listChanged: false },
        },
        serverInfo: SERVER_INFO,
        instructions: SERVER_INSTRUCTIONS,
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
    const result = await callTool(toolName, toolArgs, batchIndexes);
    return { jsonrpc: "2.0", id, result };
  }

  if (method === "resources/list") {
    return { jsonrpc: "2.0", id, result: { resources: RESOURCES } };
  }

  if (method === "resources/templates/list") {
    return { jsonrpc: "2.0", id, result: { resourceTemplates: RESOURCE_TEMPLATES } };
  }

  if (method === "resources/read") {
    const outcome = await readResource(params?.uri);
    if (outcome.error) return { jsonrpc: "2.0", id, error: outcome.error };
    return { jsonrpc: "2.0", id, result: outcome.result };
  }

  if (method === "prompts/list") {
    return { jsonrpc: "2.0", id, result: { prompts: PROMPTS } };
  }

  if (method === "prompts/get") {
    const promptArgs = params?.arguments && typeof params.arguments === "object" ? params.arguments : {};
    const outcome = getPrompt(params?.name, promptArgs);
    if (outcome.error) return { jsonrpc: "2.0", id, error: outcome.error };
    return { jsonrpc: "2.0", id, result: outcome.result };
  }

  return {
    jsonrpc: "2.0",
    id: id ?? null,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

function healthPayload() {
  return {
    ok: true,
    server: SERVER_INFO,
    protocol: PROTOCOL_VERSION,
    supportedProtocols: SUPPORTED_PROTOCOL_VERSIONS,
    endpoint: "/mcp",
    docs: `${SITE_ORIGIN}/tools/agent-skill-mcp`,
    repository: REPO_URL,
    tools: TOOLS.map((t) => t.name),
    resources: RESOURCES.map((r) => r.uri),
    prompts: PROMPTS.map((p) => p.name),
  };
}

export default {
  async fetch(request) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if ((request.method === "GET" || request.method === "HEAD") && (url.pathname === "/" || url.pathname === "/health")) {
      if (request.method === "HEAD") {
        return new Response(null, {
          status: 200,
          headers: { "content-type": "application/json; charset=utf-8", ...CORS_HEADERS },
        });
      }
      return jsonResponse(healthPayload());
    }

    if (url.pathname === "/mcp") {
      if (request.method === "GET") {
        return jsonResponse(
          {
            error: "Method Not Allowed. This stateless Streamable HTTP MCP server accepts POST /mcp (SSE streaming via GET is not enabled).",
            docs: `${SITE_ORIGIN}/tools/agent-skill-mcp`,
          },
          405,
          { allow: "POST, DELETE, OPTIONS" },
        );
      }

      if (request.method === "DELETE") {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      if (request.method === "POST") {
        const contentLength = Number(request.headers.get("content-length") || 0);
        if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
          return jsonResponse(
            { jsonrpc: "2.0", id: null, error: { code: -32600, message: `Request body exceeds ${MAX_REQUEST_BYTES} bytes.` } },
            413,
          );
        }

        let rawText;
        try {
          rawText = await request.text();
        } catch {
          return jsonResponse(
            { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: unable to read body." } },
            400,
          );
        }

        if (rawText.length > MAX_REQUEST_BYTES) {
          return jsonResponse(
            { jsonrpc: "2.0", id: null, error: { code: -32600, message: `Request body exceeds ${MAX_REQUEST_BYTES} bytes.` } },
            413,
          );
        }

        let payload;
        try {
          payload = JSON.parse(rawText);
        } catch {
          return jsonResponse(
            { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error: invalid JSON." } },
            400,
          );
        }

        if (Array.isArray(payload)) {
          if (payload.length === 0) {
            return jsonResponse(
              { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request: empty JSON-RPC batch." } },
              400,
            );
          }
          // Share in-flight fetches only inside this HTTP request. Worker I/O is request-scoped.
          const indexes = new Map();
          const responses = (await Promise.all(payload.map((msg) => handleJsonRpcMessage(msg, indexes)))).filter(Boolean);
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
        { error: `Method Not Allowed: ${request.method}` },
        405,
        { allow: "POST, DELETE, OPTIONS" },
      );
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
