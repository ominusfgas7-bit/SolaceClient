# Solace server

One small Node.js server that gives Solace Client everything it fetches online:

| Path | What it is |
| --- | --- |
| `/oneclient/tos.json` | Terms and privacy text (built from `content/*.md`) |
| `/legal/terms`, `/legal/privacy` | Same text as readable web pages |
| `/oneclient/bundles/{stable,nightly}/metadata.json` | Bundle catalog (empty for now) |
| `/oneclient/versions/metadata.json` | Minecraft versions shown in the picker |
| `/oneclient/bad-mods.json`, `bad-modpacks.json`, `improvements.json` | Warning lists (empty for now) |
| `/status/index.json` | Service status the app shows |
| `/translations/v1/manifest.json` | Community translations (none yet) |
| `/health` | Returns `ok` |

It has no dependencies. It uses about 40 to 60 MB of RAM. It does not log IP addresses.

## Run it in Pterodactyl

1. Create a server with a **Node.js** egg (Node 18 or newer). Give it a small allocation: 128 MB RAM and 1 GB disk is plenty.
2. Upload this whole folder (or the zip) into the server's files and unzip it so `server.js` is at the top level.
3. Set the startup command to `node server.js`. Pterodactyl passes the port as `SERVER_PORT`, which the server reads automatically.
4. Start it and open the console. You should see `Solace server listening on 0.0.0.0:PORT`.
5. Test from the VPS: `curl http://127.0.0.1:PORT/health` should print `ok`.

To keep it private, make the server owned by a normal (non-admin) user that only you use. Other admins can still see every server in Pterodactyl.

## Put it on the internet (Cloudflare Tunnel)

In Cloudflare Zero Trust, open your tunnel and add a **public hostname**:

- Hostname: `solace.auracloud.dpdns.org` (or whatever you set in `site.json` and in the app)
- Service: `http://127.0.0.1:PORT`

Then `https://solace.auracloud.dpdns.org/health` should print `ok`.

## Edit things

- **Terms and privacy:** edit `content/terms.md` and `content/privacy.md`, then bump `termsVersion` / `privacyVersion` in `site.json` so users must accept again. The server rebuilds on its own within a few seconds. The console warns you if you changed the text but forgot to bump the version.
- **Contact address:** set `contact` in `site.json`. It is a placeholder right now.
- **Status:** edit `public/status/index.json`. Set `aggregate_state` to `operational`, or anything else (for example `downtime`) to show the "services are having issues" message.
- **Minecraft versions:** edit `public/oneclient/versions/metadata.json`. A cluster `major_version: 21` with an entry `minor_version: 4` means 1.21.4.
- **Bundles:** a bundle is a Modrinth-style `.mrpack` file. Put it under `public/oneclient/bundles/stable/` and list it in `bundles/stable/metadata.json` like this, where `sha1` is the file's SHA-1:

```json
{ "versions": { "1.21.4": { "fabric": [
  { "path": "/oneclient/bundles/stable/my-bundle.mrpack", "sha1": "..." }
] } } }
```

**Important:** the legal text is a starting template, not legal advice. Have it reviewed before you launch to many people.
