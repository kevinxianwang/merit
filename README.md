# Merit

Merit is a responsive, browser-local study prototype for adult testing. Sam and Mia can study with Timer only or a silent camera Timelapse, earn points, and replay saved clips. The Parent view reads the same sessions and edits study targets.

## Run locally

Use Node.js 22 or newer.

```sh
npm ci
npm run dev
```

Open [http://localhost:4173](http://localhost:4173) in Chrome, Safari, or another current browser. The local server binds to loopback. Camera access requires localhost or HTTPS. The app shell and approved artwork are cached after the first successful online load.

Select **Sam**, **Mia**, or **Parent** from the Demo menu. Sam uses Twilight and Mia uses Flower Meadow. The fictional profiles have separate study history, goals, clips, and points. The menu also opens information about local storage and lets you reset the demo after confirmation.

### Try the shared flow

1. In Parent, choose Sam and check the daily study, weekly study, and weekly Math goals.
2. Switch to Sam, open Study, keep Math selected, and pick Timelapse. Grant camera access and start the session. Study for 25 active minutes, then finish and replay the result.
3. Switch to Parent and open today's dashboard. The Math session appears once, and all three goals rise by 25 minutes. Sam receives 25 points. On the fixed Thursday test fixture, the goals move from 20/60, 155/300, and 15/90 minutes to 45/60, 180/300, and 40/90. The live demo seeds relative to the current local date, so a Monday starts with today's history only for the current week.

Timer only uses the same point rate and never requests the camera. The app keeps partial minutes per student. Study time stops on pause, and an interrupted session reopens paused. Clips expire seven days after finishing. Deleting a clip preserves session history and points.

## Verify

```sh
npm test
npm run test:browser
npm run verify -- --release
```

The browser suite uses installed desktop Chrome on macOS when available. To use Playwright's Chromium, run `npx playwright install chromium`. Set `MERIT_CHROME_PATH` to select a specific Chrome or Chromium executable. Tests start and stop their own loopback server and use disposable browser profiles with fictional data. They exercise both a scripted camera feed and Chrome's native camera pipeline with a fake device.

The [verification workflow](verification/WORKFLOW.md), [experiment log](verification/RUN-LOG.md), and [screenshots](verification/screenshots/) record the release checks. Real-device testing remains pending on iPhone and Android.

## Local prototype boundaries

The demo switch provides no access protection. Use fictional data in a single browser profile. Clearing site data or browser eviction can erase local history. The app sends no camera frames or study records to a server. Real accounts, cloud sync, uploads, and deployment are outside this prototype. Before testing with children, review applicable privacy and consent requirements.
