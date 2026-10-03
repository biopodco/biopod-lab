# Deploying BIOPOD Lab (configurator v2 + gallery)

The app is a static Vite site in `biopod-project/`. It talks directly to the
existing Supabase project using the **public** key; all access rules live in
the database (row level security), see `supabase/lab_schema.sql`.

Pages: `/` configurator · `/gallery` · `/gallery?kiosk=1` · `/gallery?admin=1`

---

## 1 · Database (once)

1. Supabase dashboard → your existing project → **SQL Editor** → New query.
2. Open `supabase/lab_schema.sql`, read it, and in **STEP 2** replace
   `YOUR-ADMIN-EMAIL@example.com` with the email you will log in with.
3. Paste the whole file and click **Run**. It creates only `lab_admins`,
   `lab_sessions`, `lab_events`, `lab_gallery_entries` and their policies.
   (STEP 3 adds `lab_gallery_entries` to realtime so the gallery updates
   instantly. If you prefer not to run it, delete that last line; the gallery
   then refreshes every 20 s.)
4. Admin login user: **Authentication → Users**. If your email is already a
   user there, you are done (use its password, or "Send password recovery").
   Otherwise **Add user → Create new user**, enter the same email and a strong
   password, tick **Auto Confirm User**.
5. Note two values from **Project Settings → API** (called "Data API" / "API
   Keys" in newer dashboards):
   - Project URL, e.g. `https://abcdefgh.supabase.co`
   - The **anon public** key (or the **publishable** key, `sb_publishable_…`).
     Never use the `service_role` / secret key in the browser.

## 2 · Vercel project (same account as biopodco.org)

1. Push the code to GitHub (`main`, or the `gallery-demo` branch).
2. vercel.com → make sure the team/account switcher (top left) shows the
   account that owns biopodco.org → **Add New… → Project**.
3. **Import Git Repository** → pick `Manini271/biopod-configurator`
   (if it isn't listed: "Adjust GitHub App Permissions" and grant access).
4. Configure:
   - **Project Name**: `biopod-lab` (this gives the fallback URL
     `https://biopod-lab.vercel.app`; Vercel shows the exact one if taken)
   - **Framework Preset**: Vite
   - **Root Directory**: click Edit → choose `biopod-project` ← important
   - Build / Output: leave defaults (`npm run build`, `dist`)
   - **Environment Variables** (add both, all environments):
     - `VITE_SUPABASE_URL` = the Project URL
     - `VITE_SUPABASE_ANON_KEY` = the anon / publishable key
5. **Deploy**. When it finishes, open the `.vercel.app` URL and check the
   status pill bottom-left of the configurator says **ONLINE**.
   - If you add or change env vars later: Deployments → ⋯ → **Redeploy**
     (Vite bakes them in at build time).
   - Production deploys come from `main`. To deploy another branch to
     production: Settings → Git → Production Branch.

## 3 · Subdomain lab.biopodco.org

### In Vercel
1. Project → **Settings → Domains** → **Add** → `lab.biopodco.org` → Add.
2. Vercel shows "Invalid Configuration" and the record it wants, a **CNAME**
   for `lab` pointing to something like `cname.vercel-dns.com` (newer projects
   may show a project-specific value such as `abc123.vercel-dns-017.com`).
   **Copy the value Vercel shows.**

### In Cloudflare (DNS for biopodco.org)
1. dash.cloudflare.com → select **biopodco.org** → **DNS → Records** →
   **Add record**.
2. Fill in exactly:
   | Field | Value |
   |---|---|
   | Type | `CNAME` |
   | Name | `lab` |
   | Target | the value Vercel showed (e.g. `cname.vercel-dns.com`) |
   | Proxy status | **DNS only** (click the orange cloud so it turns **grey**) |
   | TTL | Auto |
3. **Save**. Do not touch the existing records for `biopodco.org` / `www`.
4. Back in Vercel → Domains, wait for **Valid Configuration** and the SSL
   certificate (usually a few minutes, occasionally up to an hour). Then open
   https://lab.biopodco.org.

Why grey cloud: with the orange (proxied) cloud Cloudflare answers instead of
Vercel, and Vercel cannot verify the domain or issue its certificate.

Until DNS is ready, use the fallback: `https://<project-name>.vercel.app`.

## 4 · Local development

```
cd biopod-project
cp .env.example .env      # fill in the two values; .env is git-ignored
npm install
npm run dev               # http://localhost:5173  ·  /gallery
```
Without `.env` the app still runs; the status pill shows LOCAL ONLY and
everything stays in the browser's upload queue.
