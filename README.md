<p align="center">
  <img src="public/icon.svg" width="76" alt="Morrow icon">
</p>

<h1 align="center">Morrow</h1>

<p align="center">
  Empty your head tonight. <i>Meet it tomorrow.</i>
</p>

<p align="center">
  <a href="https://satvik426.github.io/morrow/"><b>Open the web app</b></a> &nbsp;·&nbsp;
  <a href="https://github.com/satvik426/morrow/releases/latest/download/Morrow-android.apk"><b>Download for Android</b></a> &nbsp;·&nbsp;
  <a href="https://github.com/satvik426/morrow/releases/latest/download/Morrow-Setup-windows.exe"><b>Download for Windows</b></a> &nbsp;·&nbsp;
  <a href="docs/demo.mp4"><b>Watch the demo</b></a>
</p>

<p align="center">
  <a href="docs/demo.mp4"><img src="docs/swipe.webp" width="300" alt="Swiping through yesterday's notes in the morning card"></a>
</p>

Capture thoughts fast during the day. The next morning, a card stack brings yesterday's notes back so you can keep, finish, snooze or turn them into habits. Before bed, Wind down helps you empty your head and sort what you can actually act on.

Works offline on Android, iPhone, Windows and any browser. No account, no ads, no tracking. Your notes stay on your device.

![Capture, the morning card, Wind down and Habits](docs/screens.jpg)

## Install

| Device | How |
| --- | --- |
| **Android** | Download [Morrow-android.apk](https://github.com/satvik426/morrow/releases/latest/download/Morrow-android.apk) and open it. Allow installs from your browser when asked. If Play Protect says "App scan recommended", tap **Scan app**, then **Install**. |
| **iPhone / iPad** | Open the [web app](https://satvik426.github.io/morrow/) in Safari, tap **Share**, then **Add to Home Screen**. It opens full screen and works offline. |
| **Windows** | Run [Morrow-Setup-windows.exe](https://github.com/satvik426/morrow/releases/latest/download/Morrow-Setup-windows.exe), or grab the portable exe from [Releases](https://github.com/satvik426/morrow/releases/latest). The exe is not code-signed yet, so SmartScreen may warn: **More info**, then **Run anyway**. |
| **Any browser** | Open the [web app](https://satvik426.github.io/morrow/). In Chrome or Edge, use **Install app** in the address bar. |

The Android app is signed with one release key. To check a download is genuine, its certificate SHA-256 should be:

```
3d:bb:c9:e4:31:00:83:23:c2:4c:68:79:4e:3e:ee:75:03:79:1a:46:86:51:2c:ee:f9:5a:67:c5:96:0f:8c:9b
```

## Features

- **Capture**: one big input, focused on open. Type, record a voice note, or add a photo (paste works on desktop). Enter saves, and the prompt changes after each note. Tags: Idea, Insight, Worry, Task for tomorrow, Habit.
- **Morning card**: on the first open after your morning time (default 5:00), a full-screen swipe deck of yesterday's unreviewed notes. Swipe right to keep, left when done, up for later, or use the buttons. Worry notes ask "Does this still bother you?" with Still matters / Let go. A rewind button undoes the last card.
- **Bring back**: in a note's edit sheet, schedule it to return tomorrow, in 3 days or next week.
- **Rediscover**: after the deck, or from Capture, a few older kept notes come back in the same deck.
- **Wind down**: an evening ritual. Empty your head one thought per line, sort each one (can I act on it? yes, out of my hands, not sure), write the smallest next step, then a breathing screen that ends in "Done for today". Everything is saved for the morning deck.
- **Still open**: kept tasks and worries stay on Capture (three at a time) so nothing is lost after the morning card. Tick one to finish it, or let a worry go.
- **Repeated thoughts**: if you write something close to a note from the last 30 days, a toast says how many times it has come up and offers to show them. Matching runs on this device only.
- **Timeline**: a 7-day recap (captured, kept, worries let go), then notes grouped by day, search, filter by tag, voice or photos. Tap a note to edit, retag, mark done, make a habit or delete (with undo).
- **Habits**: one big tick for today on each habit, plus this week from Monday to Sunday (tap an earlier day to fix it; later days are greyed out). No streak counters.
- **Settings**: theme, blur, animation speed, morning time, install button, JSON export/import (includes photos and voice), optional sync.
- **Keyboard**: `N` new note, `/` search, `Esc` closes. In the deck: arrows, `S` later, `H` habit, `U` rewind. `Ctrl+Enter` saves in the edit sheet.
- **Home-screen shortcuts**: after install, long-press the icon on Android for Record a voice note and New note.
- **Accessibility**: 44px touch targets, visible focus rings, `prefers-reduced-motion` turns animation off.

## Independent by design

Everything, including voice notes and photos, is stored in IndexedDB on the device and works offline on phone and desktop. There is no account and no server in the core app. Connecting devices is an optional add-on: it syncs note text, tags and status. Photos and voice stay on the device that made them; use Export / Import to move those.

## Run locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check and build to dist/
npm run preview    # serve dist/ (service worker active here)
```

The service worker only registers in production builds, so test install and offline with `npm run build && npm run preview`.

## Optional sync (Supabase free tier, text only)

1. Create a Supabase project. In the SQL editor, run [`supabase/schema.sql`](supabase/schema.sql) (one `notes` table, row-level security so each user sees only their rows).
2. In Authentication > URL Configuration, add your app URL (and `http://localhost:5173`) to the redirect allow list.
3. Copy `.env.example` to `.env` and fill in the project URL and anon key.
4. Rebuild. In the app: Settings > Sync between devices > enter email > open the magic link on each device.

Without these keys the app works fully; the sync toggle explains that sync is not set up. Use Export / Import to move notes between devices without an account.

## Deploy

**Vercel**: import the repo, framework preset Vite, build `npm run build`, output `dist`. Add the two `VITE_SUPABASE_*` env vars if you use sync.

**GitHub Pages**: the build uses relative paths (`base: './'`), so `dist/` works from a sub-path. `.github/workflows/pages.yml` builds and publishes it on every push to `main`. Pages serves over HTTPS, which install and the service worker need.

## Installed apps (Android and Windows)

Both wrap this same `dist/` build; the service worker is skipped there because the files ship inside the app.

- **Android** (Capacitor 8): system bars follow the app theme, the keyboard pushes the bottom bar away while typing, and the release build is minified, not debuggable, has no cleartext traffic and no cloud backup. Permissions are internet (optional sync only) and microphone (voice notes). Release builds come out unsigned; `sign-release.ps1` in the Android project creates your release key on first run (you type the password, it is never stored) and signs the APK and the Play Store bundle (`.aab`). Keep the key file and password backed up: updates must be signed with the same key.
- **Windows** (Electron): native window buttons over a title bar that matches the theme, remembered size and position, jump-list tasks (New note, Record a voice note), right-click menu with spellcheck, Ctrl+N new note, Ctrl+F search, Ctrl+, settings. Sandboxed, context-isolated, no navigation outside the app, microphone is the only permission granted. Ships as an installer and a portable exe.

## Privacy and security

- No analytics, no ads, no third-party scripts. A Content-Security-Policy in `index.html` allows only the app's own files plus `https://*.supabase.co` for optional sync; change it if your sync server lives elsewhere.
- Notes from an import file or the sync server are checked field by field before they are saved; anything malformed is dropped.
- A sync sign-in link only works in the browser that asked for it, within an hour, so nobody can send you a link that signs you into their account.
- The release key and its password never leave the build machine; `.gitignore` blocks key files and `.env` files from the repo.

Found a security problem? Please open a private report under **Security > Report a vulnerability** instead of a public issue.

## Design decisions

- "Yesterday's notes" in the morning card means every note from before today that you have not reviewed yet, so a skipped day is not lost. Snoozed notes come back the next day.
- A note's day is the device's local date when it was written.
- Sync is last-write-wins per note, using each note's `updatedAt`. Deletes are kept as tombstones so they sync. The pull cursor uses a server timestamp, so device clock drift does not drop changes.
- Morning time is a whole hour between 3:00 and 11:00.
- The Supabase REST and auth endpoints are called with `fetch` directly instead of adding `supabase-js`, to keep the bundle small (about 17 kB gzipped JS).
- Theme, blur, speed and morning time are per device (stored in `localStorage`); only notes sync.
- Instrument Serif is bundled for headings and card text (about 40 kB). Body UI uses the system sans stack.
- Voice notes are recorded audio, not transcribed. Recording needs HTTPS or localhost and microphone permission.
- There is no streak counter on purpose; the week dots on Capture show which days you wrote something.
- Notifications are not included: browsers cannot schedule a local reminder reliably without a push server.

## Design

Visual language is described in [DESIGN.md](DESIGN.md). It takes its feel from Mochy Music (dark glass, light-grey pill actions, floating bars). No code, icons or assets from that project are used; Morrow's icons and styles are original.

## License

MIT. See [LICENSE](LICENSE).
