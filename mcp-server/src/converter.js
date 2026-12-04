// Ported from deepseekdsh-starter/lib/mcpConfigConverter.ts (zero-dependency ESM).
const MAX_INPUT_LENGTH = 128_000;
const MAX_SERVERS = 32;
const SERVER_NAME = /^[A-Za-z0-9_-]{1,32}$/;
const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const HEADER_NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const URL_SECRET_KEY = /^(?:key|api[_-]?key|(?:access|refresh|auth|id)[_-]?token|token|password|secret|authorization|auth|signature|sig|x-amz-signature)$/i;
const CONFIG_FIELDS = ["type", "transport", "command", "args", "cwd", "env", "url", "headers"];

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

function convertServer(name, value, serverIndex) {
  const error = (code, field) => ({ ok: false, code, serverIndex, field });
  if (!SERVER_NAME.test(name)) return error("invalid_name");
  if (!isRecord(value)) return error("invalid_server");
  if (Object.keys(value).some((key) => !CONFIG_FIELDS.includes(key))) {
    return error("unsupported_field");
  }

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
  if (!isRecord(parsed) || !isRecord(parsed.mcpServers)) {
    return { ok: false, code: "invalid_root" };
  }

  const servers = Object.entries(parsed.mcpServers);
  if (servers.length === 0) return { ok: false, code: "empty_servers" };
  if (servers.length > MAX_SERVERS) return { ok: false, code: "too_many_servers" };

  const lines = ["- insert:"];
  const credentialRefs = new Set();
  for (const [index, [serverName, server]] of servers.entries()) {
    const converted = convertServer(serverName, server, index + 1);
    if (!converted.ok) return converted;
    for (const line of converted.lines) lines.push(line);
    for (const reference of converted.credentialRefs) credentialRefs.add(reference);
  }

  return {
    ok: true,
    yaml: lines.join("\n") + "\n",
    serverCount: servers.length,
    credentialRefs: [...credentialRefs],
  };
}
