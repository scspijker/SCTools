import { casefold, strip } from "./text.js";

export const DEFAULT_CATEGORIES = [
  "Combat", "Industrial", "Transport", "Exploration", "Support", "Competition",
  "Ground Vehicles", "Multi-Role", "Other",
];

const TYPE_CATEGORIES = {
  "combat": "Combat",
  "industrial": "Industrial",
  "industry": "Industrial",
  "transport": "Transport",
  "transporter": "Transport",
  "exploration": "Exploration",
  "support": "Support",
  "competition": "Competition",
  "ground": "Ground Vehicles",
  "multi": "Multi-Role",
  "multirole": "Multi-Role",
  "starter": "Multi-Role",
  "destroyer": "Combat",
  "various": "Other"
};

const MANUFACTURERS = {
  "Roberts Space Industries": "RSI",
  "Origin Jumpworks": "Origin",
  "Origin Jumpworks GmbH": "Origin",
  "Aegis Dynamics": "Aegis",
  "Anvil Aerospace": "Anvil",
  "ARGO Astronautics": "Argo",
  "Argo Astronautics": "Argo",
  "Kruger Intergalactic": "Kruger",
  "Musashi Industrial and Starflight Concern": "MISC",
  "Drake Interplanetary": "Drake",
  "Crusader Industries": "Crusader",
  "Gatac Manufacture": "Gatac",
  "Tumbril Land Systems": "Tumbril",
  "Consolidated Outland": "Consolidated Outland",
  "Mirai": "Mirai",
  "MISC": "MISC",
  "RSI": "RSI",
  "Origin": "Origin",
  "Argo": "Argo",
  "Aegis": "Aegis",
  "Anvil": "Anvil",
  "Kruger": "Kruger",
  "Gatac": "Gatac",
  "Tumbril": "Tumbril",
  "Drake": "Drake",
  "Crusader": "Crusader"
};

const SOURCE_GROUPS = {
  "600i Explorer and Executive": [
    "600i Explorer",
    "600i Executive Edition",
    "600i Executive"
  ],
  "Carrack / Carrack Expedition": [
    "Carrack",
    "Carrack Expedition"
  ],
  "Carrack w/ C8X / Carrack Expedition w/C8X": [
    "Carrack w/ C8X",
    "Carrack Expedition w/C8X"
  ],
  "Hull D, E": [
    "Hull D",
    "Hull E"
  ],
  "Idris-M & P": [
    "Idris-M",
    "Idris-P",
    "Idris-M Frigate",
    "Idris-P Frigate"
  ],
  "Pulse (+ LX)": [
    "Pulse",
    "Pulse LX"
  ],
  "X1 (+ Velocity, Force)": [
    "X1",
    "X1 Velocity",
    "X1 Force"
  ],
  "Cyclone Variants": [
    "Cyclone",
    "Cyclone RC",
    "Cyclone RN",
    "Cyclone TR",
    "Cyclone AA",
    "Cyclone MT"
  ],
  "Fury Variants": [
    "Fury",
    "Fury MX",
    "Fury LX"
  ],
  "G12 Variants": [
    "G12",
    "G12a",
    "G12r"
  ],
  "Storm Variants": [
    "Storm",
    "Storm AA"
  ],
  "Constellation Andromeda": [
    "Constellation Andromeda",
    "Constellation Mk IV Andromeda"
  ],
  "Constellation Aquila": [
    "Constellation Aquila",
    "Constellation Mk IV Aquila"
  ],
  "Constellation Phoenix": [
    "Constellation Phoenix",
    "Constellation Mk IV Phoenix"
  ],
  "Idris-M Frigate": [
    "Idris-M",
    "Idris-M Frigate"
  ],
  "Idris-P Frigate": [
    "Idris-P",
    "Idris-P Frigate"
  ]
};

const FOCUS_CATEGORIES = {
  "Combat": /\b(fighter|gunship|bomber|interceptor|interdiction|combat|dropship|drop ship|corvette|frigate|destroyer|patrol)\b/,
  "Industrial": /\b(mining|salvage|salvaging|refining|refinery|construction|science|agriculture|industrial)\b/,
  "Transport": /\b(freight|cargo|passenger|transport|data|courier)\b/,
  "Exploration": /\b(exploration|explorer|expedition|pathfinder|touring)\b/,
  "Support": /\b(medical|refuel|refueling|refuelling|repair|rearm|rearming|recovery|rescue|reporting|tug)\b/,
  "Competition": /\b(racing|racer|competition)\b/,
  "Ground Vehicles": /\b(ground|rover|buggy|tank|bike)\b/,
};

const manufacturerPrefixes = Object.keys(MANUFACTURERS)
  .sort((a, b) => b.length - a.length)
  .map(casefold);

// Fleetview can use a shorter name than the current public catalog.
const CATALOG_ALIASES = {
  "Constellation Mk V Centaurus": ["Constellation Centaurus"],
};

export function key(name) {
  let normalized = strip(casefold(name.normalize("NFKC")));
  for (const prefix of manufacturerPrefixes) {
    if (normalized.startsWith(prefix + " ")) {
      normalized = strip(normalized.slice(prefix.length));
      break;
    }
  }
  return normalized.replace(/[^a-z0-9]+/g, "");
}

const sourceGroups = new Map(Object.entries(SOURCE_GROUPS).map(([name, variants]) => [key(name), variants]));

export function parentVariants(name) {
  return sourceGroups.get(key(name)) ?? [name];
}

export function publicLabels(value) {
  if (typeof value === "string") {
    const label = strip(value);
    return label ? [label] : [];
  }
  if (Array.isArray(value)) return value.flatMap(publicLabels);
  if (value && typeof value === "object") {
    for (const field of ["name", "slug", "code"]) {
      const labels = publicLabels(value[field]);
      if (labels.length) return labels;
    }
  }
  return [];
}

export function shipCategory(ship) {
  const careers = new Set();
  for (const label of publicLabels(ship.type)) {
    const type = key(label);
    if (Object.hasOwn(TYPE_CATEGORIES, type)) careers.add(TYPE_CATEGORIES[type]);
  }
  if (careers.size) return careers.size === 1 ? careers.values().next().value : "Multi-Role";
  const focus = casefold(publicLabels(ship.focus).join(" ")).replace(/[^a-z0-9]+/g, " ");
  if (/\bmulti role\b/.test(focus)) return "Multi-Role";
  const matches = Object.keys(FOCUS_CATEGORIES).filter((category) => FOCUS_CATEGORIES[category].test(focus));
  if (matches.length > 1) return "Multi-Role";
  return matches[0] ?? "Other";
}

export class Registry {
  #ships = new Map();
  #aliases = new Map();

  constructor(snapshot) {
    for (const row of snapshot.catalog?.ships ?? []) this.#add(row);
    for (const row of snapshot.loaner_matrix?.rows ?? []) {
      for (const name of row.loaners) this.remember(name);
    }
  }

  #add(row) {
    const canonical = key(row.name);
    this.#ships.set(canonical, { ...row, category: shipCategory(row) });
    this.#aliases.set(canonical, canonical);
    this.#aliases.set(key(row.display ?? row.name), canonical);
    for (const alias of row.aliases ?? []) this.#aliases.set(key(alias), canonical);
    for (const alias of CATALOG_ALIASES[row.name] ?? []) this.#aliases.set(key(alias), canonical);
  }

  remember(name) {
    if (!this.#ships.has(this.resolve(name))) this.#add({ name, display: name });
  }

  resolve(name) {
    const normalized = key(name);
    if (this.#aliases.has(normalized)) return this.#aliases.get(normalized);
    // RSI's article can say Ursa Rover or Lynx Rover where the catalog omits Rover.
    if (normalized.endsWith("rover")) return this.#aliases.get(normalized.slice(0, -5)) ?? normalized;
    return normalized;
  }

  info(name) {
    return this.#ships.get(this.resolve(name)) ?? { name, display: name };
  }

  display(name) {
    const row = this.info(name);
    return row.display ?? row.name;
  }
}
