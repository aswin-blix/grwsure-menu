# Deploying the multi-restaurant website

How the site goes live on Vercel with a production Supabase database. Decided on 5 December 2026: test on a Vercel preview of the `multi-restaurant` branch first, then merge to main. Use the Vercel address (grwsure-menu.vercel.app) until a real domain is chosen, use Supabase's built-in email for now, and include the Kaveri Kitchen demo restaurant.

Keys and passwords never go in chat, commits or screenshots. Keep them in your password manager, the Vercel and Supabase dashboards, and the untracked file `.env.supabase-production`.

## 1. Create the Supabase project

1. At supabase.com, choose **New project**. Name: `grwsure-menu`. Region: **South Asia (Mumbai)**. Click **Generate a password** and save it in your password manager as the database password.
2. When the project is ready, note its **project ref**: the part of the project URL after `/project/`. It looks like `abcdefghijklmnopqrst`.

The free plan is fine for testing. It pauses after a week without visits. Move to Pro before real restaurants depend on it.

## 2. Load the database

In a terminal in this folder:

```sh
npx supabase login                                  # opens the browser once
npx supabase link --project-ref <project ref>       # asks for the database password
npx supabase db push --include-seed --dry-run       # lists 4 migrations and the seed; changes nothing
npx supabase db push --include-seed                 # creates the tables, rules, photo bucket and the demo restaurant
```

## 3. Sign-in settings in the Supabase dashboard

- **Authentication → Sign In / Providers**: turn **Allow new users to sign up** off. Keep **Email** on.
- **Authentication → URL Configuration**:
  - **Site URL**: the branch preview address from step 5 while testing. After going live, change it to `https://grwsure-menu.vercel.app`. Invitation and password emails link to this address.
  - **Redirect URLs**: add `https://grwsure-menu.vercel.app/**` and `https://grwsure-menu-git-*.vercel.app/**`.
- **Authentication → Emails → Templates**:
  - **Invite user**: subject `You're invited to the GRWSURE menu admin`. Replace the body with the contents of `supabase/templates/invite.html`.
  - **Reset password**: subject `Reset your GRWSURE admin password`. Replace the body with `supabase/templates/recovery.html`.

## 4. Keys for Vercel and for this computer

From **Project Settings → API Keys** (and **Data API** for the URL), copy:

| Name | Where it comes from |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL, `https://<project ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key (`sb_publishable_…`) |
| `SUPABASE_SECRET_KEY` | Secret key (`sb_secret_…`). Server only; never share it. |
| `FEEDBACK_HASH_SECRET` | A new value from `openssl rand -hex 32`. Don't reuse the local one. |
| `SITE_URL` | Preview: the branch preview address. Production: `https://grwsure-menu.vercel.app`. No trailing slash. |

In Vercel, open the project, then **Settings → Environment Variables**. Add all five for **Preview** and **Production**. Use the different `SITE_URL` value for each, and mark `SUPABASE_SECRET_KEY` and `FEEDBACK_HASH_SECRET` as **Sensitive**.

In **Settings → Build and Deployment**, the framework must be **Next.js**, with no override for the output directory or build command. The old static site may have set one.

On this computer, put the same URL and secret key in a file named `.env.supabase-production`. Git ignores it and Next.js never loads it. It is only used to create staff logins (step 6):

```sh
NEXT_PUBLIC_SUPABASE_URL=https://<project ref>.supabase.co
SUPABASE_SECRET_KEY=sb_secret_...
```

## 5. Preview deployment

Pushing the `multi-restaurant` branch makes Vercel build a preview. The address appears under **Deployments**, and the branch address looks like `grwsure-menu-git-multi-restaurant-<team>.vercel.app`. Put that address in the Preview `SITE_URL` and in the Supabase Site URL, then choose **Redeploy** on the preview.

Previews are protected by Vercel sign-in. To test on a phone, sign in to Vercel there too.

## 6. First staff login

```sh
node --env-file=.env.supabase-production scripts/create-staff.mjs --email <your email> --invite
```

The invitation email opens the preview. Press **Continue**, choose a password, and you're in `/admin/`. The built-in email sender allows 2 emails an hour.

## 7. Check the preview

Check each of these on a phone:

- The presentation and festival menus.
- `/kaveri-kitchen/` and `/q/kkmenu/`.
- In the admin: add a test customer, add dishes and a photo, publish.
- Scan the downloaded QR code.
- Send feedback from the menu, then see it under Feedback.
- Use **Forgot password**.

Delete the test customer afterwards.

## 8. Go live

1. Merge `multi-restaurant` into main and push. Vercel deploys production to grwsure-menu.vercel.app.
2. Change the Supabase **Site URL** to `https://grwsure-menu.vercel.app`.
3. Check the same list on the live address.

The github.io and aswinblix.dev addresses in the existing presentation QR images keep serving the old static demo.

## Before real restaurants

- Choose the final domain. Add it in Vercel, then update `SITE_URL`, the Supabase Site URL and Redirect URLs. Print QR codes only after this.
- Set up an email provider (for example Resend or Brevo) under **Authentication → Emails → SMTP Settings**.
- Move to Vercel Pro, because Hobby is for non-commercial use, and to Supabase Pro for daily backups and no pausing.
