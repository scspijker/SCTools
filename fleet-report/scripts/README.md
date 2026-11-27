# Refresh public RSI data

Run this command from the project root with Python 3.10 or newer.

```sh
python3 scripts/refresh_public_data.py
```

Each run fetches the current ship catalog, loaner matrix, and included-vessel
data. When all three sources succeed, the script replaces
`web/data/ship-data.json`. If a source fails, the existing snapshot is kept.

Review the updated file, commit it, and redeploy `web/` to publish the data.

```sh
git diff -- web/data/ship-data.json
```

The default timeout is 15 seconds per HTTP request. Set a different timeout
when needed.

```sh
python3 scripts/refresh_public_data.py --timeout 30
```

The script retries HTTP 429 responses and reports errors in the terminal.
