import { createReportState } from "./browser-state.js";
import { renderPreview } from "./preview.js";
import { loadRoles, rolesHeader, saveRoles } from "./roles.js";

const byId = (id) => document.getElementById(id);
const account = byId("account");
const accountField = byId("account-field");
const preview = byId("preview");
const empty = byId("empty-preview");
const emptyMessage = empty.querySelector("p");
const copy = byId("copy");
const download = byId("download");
const actionStatus = byId("action-status");
const manualCopy = byId("manual-copy");
const markdownText = byId("markdown-text");
const warnings = byId("warnings");
const warningList = warnings.querySelector("ul");
const snapshotStatus = byId("snapshot-status");
const snapshotError = byId("snapshot-error");
const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

const fileControls = Array.from(document.querySelectorAll("[data-export]"), (row) => ({
  row,
  kind: row.dataset.export,
  input: row.querySelector("input"),
  choose: row.querySelector(".choose"),
  remove: row.querySelector(".remove"),
  status: row.querySelector(".file-status"),
  label: row.querySelector(".file-label").firstChild.textContent.trim(),
}));

const emptyMessages = {
  "snapshot-loading": "Loading public ship data…",
  "snapshot-error": "The report needs public RSI data. Reload the page to retry.",
  "file-loading": "Reading your selected files…",
  "file-error": "Check the highlighted file to continue.",
  "missing-ships": "Choose a Ships CSV to get started.",
  "account-required": "Choose the account to include in your report.",
};

let currentMarkdown = null;
let shownAccounts = [];
const state = createReportState(render);
let roleStorage;
try { roleStorage = window.localStorage; } catch { roleStorage = null; }
let roles = loadRoles(roleStorage);
const rolesList = byId("roles-list");
const rolesStorage = byId("roles-storage");

function renderRoles(focusName = null, focusAction = null) {
  const items = roles.map((role, index) => {
    const item = document.createElement("li");
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = role.selected;
    checkbox.addEventListener("change", () => {
      role.selected = checkbox.checked;
      updateRoles();
    });
    label.append(checkbox, document.createTextNode(role.name));
    item.append(label);
    for (const [direction, symbol, action] of [[-1, "↑", "up"], [1, "↓", "down"]]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "role-move";
      button.textContent = symbol;
      button.setAttribute("aria-label", `Move ${role.name} ${action}`);
      button.disabled = index + direction < 0 || index + direction >= roles.length;
      button.addEventListener("click", () => {
        const target = index + direction;
        [roles[index], roles[target]] = [roles[target], roles[index]];
        updateRoles(role.name, action);
      });
      item.append(button);
      if (role.name === focusName && action === focusAction) {
        const targetIndex = index + direction;
        if (targetIndex >= 0 && targetIndex < roles.length) queueMicrotask(() => button.focus());
        else queueMicrotask(() => item.querySelector("input").focus());
      }
    }
    return item;
  });
  rolesList.replaceChildren(...items);
}

function updateRoles(focusName = null, focusAction = null) {
  const saved = saveRoles(roleStorage, roles);
  rolesStorage.textContent = saved ? "Saved in this browser." : "Browser storage unavailable. Roles last until this page closes.";
  renderRoles(focusName, focusAction);
  state.setHeader(rolesHeader(roles));
}

function setText(element, value) {
  if (element.textContent !== value) element.textContent = value;
}

function renderAccounts(accounts, selected) {
  accountField.hidden = accounts.length < 2;
  if (accounts.length !== shownAccounts.length || accounts.some((name, index) => name !== shownAccounts[index])) {
    account.replaceChildren(new Option("Select an account", ""), ...accounts.map((name) => new Option(name, name)));
    shownAccounts = accounts;
  }
  account.value = selected;
}

function renderSnapshot(snapshot) {
  snapshotStatus.dataset.state = snapshot.status;
  snapshotError.hidden = snapshot.status !== "error";
  setText(snapshotError, snapshot.message ?? "");
  if (snapshot.status === "ready") {
    const earliest = snapshot.dates.map(({ date }) => date).sort()[0];
    setText(snapshotStatus, "RSI data · " + dateFormat.format(new Date(earliest)));
    snapshotStatus.title = snapshot.dates.map(({ label, date }) => label + " " + date).join(" · ");
  } else {
    setText(snapshotStatus, snapshot.status === "error" ? "RSI data unavailable" : "Loading RSI data…");
    snapshotStatus.removeAttribute("title");
  }
}

function renderFile({ row, kind, choose, remove, status, label }, file, error) {
  const fieldError = error?.input === kind ? error.message : null;
  row.dataset.state = fieldError ? "error" : file?.status ?? "empty";
  remove.hidden = !file;
  setText(choose, file ? "Replace file" : "Choose file");
  choose.setAttribute("aria-label", (file ? "Replace " : "Choose ") + label);
  if (!file) {
    setText(status, "No file selected");
  } else {
    const detail = fieldError ?? file.message ?? (file.status === "loading" ? "Reading…" : "Ready");
    setText(status, file.name + " · " + detail);
  }
}

function render() {
  const view = state.current();
  renderSnapshot(view.snapshot);
  renderAccounts(view.accounts, view.account);
  for (const control of fileControls) renderFile(control, view.files[control.kind], view.inputError);

  const { result, reason } = view;
  const nextMarkdown = result?.markdown ?? null;
  const changed = nextMarkdown !== currentMarkdown;
  currentMarkdown = nextMarkdown;
  const ready = currentMarkdown !== null;
  copy.disabled = !ready;
  download.disabled = !ready;
  preview.hidden = !ready;
  empty.hidden = ready;
  if (ready) {
    if (changed) preview.innerHTML = renderPreview(currentMarkdown);
  } else {
    preview.replaceChildren();
    setText(emptyMessage, emptyMessages[reason]);
  }

  const messages = new Set(result?.diagnostics.map(({ message }) => message) ?? []);
  warnings.hidden = !messages.size;
  const items = Array.from(messages, (message) => {
    const item = document.createElement("li");
    item.textContent = message;
    return item;
  });
  warningList.replaceChildren(...items);

  if (changed) {
    manualCopy.hidden = true;
    markdownText.value = "";
    setText(copy, "Copy Markdown");
    setText(actionStatus, "");
  }
}

for (const { kind, input, choose, remove } of fileControls) {
  choose.addEventListener("click", () => input.click());
  input.addEventListener("change", () => {
    const file = input.files[0];
    input.value = "";
    if (file) void state.selectFile(kind, file);
  });
  remove.addEventListener("click", () => {
    void state.selectFile(kind, null);
    choose.focus();
  });
}
account.addEventListener("change", () => state.setAccount(account.value));
renderRoles();
state.setHeader(rolesHeader(roles));
if (!roleStorage) rolesStorage.textContent = "Browser storage unavailable. Roles last until this page closes.";
byId("guide-link").addEventListener("click", () => {
  byId("export-help").open = true;
});

copy.addEventListener("click", async () => {
  const markdown = currentMarkdown;
  if (markdown === null) return;
  try {
    await navigator.clipboard.writeText(markdown);
    if (currentMarkdown !== markdown) return;
    manualCopy.hidden = true;
    setText(copy, "Copied");
    setText(actionStatus, "Markdown copied.");
  } catch {
    if (currentMarkdown !== markdown) return;
    markdownText.value = markdown;
    manualCopy.hidden = false;
    markdownText.focus();
    markdownText.select();
    setText(actionStatus, "Markdown selected for manual copying.");
  }
});

download.addEventListener("click", () => {
  if (currentMarkdown === null) return;
  const file = new Blob([currentMarkdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "fleet.md";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setText(actionStatus, "fleet.md download started.");
});

async function loadSnapshot() {
  const request = new AbortController();
  const timeout = setTimeout(() => request.abort(), 10000);
  let data;
  try {
    const response = await fetch(new URL("../data/ship-data.json", import.meta.url), {
      cache: "no-cache",
      credentials: "same-origin",
      signal: request.signal,
    });
    if (!response.ok) throw new Error("Snapshot request failed");
    data = await response.json();
  } catch {
    state.setSnapshotError("Could not load the public RSI data. Reload the page to retry.");
    return;
  } finally {
    clearTimeout(timeout);
  }
  state.setSnapshot(data);
}

render();
void loadSnapshot();
