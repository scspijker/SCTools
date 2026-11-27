# Development guide

This document describes the implementation and contracts for maintainers and
coding assistants. For setup and normal use, see [README.md](README.md).

The browser app reads exports and generates Markdown on the visitor’s device.
Python 3.10+ is used to refresh public RSI data. JavaScript generates the fleet
report in the browser. Shared fixtures capture expected report output.

## Project layout

| Path | Role |
| --- | --- |
| `web/index.html`, `web/styles.css` | Browser page and responsive layout |
| `web/js/app.js`, `browser-state.js`, `preview.js` | File selection, preview, copy, and download |
| `web/js/report.js` and adjacent modules | Export parsing, fleet and chain rules, and Markdown generation |
| `web/data/ship-data.json` | Public RSI snapshot shipped with the app |
| `scripts/refresh_public_data.py`, `rsi_data/` | Maintainer refresh command, source parsers, HTTP transport, and snapshot storage |
| `tests/js/`, `tests/fixtures/` | Browser logic tests and shared report fixtures |

## Serve and deploy the browser app

To serve a checkout locally, run this from the project root.

```sh
python3 -m http.server --bind 127.0.0.1 --directory web 8000
```

Open [http://127.0.0.1:8000/](http://127.0.0.1:8000/). For a static host,
publish the contents of `web/` with `index.html` as the directory index.
The asset paths work at the root or under a prefix such as `/fleet/`. Use
HTTPS on the deployed host for clipboard access. The copy control offers
a selectable Markdown field if the clipboard is unavailable.

Set `Cache-Control: no-cache` on the HTML, JavaScript, CSS, and snapshot
if your host supports custom headers. These files use stable URLs, and
revalidation lets a fresh visit pick up changes after a redeploy. Deploy
the files together. Keep personal exports and test fixtures outside the
published directory.

## Validation

```sh
npm test
python3 -W error::ResourceWarning -m unittest discover -s tests -q
```

The JavaScript suite uses Node’s built-in test runner. It checks the report
fixtures byte for byte and exercises file replacement, live state, and preview
rendering. The Python suite covers public source parsing, HTTP retries, and
refresh handling with simulated RSI responses.

For a browser smoke check after deployment, select the redacted files
`ships.csv`, `fleet.json`, and `chains.json` from `tests/fixtures/`.
Select and reorder roles and check the preview, copy, and download. Use the browser
network panel to confirm the page fetches only static assets and the RSI
snapshot during this workflow. Confirm that a narrow viewport stacks the preview
below the inputs and an invalid replacement disables copy and download.

## Public sources

- [RSI Ship Matrix](https://robertsspaceindustries.com/en/ship-matrix)
- [RSI Loaner Ship Matrix](https://support.robertsspaceindustries.com/hc/en-us/articles/360003093114-Loaner-Ship-Matrix)
- [RSI Included Vessels](https://support.robertsspaceindustries.com/hc/en-us/articles/4408770370455-Included-Vessels-Snub-Fighters-and-Rovers)

The public catalog's type/focus fields were verified directly for all 258 entries
on November 27, 2026. Refreshing keeps the cached fields current as RSI updates
its classifications. Export-based processing avoids depending on CCU Game's
private account API or handling account login sessions.

## Refresh the deployment snapshot

Run the standalone maintainer command from the project root.

```sh
python3 scripts/refresh_public_data.py
git diff -- web/data/ship-data.json
```

The command fetches all three public sources and validates the new snapshot.
It replaces `web/data/ship-data.json` atomically after all three sources
succeed. If a source fails, the command exits with status 2 and keeps the
previous file. Review and commit the snapshot, then redeploy `web/`. The app
shows the check dates from the deployed snapshot. A missing or malformed
snapshot blocks report generation. Older valid snapshots remain usable.

## Shared categories

Every organisation member uses the same categories, in the same order. They come
from public RSI ship metadata, not personal ship lists or per-member choices.
The parser retains the public `type` (broad career) and `focus` (specific role)
fields in the public snapshot.

| Public type, ignoring case and punctuation | Report category |
| --- | --- |
| Combat, Destroyer | Combat |
| Industrial, Industry | Industrial |
| Transport, Transporter | Transport |
| Exploration | Exploration |
| Support | Support |
| Competition | Competition |
| Ground | Ground Vehicles |
| Multi, Multi-Role, Starter | Multi-Role |
| Various | Other |

The recognised public type takes precedence over focus. For example, a ground
vehicle publicly classified as Combat remains in Combat, and a Multi-Role ship
stays Multi-Role even when its focus mentions freight. This follows the source
consistently rather than applying exceptions for individual ships.

If type is missing or unrecognised, focus provides a fallback: fighter/bomber
roles map to Combat; mining/salvage/refining to Industrial; freight/passenger/data
to Transport; expedition/pathfinder to Exploration; medical/refuelling/repair to
Support; racing to Competition; and ground/rover/tank roles to Ground Vehicles.
Focus matching more than one career becomes Multi-Role. Missing or unmatched
metadata becomes Other. Ship names are not used to guess categories.

Category rules and category order come from public metadata and the shared rules
in the JavaScript code. Members using the same public snapshot and app
version will categorise the same ship identically. A future RSI update can
change its category for everyone after refreshing.

## Availability and ownership

- Pledges come from CSV rows whose `place` is `hangar`; buyback rows are excluded.
  Separate rows represent separate pledged ships, including duplicate models.
- Flight readiness comes from the public ship catalog, independently of loaners.
  Presence in Fleetview does not prove readiness, because it can contain concepts.
- Loaners are matched directly to current pledged parent ships. Shared loaner
  models count once. Independently pledged models remain pledges and their count
  is not inflated with additional loaner copies. Loaners are not expanded recursively.
- With a Fleetview export, ready pledges absent from Fleetview remain listed based on
  the Ships CSV and are flagged. Expected loaners absent from Fleetview are withheld
  and flagged; unmatched Fleetview-only entries are also flagged.
- Without a Fleetview export, loaners are expected entitlements, not confirmation from
  your account or in-game inventory. A valid game package is required for loaners.
- Known concepts stay under Owned Concepts even when present in Fleetview.
  Ships with unknown readiness are withheld from availability and flagged.
- Included-vessel relationships come from the public RSI Included Vessels table,
  provided by the deployed snapshot. Known included concepts appear under Owned
  Concepts with their parent noted. Ready included craft require Fleetview confirmation.
  The table distinguishes an included entitlement, such as G12, from a temporary
  replacement such as Cyclone. A separately pledged included model is counted as
  a pledge; included copies do not stack.
- Case, punctuation, and known manufacturer prefixes are normalised. Different
  variants are not fuzzy matched.

The report does not independently check in-game purchases, temporary bugs, or
Arena Commander eligibility. Public RSI endpoints can change or be blocked by
bot protection; they are website endpoints, not guaranteed API contracts.

## Saved CCU chains

Saved chains appear in the compact format:

```markdown
- Starting ship -> Target ship (8/8 held; 4/8 with savings)
```

The first count is held CCU steps in the saved snapshot. Buyback, store, and
virtual steps do not count as held. The second counts CCU steps with a positive
`savings` value in the saved route. Both exclude the starting pledge, so a
complete chain can still contain full-price CCUs intended for later replacement.
Missing savings values are reported as unknown rather than treated as zero.
Percentages and saved dates are omitted.

The current pledge CSV is checked for each starter. Route gaps and target
mismatches are flagged on the corresponding chain. Reused starting pledges are
shown as a warning in the page and omitted from the Markdown. Individual CCUs
are not compared across chains: the export has no individual CCU item IDs or
current upgrade inventory to support that check.

The browser reads the selected Saved Chains export when it is supplied. Only
routes present in that export are reported. Public metadata describes models
and entitlements, while the selected exports supply account-specific data.

## Public data HTTP behavior

Each invocation of the refresh script fetches all three sources. The
`--timeout SECONDS` option sets each socket timeout, with a default of 15
seconds. Article JSON failures fall back to the public HTML page, except when
the request remains rate-limited.

### HTTP 429 backoff

Public requests retry HTTP 429 responses up to **three attempts per URL**. A
`Retry-After` header is honoured as either seconds or an HTTP date. Without a
valid header, the waits are **1 second, then 2 seconds**. Waits are logged to stderr by the updater.

To keep a run bounded, a server-requested wait over **60 seconds** defers that
source instead of retrying before the server's requested time. Exhausted retries
fail the update and preserve the existing snapshot. An outstanding 429 does not trigger an immediate HTML fallback.
Other HTTP errors are not retried by the backoff handler.

## Input and output contracts

- The browser reads selected files locally. Ships CSV is required and Fleetview
  and Saved Chains are optional. A multi-account ships CSV requires a selection.
- Selected roles produce the report header in preference order. Role choices and
  order are stored in browser localStorage. Export files remain in memory.
  Warnings marked for the report appear
  in its review section. Execution-only warnings stay outside copied Markdown.
- Registry fallback names do not establish ownership. Do not infer shared CCU
  inventory across chains because the export does not identify individual CCUs.
- The updater fetches all sources on each invocation. It validates the complete
  candidate and writes the snapshot atomically only after all sources succeed.
- Keep Python 3.10 support and offline tests with fake responses. Imports do not
  initiate network calls or writes.

The fixture `tests/fixtures/expected_fleet.md` pins complete report bytes. The
metadata and input fixtures are redacted and fixed.
