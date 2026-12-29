# Daily Balance Tracker

A private, single-user daily tracker for weight, animation practice, office tasks, RBI Grade B preparation, and relationships. Daily records are stored in Supabase and protected by row-level security.

## Set up Supabase

1. Create a Supabase project and open its SQL Editor.
2. Run the contents of `supabase/schema.sql`.
   - If you already set up the tracker, run `supabase/mentor-updates-migration.sql` instead to add the mentor update log.
3. In the project's API settings, copy the project URL and the publishable (or legacy anon) key.
4. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
5. In Supabase Authentication settings, configure the site URL and enable email/password sign-in.
6. Run `npm install`, then `npm run dev`. Register with your email and sign in.

Only the publishable/anon key belongs in this browser app. Never put a Supabase service-role key here. Row-level security restricts every record to its signed-in owner.

## Tracking behavior

- Enter weight in kilograms. The chart plots weekly averages for weeks starting Monday; only days with a recorded weight contribute. The trend compares the latest two weeks that have data.
- Animation practice has a 60-minute daily target.
- Study targets are 2 reasoning topics, 2 aptitude topics, 1 essay, 1 précis, and current affairs on weekdays; weekends are 4, 4, 2, and 2, with no current-affairs target.
- Office tasks, talking with your mom, and starting conversations with two people are entered as daily checklists.
- Log a short work summary when you update your mentor. The app reminds you when the next update is due, two calendar days after the last recorded update.
- Past dates can be selected to fill in or update a day.
- Use **Daily snapshot** for a phone-friendly summary of all daily targets and office tasks; **Print / Save PDF** saves the full snapshot, even when it spans multiple pages.
