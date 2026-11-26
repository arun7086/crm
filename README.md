# Renewfy Calling CRM

A complete CRM for your calling team: leads, call outcomes, automatic follow-ups and reminders, Kommuno IVR integration, reports, a mobile-friendly web app, and an Android APK.

---

## What it does

**For sales executives**
- **Start calling**: one lead at a time, overdue first and hot leads on top. Call, tap the outcome, and the next lead loads.
- **Call** through Kommuno (rings your phone first) or through the phone's dialer as a backup. **WhatsApp** in one tap.
- **Send photos, videos & prices in one click:** pick one or more models (filter MacBook / Windows). WhatsApp opens with each model's price, processor, RAM and SSD, plus a link to a page with all photos and videos. The CRM shows when the customer opens the link.
- **Record sale**: product, amount, payment mode, invoice and serial number. The lead becomes Converted.
- **Action Center**: due today, overdue, done today, upcoming, with a "% done" score.
- **On duty / Break / Log out** button at the top. A break needs a reason (Meeting, Tea / Coffee, Washroom, Lunch, Follow-up work…). There is no limit on breaks, but every break is recorded.
- **Find customer by phone** (search icon): shows who the customer belongs to.
- **Incoming-call popup** for everyone: "Talking to: Priya", so whoever picks up can say "Priya will call you back".
- Reminder pop-ups with sound when a follow-up is due.

**No duplicates, and the customer stays with their executive**
- The same number from IVR, WhatsApp, an import or manual entry always goes to the **same lead**. A duplicate is never created.
- The first executive who talks to a customer becomes the **owner**. Repeat calls show the owner's name, and Kommuno can route the call straight to them. **Only an admin can change the owner.** Managers can assign new, unassigned leads only.

**Premium leads (GetGabs WhatsApp)**
- A WhatsApp enquiry arriving through GetGabs becomes a **Premium** lead automatically. A known number stays on the same lead and is marked Premium.
- Marking a lead Premium (star button) sends it to GetGabs with a "Premium Lead" tag and the owner's name, so your WhatsApp automation can start.

**Dashboards** (filter by Today, Yesterday, 7 days, This week, 30 days, This month, Last month, All time or **Custom** dates; by executive, source, product; Premium only)
- **Sales Dashboard:** total, new, in progress, converted, lost and invalid leads vs the previous period; not contacted 3 / 30 days; conversion rate and time; monthly sales and conversion goal; leads by status, source and product; trend; top performers; follow-ups.
- **Overall:** hot / warm / cold, needs connection, no follow-up in 7 days, dormant, data completeness (fill rate), monthly capture, last 30 days, pipeline health, leads by state, city and source.
- **Disposition:** in progress / converted / lost / invalid, each status with its "must change within N days" rule, showing % within time and % overdue.
- **Team Dashboard:** for every executive, calls logged, IVR calls (in/out), answered, talk time, connected, converted, sales, photos sent, overdue follow-ups, **login time, breaks and working hours**, a daily trend, and live status (On duty / On break with reason / Offline).
- **Calls:** totals, answered vs missed, talk time, calls by hour and by day, by executive, outcomes, and missed calls not yet called back.
- **Campaigns / Ads:** each source and campaign with leads, conversions, invalid %, premium count and revenue.
- **Sales History:** revenue, orders, units, average order, pending payments, trend, by type, product, executive, payment mode, source and city, latest sales, CSV export.

**Other pages:** Leads (search with commas, quick filters, a full filter panel and action icons on every row), Communication history (calls with recordings, notes, remarks, payments, WhatsApp), Sales, Products (photos and videos; price, processor, RAM and SSD are required), Activity log (login / break / logout per person per day), Users, Import, Settings.

**Database:** a cloud PostgreSQL database (Neon). Developer guide: **DATABASE-SETUP.md**.

---

## 0. Connect the cloud database (Neon, free)

All CRM data is stored in a cloud **PostgreSQL** database: leads, calls, follow-ups, team logins, Kommuno call logs and settings. The CRM creates all the tables by itself.

1. Go to **neon.com** and sign up (free, no card needed).
2. Click **Create project**.
   - Name: `renewfy-crm`
   - Postgres version: leave the default
   - Region: the one closest to India (**AWS Asia Pacific – Singapore**)
3. On the project dashboard click **Connect**. Copy the **connection string**. It looks like:
   `postgresql://neondb_owner:xxxxxxxx@ep-something-123456.ap-southeast-1.aws.neon.tech/neondb?sslmode=require`
4. In the CRM folder, make a copy of **`.env.example`** and name the copy **`.env`**. Paste the link after `DATABASE_URL=`:
   ```
   DATABASE_URL=postgresql://neondb_owner:xxxxxxxx@ep-something-123456.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```
5. Run `npm install`, then `npm start`. You should see:
   `Database: PostgreSQL -> postgresql://neondb_owner:****@ep-...neon.tech/neondb`
6. In the CRM, **Settings → General** shows **"Cloud PostgreSQL database (connected)"**.

**Keep the link secret.** It contains the database password. Never post it in WhatsApp groups or upload `.env` to GitHub (it is already excluded by `.gitignore`).

**Already added leads on the local version?** Move everything to the cloud once, with `npm run move-to-cloud`. This copies users, leads, call history, follow-ups and settings. It refuses to touch a cloud database that already has leads, unless you add `--force`.

**To see the data directly:** in Neon, open **Tables** to browse it. You can also connect any PostgreSQL tool (TablePlus, DBeaver, pgAdmin) with the same link.

**Tables:** `users`, `leads`, `activities` (every status change, note and assignment), `calls`, `followups`, `settings`, `webhook_logs`.

**Other PostgreSQL providers work too:** Supabase (use its "Session pooler" connection string), Render PostgreSQL, AWS RDS, DigitalOcean, or your own server. Just put the link in `DATABASE_URL`.
If `DATABASE_URL` is empty, the CRM falls back to a local database file (`data/crm.db`). This is handy for testing on a laptop.

---

## 1. Put it online (one time)

The CRM is one Node.js app. Your data lives in the cloud database from step 0, so the server itself holds no data and can be replaced at any time.

### Option A — A VPS (recommended, about ₹400–800/month: Hostinger, DigitalOcean, AWS Lightsail)
```bash
# on an Ubuntu server
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
# upload this folder (or git clone it), then:
cd renewfy-crm
npm install --omit=dev
sudo npm i -g pm2
cp .env.example .env   # then paste your DATABASE_URL into .env
pm2 start src/server.js --name crm
pm2 save && pm2 startup
```
Then point a subdomain such as **crm.renewfyindia.com** at the server, with HTTPS (Caddy or Nginx + Certbot). Example Caddyfile:
```
crm.renewfyindia.com {
    reverse_proxy localhost:3000
}
```
Backups: Neon keeps your data safe and lets you restore it to an earlier point in time. You can also download a full copy any time from **Settings → General → Download full backup**.

### Option B — Render.com (no server management)
Push this folder to a GitHub repo → in Render choose **New → Blueprint** → select the repo. When Render asks for **DATABASE_URL**, paste your Neon link. Use the Starter plan ($7/month). The free plan goes to sleep after 15 minutes, so reminders and Kommuno call events would be missed.

### Option C — Docker (any cloud)
```bash
docker build -t renewfy-crm .
docker run -d -p 3000:3000 -e DATABASE_URL='postgresql://...' -e ADMIN_PASSWORD='strong-pass' --restart always renewfy-crm
```

### First login
Username **admin**. Password is **admin123**, or whatever you set as `ADMIN_PASSWORD`. The CRM asks you to change it on first login.

Then:
1. **Team** → add each sales executive with their **phone number**. Kommuno rings this number.
2. **Settings → Sources & products** → adjust the lists.
3. **Import leads** → upload your CSV.

---

## 2. Connect Kommuno IVR

Open **Settings → Kommuno IVR**.

### A. Call events from Kommuno to the CRM (webhook)
1. Copy the **webhook URL** shown there. It looks like `https://crm.renewfyindia.com/webhook/kommuno/<secret>`.
2. In the Kommuno panel, paste it wherever Kommuno asks for an API / webhook / "push URL" for call events (incoming, outgoing, missed, call completed / CDR). If you can't find this setting, send the URL to Kommuno support and ask them to "push call details (CDR) with recording link to this URL".
3. What the CRM does with each call:
   - Matches the call to a lead by phone number, and to an executive by their phone.
   - Saves the result, duration and **recording** on the lead.
   - **An unknown number calling in becomes a new lead** (source "IVR Inbound").
   - **A missed incoming call creates a "call back now" follow-up.**
   - A new lead whose call was answered is marked Contacted.
4. Open the **Webhook log** tab to see exactly what Kommuno sends. If Kommuno uses different field names, map them in "Field mapping", for example `{"customer":"cust_no","recording":"rec_url"}`.
5. The **Send a test incoming call** button checks that the webhook works.

### B. Click-to-call from the CRM through Kommuno
1. Ask Kommuno for the **Click-to-Call API** details: the URL, your API key/token, the DID (virtual number), and the parameter names.
2. Fill in the URL, method, headers and body. You can use these placeholders:
   `{{agent}}` `{{customer}}` `{{agent_full}}` `{{customer_full}}` (the `_full` versions include the country code) `{{did}}` `{{api_key}}` `{{lead_id}}` `{{agent_name}}` `{{customer_name}}`
   Example (GET style):
   `https://<kommuno-api-host>/click2call?api_key={{api_key}}&agent={{agent}}&customer={{customer}}&did={{did}}`
3. Put a word that appears in a successful response (for example `success`) into **Success check**.
4. Tick **Enable** and save. Now when an executive taps **Call**, their phone rings first, and when they answer, Kommuno dials the customer. If Kommuno fails, the phone's normal dialer opens instead, so calling never stops.

---

## 3. Android app (APK)

There are two ways to get the app on your executives' phones.

**Quickest (no APK needed):** open your CRM link in Chrome on the phone → ⋮ menu → **Install app** / **Add to Home screen**. It works like an app.

**APK file (built for free on GitHub):**
1. Upload this whole folder to a GitHub repository (it can be private).
2. On GitHub go to **Actions → Build Android APK → Run workflow**, and type your CRM address (for example `https://crm.renewfyindia.com`).
3. After about 5 minutes, open the finished run and download **RenewfyCRM-apk**. Inside is `RenewfyCRM.apk`.
4. Send the APK to your executives on WhatsApp. On their phone: open it → allow "Install unknown apps" → Install.

The app opens your CRM directly. If you leave the address empty, the app asks for it the first time it opens. Calls open the phone dialer or go through Kommuno, and the WhatsApp button opens WhatsApp. The APK is a "debug" build, which is fine for giving to your own team. Publishing on the Play Store would need a signed release build.

To build it yourself instead (needs Android Studio): `cd mobile && npm install && CRM_URL=https://crm.renewfyindia.com npm run sync`, then open `mobile/android` in Android Studio and choose **Build → Build APK**.

---

## Files
```
DATABASE-SETUP.md  developer guide: database, deployment, backups, integration URLs
database/schema.sql  all tables (reference, created automatically)
src/               server (see DATABASE-SETUP.md → Code map)
public/            web app
mobile/            Android app project
.github/workflows/build-apk.yml   builds the APK on GitHub
Dockerfile, render.yaml, .env.example
```
Local test: `npm install && npm start` → open http://localhost:3000
