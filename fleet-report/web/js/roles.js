export const ROLE_STORAGE_KEY = "ccu-fleet.roles.v1";
export const DEFAULT_ROLES = [
  "Flexible", "Pilot", "Turret Gunner", "FPS", "Salvaging", "Mining",
  "Cargo hauling", "Exploration", "Medical", "Engineering", "Refueling", "Racing",
];

export function loadRoles(storage) {
  let saved;
  try {
    saved = JSON.parse(storage?.getItem(ROLE_STORAGE_KEY) ?? "null");
  } catch {
    saved = null;
  }
  const result = [];
  if (Array.isArray(saved)) {
    for (const item of saved) {
      if (item && DEFAULT_ROLES.includes(item.name) && typeof item.selected === "boolean"
          && !result.some((role) => role.name === item.name)) {
        result.push({ name: item.name, selected: item.selected });
      }
    }
  }
  for (const name of DEFAULT_ROLES) {
    if (!result.some((role) => role.name === name)) result.push({ name, selected: false });
  }
  return result;
}

export function saveRoles(storage, roles) {
  try {
    storage?.setItem(ROLE_STORAGE_KEY, JSON.stringify(roles));
    return Boolean(storage);
  } catch {
    return false;
  }
}

export function rolesHeader(roles) {
  const selected = roles.filter((role) => role.selected);
  return selected.length ? '# Role (order of preference)\n\n' + selected.map((role) => '- ' + role.name).join('\n') : '';
}
