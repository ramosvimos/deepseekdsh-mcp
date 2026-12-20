import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { apply, inject, name } from "../src/dsh-skill-provider.js";

test("DSH plugin bundle manifest, locales, patch, and skill provider stay valid", async () => {
  assert.equal(name, "skill-deepseekdsh-docs");
  assert.deepEqual(inject, ["skills"]);

  let registered = null;
  apply({
    skills: {
      registerProvider(factory) {
        registered = factory();
      },
    },
  });

  assert.ok(registered);
  const candidates = await registered.list();
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].name, "deepseekdsh-docs");
  assert.equal(candidates[0].rank, 600);

  const loaded = await registered.get(candidates[0]);
  assert.equal(loaded.name, "deepseekdsh-docs");
  assert.doesNotMatch(loaded.content, /^---/);
  assert.match(loaded.content, /# DeepSeekDSH Docs, Diagnostics & MCP Config Skill/);

  const [pkgRaw, patch, zhRaw, enRaw] = await Promise.all([
    readFile(new URL("../../package.json", import.meta.url), "utf8"),
    readFile(new URL("../../cordis.patch.yml", import.meta.url), "utf8"),
    readFile(new URL("../../locale/zh.json", import.meta.url), "utf8"),
    readFile(new URL("../../locale/en.json", import.meta.url), "utf8"),
  ]);

  const pkg = JSON.parse(pkgRaw);
  assert.equal(pkg.dsh?.bundle?.patch, "./cordis.patch.yml");
  assert.equal(pkg.exports["./cordis.patch.yml"], "./cordis.patch.yml");
  assert.equal(pkg.exports["./dsh-skill"], "./mcp-server/src/dsh-skill-provider.js");
  assert.equal(pkg.exports["./locale/*.json"], "./locale/*.json");
  assert.equal(pkg.exports["./package.json"], "./package.json");

  assert.ok(JSON.parse(zhRaw).meta.title);
  assert.ok(JSON.parse(enRaw).meta.title);

  assert.match(patch, /@deepseek-ai\/dsh-mcp-client/);
  assert.match(patch, /https:\/\/mcp\.deepseekdsh\.com\/mcp/);
  assert.match(patch, /deepseekdsh-mcp\/dsh-skill/);
});
