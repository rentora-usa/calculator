# Calculator

A working calculator. Press **=** three times in a row to open the games library; press **Esc** to go back.

## What's inside

| Path | What it is |
| --- | --- |
| `index.html` | Calculator + hidden library (search, categories, favorites, recently played, game of the week, announcement banner, Krillion countdown, in-page player) |
| `admin.html` | Staff dashboard: add/edit/hide games, set game of the week, edit the countdown, post announcements, manage staff |
| `js/config.js` | Supabase URL + anon key (public by design — Row Level Security protects writes) |
| `js/data.js` | Offline fallback data if the backend is unreachable |
| `supabase/schema.sql` | Tables, security policies, realtime, seed data |
| `games/` | Four built-in games: Serpent, Brickfall, Drift, Pairs |

## Backend (Supabase)

1. Run `supabase/schema.sql` in the Supabase SQL editor.
2. Put the project URL and anon key in `js/config.js`.
3. Create a staff login: Authentication → Users → Add user (auto-confirm), then in the SQL editor:
   ```sql
   insert into public.staff (user_id, email, role)
   select id, email, 'admin' from auth.users where email = 'you@example.com';
   ```
4. Sign in at `/admin.html`. Admins can add more staff from the Staff tab.

### Adding games
In the staff panel's Games tab, click **Upload HTML game** (or drag an `.html` file onto the page), check the title, and Save. The file goes to the Supabase Storage bucket `games/<slug>/index.html`. If the game loads other files by relative path (images, scripts, sounds), add them with **+ Extra files**. Deleting a game also deletes its uploaded files.

Edits made in the dashboard show up on open copies of the site within a second (Supabase Realtime).

## Countdown

Defaults to Monday 14 Dec 2026, 10:00 AM ET. When it hits zero the countdown turns into a link: to the "Link when live" URL if staff set one, otherwise to the Krillion entry in the library.
