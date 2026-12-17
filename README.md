# Merit

Merit is a timer-only study app with Google sign-in. Students record study sessions and earn one point for each full active minute. Parents use a single-use family code to link a student, review study activity, and manage goals.

## Run

Use Node.js 22 or newer. Run `npm ci` and `npm run dev`, then open [Merit on localhost](http://localhost:4173/). In Supabase Auth URL Configuration, allow the exact local URL and set the production Site URL to the deployed Vercel origin. Google’s authorized redirect URI is `https://iufavhgyvbkznonwpymq.supabase.co/auth/v1/callback`. The Google OAuth secret belongs in the Supabase provider settings.

`npm run build` generates the static Vercel output in `dist/`, including the pinned Supabase browser client. The public configuration in `public/config.js` points to the dedicated Merit project in KW Org. Vercel serves the app over HTTPS with camera and microphone access disabled.

## Accounts and storage

The first Google sign-in opens role and name setup. A normal account owns one Parent or Student profile. A verified Google identity for `kevwangassistant@gmail.com` automatically gets a private demo family with Sam, Mia and Demo Parent, two example sessions and sample goals. Only that account can switch among the three roles. Demo profiles can only link within their own family.

The migrations in `supabase/migrations/` define profiles, single-use family codes, parent–student relationships, goals, session history and wallets. Row-level security restricts access to owners and linked family members. Only parents manage linked students’ goals. Unlinking revokes future access and rotates the codes.

An active timer keeps a checkpoint in IndexedDB scoped to the signed-in user. A running session pauses after an interruption. Finish sends one session ID, subject, timestamps and active intervals to PostgreSQL. The transaction awards points, carries partial minutes forward, and updates the student’s wallet under a row lock. A retried Finish returns the original credit. The app clears the local checkpoint after the server confirms completion. The app uses indexed date windows for calendar and goal progress and reads the lifetime balance from the wallet. Camera capture and media uploads are disabled.

## Verification

- `npm test` checks timer and calendar calculations.
- `npm run test:accounts` exercises the authenticated app in Chrome using isolated OAuth and HTTP fixtures with the real SQL migrations and row policies in an in-memory PostgreSQL database.
- `npm run test:browser` exercises the original local prototype via a loopback-only test fixture, including historical camera and replay regression cases.
- `npm run verify -- --release` runs the complete verification gate. See [the workflow](verification/WORKFLOW.md) and [run log](verification/RUN-LOG.md) for current evidence.

## Historical local test fixture

Select **Sam**, **Mia**, or **Parent** from the Demo menu. Sam uses Twilight and Mia uses Flower Meadow. The fictional profiles have separate study history, goals, clips, and points. The menu also opens information about local storage and lets you reset the demo after confirmation.

In **Sessions**, pick a day in the Monday–Sunday strip or use the arrows to move between weeks. Open the month button to browse the calendar. Dots mark dates with study activity, and choosing a date returns you to its session list.

Open **Settings** using the gear in the top-right corner of any profile. **Edit account** lets you change its name, username, and demo password in this browser. Resetting the demo restores the sample details. Sam and Mia start linked to Demo Parent. To restore a link after unlinking, enter the student's code in Parent Settings or the parent's code in Student Settings. Family links stay in the current browser and determine which students appear in Parent Dashboard and Goals.

### Try the shared flow

1. In Parent, choose Sam and check the daily study, weekly study, and weekly Math goals.
2. Switch to Sam, open Study, keep Math selected, and pick Timelapse. Grant camera access and start the session. Study for 25 active minutes, then finish and replay the result.
3. Switch to Parent and open today's dashboard. The Math session appears once, and all three goals rise by 25 minutes. Sam receives 25 points. On the fixed Thursday test fixture, the goals move from 20/60, 155/300, and 15/90 minutes to 45/60, 180/300, and 40/90. The live demo seeds relative to the current local date, so a Monday starts with today's history only for the current week.

Timer only uses the same point rate and never requests the camera. The app keeps partial minutes per student. Study time stops on pause, and an interrupted session reopens paused. Clips expire seven days after finishing. Deleting a clip preserves session history and points.
