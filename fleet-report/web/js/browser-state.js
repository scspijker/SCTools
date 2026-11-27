import { InputError, isRecord, parseFleet, parseSavedChains, parseShips, shipAccounts } from "./exports.js";
import { generateReport } from "./report.js";

const parsers = { ships: parseShips, fleet: parseFleet, chains: parseSavedChains };
const sources = [
  ["catalog", "Ships"],
  ["loaner_matrix", "Loaners"],
  ["included_vessels", "Included craft"],
];

function validName(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function validRows(rows, validate) {
  return Array.isArray(rows) && rows.length > 0 && rows.every((row) => isRecord(row) && validate(row));
}

function validRelation(row, names) {
  return validName(row.ship) && Array.isArray(row[names]) && row[names].length > 0
    && row[names].every(validName);
}

function snapshotDates(snapshot) {
  const catalog = snapshot?.catalog?.ships;
  const validCatalog = validRows(catalog, (row) => validName(row.name)
    && (row.display == null || validName(row.display))
    && (row.aliases == null || (Array.isArray(row.aliases) && row.aliases.every(validName)))
    && (row.flight_ready == null || typeof row.flight_ready === "boolean"));
  if (!validCatalog || !catalog.some((row) => row.flight_ready === true)
      || !validRows(snapshot.loaner_matrix?.rows, (row) => validRelation(row, "loaners"))
      || !validRows(snapshot.included_vessels?.rows, (row) => validRelation(row, "vessels"))) {
    throw new InputError("snapshot", "invalid-snapshot", "The public RSI data is incomplete or invalid.");
  }
  return sources.map(([source, label]) => {
    const stamp = snapshot[source].checked_at;
    const date = typeof stamp === "string" ? stamp.slice(0, 10) : "";
    const parsed = /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null;
    if (parsed === null || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      throw new InputError("snapshot", "invalid-date", `The public RSI data has an invalid check date for ${label}.`);
    }
    return { label, date };
  });
}

export function createReportState(onChange) {
  const files = { ships: null, fleet: null, chains: null };
  let snapshot = { status: "loading" };
  let header = "";
  let account = "";

  function current() {
    const accounts = files.ships?.status === "ready" ? shipAccounts(files.ships.value) : [];
    const view = { files, snapshot, accounts, account, result: null, inputError: null };
    if (snapshot.status !== "ready") return { ...view, reason: `snapshot-${snapshot.status}` };
    const entries = Object.values(files);
    if (entries.some((entry) => entry?.status === "loading")) return { ...view, reason: "file-loading" };
    if (entries.some((entry) => entry?.status === "error")) return { ...view, reason: "file-error" };
    if (!files.ships) return { ...view, reason: "missing-ships" };

    try {
      const result = generateReport({
        ships: files.ships.value,
        fleet: files.fleet?.value ?? null,
        savedChains: files.chains?.value ?? null,
        account: account || null,
        snapshot: snapshot.value,
        header,
      });
      return { ...view, reason: "ready", result };
    } catch (error) {
      if (!(error instanceof InputError)) throw error;
      const reason = error.code === "account-required" ? "account-required" : "file-error";
      return { ...view, reason, inputError: error };
    }
  }

  async function selectFile(kind, file) {
    if (kind === "ships") account = "";
    if (!file) {
      files[kind] = null;
      onChange();
      return;
    }
    const pending = { status: "loading", name: file.name };
    files[kind] = pending;
    onChange();
    try {
      const bytes = await file.arrayBuffer();
      // A replacement or removal takes precedence over an older pending read.
      if (files[kind] !== pending) return;
      const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      files[kind] = { ...pending, status: "ready", value: parsers[kind](text) };
    } catch (error) {
      if (files[kind] !== pending) return;
      const message = error instanceof InputError ? error.message : "Could not read this file as UTF-8 text.";
      files[kind] = { ...pending, status: "error", message };
    }
    onChange();
  }

  return {
    current,
    selectFile,
    setHeader(value) {
      header = value;
      onChange();
    },
    setAccount(value) {
      account = value;
      onChange();
    },
    setSnapshot(value) {
      try {
        snapshot = { status: "ready", value, dates: snapshotDates(value) };
      } catch (error) {
        if (!(error instanceof InputError)) throw error;
        snapshot = { status: "error", message: error.message };
      }
      onChange();
    },
    setSnapshotError(message) {
      snapshot = { status: "error", message };
      onChange();
    },
  };
}
