import { parentVariants } from "./catalog.js";

function countNames(names, registry) {
  const counts = new Map();
  for (const name of names) {
    const ship = registry.resolve(name);
    counts.set(ship, (counts.get(ship) ?? 0) + 1);
  }
  return counts;
}

function loanerSources(pledges, rows, registry) {
  const sources = new Map();
  for (const row of rows) {
    const candidates = new Set(parentVariants(row.ship).map((name) => registry.resolve(name)));
    for (const pledge of pledges) {
      const parent = registry.resolve(pledge.name);
      if (!candidates.has(parent)) continue;
      for (const name of row.loaners) {
        const loaner = registry.resolve(name);
        if (!sources.has(loaner)) sources.set(loaner, new Set());
        sources.get(loaner).add(parent);
      }
    }
  }
  return sources;
}

function includedSources(pledges, rows, registry) {
  const sources = new Map();
  const owned = new Set(pledges.map((row) => registry.resolve(row.name)));
  for (const row of rows) {
    const parents = parentVariants(row.ship).map((name) => registry.resolve(name)).filter((ship) => owned.has(ship));
    if (!parents.length) continue;
    for (const name of row.vessels) {
      registry.remember(name);
      const vessel = registry.resolve(name);
      if (!sources.has(vessel)) sources.set(vessel, new Set());
      for (const parent of parents) sources.get(vessel).add(parent);
    }
  }
  return sources;
}

export function buildFleet(pledges, fleet, snapshot, registry) {
  const names = pledges.map((row) => row.name);
  const counts = countNames(names, registry);
  const fleetCounts = countNames(fleet ?? [], registry);
  const originalNames = new Map([...names, ...(fleet ?? [])].map((name) => [registry.resolve(name), name]));
  const sources = loanerSources(pledges, snapshot.loaner_matrix?.rows ?? [], registry);
  const included = includedSources(pledges, snapshot.included_vessels?.rows ?? [], registry);
  const available = [];
  const concepts = [];
  const review = [];

  for (const [ship, count] of counts) {
    const name = originalNames.get(ship);
    const ready = registry.info(name).flight_ready;
    const item = { name, count, kind: "pledge", sources: [] };
    if (ready === false) {
      concepts.push(item);
    } else if (ready == null) {
      review.push(`${registry.display(name)}: flight readiness unknown; excluded from available ships.`);
    } else {
      available.push(item);
      const observed = fleetCounts.get(ship);
      if (fleet !== null && !fleetCounts.has(ship)) {
        review.push(`${registry.display(name)}: flight-ready pledge absent from Fleetview; included based on Ships CSV.`);
      } else if (fleet !== null && observed < count) {
        review.push(`${registry.display(name)}: CSV has ${count} pledges but Fleetview has ${observed} entries; used pledge quantity.`);
      }
    }
  }

  for (const [ship, loanerParents] of sources) {
    if (counts.has(ship)) continue;
    const name = originalNames.get(ship) ?? registry.info(ship).name;
    const kind = included.has(ship) ? "included" : "loaner";
    const parents = [...(included.get(ship) ?? loanerParents)].sort();
    const ready = registry.info(name).flight_ready;
    if (kind === "included" && ready === false) continue;
    if (fleet !== null && !fleetCounts.has(ship)) {
      const displayParents = parents.map((parent) => registry.display(parent)).join(", ");
      review.push(`${registry.display(name)}: expected ${kind} for ${displayParents}, absent from Fleetview.`);
      continue;
    }
    if (ready === false) {
      review.push(`${registry.display(name)}: listed as a loaner but marked not flight ready; excluded pending review.`);
      continue;
    }
    available.push({ name, count: 1, kind, sources: parents });
  }

  const accounted = new Set([...counts.keys(), ...sources.keys()]);
  for (const [ship, parents] of included) {
    if (counts.has(ship)) continue;
    const name = originalNames.get(ship) ?? registry.info(ship).name;
    const ready = registry.info(name).flight_ready;
    const item = { name, count: 1, kind: "included", sources: [...parents].sort() };
    if (ready === false) {
      concepts.push(item);
      accounted.add(ship);
      continue;
    }
    if (sources.has(ship) || !fleetCounts.has(ship)) continue;
    if (ready == null) {
      review.push(`${registry.display(name)}: included with ${item.sources.join(", ")}; not confirmed flight ready, so excluded from available ships.`);
    } else {
      available.push(item);
    }
    accounted.add(ship);
  }

  for (const ship of [...fleetCounts.keys()].sort()) {
    if (!accounted.has(ship)) {
      review.push(`${registry.display(originalNames.get(ship))}: Fleetview-only entry with no matched pledge, loaner, or included-vessel source.`);
    }
  }
  return { available, concepts, review };
}
