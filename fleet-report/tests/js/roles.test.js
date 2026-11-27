import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_ROLES, loadRoles, rolesHeader, saveRoles } from "../../web/js/roles.js";

test("role selections and order survive browser storage reload", () => {
  let stored = null;
  const storage = { getItem: () => stored, setItem: (_, value) => { stored = value; } };
  const roles = loadRoles(storage);
  const pilot = roles.find((role) => role.name === "Pilot");
  const miner = roles.find((role) => role.name === "Mining");
  pilot.selected = true;
  miner.selected = true;
  roles.splice(roles.indexOf(miner), 1);
  roles.unshift(miner);
  assert.equal(saveRoles(storage, roles), true);
  assert.equal(rolesHeader(loadRoles(storage)), "# Role (order of preference)\n\n- Mining\n- Pilot");
  miner.selected = false;
  assert.equal(rolesHeader(roles), "# Role (order of preference)\n\n- Pilot");
});

test("invalid or unavailable storage falls back to unchecked roles", () => {
  const blocked = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
  assert.deepEqual(loadRoles(blocked).map((role) => role.name), DEFAULT_ROLES);
  assert.equal(rolesHeader(loadRoles(blocked)), "");
  assert.equal(saveRoles(blocked, []), false);
  const damaged = { getItem: () => '[{"name":"Pilot","selected":true},{"name":"Pilot","selected":false},{"name":"unknown","selected":true}]' };
  const roles = loadRoles(damaged);
  assert.equal(roles.length, DEFAULT_ROLES.length);
  assert.equal(rolesHeader(roles), "# Role (order of preference)\n\n- Pilot");
});
