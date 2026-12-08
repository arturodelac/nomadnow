# NomadNow

Bilingual (**ES / EN**) mobile-first PWA for connecting neighbors inside the **Nomad** apartment building.

## Features
- **Username + password auth** (no email required)
- **Manual admin approval** with private apartment numbers (visible only to admins)
- **First registered user automatically becomes Admin**
- **`NOMADNOW` Discover deck** — swipe or tap Red (pass) / Green (connect), with bio + optional photo (styled placeholder when skipped), mutual match modal, and **Reset skipped profiles** in Profile
- **`CHATS` + `@username` search** — search existing chats or find any approved resident by `@username` to DM directly in real time
- **Admin panel** — approve/reject residents, view unit numbers, and reset forgotten passwords
- **Bilingual (`ES / EN`)** with automatic browser detection + manual switcher

---

## Quick Setup (Free Tier: Supabase + Vercel)

### 1. Create a Supabase project
1. Create a free project at [supabase.com](https://supabase.com).
2. Go to **Authentication → Providers → Email** and turn **OFF** *"Confirm email"* (required for username-only signups).
3. Go to **SQL Editor**, paste the entire contents of `supabase/migrations/001_init.sql`, and click **Run**.

### 2. Configure environment variables
Copy `.env.local.example` to `.env.local` and fill in your values from **Supabase Dashboard → Project Settings → API**:

```bash
cp .env.local.example .env.local
```

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT-ID.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR-ANON-KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR-SERVICE-ROLE-KEY
```

### 3. Run locally
```bash
npm install
npm run dev
```
Open `http://localhost:3000` and create the **first account**—that account is automatically promoted to **Admin** and approved immediately!

### 4. Deploy for free on Vercel
1. Push this repo to GitHub.
2. Import the repo in [vercel.com](https://vercel.com) and add the same 3 environment variables.
3. Share your live HTTPS URL via a **QR code in the Nomad lobby**—residents can open it in Safari/Chrome and tap *"Add to Home Screen"*.
