import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const PROVIDER_NAME = "deepseekdsh-docs-bundled";
const SKILL_MD_URL = new URL("../../skills/deepseekdsh-docs/SKILL.md", import.meta.url);
const RESOURCE_BASE = {
  kind: "directory",
  path: fileURLToPath(new URL("../../skills/deepseekdsh-docs/", import.meta.url)),
};

const CANDIDATE = {
  name: "deepseekdsh-docs",
  description:
    "Search live bilingual DeepSeekDSH (deepseekdsh.com) documentation, diagnose DeepSeek Harness (DSH) terminal errors and stack traces, read structured Markdown guides, check CLI/Desktop release channels, and safely convert Claude/Cursor MCP JSON configs to DSH cordis.patch.yml. Use whenever a user asks about DeepSeek Harness (DSH) installation, API keys, providers, MCP setup, Docker, IM plugins, scheduled tasks, headless CI mode, Web UI, error fixes, or DSH release versions.",
  invocation: {
    modelInvocable: true,
    userInvocable: true,
  },
  provider: PROVIDER_NAME,
  source: "bundled",
  resourceBase: RESOURCE_BASE,
  rank: 600,
  locator: SKILL_MD_URL,
};

const provider = {
  name: PROVIDER_NAME,
  list: () => Promise.resolve([CANDIDATE]),
  async get() {
    const raw = await readFile(SKILL_MD_URL, "utf8");
    const content = raw.replace(/^---[\s\S]*?---\r?\n/, "");
    return {
      name: CANDIDATE.name,
      description: CANDIDATE.description,
      invocation: CANDIDATE.invocation,
      provider: CANDIDATE.provider,
      source: CANDIDATE.source,
      resourceBase: RESOURCE_BASE,
      content,
    };
  },
};

export const name = "skill-deepseekdsh-docs";
export const inject = ["skills"];

export function apply(ctx) {
  ctx.skills.registerProvider(() => provider);
}
