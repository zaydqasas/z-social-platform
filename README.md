# Z — Social Platform

Z is a cross-platform social product built with Expo (web, iOS and Android) and Supabase.

## Current foundation

- Email/password registration and sign-in
- Persistent Supabase authentication
- Public user profiles
- Create and view public text posts
- Realtime feed refreshes when posts are added
- Row Level Security (RLS) policies for profiles, posts, follows, likes and comments

This is an early development foundation, not a production launch. It does not yet include media uploads, messaging, AI generation, production moderation workflows, rate limiting, or app-store release configuration.

## 1. Requirements

- Node.js LTS
- npm
- Expo Go on a phone for an initial device test (optional)
- A Supabase project

## 2. Install

```bash
npm install
```

Copy `.env.example` to `.env` and fill in the Supabase project URL and **publishable** key:

```env
EXPO_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_YOUR_KEY
```

Never put a Supabase secret key or service-role key in this app. Never commit your real `.env` file.

## 3. Set up the database

1. Open your Supabase project.
2. Open **SQL Editor** and create a new query.
3. Copy the complete contents of `supabase/schema.sql` into the editor.
4. Review it, then run it once.
5. In **Authentication → URL Configuration**, set your local development site URL as appropriate when testing web auth.

The schema enables RLS and creates the profile-on-signup trigger. Do not disable RLS.

## 4. Run

```bash
npx expo start
```

Use the terminal prompts to open web, Android, or iOS. For a phone test, install Expo Go and scan the QR code.

## Project layout

- `app/` — Expo Router screens
- `lib/supabase.ts` — Supabase client
- `supabase/schema.sql` — database tables, indexes, triggers and RLS
- `docs/PRODUCT_BLUEPRINT.md` — product direction and staged roadmap

## Security and production checklist

Before public launch, add email verification and password recovery UX, account deletion, abuse reporting, blocking, content moderation, server-side rate limits, privacy controls, observability, backups, legal policies, and security testing. Keep privileged operations on trusted server-side code.
