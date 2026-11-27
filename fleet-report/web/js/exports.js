import { casefold, exportText, strip } from "./text.js";

export class InputError extends Error {
  constructor(input, code, message) {
    super(message);
    this.name = "InputError";
    this.input = input;
    this.code = code;
  }
}

export function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

// Read CSV records without splitting on commas or newlines inside quoted fields.
function csvRecords(text) {
  const records = [];
  let row = [];
  let field = "";
  let state = "start";
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (state === "quoted") {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index++;
        } else {
          state = "closed";
        }
      } else {
        field += character;
      }
    } else if (character === ",") {
      row.push(field);
      field = "";
      state = "start";
    } else if (character === "\n" || character === "\r") {
      if (row.length || state !== "start") records.push([...row, field]);
      row = [];
      field = "";
      state = "start";
      if (character === "\r" && text[index + 1] === "\n") index++;
    } else if (character === '"' && state === "start") {
      state = "quoted";
    } else if (state === "closed") {
      throw new InputError("ships", "invalid-csv", "Unexpected character after a quoted field in the ships CSV.");
    } else {
      field += character;
      state = "unquoted";
    }
  }
  if (state === "quoted") {
    throw new InputError("ships", "invalid-csv", "Unclosed quoted field in the ships CSV.");
  }
  if (row.length || state !== "start") records.push([...row, field]);
  return records;
}

export function parseShips(text) {
  const [columns, ...records] = csvRecords(exportText(text));
  if (!columns?.includes("name") || !columns.includes("place")) {
    throw new InputError("ships", "missing-columns", "Ship CSV needs name and place columns");
  }
  const valueAt = (fields, name) => fields[columns.lastIndexOf(name)];
  const hangar = [];
  for (const fields of records) {
    const place = valueAt(fields, "place");
    if (place === undefined) {
      throw new InputError("ships", "missing-place", "Ship CSV contains a row with no place column value.");
    }
    if (casefold(strip(place)) === "hangar") {
      hangar.push({
        name: valueAt(fields, "name"),
        pledgeId: valueAt(fields, "pledgeId"),
        account: valueAt(fields, "account"),
      });
    }
  }
  return hangar;
}

export function shipAccounts(hangar) {
  return [...new Set(hangar.map((row) => row.account).filter(Boolean))];
}

export function selectPledges(hangar, account = null) {
  if (hangar == null) throw new InputError("ships", "required", "Choose a ships CSV to generate a report.");
  const rows = account === null ? hangar : hangar.filter((row) => row.account === account);
  if (shipAccounts(rows).length > 1) {
    throw new InputError("ships", "account-required", "Multiple accounts found. Select an account.");
  }
  if (!rows.length) {
    throw new InputError("ships", "empty-hangar", "No hangar ships found for the selected account");
  }
  if (rows.some((row) => typeof row.name !== "string" || !strip(row.name))) {
    throw new InputError("ships", "blank-name", "Ship CSV contains a blank ship name");
  }
  return rows;
}

// Treat large integer pledge IDs as text before JSON.parse can round them. The pattern
// consumes whole JSON strings, so it cannot change digits inside quoted values.
function preservePledgeIds(text) {
  return text.replace(/"(?:[^"\\]|\\.)*"(?:\s*:\s*(-?(?:0|[1-9]\d*))(?=\s*[,}]))?/gs, (token, integer) => {
    if (integer === undefined || Number.isSafeInteger(Number(integer))) return token;
    const prefix = token.slice(0, -integer.length);
    const key = JSON.parse(prefix.slice(0, prefix.lastIndexOf(":")));
    if (key !== "pledgeId") return token;
    return prefix + JSON.stringify(integer);
  });
}

function readJson(text, input, label) {
  try {
    const content = exportText(text);
    return JSON.parse(input === "chains" ? preservePledgeIds(content) : content);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new InputError(input, "invalid-json", `${label} is not valid JSON.`);
  }
}

export function parseFleet(text) {
  const rows = readJson(text, "fleet", "Fleetview export");
  if (!Array.isArray(rows)) {
    throw new InputError("fleet", "invalid-fleet", "Fleetview export must be an array");
  }
  const names = [];
  for (const row of rows) {
    if (!isRecord(row) || typeof row.name !== "string" || !strip(row.name)) {
      throw new InputError("fleet", "invalid-entry", "Invalid Fleetview entry: expected a name");
    }
    if (!Object.hasOwn(row, "type") || row.type === "ship") names.push(row.name);
  }
  return names;
}

export function parseSavedChains(text) {
  const payload = readJson(text, "chains", "Saved chains export");
  if (!isRecord(payload) || !Array.isArray(payload.chains)) {
    throw new InputError("chains", "invalid-chains", "Saved chains export must contain a chains array");
  }
  return payload.chains;
}
