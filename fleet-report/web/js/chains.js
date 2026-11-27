import { InputError, isRecord, shipAccounts } from "./exports.js";

function isHeld(step) {
  // Python counts a true hangarCount as 1.
  const hasHangarCount = step.hangarCount === true ||
    (typeof step.hangarCount === "number" && step.hangarCount > 0);
  return hasHangarCount
    && step.isVirtual !== true && step.isInBuyback !== true
    && step.isFromStore !== true && step.origin === "upgrades";
}

export function calculateChains(savedChains, pledges, registry, account) {
  const chains = [];
  const warnings = [];
  const starters = new Map();
  const pledgeIds = new Map(pledges
    .filter((row) => row.pledgeId != null)
    .map((row) => [String(row.pledgeId), registry.resolve(row.name)]));
  const accounts = shipAccounts(pledges);
  for (const saved of savedChains) {
    if (!isRecord(saved) || !Array.isArray(saved.chain) || !saved.chain.length) {
      throw new InputError("chains", "invalid-chain", "Saved chain needs a nonempty chain array");
    }
    if (Object.hasOwn(saved, "options") && !isRecord(saved.options)) {
      throw new InputError("chains", "invalid-options", "Saved chain options must be an object.");
    }
    const owner = saved.options?.account;
    if (account && owner && owner !== account) continue;
    if (owner && accounts.length && !accounts.includes(owner)) {
      warnings.push("Skipped a saved chain belonging to another account.");
      continue;
    }
    if (!saved.chain.every(isRecord)) {
      throw new InputError("chains", "invalid-step", "Saved chain contains an invalid step");
    }
    const [starter, ...upgrades] = saved.chain;
    const source = saved.fromShipName || starter.name;
    const target = saved.toShipName || saved.options?.targetShipName;
    if (typeof source !== "string" || typeof target !== "string") {
      throw new InputError("chains", "missing-endpoints", "Saved chain lacks source or target name");
    }
    const label = `${registry.display(source)} -> ${registry.display(target)}`;
    const flags = [];
    let previous = registry.resolve(source);
    let owned = 0;
    let discounted = 0;
    let unknownSavings = 0;
    for (const step of upgrades) {
      if (typeof step.shipFrom !== "string" || typeof step.shipTo !== "string") {
        throw new InputError("chains", "invalid-upgrade", `Invalid upgrade in ${label}`);
      }
      registry.remember(step.shipFrom);
      registry.remember(step.shipTo);
      if (registry.resolve(step.shipFrom) !== previous) flags.push("route has a gap");
      previous = registry.resolve(step.shipTo);
      if (isHeld(step)) owned++;
      if (typeof step.savings !== "number") unknownSavings++;
      else if (step.savings > 0) discounted++;
    }
    if (previous !== registry.resolve(target)) flags.push("saved steps do not reach target");
    const baseId = starter.pledgeId == null ? null : String(starter.pledgeId);
    if (baseId === null || pledgeIds.get(baseId) !== registry.resolve(source) || starter.origin !== "hangar") {
      flags.push("starter not matched to current pledge CSV");
    } else {
      starters.set(baseId, (starters.get(baseId) ?? 0) + 1);
    }
    chains.push({ label, owned, total: upgrades.length, flags, discounted, unknownSavings });
  }
  if ([...starters.values()].some((uses) => uses > 1)) {
    warnings.push("Multiple saved chains use the same starting pledge; they are alternative plans.");
  }
  return { chains, warnings };
}
