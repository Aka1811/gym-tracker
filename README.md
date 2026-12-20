# Gym Tracker

A workout log built the same way as the Habit Tracker: plain HTML, CSS and JavaScript, no build step,
no libraries, same look (light by day, dark at night). Log every set with **weight, reps and reps in
reserve (RIR)**, see your progress, and keep **progress photos on a calendar**.

## Run it

**Double-click `Open Gym Tracker.cmd`.** It starts a small local server and opens http://localhost:5501.
Keep the black window open while you use the app. (Port 5501, so it runs next to the Habit Tracker on 5500.)

Other ways: `powershell -ExecutionPolicy Bypass -File serve.ps1`, or VS Code's Live Server.

## Put it on your phone

Same as the Habit Tracker: drag the `gym-tracker` folder onto https://app.netlify.com/drop, or upload it to
a GitHub Pages repository, then open the address on your phone and **Add to Home Screen** (iPhone: Share
button; Android: menu ⋮ → Install app). Installed, it opens full-screen and works offline.

⚠️ Each device has its own data. Move it with **Routines → Back up now** on one device and
**Restore from a backup** on the other. The backup file includes your photos.

## How it works

**Workout tab**
- Start an empty workout or tap a routine (Push / Pull / Legs come with it; edit or delete them).
- Each exercise is a table: **Set · Previous · kg · Reps · RIR · ✓**.
  - *Previous* is the same set last time. Its numbers show greyed out in empty boxes.
  - Tap **✓** on an empty row and it uses those numbers (or the set above), so a repeat set is one tap.
  - **RIR** = how many more reps you could have done. 0 = to failure. It's never guessed for you.
  - Enter jumps weight → reps → RIR → next set.
  - Tap a set number to remove that set (Undo in the toast).
- After each ticked set a **rest timer** drops in at the top (−15 / +15 / Skip; length in Settings).
  It buzzes on Android and beeps at zero.
- A set that beats your best estimated 1RM for that exercise turns yellow: **new best**.
- **Finish workout** keeps every set with reps (ticked or not) and drops empty rows.
- The ⋯ menu: change the date, rename, **save as a routine**.

**Calendar tab**
- Training days are tinted blue; a day with a **progress photo shows the photo in its square**.
- Tap a day: its workouts with every set (`80 × 8 @2` = 80 kg, 8 reps, 2 in reserve), its photos,
  and body weight for that day.
- **Add photo** works on any past day (camera or photo library). **Log a workout on this day**
  adds one you forgot to record. **Edit** reopens a workout to change it.

**Progress tab**
- Pick an exercise: one chart with two lines, **weight** (your heaviest set, blue) and **strength**
  (estimated 1RM, orange), with how much each changed. Switch to **Volume** for weight × reps per session.
  Below: your bests and every session.
  - Estimated 1RM = weight × (1 + (reps + RIR) / 30). Adding RIR means 5 reps with 2 in reserve
    counts like a 7-rep max, so easy sets and grinders compare fairly.
  - Bodyweight exercises (pull-ups without added weight) chart your reps instead.
- **All exercises**: a small weight-and-strength chart for every exercise you've done. Tap one to open it.
- Body weight chart (log it here for today, or on any calendar day).
- All progress photos in a row, and **Compare** to put two side by side with the days between them.

**Routines tab**: routines (sets per exercise, order), the exercise library (add your own, pick the muscle
group), and settings: theme, kg / lb, rest timer, backup and restore, *Try it with sample history*
(6 weeks of made-up Push / Pull / Legs, removable).

**Theme:** the sun / moon button at the top of every screen switches between light and dark.
Settings also offers *By time* (the default: light 07:00–17:00, dark otherwise) and *System*.

## Keeping your data safe

Everything lives in the browser, so the app helps you keep copies (same as the Habit Tracker):
- **Weekly reminder:** a card on the Workout screen when your last backup is a week old (*Later* waits 3 days).
- **Back up now** (Routines → Your data): on a phone it opens the share sheet (*Save to Files*, Google
  Drive, email…); on a computer it downloads a `.json` file. Photos are included.
- **Backup folder** (Chrome / Edge on a computer): pick a folder once, and the app saves a copy there by
  itself once a day while it's open. Put it inside OneDrive for a cloud copy too.
- **Restore** asks first, and shows **Undo** right after, which puts back exactly what was there,
  photos included. A file that isn't a Gym Tracker backup is refused without changing anything.
- **Protect storage:** asks the browser not to clear the app's data when space runs low. Installed apps
  usually get this automatically. On iPhone, installing to the Home Screen matters: Safari clears website
  data after 7 days without a visit, but not for Home Screen apps.

## Where the data is

- Workouts, routines, body weight, settings: `localStorage` (key `gym-tracker:v1`), see `js/storage.js`.
- Photos: IndexedDB (`gym-tracker-photos`), shrunk to 1600 px plus a small copy for the calendar,
  see `js/photos.js`. About 300 KB a photo, so hundreds fit.
- Nothing leaves your device.

## Files

```
index.html            page shell + tab bar
manifest.webmanifest  app name, icons, colors for installing
sw.js                 service worker: works offline (bump VERSION after changes)
css/tokens.css        colors, radius, shadows (copied from the Habit Tracker)
css/base.css          page layout, headers, tab bar (copied)
css/components.css    cards, buttons, sheet, toast, stats, calendar (the shared parts, copied)
css/gym.css           set table, week strip, photo calendar, charts, rest timer
js/app.js             picks the screen from the #hash, redraws on changes
js/store.js           all data + rules (sets, e1RM, previous session, PRs, streaks, sample data)
js/storage.js         the only file that touches localStorage
js/photos.js          photos in IndexedDB: shrink, save, show
js/backup.js          backup / restore as one .json file
js/rest.js            rest timer
js/views/*.js         workout, calendar, progress, routines, exercise picker, photo sheets
js/ui/*.js            html templating, sheet, toast, icons, line chart, theme (sun / moon button)
tools/make-icons.ps1  draws the app icons
```
