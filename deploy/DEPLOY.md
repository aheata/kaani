# Deploy Kaani — GitHub → DigitalOcean droplet

End-to-end: push the project to GitHub, then run both apps on one Ubuntu droplet.

| App | Process | Port (local) | Public URL |
| --- | --- | --- | --- |
| Next.js web | `npm start` | `127.0.0.1:3000` | `https://your-domain/` |
| FastAPI | `uvicorn` | `127.0.0.1:8000` | `https://your-domain/api/` |

Nginx terminates HTTPS and reverse-proxies both.

---

# Part A — Put the code on GitHub

Do this on your **Windows PC** in PowerShell, from the project folder (`D:\cursor\Kaani`).

## A1. Create a GitHub account / repo (browser)

1. Sign in at [https://github.com](https://github.com)
2. Click **New repository**
3. Name it `Kaani` (or any name)
4. Leave it **empty** — no README, no `.gitignore`, no license
5. Choose **Public** or **Private**
6. Click **Create repository**
7. Copy the repo URL, e.g. `https://github.com/YOUR_USER/Kaani.git`

## A2. Init git locally (if you haven’t already)

```powershell
cd D:\cursor\Kaani

git init
git add .
git status
```

Confirm **no** secrets are staged (`.env`, `.env.local`, `.venv`, `node_modules` should **not** appear).

```powershell
git commit -m "Initial commit: Kaani storm platform"
git branch -M main
```

## A3. Connect remote and push

Replace `YOUR_USER` with your GitHub username:

```powershell
git remote add origin https://github.com/YOUR_USER/Kaani.git
git push -u origin main
```

GitHub will ask you to sign in (browser or personal access token). After this succeeds, open the repo URL in a browser and confirm files are there (`api/`, `web/`, `deploy/`).

### Later updates (from your PC)

```powershell
cd D:\cursor\Kaani
git add .
git commit -m "Describe your change"
git push
```

---

# Part B — Create the droplet

1. DigitalOcean → **Create** → **Droplets**
2. Image: **Ubuntu 24.04** (or 22.04)
3. Size: **2 GB RAM** recommended (1 GB works with swap)
4. Region: closest to Maldives / your users (e.g. Singapore)
5. Auth: SSH key (preferred) or password
6. Create droplet → copy the **public IP**

### DNS (recommended)

At Cloudflare / your registrar:

```text
A     kaani.example.com     →  YOUR_DROPLET_IP
```

You can also use the raw IP first (HTTP only), then add a domain later for HTTPS.

---

# Part C — Server setup

SSH in:

```bash
ssh root@YOUR_DROPLET_IP
```

## C1. Firewall + base packages

```bash
apt update && apt upgrade -y
apt install -y nginx git curl ufw build-essential

ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable
ufw status
```

## C2. Node.js 22 + Python

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs python3 python3-venv python3-pip

node -v
python3 --version
```

## C3. App user + folder

```bash
adduser --system --group --home /var/www/kaani kaani
mkdir -p /var/www/kaani
chown -R kaani:kaani /var/www/kaani
```

## C4. Clone from GitHub

**Public repo:**

```bash
sudo -u kaani -H git clone https://github.com/YOUR_USER/Kaani.git /var/www/kaani
```

**Private repo** — use a [fine-grained PAT](https://github.com/settings/tokens) or deploy key:

```bash
sudo -u kaani -H git clone https://YOUR_GITHUB_TOKEN@github.com/YOUR_USER/Kaani.git /var/www/kaani
```

Confirm layout:

```text
/var/www/kaani/
  api/
  web/
  deploy/
```

---

# Part D — API (FastAPI)

```bash
cd /var/www/kaani/api
sudo -u kaani -H python3 -m venv .venv
sudo -u kaani -H .venv/bin/pip install --upgrade pip
sudo -u kaani -H .venv/bin/pip install -r requirements.txt
```

Create env:

```bash
sudo -u kaani -H nano /var/www/kaani/api/.env
```

```env
CORS_ORIGINS=https://kaani.example.com,http://kaani.example.com
STORM_REFRESH_ENABLED=true
STORM_REFRESH_INTERVAL_SEC=600
```

(Use your real domain, or temporarily `http://YOUR_DROPLET_IP`.)

Check data files:

```bash
ls -la /var/www/kaani/api/data/islands.json
ls -la /var/www/kaani/api/data/storms/kaani.json
```

If `islands.json` is missing:

```bash
cd /var/www/kaani
sudo -u kaani -H /var/www/kaani/api/.venv/bin/python scripts/ingest_islands.py
```

Install systemd service:

```bash
cp /var/www/kaani/deploy/kaani-api.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now kaani-api
systemctl status kaani-api
curl -s http://127.0.0.1:8000/health
```

---

# Part E — Web (Next.js)

```bash
cd /var/www/kaani/web
sudo -u kaani -H nano .env.production
```

```env
NEXT_PUBLIC_API_URL=https://kaani.example.com/api
```

> `NEXT_PUBLIC_*` is baked in at **build** time — set this *before* `npm run build`.

```bash
cd /var/www/kaani/web
sudo -u kaani -H npm ci
sudo -u kaani -H npm run build
```

If the build dies on a 1 GB droplet, add swap (section H) then retry.

```bash
cp /var/www/kaani/deploy/kaani-web.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now kaani-web
systemctl status kaani-web
```

---

# Part F — Nginx

```bash
cp /var/www/kaani/deploy/nginx-kaani.conf /etc/nginx/sites-available/kaani
nano /etc/nginx/sites-available/kaani
# Replace every kaani.example.com with your domain (or IP for HTTP-only)
```

```bash
ln -sf /etc/nginx/sites-available/kaani /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx
```

Open `http://YOUR_DOMAIN` (or `http://YOUR_DROPLET_IP`).

---

# Part G — HTTPS (Let’s Encrypt)

Needs a real domain pointing at the droplet.

```bash
apt install -y certbot python3-certbot-nginx
certbot --nginx -d kaani.example.com
```

```bash
systemctl status certbot.timer
```

Confirm `api/.env` `CORS_ORIGINS` includes `https://kaani.example.com`, then:

```bash
systemctl restart kaani-api
```

---

# Part H — Optional extras

## Swap (1 GB droplets / OOM during build)

```bash
fallocate -l 2G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

## Umami visitor stats

```bash
apt install -y docker.io docker-compose-v2
systemctl enable --now docker

cd /var/www/kaani/deploy
# Edit APP_SECRET + DB password in umami.docker-compose.yml
docker compose -f umami.docker-compose.yml up -d
```

1. Open Umami UI → create admin → add website → copy **Website ID**
2. Rebuild web with:

```env
NEXT_PUBLIC_API_URL=https://kaani.example.com/api
NEXT_PUBLIC_UMAMI_SCRIPT_URL=https://stats.kaani.example.com/script.js
NEXT_PUBLIC_UMAMI_WEBSITE_ID=your-website-id
```

```bash
cd /var/www/kaani/web
sudo -u kaani -H npm run build
systemctl restart kaani-web
```

---

# Part I — Updating after you push to GitHub

On your PC:

```powershell
git add .
git commit -m "Your change"
git push
```

On the droplet:

```bash
cd /var/www/kaani
sudo -u kaani -H git pull

cd /var/www/kaani/api
sudo -u kaani -H .venv/bin/pip install -r requirements.txt
systemctl restart kaani-api

cd /var/www/kaani/web
sudo -u kaani -H npm ci
sudo -u kaani -H npm run build
systemctl restart kaani-web
```

Logs:

```bash
journalctl -u kaani-api -f
journalctl -u kaani-web -f
tail -f /var/log/nginx/error.log
```

---

# Troubleshooting

| Problem | Check |
| --- | --- |
| `git push` auth fails | Use GitHub login / PAT with `repo` scope |
| Droplet `git clone` 404 | Wrong URL, or private repo needs token/deploy key |
| Blank / API errors in browser | `NEXT_PUBLIC_API_URL` wrong → fix `.env.production` → rebuild |
| CORS errors | `CORS_ORIGINS` must match exact origin (`https://…`) |
| 502 Bad Gateway | `systemctl status kaani-api kaani-web` |
| Map / islands empty | `api/data/islands.json` missing → run ingest |
| Storm not updating | `curl 127.0.0.1:8000/health` → `refresh` / `auto_refresh` |
| OOM on `npm run build` | 2 GB droplet or add swap |

---

# Architecture

```text
Browser
   │
   ▼
Nginx :443  (kaani.example.com)
   ├── /        → Next.js 127.0.0.1:3000
   └── /api/    → FastAPI 127.0.0.1:8000
```
