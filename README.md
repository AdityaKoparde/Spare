# Spare

Spare is a private expense tracker for college students. Students log what they spend and see where their money went.

- Frontend: Vite 8, React 19, Tailwind CSS v4, Radix UI, shadcn-style components.
- Backend: Express 5, Zod, Helmet, `scrypt` password hashing.
- Database: SQLite (`better-sqlite3`) for local and self-hosted use, or Turso (libSQL) for Vercel.
- Email: Resend for password reset links.
- Local and self-hosted mode: one Node process serves the API and the built frontend.
- Vercel mode: static frontend from `dist/client`, API in `api/index.ts`, and Turso for storage.

## Run locally

You need Node.js 22.12 or newer and npm 10 or newer.

```bash
npm ci
cp .env.example .env
```

Set these values in `.env`:

```dotenv
SESSION_SECRET=<48+ random characters from: openssl rand -base64 48>
HOST=127.0.0.1
PORT=3000
DATABASE_PATH=./data/spare.db
COOKIE_SECURE=false
APP_ORIGIN=http://localhost:5173
TRUST_PROXY=0
```

Leave `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `RESEND_API_KEY`, and `EMAIL_FROM` empty for local development. Without Resend settings, the API prints each password reset link to the terminal instead of sending email.

Start the API and Vite together:

```bash
npm run dev
```

Open `http://localhost:5173`. The Vite dev proxy forwards `/api` to port 3000.

## Check the app

```bash
npm run check
```

This runs the TypeScript check, the production build, and the security audit. Run it before each deploy. It needs the dev dependencies installed.

## Environment variables

Keep secrets in your hosting panel or in `.env` on the server. Never commit `.env`.

| Variable | Required | Value and notes |
| --- | --- | --- |
| `SESSION_SECRET` | Always | At least 32 random characters. Generate with `openssl rand -base64 48`. Changing it clears rate-limit keys; sessions stay valid until they expire. |
| `APP_ORIGIN` | Always in production | Exact public origin, with scheme and host, no path or trailing slash. Example: `https://spare.example.com`. It checks request origins and builds reset links. |
| `TURSO_DATABASE_URL` | Vercel | Turso database URL, starting with `libsql://`. Set it with `TURSO_AUTH_TOKEN`. |
| `TURSO_AUTH_TOKEN` | Vercel | Turso database token. Set it with `TURSO_DATABASE_URL`. |
| `RESEND_API_KEY` | For password reset | Resend API key, starting with `re_`. Set it with `EMAIL_FROM`. |
| `EMAIL_FROM` | For password reset | Sender address, for example `Spare <onboarding@resend.dev>`. Set it with `RESEND_API_KEY`. |
| `COOKIE_SECURE` | Optional | `true` in production over HTTPS. `false` for local HTTP. Defaults to `true` when `NODE_ENV=production`. |
| `TRUST_PROXY` | Optional | `1` on Vercel or behind one reverse proxy (Caddy, Nginx). `0` when the app is reached directly. |
| `DATABASE_PATH` | Local and self-host only | SQLite file path. Default: `./data/spare.db`. Ignored when `TURSO_DATABASE_URL` is set. |
| `HOST` | Local and self-host only | Interface to bind. Default: `0.0.0.0`. Use `127.0.0.1` behind Caddy or Nginx. |
| `PORT` | Local and self-host only | Internal HTTP port. Default: `3000`. |
| `NODE_ENV` | Optional | `production` in production. Vercel sets it for you. |

If one Turso variable is set, the other must be set too. The same rule applies to the two Resend variables. A request from another site is rejected with a 403 error. Wrong `TRUST_PROXY` makes rate limits use the proxy IP instead of the visitor IP.

## Deploy on Vercel

Vercel Functions do not keep local files, so the app uses a Turso database there. Local SQLite still works for development and self-hosting.

### 1. Create the database in Turso

Create a database at [turso.tech](https://turso.tech) or with the Turso CLI:

```bash
turso db create spare
turso db show spare --url
turso db tokens create spare
```

Copy the `libsql://...` URL and the token. The app creates its tables on first start.

### 2. Create a Resend account

Create an API key at [resend.com](https://resend.com). Use a verified sender domain, or use `Spare <onboarding@resend.dev>` while testing. Resend only delivers test mail to your own account email until you verify a domain.

### 3. Connect the repository

Import the GitHub repository in Vercel. The repository includes `vercel.json`, so Vercel uses:

- Install command: `npm ci`
- Build command: `npm run build`
- Output directory: `dist/client`
- API function: `api/index.ts`

The build needs the dev dependencies because TypeScript, Vite, and esbuild run during the build. Do not set an install command that skips them.

### 4. Add environment variables

Add these names in the Vercel project settings for Production (and Preview if you use preview deployments):

| Name | Value |
| --- | --- |
| `SESSION_SECRET` | 48+ random characters |
| `APP_ORIGIN` | Your final site URL, for example `https://spare.vercel.app` |
| `TURSO_DATABASE_URL` | `libsql://...` from Turso |
| `TURSO_AUTH_TOKEN` | Turso token |
| `RESEND_API_KEY` | `re_...` from Resend |
| `EMAIL_FROM` | For example `Spare <onboarding@resend.dev>` |
| `TRUST_PROXY` | `1` |
| `COOKIE_SECURE` | `true` |

`APP_ORIGIN` is used to build reset links, so it must be the exact site URL you give to users. Other hostnames that point to the same deployment, such as Vercel aliases and preview URLs, still pass the origin check because their origin matches the address in the browser. If Vercel assigns a different production URL that users open, update `APP_ORIGIN` and redeploy.

Environment changes apply to new deployments only. Redeploy after you change a value.

### 5. Verify the deployment

```bash
curl -sS https://spare.vercel.app/api/health
curl -sSI https://spare.vercel.app/ | grep -iE 'content-security-policy|strict-transport-security|x-frame-options|x-content-type-options|referrer-policy'
```

The first command must return `{"ok":true}`. Then open the site, create an account, add an expense, sign out, and use **Forgot password?** to complete one reset. The email link must open the reset page, and the old password must stop working.

## Self-host on a Linux server

This mode uses local SQLite and does not need Turso. You need Node.js 22.12+, a persistent disk, and a domain with HTTPS. Run one app instance only.

Install `python3`, `make`, and `g++` (`build-essential` on Debian or Ubuntu) if `better-sqlite3` has no prebuilt binary for your system.

### 1. Create the user and folders

```bash
useradd --system --create-home --shell /usr/sbin/nologin spare
mkdir -p /opt/spare /var/lib/spare
chown -R spare:spare /opt/spare /var/lib/spare
```

Copy the project files into `/opt/spare` without `node_modules`, `dist`, `data`, and `.env`. Then build:

```bash
cd /opt/spare
npm ci --include=dev
npm run check
npm prune --omit=dev
chown -R spare:spare /opt/spare
```

### 2. Create the environment file

```bash
cat > /opt/spare/.env <<'EOF'
NODE_ENV=production
SESSION_SECRET=replace-with-openssl-rand-base64-48
HOST=127.0.0.1
PORT=3000
DATABASE_PATH=/var/lib/spare/spare.db
COOKIE_SECURE=true
APP_ORIGIN=https://spare.example.com
TRUST_PROXY=1
RESEND_API_KEY=re_replace_me
EMAIL_FROM=Spare <noreply@example.com>
EOF
chown spare:spare /opt/spare/.env
chmod 600 /opt/spare/.env
```

Leave the Turso variables out. Replace the secret, origin, and Resend values. If you leave both Resend values empty, password reset is turned off in production.

### 3. Add the systemd service

Create `/etc/systemd/system/spare.service`:

```ini
[Unit]
Description=Spare expense tracker
After=network.target

[Service]
Type=simple
User=spare
Group=spare
WorkingDirectory=/opt/spare
EnvironmentFile=/opt/spare/.env
ExecStart=/usr/bin/node /opt/spare/dist/server/index.js
Restart=on-failure
RestartSec=3
TimeoutStopSec=10
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/spare

[Install]
WantedBy=multi-user.target
```

Change `ExecStart` if `command -v node` shows a different path. Start the service:

```bash
systemctl daemon-reload
systemctl enable --now spare
systemctl status spare
journalctl -u spare -n 50 --no-pager
```

### 4. Put HTTPS in front with Caddy

Point the domain's DNS `A` and `AAAA` records to the server. Open ports 22, 80, and 443 in the firewall. Install Caddy, then create `/etc/caddy/Caddyfile`:

```caddyfile
spare.example.com {
    encode zstd gzip
    reverse_proxy 127.0.0.1:3000
}
```

Reload Caddy:

```bash
systemctl reload caddy
```

Caddy gets and renews the TLS certificate. It also forwards the real client IP and HTTPS scheme, which is why `TRUST_PROXY=1` matters. With Nginx, forward `Host`, `X-Real-IP`, `X-Forwarded-For`, and `X-Forwarded-Proto`, and keep `TRUST_PROXY=1`.

### 5. Verify

Run the same health and header commands as in the Vercel section, replacing the URL with your domain. Then create an account, add an expense, sign out, and sign in again. The login cookie must show `Secure`, `HttpOnly`, and `SameSite=Lax` in the browser developer tools. Send one password reset and follow the link.

## Backups and updates

For self-hosted SQLite, back up with the online backup command:

```bash
mkdir -p /var/backups
sqlite3 /var/lib/spare/spare.db ".backup '/var/backups/spare-$(date +%F).db'"
chmod 600 /var/backups/spare-*.db
```

If `sqlite3` is not installed, stop the service and copy `spare.db`, `spare.db-wal`, and `spare.db-shm` together, then start the service again. Keep backups off the server and test a restore. To restore, stop the service, replace `spare.db`, remove old `-wal` and `-shm` files, and start the service.

For Turso, use its built-in backups or `turso db dump`.

To update a self-hosted copy:

1. Back up the database.
2. Replace the files in `/opt/spare` (keep `.env` and `/var/lib/spare`).
3. Run `npm ci --include=dev`, `npm run check`, `npm prune --omit=dev`, then `systemctl restart spare`.
4. Check `/api/health` and sign in once.

To update Vercel, push to the connected branch or redeploy after changing environment variables.

## Notes

- Password reset links last 30 minutes, work once, and are stored only as SHA-256 hashes. A successful reset signs out every session for that account.
- Password reset requests return the same response for known and unknown email addresses. Requests are rate limited per IP and per email.
- Account limits: 6 registrations per hour per IP, 8 failed sign-ins per email per 15 minutes, and 30 sign-in attempts per 15 minutes per IP. A successful sign-in clears that IP and email counter.
- Sessions last 7 days and are stored as SHA-256 hashes. Signing out deletes the session on the server.
- The app does not ask for bank or card details.
