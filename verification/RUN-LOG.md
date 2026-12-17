# Merit verification run

December 17, 2026

The local prototype is complete for adult testing with the fictional Sam and Mia profiles. The accepted handoff includes browser-local study sessions, the points ledger, both calendars, parent goals, and silent Timelapse capture and replay. Use the [setup commands](../README.md) and the [verification workflow](WORKFLOW.md) to repeat the run.

## What the experiment found

- Defining the shared flow up front gave the timer, goal calculations, and storage layers one common acceptance case. A 25-minute Math Timelapse appeared once and raised Sam's goals from 20/60, 155/300 and 15/90 to 45/60, 180/300 and 40/90 minutes. The ledger added 25 points once.
- Unit checks passed while the first browser gate exposed two defects. An immediate role change could be dropped during navigation, and the goal subject selector lacked a reliable accessible label. The role handler now queues selection during a view change and the selector has an explicit label. The corresponding browser checks passed on rerun.
- Comparing screenshots exposed details the functional checks could not detect. The first typography was heavier than the reference, sample preview images contained baked-in controls, and the phone's Timer only label wrapped. The revised layouts use a lighter sans serif, clean desk crops, and a wider mobile mode control.
- Using the same data through both roles made cross-feature regressions observable. Automated checks covered goal edits, repeated subjects, a 40-second and 20-second carryover, duplicate Finish calls, a second browser tab, camera denial and loss, 15-second frame gaps, storage failures, reload recovery, offline replay, clip deletion and expiry. The browser request audit detected no uploads or external requests.
- Project-specific browser scenarios took most of the verification effort. The runner and criteria stayed small, and the manual gate captured visual and device evidence. The first successful release gate took about 20 seconds for the automated browser checks.

## Desktop reference comparisons

- Twilight [Home](screenshots/twilight-home.png), [Study](screenshots/twilight-study.png), [My Sessions](screenshots/twilight-my-sessions.png). [Approved Twilight references](https://drive.google.com/drive/folders/1Ej8bNYlXeNFboJIuqD0YcCmZ-pP03tA0)
- Flower Meadow [Home](screenshots/flower-meadow-home.png), [Study](screenshots/flower-meadow-study.png), [My Sessions](screenshots/flower-meadow-my-sessions.png). [Approved Flower Meadow references](https://drive.google.com/drive/folders/1rE46GZJWKgM0HVdivvP1umg8Lxg3uh8i)
- Parent [Dashboard](screenshots/parent-dashboard.png) and [Goals](screenshots/parent-goals.png). [Approved parent references](https://drive.google.com/drive/folders/1dLUzsB5QqDglKw8nO_oex_-07px4AVD0)
- At 390 px [Study](screenshots/390-student-study.png), [Parent Dashboard](screenshots/390-parent-dashboard.png), and [Parent Goals](screenshots/390-parent-goals.png). The calendar stacks above the day list, the editor follows the goal list, and Start session is visible in the initial Study viewport.

The initial implementation used standing cutouts on Study and My Sessions pending the seated and reading poses. See the Study and My Sessions artwork update below. Study has a points card and defaults to Timer only. The desktop Study screenshots show the optional silent preview with a test feed. Points, session counts, player availability and goal values are generated from the sample data and test interactions.

## Device results and limitations

- macOS Google Chrome 159.0.8154.59 ran the browser suite. Chrome's fake camera device passed through both the native track processor and the video-frame callback fallback. A second browser tab opened and capture continued. Headless Chrome reported the study document as visible during that switch, so true hidden-state behavior was verified with an injected visibility change. Simulated browser time reproduced interruptions and the 25-minute scenario.
- The 390 px mobile layout and hidden-state policy were exercised in Chromium emulation. Physical iPhone Safari and Android Chrome, real phone locking, and a physical webcam remain unverified.
- The demo runs on localhost and stores records in one browser profile. Demo switching provides no access protection. Local history can be lost if browser data is cleared or evicted.

## Compact fixed views

The three native selects now use consistently inset chevrons and reserve space between the selected value and icon. Reduced the size of the navigation, Home balance and CTA, goals, portraits, progress bars, and form controls to give the content more room. The app fits the viewport, with the selected day's session list handling overflow. Extra goals are paged. On shorter phones, opening a goal brings up the editor within the fixed Goals view.

The first resize pass found clipped goal actions and a nearly empty session list at the narrowest height. Short desktop and phone layouts were tightened and the landscape editor puts the subject and period next to each other. The regression check exercises the three dropdowns, extra goals, and keyboard scrolling with a 16-session day.

The full suite exposed a timing bug in the camera test. Its browser wait could resolve the asynchronous check before a frame was stored. The revised test polls the completed IndexedDB query for the active session before finishing and asserts that the same session owns the saved clip.

## Initial push verification

The sandbox blocked the local browser test server from binding to `127.0.0.1`. With localhost access, `npm run verify -- --release` passed all five domain tests and ten browser scenarios. The browser suite regenerated the screenshots. The Parent Dashboard was inspected at 1440 px and 390 px. Physical phones and a real webcam remain unverified.

## Study timer spacing

The Study timer now sizes the icon and numbers to the panel, with a centered stack and matching clearance above the icon and below the status. Reviewed the timer at 1512 × 690 in the running preview. The browser layout check measures top and bottom insets, gaps between the readout elements, and horizontal clearance at all seven viewport sizes.

## Home alignment

Increased the size of the student name, coin, and balance. Inset the desktop Home columns evenly and aligned the intro with the center of the goals card. The mobile layout keeps the text and artwork in separate columns above the goals. Inspected the live preview at 1512 × 690 and 390 × 844. The browser layout check measures the paired desktop insets, alignment, and mobile separation at seven viewport sizes.

## Dropdown styles

The dropdowns use rounded panels, highlighted selections, checkmarks and larger touch rows. The header and Twilight Study use navy with gold accents, Flower Meadow Study uses a green accent, and the Parent goal editor uses the existing light blue selection color. The styling builds on native selects, with the system picker available in browsers without customizable-select support.

Reviewed the open menus at 1440 × 900, 390 × 844, 320 × 568 and 844 × 390. At 320 px, long Study subjects crowded the chevron. Reducing the icon widths and insets gave the label enough room. Browser checks open and dismiss each picker across nine viewport sizes, select a Study subject by keyboard, and use touch to select each type of dropdown at 390 px in Chromium emulation. The release gate passed all five domain tests and ten browser scenarios. Physical phones were unavailable. [Demo role](screenshots/dropdown-demo-role.png) · [Twilight Study](screenshots/dropdown-twilight-subject.png) · [Flower Meadow Study](screenshots/dropdown-meadow-subject.png) · [Parent goal subject](screenshots/dropdown-goal-subject.png)

## Study and My Sessions artwork

Integrated the four page-specific Twilight and Flower Meadow backgrounds at their supplied resolution. Study uses Sam and Mia reading, and My Sessions uses their seated poses. The eight source PNGs were converted to local WebP files with transparency preserved on the cutouts. Desktop places the figures and pets beside the controls and below the calendar. The phone layout keeps the Study artwork beside the balance and shows the seated figures by the My Sessions heading.

Reviewed both themes in the running app at 1440 × 900 and 390 × 844. The browser checks verify that the correct background and pose decode on each student page, that all eight assets are cached, and that My Sessions artwork loads after an offline refresh. [Supplied artwork](https://drive.google.com/drive/folders/1VTtgHEX6U9HSlkAfmFMS8tmB2v88fbvV)

## Goal editor spacing

Increased the vertical gaps between fields, the summary, and the actions. The first pass clipped the footer at 320 × 568. Reduced the gaps on short phones and switched to the existing single-panel layout sooner when the goal list and editor would otherwise extend past the viewport.

Opened Mia’s 80-minute weekly Reading goal and inspected the card in macOS Chrome at 1512 × 690 and in phone emulation at 390 × 844 and 320 × 568. The layout scenario measured the gaps and confirmed viewport fit at nine sizes. `npm run verify -- --release` passed with physical phones unverified. [Desktop Goals](screenshots/parent-goals.png) · [Mobile Goals](screenshots/390-parent-goals.png)

## Student artwork proportions

Enlarged the Home pets in both themes. My Sessions uses a smaller calendar and larger figures, with the artwork beside the calendar on phones. Lowered the reading poses on Study, and shifted the background down where the image has vertical room to move. The student scenes show more of the artwork by reducing the crop along the axis with spare coverage.

Compared both themes at 1440 × 900 and 390 × 844, and checked the 1512 × 690 Study layout. The fixed-layout check caught a short landscape window where the calendar left too little height for the figures. Tightened the student calendar's vertical spacing there and tested the artwork and calendar again across all nine viewport sizes.

## My Sessions calendar spacing

Brought the weekdays closer to the month heading and gave every date a separate space for its study dot. The orange selection circle is centered on the number. Selecting a day leaves the calendar rows in place.

Inspected both student themes at 1440 × 900 in macOS Chrome and at 390 × 844 and 320 × 568 in Chromium phone emulation. The focused browser check passed at all nine viewport sizes, including date selection, day-list updates, and navigation to a six-week month. The sandbox blocked the localhost bind on the first browser attempt. With localhost access, `npm run verify -- --release` passed all five domain tests and ten browser scenarios. Physical phones remain unverified.

## Calendar markers across profiles

Kept study dots visible for selected dates in both student themes and moved both students’ Parent Dashboard goal badges into the space below the numbers. At 320 × 568 the first pass let the orange selection circle cover part of the previous row’s dot. Reserved space for the entire circle, then tightened its size and the dot on short landscape screens after the layout check found less room for the seated figures.

Reviewed the calendars for Sam and Mia in the student and parent views at 1440 × 900, 390 × 844, and 320 × 568. The layout check passed at nine sizes and checked marker centering, clearance, visibility after selection, and the absence of markers on future dates. `npm run verify -- --release` passed. Physical phones remain unverified.

## Account settings and family links

Added read-only demo account details, password visibility controls, and a family code for each role. Sam and Mia start linked to Demo Parent. Links can be removed from either profile and restored with the other profile's code. The parent calendar and Goals use the linked roster, and student history stays with each student. Settings stays open when switching demo roles to make the codes easy to find.

The first browser attempt was blocked by the sandbox's localhost bind. With loopback access, the focused check passed for all three profiles, invalid and duplicate codes, canceled unlinking, linking from both roles, the empty parent roster, cross-tab updates, reload persistence, and demo reset. The visual review found the parent link form below the initial 390 px viewport. Moving it above the roster brought the action into view. Inspected all three desktop themes, the 390 px phone layout, and the 320 px unlinked student form in Chromium emulation. Physical iPhone and Android remained unverified. The usernames, passwords, and codes are fictional, and the links are browser-local.

[Parent Settings](screenshots/settings-parent.png) · [Sam's Settings](screenshots/settings-twilight.png) · [Mia's Settings](screenshots/settings-meadow.png) · [Phone parent Settings](screenshots/390-settings-parent.png) · [Short phone student linking](screenshots/320-settings-meadow-link.png)

The release gate passed all five domain tests and eleven browser scenarios. The browser audit found no external requests or uncaught page errors.

## Top-right Settings control

Moved Settings from the navigation row to the right edge of the shared header. The control shows a gear and label on desktop and most phones, and a gear with an accessible name on the smallest screens. Reviewed the 1440 px desktop, 390 px phone and 320 px phone layouts in Chrome. The focused family Settings browser case passed for keyboard, mouse, emulated touch, active-page styling and existing family links. Physical phones remain unverified.

The first release run overlapped the My Sessions changes and failed while its layout test was waiting for a calendar that now opens on demand. Settings position checks were moved into the family Settings scenario so they run independently at all nine viewport sizes. The first expanded check reported a transient mismatch while resizing two tabs together. The position checks now wait for the parent Dashboard and resize each tab separately.

The release gate passed with the updated My Sessions scenario and the independent nine-size Settings header check.

## My Sessions weekly and calendar views

My Sessions opens on a Monday–Sunday strip with the selected day's rows and totals. The month button opens the full calendar in the same panel. Choosing a date returns to its sessions and selects that day in the week strip. The layout uses the existing Twilight and Flower Meadow artwork and browser-local session history.

The first browser attempt was blocked by the sandbox's localhost bind. The fixed-layout check then found that a second render interrupted keyboard scrolling after date selection. Removing the intermediate render let the data refresh update the view once. The next run found calendar dots extending past their cells at 1512 × 690. Sizing the dates and dots from the calendar grid height kept both inside their cells across all nine viewports.

Reviewed both themes at 1440 × 900 and 390 × 844, including the calendar, the selected week, and both kinds of session row. The focused browser checks passed for keyboard focus, a November-to-December week, a six-week month, and emulated touch selection of an empty day. Physical iPhone Safari and Android Chrome remain unverified. [Drive references](https://drive.google.com/drive/folders/1qqF0OelL0CGqWQLYz5tRKmK62lGIwZqB) · [Desktop week](screenshots/twilight-my-sessions.png) · [Desktop calendar](screenshots/twilight-sessions-calendar.png) · [Phone week](screenshots/390-flower-meadow-my-sessions.png) · [Phone calendar](screenshots/390-flower-meadow-sessions-calendar.png)

The screenshot review caught a zero-length camera row in Mia's example. The capture scenario now switches to Timer only and verifies the 42-minute total before saving the weekly screenshot. The final `npm run verify -- --release` passed all five domain tests and eleven browser scenarios. No unexpected network requests or uncaught page errors were recorded.

## Parent calendar and shared UI spacing review

The Parent calendar reserved a second row for a badge on every date, which pushed unmarked numbers toward the top of their cells. Date buttons now center their contents on one line. The goal badge appears beside the number, and selection and keyboard outlines sit inside the cell to preserve the gutter. Compact date buttons are at least 24 CSS pixels tall.

The browser layout check measures date centering, badge clearance and hit areas for both children across nine desktop, portrait and landscape sizes. Visual review covered 1440 × 900, 390 × 844 and 320 × 568. Phone checks used Chrome emulation and resized desktop viewports. Physical iPhone and Android devices remain unverified. [Desktop](screenshots/parent-dashboard.png) · [Phone](screenshots/390-parent-dashboard.png) · [Narrow phone](screenshots/320-parent-dashboard-calendar.png)

The root agent instructions now require a fresh spacing review whenever a UI change affects Parent or either student theme. The release criteria include the review disposition and its supporting evidence. The checklist uses IBM Carbon for grouping, GOV.UK for responsive spacing and W3C for target size and reflow. [UI spacing review](WORKFLOW.md#ui-spacing-review)

The calendar checks, including keyboard focus on the smallest viewport, passed in the release run. An earlier full browser run passed all eleven scenarios. Concurrent Settings work changed the application during the release run. The two camera scenarios timed out waiting for Home before capture started. At diagnosis, the app still called the replaced storage method `readFamilyLinks`. The shared spacing disposition remains pending for the Settings changes.

## Compact My Sessions controls and icon-only Settings

Reduced the height and typography of the weekly date bar and top-right calendar toggle. Phone controls retain a 44 CSS pixel tap height. The top-right Settings entry is a gear in every profile, with an accessible name and active-page state. Compared both My Sessions themes at desktop and phone widths and verified nine viewport sizes. [Desktop calendar](screenshots/twilight-sessions-calendar.png) · [Phone calendar](screenshots/390-flower-meadow-sessions-calendar.png) · [Settings gear](screenshots/settings-parent.png)

## Editable demo accounts

Settings now supports editing the name, username and demo password for each profile. Account type and family code identify the original demo role. Edits are stored in the browser, with names reflected in the student Home, linked accounts and the parent roster and Goals. Reset Demo restores the fictional account details.

Browser checks covered saving, cancellation, unsaved changes on navigation, duplicate usernames, escaped text, reload, cross-tab updates, student isolation, reset and touch saving. The first spacing assertion measured from the top of a label rather than its bottom. The corrected measurement passed at 320 × 568 with all input and save targets at least 44 CSS pixels high. Physical phones were unavailable. [Parent edit](screenshots/account-edit-parent.png) · [Twilight phone edit](screenshots/390-account-edit-twilight.png) · [Flower Meadow narrow phone edit](screenshots/320-account-edit-meadow.png)

The full automated suite passed with account editing and the concurrent custom-goal changes. The first release gate waited on the shared spacing disposition. Proportional visual review covered the custom editor, parent roster, and both student Home and Study themes. Long custom subjects wrap in the compact Study selector, and the surrounding actions remain reachable.

## Named goals in the parent dropdown

The parent editor labels the dropdown Goal. Choosing Other reveals a required Goal name field. The saved activity is available in that student's Study picker and uses the existing session matching and progress calculation. Existing Other goals can still be opened and edited.

The first compact-layout check found the extra field pushed the footer below the phone viewport. A dedicated editor pane and adjacent Goal and Goal name fields on short phones kept the actions in reach. Reviewed the editor in desktop Chrome and at emulated phone sizes, including keyboard focus, switching back to a preset and a wrapped summary. Verified saving, reload, cancellation, isolation between children and one minute of matching activity credit. Physical phones were unavailable. [Desktop editor](screenshots/1440-parent-custom-goal.png) · [Phone](screenshots/390-parent-custom-goal.png) · [Narrow phone](screenshots/320-parent-custom-goal.png) · [Landscape](screenshots/844-parent-custom-goal.png)

The final release gate passed all five domain tests and thirteen browser scenarios, along with the shared UI spacing review. Physical phones remain unverified.

A release run overlapped the student navigation rename. The goal check passed, while three existing browser scenarios still looked for “My Sessions” after the running app began showing “Sessions.” The subsequent run picked up the updated navigation selectors.

## Sessions label

Renamed the student navigation link and page heading to “Sessions.” Opened the page by keyboard in Twilight and Flower Meadow. Inspected the active link and heading at 1440 × 900 and in phone emulation at 390 × 844 and 320 × 568. The heading stayed on one line and cleared the month button by at least 61 CSS pixels. The fixed-layout check and release gate passed. Physical phones were unavailable. [Twilight desktop](screenshots/twilight-my-sessions.png) · [Flower Meadow phone](screenshots/390-flower-meadow-my-sessions.png)

## Google accounts and timer-only storage · 2026-12-17

Created a dedicated Merit project in KW Org (US East). Applied the family accounts and timer storage migrations. Supabase reports Google enabled. The local app's real PKCE sign-in button reached Google's account-selection/sign-in flow in a fresh Chrome session. The authorized callback is the Merit project's Supabase callback. Google credentials were configured by the owner.

The timer stores only a recoverable local checkpoint and sends a completed session with active intervals to Postgres. A transaction maintains the lifetime wallet and fractional-minute carry. Date windows limit calendar history reads. Family access uses row policies and single-use link codes. Timelapse is disabled in the hosted app, its permissions policy, and the session table. Local prototype camera tests use an explicit loopback fixture.

Verified normal onboarding, finish retries, points, role isolation, family linking, demo provisioning and switching, and sign-out with the official JS client, a simulated provider transport and disposable PostgreSQL. Checked live database grants, indexes, constraints and migration history. No security findings in the Supabase advisor. Corrected the subject-to-Start gap after inspecting the timer screenshots. Recorded desktop and phone-size evidence in review.json. Restarted the existing local development server to serve the pinned client and updated security headers.

The hosted frontend and a completed interactive Google login still require verification. Vercel returned 403 for team scope 2510 and supplied a user consent link.

The first full gate exposed a calendar timing regression in the historical fixture: opening the month briefly showed the previous render while an unnecessary asynchronous reload ran. Restored immediate rendering for the local fixture and kept bounded history reads for the cloud app. The focused fixedLayout case passed after the correction.

Final release-gate rerun: all deterministic domain, browser and authenticated account checks passed. Design and spacing review passed. Physical device coverage is partial. The release gate reports only delivery outstanding because the Vercel connection still returns 403 and a signed-in production round trip has not been verified.
