# Fitness

A single-user training, food and progress tracker that runs as an installable web app and works offline. Claude can read it and act as a coach through a built-in connector (an MCP server at `/mcp`).

SvelteKit, SQLite and one Node process. `INSTRUCTIONS.md` is the original brief.

## Run it locally

Needs Node 22.18 or later.

```sh
npm install
npm run owner      # sets the password; run again to change it
npm run dev        # http://localhost:3050
```

The database is created and migrated on first use, in `data/`. The service worker only runs in a production build, so to try offline use:

```sh
cp .env.example .env   # set ORIGIN=http://localhost:3050, and local DATABASE_PATH and PHOTO_DIR
npm run owner && npm run build && npm run preview
```

## Tests

```sh
npm run check
npm test
npm run build && npm run test:e2e   # uses the Chrome you have installed
```

The browser suites can run side by side: `E2E_PORT=4201 npx playwright test app` and `E2E_PORT=4202 npx playwright test connector`.

## Put it on the server

1. Point a domain at the server and add `deploy/Caddyfile.example` to the Caddyfile.
2. On the server, make the data folders outside the app folder, and create `/home/apps/fitness/.env` from `.env.example`:

   ```sh
   sudo mkdir -p /var/lib/fitness /var/backups/fitness
   sudo chown "$USER" /var/lib/fitness /var/backups/fitness
   chmod 600 /home/apps/fitness/.env
   ```

3. From your own machine, build and send it. The server never runs a build:

   ```sh
   scripts/deploy.sh user@server /home/apps/fitness
   ```

4. On the server: `cd /home/apps/fitness && npm run owner`

`ORIGIN` must match the public address exactly. If sign-in fails with "Cross-site request refused", check that first.

Migrations run when the app starts. Take a backup before a release that adds one.

## Backups

`npm run backup` makes a consistent copy of the database with SQLite's online backup, checks it, copies new photos, then sends it all to `BACKUP_REMOTE` with [rclone](https://rclone.org). Scaleway Object Storage works as an rclone S3 remote.

```cron
15 3 * * * cd /home/apps/fitness && npm run backup >> /var/backups/fitness/backup.log 2>&1
```

If `BACKUP_REMOTE` is empty the local copy is still made, but the command exits with code 2 because nothing left the machine. Backups hold private data, so use a private bucket.

### Restore

With the app stopped, and no database in the target folder:

```sh
rclone copy <remote> /tmp/restore
scripts/restore.sh /tmp/restore /var/lib/fitness
```

Then start the app. The password and connections come back too.

## Connect Claude

1. In Claude on the web, open **Customize > Connectors > Add > Add custom connector**.
2. Enter `https://<your host>/mcp`. It must match what Settings shows.
3. If asked how Claude should register, choose **automatic registration (DCR)**.
4. Sign in on the app's page and press **Allow**. It then works in Claude on the phone too.

End a connection in the app under Settings. It stops at the next call.

To test with MCP Inspector on your own machine, set `OAUTH_EXTRA_REDIRECT_URIS=http://localhost:6274/oauth/callback`. Leave it empty in production, where only Claude's own address is accepted.

## Instant estimates (optional)

Off by default. Set `ANTHROPIC_API_KEY`, restart, then switch it on in Settings. Each new meal then gets a first guess from the Claude API until Claude reviews it in chat. Calls stop at `ESTIMATE_MONTHLY_CAP_USD`. Set a spend limit in the Claude Console as well. Prices are in `src/lib/server/config.ts`.

## How it fits together

| Where | What |
| --- | --- |
| `src/lib/client/sync.ts` | The offline queue. Every write is stored on the phone first, then sent in order |
| `src/lib/apply.ts` | Shows queued writes on screen before the server has them |
| `src/service-worker/` | Opens the app offline, and sends the queue in the background where Android allows it |
| `src/lib/server/services/` | All the logic. The web app and the connector both call it |
| `src/lib/server/mcp.ts` | The connector's tools |
| `src/lib/server/oauth.ts` | Connector sign-in |
| `src/lib/plan.ts` | Plan weeks, targets, pull-up ladder and progression |
| `migrations/` | Plain SQL, applied in name order |

- Each write has its own id and the server applies an id once, so retries can't make duplicates.
- Days are London dates stored as text. A drink before 04:00 counts towards the day before.
- Estimates are never overwritten. Al's own numbers beat Claude's, which beat an instant estimate.
- A day counts as walked with a logged walk, or with enough steps (6,000 unless changed in Settings).
