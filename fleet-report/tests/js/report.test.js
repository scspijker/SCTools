import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { key, Registry, shipCategory } from "../../web/js/catalog.js";
import { InputError, parseFleet, parseSavedChains, parseShips, shipAccounts } from "../../web/js/exports.js";
import { generateReport } from "../../web/js/report.js";
import { exportText } from "../../web/js/text.js";

const fixtures = new URL("../fixtures/", import.meta.url);
const readFixture = (file) => readFileSync(new URL(file, fixtures));
const { snapshot: snapshotFile, cases } = JSON.parse(readFixture("browser-baseline/cases.json"));
const snapshot = JSON.parse(readFixture(snapshotFile));
const browserErrorCodes = {
  "Expecting value": "invalid-json",
  "No ships*.csv export found": "required",
};

function renderCase({ inputs, account }) {
  const input = (kind) => {
    const source = inputs[kind];
    return source?.file ? readFixture(source.file).toString("utf8") : source?.text;
  };
  const ships = input("ships");
  const fleet = input("fleet");
  const chains = input("chains");
  return generateReport({
    ships: ships === undefined ? null : parseShips(ships),
    fleet: fleet === undefined ? null : parseFleet(fleet),
    savedChains: chains === undefined ? null : parseSavedChains(chains),
    header: exportText(input("header") ?? ""),
    account,
    snapshot,
  });
}

for (const scenario of cases) {
  test(scenario.name, () => {
    if (scenario.error) {
      const { input, contains } = scenario.error;
      assert.throws(() => renderCase(scenario), (error) => {
        if (!(error instanceof InputError) || error.input !== input) return false;
        const code = browserErrorCodes[contains];
        return code ? error.code === code : error.message.includes(contains);
      });
    } else {
      assert.deepEqual(Buffer.from(renderCase(scenario).markdown, "utf8"), readFixture(scenario.report));
    }
  });
}

test("CSV handles a BOM, quoted punctuation and line breaks without coercing account or pledge ID", () => {
  const ships = parseShips('\uFEFFname,place,pledgeId,account,notes\r\n'
    + '"Aegis Eclipse",hangar,001,"Rôle, ""Alpha""","line 1\r\nline 2"\r\n'
    + '\r\nMantis,buyback,002,Other,');
  assert.deepEqual(ships, [{ name: "Aegis Eclipse", pledgeId: "001", account: 'Rôle, "Alpha"' }]);
  assert.deepEqual(shipAccounts(ships), ['Rôle, "Alpha"']);
  assert.deepEqual(parseFleet('\uFEFF[{"name":"Eclipse"},{"name":"Component","type":"item"}]'), ["Eclipse"]);
  assert.throws(() => parseShips('name,place\n"unclosed'), { input: "ships", code: "invalid-csv" });
});

test("catalog preserves Unicode normalisation, category precedence, and distinct variants", () => {
  assert.equal(key("  ＲＳＩ  Ｍantis  "), "mantis");
  assert.equal(key("Straße"), key("STRASSE"));
  assert.notEqual(key("Fury LX"), key("Fury"));
  const registry = new Registry({ catalog: { ships: [{ name: "Ursa", display: "RSI Ursa" }] } });
  assert.equal(registry.display("Ursa Rover"), "RSI Ursa");
  assert.equal(shipCategory({ type: { slug: "Transporter" }, focus: "Mining" }), "Transport");
  assert.equal(shipCategory({ type: "constructor", focus: "Mining and scouting" }), "Industrial");
  assert.equal(shipCategory({ focus: ["Mining", { name: "Repair" }] }), "Multi-Role");
});

test("large numeric and string pledge IDs match exactly, and shared starters stay in diagnostics", () => {
  const ships = parseShips("name,place,pledgeId\nEclipse,hangar,9007199254740993");
  const savedChains = parseSavedChains('\uFEFF{"chains":['
    + '{"chain":[{"name":"Eclipse","pledgeId":9007199254740993,"origin":"hangar"}],'
    + '"toShipName":"Eclipse","note":"\\"pledgeId\\": 9007199254740993"},'
    + '{"chain":[{"name":"Eclipse","pledgeId":"9007199254740993","origin":"hangar"}],"toShipName":"Eclipse"},'
    + '{"chain":[{"name":"Eclipse","pledgeId":9007199254740992,"origin":"hangar"}],"toShipName":"Eclipse"}]}');
  assert.equal(savedChains[0].note, '"pledgeId": 9007199254740993');
  const report = generateReport({ ships, fleet: ["Eclipse"], savedChains, snapshot });
  assert.equal(report.markdown.match(/no CCU steps\)/g)?.length, 2);
  assert.equal(report.markdown.match(/starter not matched/g)?.length, 1);
  const warning = report.diagnostics.find(({ message }) => message.includes("same starting pledge"));
  assert.equal(warning?.destination, "log");
  assert.doesNotMatch(report.markdown, /same starting pledge/);
});

test("an incomplete Fleetview retains a ready pledge and flags the mismatch", () => {
  const report = generateReport({
    ships: parseShips("name,place\nEclipse,hangar"),
    fleet: parseFleet("[]"),
    snapshot,
  });
  assert.match(report.markdown, /- Aegis Eclipse/);
  assert.ok(report.diagnostics.some(({ message }) => message.includes("flight-ready pledge absent from Fleetview; included based on Ships CSV")));
  assert.doesNotMatch(report.markdown, /Needs review|absent from Fleetview/);
  assert.doesNotMatch(report.markdown, /No Fleetview supplied/);
});

test("hangar ships remain available when Fleetview contains chain targets instead", () => {
  const publicSnapshot = JSON.parse(readFileSync(new URL("../../web/data/ship-data.json", import.meta.url)));
  const report = generateReport({
    ships: parseShips("name,place\nConstellation Mk V Centaurus,hangar\nVulture,hangar\nSkylark,hangar"),
    fleet: parseFleet('[{"name":"galaxy","type":"ship"},{"name":"skylark","type":"ship"}]'),
    snapshot: publicSnapshot,
  });
  assert.match(report.markdown, /- RSI Constellation Mk V Centaurus/);
  assert.match(report.markdown, /- Drake Vulture/);
  assert.ok(report.diagnostics.some(({ message }) => message.includes("RSI Galaxy: Fleetview-only entry")));
  assert.doesNotMatch(report.markdown, /Needs review|Fleetview-only entry/);
});

test("Fleetview's shortened Centaurus name matches the Mk V pledge", () => {
  const publicSnapshot = JSON.parse(readFileSync(new URL("../../web/data/ship-data.json", import.meta.url)));
  const report = generateReport({
    ships: parseShips("name,place\nConstellation Mk V Centaurus,hangar"),
    fleet: parseFleet('[{"name":"constellation centaurus","type":"ship"}]'),
    snapshot: publicSnapshot,
  });
  assert.match(report.markdown, /- RSI Constellation Mk V Centaurus/);
  assert.ok(!report.diagnostics.some(({ message }) => /absent from Fleetview|Fleetview-only entry/.test(message)));
  const registry = new Registry(publicSnapshot);
  assert.notEqual(registry.resolve("Constellation Mk IV Centaurus"), registry.resolve("Constellation Mk V Centaurus"));
});
