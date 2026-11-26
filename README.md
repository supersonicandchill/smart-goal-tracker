# SMART Goal Tracker

A simple personal SMART goal tracker. Set a goal, check in, see how far you have come. A normal check-in takes about 30 seconds.

No accounts, no servers, no tracking. Everything is saved in your browser's `localStorage` on your own device.

**Live app:** https://supersonicandchill.github.io/smart-goal-tracker/

## What it does

- **Dashboard** with Active, Completed and Archived goals. Each card shows the title, progress bar, start / current / target, target date, status (On track, Behind, Overdue, Target reached) and last check-in.
- **SMART goal builder:** Specific, Measurable, Achievable, Relevant, Time-bound, plus a first action step.
- **Two ways to track progress:**
  - *A number* (weight, dollars, miles). Progress is calculated from start, current and target, and works whether the number goes up or down.
  - *Milestones.* Progress is the share of milestones you have checked off. No forced numbers.
- **Check-ins** with four questions. Every check-in records its date and time and is never overwritten.
- **Goal detail** with the original SMART goal, current progress, check-in history, progress history and obstacles.
- **Weekly review** with three questions, saved by date and browsable later.
- **Backup:** export everything to a JSON file and import it back. Imports are validated and you must confirm before anything is overwritten. Deleting a goal shows a warning first.

## Using it

1. Tap **+ New Goal** and answer the SMART questions.
2. Tap **Check In** on a goal whenever you make progress.
3. Once a week, open **Weekly Review**.
4. Now and then, open **Backup** and export a file. Clearing your browser data erases your goals, so a backup is your safety net.

## Run it locally

No build step for the web version. Open `index.html`, or serve the folder:

```bash
python3 -m http.server 8000
```

then visit http://localhost:8000.

## Project layout

```
index.html          app shell
css/style.css       styles (mobile first)
js/app.js           all app logic
privacy.html        privacy policy (App Store requirement)
support.html        support page (App Store requirement)
capacitor.config.json, package.json, scripts/   iOS App Store build (Capacitor)
```

## iOS app (Capacitor)

The same code is wrapped with Capacitor for the App Store (bundle ID `com.grumpypotato.smartgoals`). On the iOS app, Export opens the iOS share sheet (Save to Files, AirDrop and so on) instead of a browser download.

```bash
npm install
npm run build          # copies index.html, css/, js/ into www/
npx cap add ios        # first time only
npm run ios:sync       # rebuild www/ and copy it into the iOS project
bash scripts/ios-release.sh   # archive and upload to App Store Connect
```

## Deploying the web version

GitHub Pages serves the `main` branch from the repository root. Push to `main` and the site updates.
