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

The implementation uses the approved scenery, standing cutouts, logo and coin. Study and My Sessions scale down the standing characters until seated and reading poses are available. Study has a points card and defaults to Timer only. The desktop Study screenshots show the optional silent preview with a test feed. Points, session counts, player availability and goal values are generated from the sample data and test interactions.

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
