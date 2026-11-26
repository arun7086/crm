# Renewfy CRM — Database & Deployment Guide (for the developer)

This file covers everything needed to run the CRM in production with a cloud database.
Short version: **create a PostgreSQL database, put its link in `DATABASE_URL`, run `npm start`.**
The CRM creates every table by itself.

---

## 1. What the CRM uses

| Part | Technology |
|---|---|
| Server | Node.js 20 or 22 + Express (`src/server.js`) |
| Database (production) | **PostgreSQL 14+** in the cloud: Neon (recommended), Supabase, Render, AWS RDS, DigitalOcean or self-hosted |
| Database (testing on a laptop) | SQLite file `data/crm.db`, used automatically when `DATABASE_URL` is empty |
| Web app | Plain HTML/CSS/JS in `public/` (no build step) |
| Android app | Capacitor project in `mobile/`, built by GitHub Actions |

All data lives in the database: leads, calls and recordings links, follow-ups, notes, users, attendance (logins and breaks), products **including photos and videos**, sales, share links, settings and webhook logs.
The app server holds no data, so it can be restarted or replaced at any time.

---

## 2. Create the cloud database (Neon, free plan)

1. Sign up at **https://neon.com**. The free plan needs no card.
2. **Create project**:
   - Name: `renewfy-crm`
   - Region: **AWS Asia Pacific (Singapore)**, the closest to India
   - Postgres version: default
3. Open **Connect** on the dashboard and copy the **connection string**:
   ```
   postgresql://neondb_owner:XXXXXXXX@ep-xxxx-123456.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```
4. **Keep this string secret.** It contains the database password.

Neon's free plan includes 1 GB of storage per project and scales to zero when idle; it wakes up automatically on the next request, adding about 1 second.
For a calling team, 1 GB is about 300,000+ leads with history. Photos are resized by the app before upload (about 150–300 KB each). Prefer **YouTube links for videos**: uploaded videos are stored in the database and use space quickly.
To go beyond 1 GB, upgrade the plan in Neon. The connection string stays the same.

Other providers work the same way:
- **Supabase**: use the "Session pooler" connection string (IPv4).
- **Render PostgreSQL / AWS RDS / DigitalOcean**: use the external connection URL.
- **Self-hosted**: `postgresql://user:pass@host:5432/dbname`. Add `?sslmode=disable` if SSL is not enabled.

---

## 3. Connect the CRM to the database

### Option A — `.env` file (simplest)
```bash
cp .env.example .env
# edit .env:
DATABASE_URL=postgresql://neondb_owner:XXXX@ep-xxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
ADMIN_PASSWORD=choose-a-strong-password
PUBLIC_URL=https://crm.renewfyindia.com
```

### Option B — environment variables on the host (Render, Railway, Docker, PM2)
Set the same variables in the hosting dashboard.

### Start
```bash
npm install --omit=dev
npm start
```
The first start logs:
```
Created default admin user: admin / (ADMIN_PASSWORD)
Database: PostgreSQL -> postgresql://neondb_owner:****@ep-xxxx.../neondb
Renewfy CRM running on http://localhost:3000
```
At that point all 12 tables and 27 indexes exist in the cloud database (see §5).
Health check: `GET /api/health` returns `{"ok":true,"database":"PostgreSQL"}`.

### All environment variables

| Variable | Required | Meaning |
|---|---|---|
| `DATABASE_URL` | **yes (production)** | PostgreSQL connection string. If empty, the local SQLite file is used. |
| `ADMIN_PASSWORD` | recommended | Password of the first `admin` user. Only used when the database is empty. |
| `PUBLIC_URL` | recommended | Public address of the CRM (e.g. `https://crm.renewfyindia.com`). Used in WhatsApp product links and webhook URLs. On Render it is detected automatically. |
| `PORT` | no | Default `3000`. |
| `JWT_SECRET` | no | Login-token secret. If not set, one is generated and stored in the `settings` table. |
| `PG_POOL_SIZE` | no | Max database connections (default 10). Keep it at 10 or lower on Neon's free plan. |
| `PGSSL` | no | Set to `disable` only for a local Postgres without SSL. |
| `AUTO_LOGOUT_MINUTES` | no | Minutes of inactivity before the attendance session is closed (default 45). |
| `MAX_UPLOAD_MB` | no | Max photo/video upload size (default 40). |
| `DATA_DIR` | no | Folder for the SQLite file when `DATABASE_URL` is empty. |

---

## 4. Moving existing data into the cloud

If the team has already used the CRM with the local file (`data/crm.db`), copy everything to PostgreSQL once:
```bash
# DATABASE_URL must be set (in .env or the environment)
npm run move-to-cloud
```
- It copies all 12 tables, including photos and videos, and keeps every ID, so links stay valid.
- It refuses to run if the cloud database already has leads. To overwrite on purpose, run `npm run move-to-cloud -- --force`.
- To read a different file, set `SQLITE_FILE=/path/to/crm.db`.

Upgrading from an older CRM version needs nothing extra. On start-up the CRM adds any missing columns and tables to the existing database, and existing data is kept.

---

## 5. Tables

Full SQL: **`database/schema.sql`**. You don't need to run it, because the app creates the tables. It's there for reference, or for hosts where you must create tables by hand: `psql "$DATABASE_URL" -f database/schema.sql`.

| Table | What it stores | Key columns |
|---|---|---|
| `users` | Admins, managers, sales executives | `username` (unique, case-insensitive), `role` (admin/manager/agent), `phone` (rings for Kommuno), `presence` (online/break/offline), `last_login_at` |
| `leads` | Customers / enquiries | `phone` + `phone_key` (last 10 digits, used to block duplicates), `status`, `assigned_to` (the executive, locked once set), `owner_since`, `premium`, `source`, `campaign`, `company`, `city`, `state`, `next_followup_at`, `attempts`, `status_changed_at` |
| `activities` | Timeline of every lead | `type` (status/note/call/followup/assign/whatsapp/share/sale/premium/system/edit), `status`, `note`, `meta` (JSON) |
| `calls` | Every IVR / phone call | `direction`, `status` (answered/missed/…), `duration` (sec), `recording_url`, `provider_call_id` (Kommuno ID), `user_id`, `lead_id` |
| `followups` | Scheduled callbacks (automatic and manual) | `due_at`, `done`, `auto`, `note` |
| `products` | Laptop catalog | `category` (Windows/MacBook), `name`, `model`, **`price`, `processor`, `ram`, `ssd` (required)**, `video_links` (JSON) |
| `media` | Product photos & videos (binary data) | `product_id`, `token` (public link `/m/<token>`), `kind`, `mime`, `data` (BYTEA) |
| `shares` | Product links sent to customers on WhatsApp | `token` (public page `/s/<token>`), `lead_id`, `product_ids` (JSON), `views` |
| `sales` | Sales / payments | `lead_id`, `user_id`, `product_name`, `amount`, `quantity`, `payment_mode`, `payment_status` (paid/partial/pending), `invoice_no`, `serial_no`, `sold_at` |
| `attendance` | Login, break, logout events | `user_id`, `type` (login/break_start/break_end/logout/auto_logout), `reason`, `remark`, `at`, `device` |
| `settings` | All settings as JSON | `key`, `value` (statuses, rules, kommuno, getgabs, targets, lists…) |
| `webhook_logs` | Last ~500 Kommuno / GetGabs webhook calls | `source`, `body`, `result` |

Conventions:
- Timestamps are ISO-8601 UTC text (`2026-11-25T05:30:00.000Z`). The app shows them in Indian time (offset set in Settings).
- Money is in rupees.
- `0`/`1` are used for true/false.

**No duplicate leads:** a lead is matched by `phone_key`, the last 10 digits of the number. The same number from Kommuno, GetGabs, an import or manual entry always lands on the same lead.
**Owner lock:** `leads.assigned_to` is set by the first executive (or by auto-assign). After that, only a user with role `admin` can change it. This is enforced on the server in `src/logic.js → assignLead`.

---

## 6. Viewing the data directly

- **Neon dashboard → Tables**: browse and edit rows in the browser.
- **Desktop tools**: TablePlus, DBeaver or pgAdmin. Paste the same connection string.
- **Command line**: `psql "$DATABASE_URL"`, then for example `SELECT name, phone, status FROM leads ORDER BY id DESC LIMIT 20;`

---

## 7. Backups

1. **Neon** keeps history and can restore the database to an earlier point in time (Neon dashboard → Restore). The free plan keeps a short window; paid plans keep more.
2. **In the CRM**: Admin → Settings → General → **Download full backup** gives a JSON file of every table. Do this weekly.
3. **pg_dump** (complete, restorable):
   ```bash
   pg_dump "$DATABASE_URL" -Fc -f renewfy-crm-$(date +%F).dump
   # restore:  pg_restore -d "$NEW_DATABASE_URL" --clean renewfy-crm-YYYY-MM-DD.dump
   ```
   On a VPS, schedule this daily with cron.

---

## 8. Deploying the app server

**Render.com:** push the repo to GitHub, then in Render choose **New → Blueprint**. `render.yaml` sets everything up. When asked, paste `DATABASE_URL`. Use the **Starter** plan; the free plan sleeps after 15 minutes, which would miss Kommuno and GetGabs webhooks and reminders.

**VPS (Hostinger / DigitalOcean / Lightsail):**
```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash - && sudo apt install -y nodejs
git clone <repo> renewfy-crm && cd renewfy-crm
npm install --omit=dev && cp .env.example .env && nano .env      # set DATABASE_URL, PUBLIC_URL
sudo npm i -g pm2 && pm2 start src/server.js --name crm && pm2 save && pm2 startup
```
Put it behind Nginx or Caddy with HTTPS for `crm.renewfyindia.com`. Caddyfile: `crm.renewfyindia.com { reverse_proxy localhost:3000 }`.

**Docker:**
```bash
docker build -t renewfy-crm .
docker run -d -p 3000:3000 -e DATABASE_URL='postgresql://…' -e PUBLIC_URL='https://crm.renewfyindia.com' --restart always renewfy-crm
```

---

## 9. Integration URLs (copy from Admin → Settings)

| Purpose | URL | Where to paste it |
|---|---|---|
| Kommuno call events (CDR + recording) | `https://<crm>/webhook/kommuno/<token>` | Kommuno panel → webhook / push URL |
| Kommuno sticky routing (repeat caller → same executive) | `https://<crm>/webhook/kommuno/<token>/owner?phone=<caller>` (add `&format=text` for only the phone number) | Kommuno "dynamic routing / agent lookup" (ask Kommuno support) |
| GetGabs incoming WhatsApp → Premium lead | `https://<crm>/webhook/getgabs/<token>` | GetGabs → Webhooks (incoming messages) |
| CRM → GetGabs (Premium lead push) | GetGabs API URL + key | Admin → Settings → GetGabs WhatsApp |

The tokens are random secrets. A request with a wrong token is rejected (HTTP 403).
Every webhook call is logged in Settings → Webhook log for debugging.

---

## 10. Troubleshooting

| Message / problem | Fix |
|---|---|
| `Could not connect to the database: … password authentication failed` | Copy the connection string again from Neon. The password may have been reset. |
| `… ENOTFOUND` / `timeout` | Check the host part of the URL. Neon may be waking up, so retry. Check that the server allows outbound port 5432. |
| `… self-signed certificate` | Keep `?sslmode=require` in the URL. The app accepts managed-database certificates. |
| `too many connections` | Lower `PG_POOL_SIZE` (for example to 5), or use Neon's pooled connection string (host contains `-pooler`). |
| Product links open `localhost` | Set `PUBLIC_URL` to the real https address. |
| Data storage full on Neon free plan | Move videos to YouTube links (Products → edit), or upgrade Neon. |

## 11. Code map
```
src/server.js      HTTP routes: login, leads, follow-ups, calls, users, settings, webhooks
src/db.js          database connection (PostgreSQL or SQLite), tables, automatic upgrades, default settings
src/logic.js       lead rules: auto follow-ups, round-robin assignment, owner lock, premium
src/features.js    attendance, products & media, WhatsApp share links, sales, history, phone lookup, live calls
src/dashboards.js  all dashboard numbers (sales, overall, disposition, team, calls, campaigns, sales history)
src/kommuno.js     Kommuno click-to-call, call webhook, owner lookup
src/getgabs.js     GetGabs incoming webhook + premium lead push
src/common.js      date ranges (today/yesterday/7d/30d/month/custom) and shared helpers
scripts/move-to-cloud.js   copy local SQLite data into PostgreSQL
database/schema.sql        reference SQL of all tables
public/            web app (js/core.js, charts.js, dashboard.js, leads.js, pages.js)
mobile/            Android app project (APK via .github/workflows/build-apk.yml)
```
