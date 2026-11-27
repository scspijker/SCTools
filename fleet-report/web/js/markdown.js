import { DEFAULT_CATEGORIES } from "./catalog.js";
import { casefold, compareText, strip, stripEnd } from "./text.js";

const REPORT_SOURCES = [
  ["Ships", "https://robertsspaceindustries.com/en/ship-matrix", "catalog"],
  ["Loaners", "https://support.robertsspaceindustries.com/hc/en-us/articles/360003093114-Loaner-Ship-Matrix", "loaner_matrix"],
  ["Included craft", "https://support.robertsspaceindustries.com/hc/en-us/articles/4408770370455-Included-Vessels-Snub-Fighters-and-Rovers", "included_vessels"],
];

function escapeMarkdown(value) {
  return value.replace(/\n/g, " ").replace(/[\\`*_\[\]<#|]/g, "\\$&");
}

function checkedDate(section) {
  const date = typeof section?.checked_at === "string" ? section.checked_at.slice(0, 10) : "";
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(date)) return "unknown";
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date ? "unknown" : date;
}

function shipLine(item, registry) {
  let suffix = item.count > 1 ? ` x${item.count}` : "";
  if (item.kind !== "pledge") {
    const sources = item.sources.map((source) => escapeMarkdown(registry.info(source).name)).join(", ");
    suffix += ` (*${item.kind === "loaner" ? "loaner for" : `${item.kind}:`} ${sources}*)`;
  }
  return `- ${escapeMarkdown(registry.display(item.name))}${suffix}`;
}

function chainLine(chain) {
  const { owned, total, discounted, unknownSavings } = chain;
  const parts = [total ? `${owned}/${total} held` : "no CCU steps"];
  if (total) {
    const unknown = unknownSavings ? ` (${unknownSavings} unknown)` : "";
    parts.push(`${discounted}/${total} with savings${unknown}`);
  }
  parts.push(...new Set(chain.flags));
  return `- ${escapeMarkdown(chain.label)} (${parts.join("; ")})`;
}

export function renderReport({ available, concepts, diagnostics, chains, hasChainsFile, snapshot, header }, registry) {
  const lines = [];
  if (strip(header)) lines.push(stripEnd(header), "");
  lines.push("# Available Ships (pledges, loaners and included craft)");

  const grouped = new Map();
  for (const item of available) {
    const category = registry.info(item.name).category ?? "Other";
    if (!grouped.has(category)) grouped.set(category, []);
    grouped.get(category).push(item);
  }
  const compareShips = (left, right) => compareText(
    casefold(registry.display(left.name)),
    casefold(registry.display(right.name)),
  );
  for (const category of new Set([...DEFAULT_CATEGORIES, ...grouped.keys()])) {
    const items = grouped.get(category);
    if (!items?.length) continue;
    lines.push(`## ${category}`, "", ...items.sort(compareShips).map((item) => shipLine(item, registry)));
  }
  if (!available.length) lines.push("", "No ships confirmed available from the supplied data.");

  if (hasChainsFile) {
    lines.push("", "# CCU chains", "", ...chains.map(chainLine));
    if (!chains.length) lines.push("- No saved chains supplied.");
  }
  lines.push("", "# Owned Concepts / Not Flight Ready", "");
  lines.push(...[...concepts].sort(compareShips).map((item) => shipLine(item, registry)));
  if (!concepts.length) lines.push("- None confirmed in the supplied data.");

  const review = new Set(diagnostics
    .filter(({ destination }) => destination === "report" || destination === "both")
    .map((diagnostic) => diagnostic.message));
  if (review.size) {
    lines.push("", "# Needs review", "", ...Array.from(review, (message) => `- ${escapeMarkdown(message)}`));
  }
  const dataNotes = REPORT_SOURCES.map(([label, url, name]) => `[${label}](${url}): ${checkedDate(snapshot[name])}`);
  lines.push("", "### Sources", "", "Generated with [BEIC Fleet Report](https://files.robinblitz.tv/beic/tools/fleet-report/)", dataNotes.join(" | "), "");
  return lines.join("\n");
}
