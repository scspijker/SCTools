import assert from "node:assert/strict";
import { File } from "node:buffer";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { createReportState } from "../../web/js/browser-state.js";
import { renderPreview } from "../../web/js/preview.js";

const fixtures = new URL("../fixtures/", import.meta.url);
const readFixture = (path) => readFileSync(new URL(path, fixtures));
const fixtureFile = (path) => new File([readFixture(path)], path);
const snapshot = JSON.parse(readFixture("report-cache.json"));

test("live input changes drive Markdown, optional files can be removed, and errors invalidate the report", async () => {
  const reasons = [];
  const state = createReportState(() => reasons.push(state.current().reason));
  state.setSnapshot(snapshot);
  assert.equal(state.current().reason, "missing-ships");

  await state.selectFile("ships", fixtureFile("ships.csv"));
  await state.selectFile("fleet", fixtureFile("fleet.json"));
  await state.selectFile("chains", fixtureFile("chains.json"));
  state.setHeader(readFixture("header.md").toString("utf8"));
  const original = state.current().result.markdown;
  assert.equal(original, readFixture("expected_fleet.md").toString("utf8"));
  assert.match(renderPreview(original), /<em>loaner for Arrastra<\/em>/);

  state.setHeader("## Pilot assignments\n\n- **Lead**");
  assert.match(renderPreview(state.current().result.markdown), /<h2>Pilot assignments<\/h2><ul><li><strong>Lead<\/strong>/);
  const read = state.selectFile("fleet", new File(["{"], "bad.json"));
  assert.equal(state.current().reason, "file-loading");
  assert.equal(state.current().result, null);
  await read;
  assert.equal(state.current().reason, "file-error");
  assert.match(state.current().files.fleet.message, /not valid JSON/);
  assert.equal(state.current().result, null);

  await state.selectFile("fleet", null);
  assert.doesNotMatch(state.current().result.markdown, /No Fleetview supplied/);
  assert.ok(state.current().result.diagnostics.some(({ message }) => message.includes("No Fleetview supplied")));
  await state.selectFile("chains", null);
  assert.doesNotMatch(state.current().result.markdown, /# CCU chains/);
  await state.selectFile("chains", new File(['{"chains":[]}'], "empty-chains.json"));
  assert.match(state.current().result.markdown, /# CCU chains\n\n- No saved chains supplied\./);
  await state.selectFile("ships", null);
  assert.equal(state.current().result, null);
  assert.ok(reasons.includes("file-loading"));
});

test("late file reads cannot replace a newer selection or restore a removed file", async () => {
  const state = createReportState(() => {});
  state.setSnapshot(snapshot);
  for (const replacement of [fixtureFile("ships.csv"), null]) {
    let finish;
    const pending = state.selectFile("ships", {
      name: "old.csv",
      arrayBuffer: () => new Promise((resolve) => { finish = resolve; }),
    });
    await state.selectFile("ships", replacement);
    finish(new TextEncoder().encode("name,place\nMantis,hangar").buffer);
    await pending;
    assert.equal(state.current().files.ships?.name, replacement?.name);
    assert.equal(state.current().reason, replacement ? "ready" : "missing-ships");
  }
});

test("an account selection filters the report and is cleared by a new ships file", async () => {
  const state = createReportState(() => {});
  state.setSnapshot(snapshot);
  const ships = fixtureFile("browser-baseline/multi-account-ships.csv");
  await state.selectFile("ships", ships);
  assert.deepEqual(state.current().accounts, ["Account A", "Account B"]);
  assert.equal(state.current().reason, "account-required");
  state.setAccount("Account B");
  assert.match(state.current().result.markdown, /- RSI Mantis/);
  assert.doesNotMatch(state.current().result.markdown, /Eclipse/);
  await state.selectFile("ships", ships);
  assert.equal(state.current().reason, "account-required");
});

test("the deployed snapshot loads and malformed source data blocks the report", async () => {
  const state = createReportState(() => {});
  const deployed = JSON.parse(readFileSync(new URL("../../web/data/ship-data.json", import.meta.url)));
  state.setSnapshot(deployed);
  await state.selectFile("ships", fixtureFile("ships.csv"));
  assert.equal(state.current().reason, "ready");
  state.setSnapshot({ ...deployed, loaner_matrix: { rows: [] } });
  assert.equal(state.current().reason, "snapshot-error");
  assert.equal(state.current().result, null);
});

test("preview renders basic formatting and keeps raw HTML and embedded resources inert", () => {
  const markdown = [
    "# Roles", "", "1. **Pilot**", "2. *Gunner*", "",
    "[RSI](https://robertsspaceindustries.com/)", "",
    "<script>doSomething()</script>",
    '<img src="https://example.com/raw.png">',
    "![Insignia](https://example.com/badge.png)",
    "[Unsafe](javascript:alert)", "",
    "~~~html", "<em>code</em>", "~~~",
  ].join("\n");
  const html = renderPreview(markdown);
  assert.match(html, /<h1>Roles<\/h1><ol><li><strong>Pilot<\/strong><\/li><li><em>Gunner<\/em>/);
  assert.match(html, /<a href="https:\/\/robertsspaceindustries\.com\/"[^>]*>RSI<\/a>/);
  assert.match(html, /<pre><code>&lt;em&gt;code&lt;\/em&gt;\n<\/code><\/pre>/);
  assert.doesNotMatch(html, /<script|<img|href="javascript:|https:\/\/example\.com\/badge/);
});

test("preview handles long unfinished Markdown as literal text", () => {
  const line = "[".repeat(40_000) + "a".repeat(40_000);
  assert.equal(renderPreview(line), "<p>" + line + "\n</p>");
});
