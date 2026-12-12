# Deploying on a home Mac with Cloudflare Tunnel

The app runs as one Docker container: the API, the built frontend and a SQLite
database on a Docker volume. Cloudflare Tunnel publishes it on your domain over
HTTPS without opening any ports on the router.

## 1. Docker on the Mac

Install Docker Desktop or OrbStack (both run arm64 images natively on Apple
silicon) and turn on "start at login", so the app comes back after a reboot.

## 2. Get the code and set the admin code

```sh
git clone https://github.com/thomasy666/mahjong-tracker.git
cd mahjong-tracker
cp .env.example .env
# edit .env and set MAHJONG_ADMIN_CODE to something other than the default
```

`MAHJONG_ADMIN_CODE` is used until a code is saved in Settings. Without it the
code is `8888`, which anyone could guess.

## 3. Start it

```sh
docker compose up -d --build
curl -s localhost:8001/api/players   # [] on a fresh install
```

The port is bound to `127.0.0.1`, so only this Mac (and the tunnel) can reach it.
The container restarts on its own unless you stop it.

## 4. Point a hostname at it

In the Cloudflare dashboard, open Zero Trust → Networks → Tunnels, pick the
tunnel this Mac already runs, and add a public hostname:

| Field | Value |
| --- | --- |
| Subdomain | `mahjong` (or anything) |
| Domain | your domain |
| Service | `HTTP` · `localhost:8001` |

If the tunnel is configured with a local `config.yml` instead, add an ingress
rule above the catch-all and restart `cloudflared`:

```yaml
ingress:
  - hostname: mahjong.example.com
    service: http://localhost:8001
  - service: http_status:404
```

Open the hostname on a phone to check it.

## 5. Optional: limit who can open it

Anyone with the link can view scores and record rounds; undo, reset and
deletions need the admin code. To keep the page to family only, add a
Cloudflare Access application for the hostname with a one-time PIN policy that
lists your emails.

## Updating

```sh
git pull
docker compose up -d --build
```

The database lives on the `mahjong-data` volume, so rebuilding keeps all data.

## Backups

```sh
docker compose cp mahjong-tracker:/data ./backup-$(date +%F)
```

This copies the database and avatars. Restore by copying them back into
`/data` while the container is stopped.
