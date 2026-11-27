import { publicLabels, Registry } from "./catalog.js";
import { calculateChains } from "./chains.js";
import { InputError, selectPledges } from "./exports.js";
import { buildFleet } from "./fleet.js";
import { renderReport } from "./markdown.js";

export function generateReport({ ships = null, fleet = null, savedChains = null, snapshot, header = "", account = null }) {
  const pledges = selectPledges(ships, account);
  if (!Array.isArray(snapshot?.catalog?.ships) || !snapshot.catalog.ships.length) {
    throw new InputError("snapshot", "missing-catalog", "The public data snapshot has no ship catalog.");
  }

  const diagnostics = [];
  const addDiagnostic = (message, destination = "both") => diagnostics.push({ message, destination });
  if (fleet === null) {
    addDiagnostic("No Fleetview supplied: availability is based on catalog status and expected loaner entitlements, not confirmation from your account or in-game inventory.", "log");
  }
  if (!snapshot.catalog.ships.some((row) => publicLabels(row.type).length || publicLabels(row.focus).length)) {
    addDiagnostic("Cached ship catalog has no public type/focus fields.", "log");
  }
  if (!snapshot.included_vessels?.rows?.length) {
    addDiagnostic("No included-vessel metadata available; run online to identify included craft from the public RSI table.");
  }
  if (snapshot.catalog.seed) {
    addDiagnostic("Ship-status cache contains seed data, not a live status check; refresh online before relying on availability.", "log");
  }
  if (snapshot.loaner_matrix?.partial) {
    addDiagnostic("Loaner cache contains a partial matrix; refresh online for complete public data.", "log");
  }

  const registry = new Registry(snapshot);
  const { available, concepts, review } = buildFleet(pledges, fleet, snapshot, registry);
  for (const message of review) addDiagnostic(message);
  const { chains, warnings } = calculateChains(savedChains ?? [], pledges, registry, account);
  for (const message of new Set(warnings)) addDiagnostic(message, "log");

  const markdown = renderReport({ available, concepts, diagnostics, chains, hasChainsFile: savedChains !== null, snapshot, header }, registry);
  return { markdown, diagnostics };
}
