# Deploy Kaani — GitHub → DigitalOcean droplet

| App | Process | Port (local) | Public URL |
| --- | --- | --- | --- |
| Next.js web | `npm start` | `127.0.0.1:3000` | `https://your-domain/` |
| FastAPI | `uvicorn` | `127.0.0.1:8000` | `https://your-domain/api/` |

**Repo (done):** https://github.com/aheata/kaani.git  
**Local push (done):** `main` is on GitHub.

---

# ✅ Done already

- [x] Git init + commits on PC
- [x] GitHub repo created: `aheata/kaani`
- [x] `git push -u origin main`

---

# 👉 Next steps (do these on the droplet)

Replace `YOUR_DROPLET_IP` and `kaani.example.com` with your real values.

## 1. Create a DigitalOcean droplet

1. DigitalOcean → **Create** → **Droplets**
2. Image: **Ubuntu 24.04** (or 22.04)
3. Size: **2 GB RAM** recommended (1 GB needs swap)
4. Region: e.g. **Singapore**
5. Auth: SSH key (preferred) or password
6. Create → copy the **public IP**

Optional DNS (for HTTPS later):

```text
A     kaani.example.com     →  YOUR_DROPLET_IP
```

You can skip DNS first and use the IP over HTTP.

---

## 2. SSH in

```bash
ssh root@YOUR_DROPLET_IP
```

---

## 3. Firewall + packages

```bash
apt update && apt upgrade -y
apt install -y nginx git curl ufw build-essential

ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw enable
ufw status
```

---

## 4. Node.js 22 + Python

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt install -y nodejs python3 python3-venv python3-pip

node -v
python3 --version
```

---

## 5. App user + clone from GitHub

```bash
adduser --system --group --home /var/www/kaani kaani
mkdir -p /var/www/kaani
chown -R kaani:kaani /var/www/kaani

sudo -u kaani -H git clone https://github.com/aheata/kaani.git /var/www/kaani
ls /var/www/kaani
# expect: api  web  deploy  README.md ...
```

If the repo is **private**, use a [personal access token](https://github.com/settings/tokens) in the clone URL:

```bash
sudo -u kaani -H git clone https://YOUR_GITHUB_TOKEN@github.com/aheata/kaani.git /var/www/kaani
```

---

## 6. API (FastAPI)

```bash
cd /var/www/kaani/api
sudo -u kaani -H python3 -m venv .venv
sudo -u kaani -H .venv/bin/pip install --upgrade pip
sudo -u kaani -H .venv/bin/pip install -r requirements.txt
```

Create env (edit domain or use IP):

```bash
sudo -u kaani -H nano /var/www/kaani/api/.env
```

```env
CORS_ORIGINS=https://kaani.example.com,http://kaani.example.com
STORM_REFRESH_ENABLED=true
STORM_REFRESH_INTERVAL_SEC=600
```

IP-only test (no domain yet):

```env
CORS_ORIGINS=http://YOUR_DROPLET_IP
STORM_REFRESH_ENABLED=true
STORM_REFRESH_INTERVAL_SEC=600
```

Check data:

```bash
ls -la /var/www/kaani/api/data/islands.json
ls -la /var/www/kaani/api/data/storms/kaani.json
```

If `islands.json` is missing:

```bash
cd /var/www/kaani
sudo -u kaani -H /var/www/kaani/api/.venv/bin/python scripts/ingest_islands.py
```

Start API via systemd:

```bash
cp /var/www/kaani/deploy/kaani-api.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now kaani-api
systemctl status kaani-api
curl -s http://127.0.0.1:8000/health
```

---

## 7. Web (Next.js)

```bash
cd /var/www/kaani/web
sudo -u kaani -H nano .env.production
```

With a domain:

```env
NEXT_PUBLIC_API_URL=https://kaani.example.com/api
```

IP-only (HTTP):

```env
NEXT_PUBLIC_API_URL=http://YOUR_DROPLET_IP/api
```

> `NEXT_PUBLIC_*` is baked in at **build** time — set this *before* `npm run build`.

```bash
cd /var/www/kaani/web
sudo -u kaani -H npm ci
sudo -u kaani -H npm run build
```

If build runs out of memory on a 1 GB droplet, add swap (section 11) and retry.

```bash
cp /var/www/kaani/deploy/kaani-web.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now kaani-web
systemctl status kaani-web
```

---

## 8. Nginx

```bash
cp /var/www/kaani/deploy/nginx-kaani.conf /etc/nginx/sites-available/kaani
nano /etc/nginx/sites-available/kaani
# Change every kaani.example.com → your domain OR droplet IP
```

```bash
ln -sf /etc/nginx/sites-available/kaani /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx
```

Open in a browser:

- `http://YOUR_DROPLET_IP` or  
- `http://kaani.example.com`

---

## 9. HTTPS (Let’s Encrypt) — needs a domain

```bash
apt install -y certbot python3-certbot-nginx
certbot --nginx -d kaani.example.com
```

Then set CORS to HTTPS and restart API:

```bash
# api/.env → CORS_ORIGINS=https://kaani.example.com
systemctl restart kaani-api
```

Also update web `.env.production` to `https://…/api`, rebuild, restart:

```bash
cd /var/www/kaani/web
sudo -u kaani -H nano .env.production
sudo -u kaani -H npm run build
systemctl restart kaani-web
```

---

## 10. Later updates (after you change code on PC)

**On PC:**

```powershell
cd D:\cursor\Kaani
git add .
git commit -m "Your change"
git push
```

**On droplet:**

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

## 11. Optional: swap (1 GB droplet / OOM on build)

```bash
fallocate -l 2G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

---

## 12. Optional: Umami visitor stats

```bash
apt install -y docker.io docker-compose-v2
systemctl enable --now docker

cd /var/www/kaani/deploy
# Edit APP_SECRET + DB password in umami.docker-compose.yml
docker compose -f umami.docker-compose.yml up -d
```

1. Open Umami UI → create admin → add website → copy **Website ID**
2. Put in web `.env.production`:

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

# Troubleshooting

| Problem | Check |
| --- | --- |
| Droplet `git clone` 404 | Wrong URL, or private repo needs token |
| Blank / API errors in browser | `NEXT_PUBLIC_API_URL` wrong → fix + rebuild |
| CORS errors | `CORS_ORIGINS` must match exact origin |
| 502 Bad Gateway | `systemctl status kaani-api kaani-web` |
| Map / islands empty | `api/data/islands.json` → run ingest |
| Storm not updating | `curl 127.0.0.1:8000/health` |
| OOM on `npm run build` | 2 GB droplet or add swap |

---

# Architecture

```text
Browser
   │
   ▼
Nginx :443
   ├── /        → Next.js 127.0.0.1:3000
   └── /api/    → FastAPI 127.0.0.1:8000
```
