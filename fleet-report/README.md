# CCU Game organisation fleet report

Turn your CCU Game exports into a Markdown fleet post in your browser. The
report lists available pledges, loaners, included craft, saved CCU chains, and
owned ships that are not flight ready. Your export files stay on your device. Role preferences are saved in your browser.

Open the hosted app if you have its URL. To run a local checkout, follow
[Run locally](#run-locally).

## 1. Export your data

Save the exports somewhere you can find them. Ships is required. Fleetview and
Saved Chains add availability and chain details to the report.

### Fleet export

Open **Your Items → Fleet** and use these settings:

| Setting | Value |
| --- | --- |
| Saved CCU chains | **Off** |
| Hangar | **On** |
| Loaner | **On** |

Click **Download fleetview.json** to save the JSON file.

![Fleet export settings: Saved CCU chains off, Hangar on, and Loaner on](web/images/fleet_export.png)

### Ships export

Open **Your Items → Ships** and use these settings:

| Setting | Value |
| --- | --- |
| Saved CCU chains | **Off** |
| Hangar | **On** |
| Buyback | **Off** |

Click **Export as CSV** to save the ships file.

![Ships export settings: Saved CCU chains off, Hangar on, and Buyback off](web/images/ships.png)

### Saved Chains export

Open **Saved Chains** and click the **download arrow in the top-right corner**
(tooltip: **Download saved chains as file**). There are no export settings to
configure.

![Saved Chains download button in the top-right corner](web/images/saved_chains.png)

## 2. Build and share your report

1. Choose your **Ships CSV**. Add **Fleetview JSON** and **Saved Chains JSON**
   if you have them. If an **Account** selector appears, choose the account to
   report on and use that account’s Fleetview file.
2. Select your **Preferred roles** and use the arrows to order them. Your
   choices are saved in this browser and appear at the top of the report.
3. Review the **Live preview** and any warnings. Select **Copy Markdown** to
   paste the report into your organisation’s post, or **Download fleet.md** to
   save it.

The preview updates as you change inputs. The report leaves out account names,
pledge IDs, custom ship names, and prices from the exports. **Data notes** shows
when each public RSI source was last checked.

On a saved chain, `8/8 held; 4/8 with savings` means the export shows eight
held upgrades and four upgrades with a saving. To include a new plan, save it
in CCU Game, export Saved Chains again, and replace the file in the page.

## Run locally

With Python 3.10 or newer installed, run this from the project folder.

```sh
python3 -m http.server --bind 127.0.0.1 --directory web 8000
```

Open [http://127.0.0.1:8000/](http://127.0.0.1:8000/) in your browser.

For deployment, data updates, and the Python command line, see
[DEVELOPMENT.md](DEVELOPMENT.md).
