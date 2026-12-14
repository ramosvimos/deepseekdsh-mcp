// Ported and hardened from deepseekdsh-starter/lib/mcpConfigConverter.ts (zero-dependency ESM).
const MAX_INPUT_LENGTH = 128_000;
const MAX_SERVERS = 32;
const SERVER_NAME = /^[A-Za-z0-9_-]{1,32}$/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const URL_SECRET_KEY = /^(?:key|api[_-]?key|(?:access|refresh|auth|id)[_-]?token|token|password|secret|authorization|auth|signature|sig|x-amz-signature)$/i;
const CONFIG_FIELDS = ["type", "transport", "command", "args", "cwd", "env", "url", "headers"];

const ERROR_MESSAGES = {
  invalid_json: "Input must be valid JSON.",
  input_too_large: `Input exceeds the ${MAX_INPUT_LENGTH}-character limit.`,
  empty_input: "Input JSON is empty.",
  invalid_root: 'Top-level JSON must be an object containing a "mcpServers" object.',
  empty_servers: '"mcpServers" must contain at least one server definition.',
  too_many_servers: `At most ${MAX_SERVERS} servers can be converted at once.`,
  invalid_name: "Server name must be 1–32 ASCII letters, digits, underscores, or hyphens.",
  invalid_server: "Each server entry under mcpServers must be a JSON object.",
  unsupported_field: `Unsupported field detected. Allowed keys: ${CONFIG_FIELDS.join(", ")}.`,
  unsupported_transport: 'Unsupported transport. Use "stdio", "http", or "streamable-http".',
  mixed_transport: "Server mixes stdio fields (command/args/cwd/env) with HTTP fields (url/headers).",
  invalid_command: '"command" must be a non-empty string.',
  invalid_args: '"args" must be an array of strings.',
  invalid_cwd: '"cwd" must be a non-empty string.',
  invalid_env: '"env" must be an object with valid POSIX env var keys and string values.',
  invalid_headers: '"headers" must be an object with valid HTTP header names and single-line string values.',
  invalid_url: '"url" must be a valid http:// or https:// URL without spaces, backslashes, or fragments.',
  url_credentials: 'URL must not embed basic-auth credentials or raw secret query params. Use ${credential:KEY} instead.',
  invalid_credential_reference: 'Malformed ${credential:...} reference. Keys must match [A-Za-z_][A-Za-z0-9_]*.',
};

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value) {
  return typeof value === "string" && !/[\u0000\uD800-\uDFFF]/u.test(value);
}

function yamlString(value) {
  return JSON.stringify(value).replace(/[\u007F-\u009F\u2028\u2029]/g, (character) =>
    "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"),
  );
}

function parseTransport(value) {
  if (value === "stdio") return "stdio";
  if (value === "http" || value === "streamable-http") return "streamable-http";
  return undefined;
}

function makeError(code, extra = {}) {
  return {
    ok: false,
    code,
    message: ERROR_MESSAGES[code] || `Conversion failed (${code}).`,
    ...extra,
  };
}

function convertServer(name, value, serverIndex) {
  const error = (code, field) => makeError(code, { serverIndex, serverName: name, ...(field ? { field } : {}) });
  if (!SERVER_NAME.test(name)) return error("invalid_name");
  if (!isRecord(value)) return error("invalid_server");

  const unknownField = Object.keys(value).find((key) => !CONFIG_FIELDS.includes(key));
  if (unknownField) return error("unsupported_field", unknownField);

  const type = parseTransport(value.type);
  const transportField = parseTransport(value.transport);
  if (value.type !== undefined && !type) return error("unsupported_transport", "type");
  if (value.transport !== undefined && !transportField) return error("unsupported_transport", "transport");
  if (type && transportField && type !== transportField) return error("mixed_transport");
  if (value.command !== undefined && value.url !== undefined) return error("mixed_transport");

  const transport = transportField ?? type ?? (value.url === undefined ? "stdio" : "streamable-http");
  const credentialRefs = new Set();
  const lines = [
    `    - id: ${yamlString(`mcp-${name}`)}`,
    '      name: "@deepseek-ai/dsh-mcp-client"',
    "      config:",
    `        serverName: ${yamlString(name)}`,
    `        transport: ${yamlString(transport)}`,
  ];

  function appendText(field, text, indent) {
    const literal = text.replace(/\$\{credential:([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, reference) => {
      credentialRefs.add(reference);
      return "";
    });
    if (literal.includes("${credential:")) return error("invalid_credential_reference", field);
    lines.push(indent + yamlString(text));
    return undefined;
  }

  function appendReferences(field, hints) {
    if (hints === undefined) return undefined;
    const isEnv = field === "env";
    const invalid = error(isEnv ? "invalid_env" : "invalid_headers", field);
    if (!isRecord(hints)) return invalid;

    const entries = Object.entries(hints);
    if (entries.length === 0) return undefined;
    lines.push(`        ${field}:`);
    const referenceName = name.replace(/_/g, "__").replace(/-/g, "_D");

    for (const [index, [key, hint]] of entries.entries()) {
      if (!(isEnv ? ENV_NAME : HEADER_NAME).test(key) || !isString(hint)) return invalid;
      if (!isEnv && /[\r\n]/.test(hint)) return invalid;

      const authorization = !isEnv && /^(?:proxy-)?authorization$/i.test(key);
      const scheme = authorization ? /^(Bearer|Basic)[\t ]+(.+)$/i.exec(hint) : null;
      const body = scheme?.[2] ?? hint;
      const reference = /^\$\{(?:(?:credential|env):)?([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(body)?.[1];
      if (!reference && body.startsWith("${credential:")) return error("invalid_credential_reference", field);
      const fieldName = key.toUpperCase().replace(/[^A-Z0-9_]/g, "_").slice(0, 40);
      const placeholder = reference ?? `MCP_${referenceName}_${field.toUpperCase()}_${index + 1}_${fieldName}`;
      const output = hint === "" ? "" : `${scheme ? `${scheme[1]} ` : ""}\${credential:${placeholder}}`;
      const failure = appendText(field, output, `          ${yamlString(key)}: `);
      if (failure) return failure;
    }
    return undefined;
  }

  if (transport === "stdio") {
    if (value.url !== undefined || value.headers !== undefined) return error("mixed_transport");
    if (!isString(value.command) || !value.command.trim()) return error("invalid_command", "command");
    const commandFailure = appendText("command", value.command, "        command: ");
    if (commandFailure) return commandFailure;

    if (value.args !== undefined) {
      if (!Array.isArray(value.args) || !value.args.every(isString)) return error("invalid_args", "args");
      lines.push(value.args.length === 0 ? "        args: []" : "        args:");
      for (const arg of value.args) {
        const failure = appendText("args", arg, "          - ");
        if (failure) return failure;
      }
    }

    if (value.cwd !== undefined) {
      if (!isString(value.cwd) || !value.cwd.trim()) return error("invalid_cwd", "cwd");
      const failure = appendText("cwd", value.cwd, "        cwd: ");
      if (failure) return failure;
    }

    const envFailure = appendReferences("env", value.env);
    if (envFailure) return envFailure;
  } else {
    if (value.command !== undefined || value.args !== undefined || value.cwd !== undefined || value.env !== undefined) {
      return error("mixed_transport");
    }
    if (!isString(value.url) || !/^https?:\/\/[^/?#]/i.test(value.url) || /[\s\\#]/.test(value.url)) {
      return error("invalid_url", "url");
    }

    let url;
    try {
      url = new URL(value.url);
    } catch {
      return error("invalid_url", "url");
    }
    if (
      url.username ||
      url.password ||
      [...url.searchParams].some(
        ([key, queryValue]) =>
          URL_SECRET_KEY.test(key) && !/^\$\{credential:[A-Za-z_][A-Za-z0-9_]*\}$/.test(queryValue),
      )
    ) {
      return error("url_credentials", "url");
    }

    const urlFailure = appendText("url", value.url, "        url: ");
    if (urlFailure) return urlFailure;
    const headersFailure = appendReferences("headers", value.headers);
    if (headersFailure) return headersFailure;
  }

  if (credentialRefs.size > 0) {
    lines.splice(2, 0, '      inject: ["credentials"]');
    lines.push("        expandTemplates: true");
  }
  return { ok: true, lines, credentialRefs };
}

export function buildCredentialsTemplate(credentialRefs) {
  if (!Array.isArray(credentialRefs) || credentialRefs.length === 0) return "";
  return credentialRefs.map((ref) => `${ref}: "<replace-with-your-secret>"`).join("\n") + "\n";
}

export function convertMcpConfig(input) {
  if (typeof input !== "string") return makeError("invalid_json");
  if (input.length > MAX_INPUT_LENGTH) return makeError("input_too_large");
  if (!input.trim()) return makeError("empty_input");

  let parsed;
  try {
    parsed = JSON.parse(input.trim());
  } catch {
    return makeError("invalid_json");
  }
  if (!isRecord(parsed) || !isRecord(parsed.mcpServers)) {
    return makeError("invalid_root");
  }

  const servers = Object.entries(parsed.mcpServers);
  if (servers.length === 0) return makeError("empty_servers");
  if (servers.length > MAX_SERVERS) return makeError("too_many_servers");

  const lines = ["- insert:"];
  const credentialRefs = new Set();
  for (const [index, [serverName, server]] of servers.entries()) {
    const converted = convertServer(serverName, server, index + 1);
    if (!converted.ok) return converted;
    for (const line of converted.lines) lines.push(line);
    for (const reference of converted.credentialRefs) credentialRefs.add(reference);
  }

  const refs = [...credentialRefs];
  return {
    ok: true,
    yaml: lines.join("\n") + "\n",
    serverCount: servers.length,
    credentialRefs: refs,
    credentialsTemplate: buildCredentialsTemplate(refs),
  };
}
