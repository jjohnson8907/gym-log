# Gym log

Installable web app (PWA) for an 8-week beginner gym plan: workout logging, progress charts, personal records,
body weight and measurements, progress photos, workout reminders, and backup/export.

- Hosting: GitHub Pages (static files in this folder, no build step)
- Backend: Supabase project `jake-training` — tables `gym_docs`, `gym_push_subs`, `gym_server`; private bucket `gym-photos`;
  edge function `gym-push`; pg_cron job `gym-push-reminders` (every 15 min)
- Data is saved on the phone first and synced when signed in and online.

To ship a change: edit files, bump `VERSION` in `sw.js` and `APP_VERSION` in `app.js`, push to `main`.
