#!/usr/bin/env node
/**
 * DeepSeekDSH Local Stdio MCP Server (zero dependencies, Node.js >= 18).
 *
 * Implements newline-delimited JSON-RPC 2.0 over stdin/stdout per the MCP stdio
 * transport specification, reusing the exact same handler as the Cloudflare Worker.
 */
import { realpathSync } from "node:fs";
import readline from "node:readline";
import { pathToFileURL } from "node:url";
import { handleJsonRpcMessage } from "./index.js";

export function startStdioServer({ input = process.stdin, output = process.stdout } = {}) {
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  let chain = Promise.resolve();

  function writeJson(payload) {
    output.write(`${JSON.stringify(payload)}\n`);
  }

  async function processLine(line) {
    const trimmed = line.trim();
    if (!trimmed) return;

    let payload;
    try {
      payload = JSON.parse(trimmed);
    } catch {
      writeJson({
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error: invalid JSON." },
      });
      return;
    }

    if (Array.isArray(payload)) {
      if (payload.length === 0) {
        writeJson({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32600, message: "Invalid Request: empty JSON-RPC batch." },
        });
        return;
      }
      const indexes = new Map();
      const responses = (await Promise.all(payload.map((msg) => handleJsonRpcMessage(msg, indexes)))).filter(Boolean);
      if (responses.length > 0) writeJson(responses);
      return;
    }

    const response = await handleJsonRpcMessage(payload);
    if (response !== null) writeJson(response);
  }

  rl.on("line", (line) => {
    chain = chain.then(() =>
      processLine(line).catch((err) => {
        writeJson({
          jsonrpc: "2.0",
          id: null,
          error: {
            code: -32603,
            message: err instanceof Error ? err.message : String(err),
          },
        });
      }),
    );
  });

  return {
    close: () => rl.close(),
    waitIdle: () => chain,
  };
}

// Only start listening when executed directly as a CLI binary (handles symlinks & Windows paths).
function isExecutedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return import.meta.url === pathToFileURL(process.argv[1]).href;
  }
}

if (isExecutedDirectly()) {
  startStdioServer();
}
