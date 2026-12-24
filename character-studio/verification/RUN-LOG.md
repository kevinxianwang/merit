# Character studio verification

The input was Merit-Boy-v3.zip. All 28 reference PNGs were inspected, including both individual pose sequences and their overview sheets. Blender 4.3.2 opened Reference-Studio.blend and reported its Front, Profile and Beauty cameras and two packed orthographic image guides. The model follows the construction sheet's 1.40 m scale.

| Outcome | Disposition | Observation |
| --- | --- | --- |
| Silhouette, face and hair | Passed after repair | Clay and color turnarounds revealed a compact crest, facial pigment extending into the temples, and excess fringe depth in profile. The final build has separate crown and perimeter locks, raised eye and brow surfaces, a calibrated temple setback, and clean skin beneath the curls. Compare the two rows in turnaround-comparison.jpg. |
| Clothing and shoes | Passed after repair | Three-quarter inspection exposed orange skin pixels in a denim side projection. The rear view exposed the upper jeans through the tee. Cloth-specific projections, a narrowed upper waistband, an integrated curved neckline and revised sleeve mapping resolved these defects. Sneaker laces have separate round geometry. |
| Rig and gestures | Passed after repair | A close-up exposed a stretched web across the V and a pinched scratch wrist. Dedicated topology and weights isolate each digit. Forearm roll bones distribute pronation. Distance measurements and rendered frames guided the contact adjustment. Pose images and measurements are in C and rig-measurements.json. |
| Fixed expression and planted feet | Passed on first check | Eye and brow pieces have fixed head weights. The pose audit sampled both shoe meshes at every frame of all three actions and found zero movement. Each action returns to its starting joint transforms within floating-point precision. |
| Editable scene and portable model | Verified | The saved Blender file reopened with packed textures and modular collections. The export has one skin, three named clips, embedded images and no external texture references. asset-results.json records the exact GLB hash, mesh count, durations and animated joints. |
| Local viewer and input | Verified | Chrome loaded the actual GLB over loopback. Tests exercised automatic idle, full rotation, tap and keyboard peace, repeat-click suppression, rotation during a gesture, a real-time random scratch and return to idle. browser-results.json records the observed event times. |
| Responsive spacing | Passed on first check | The character and instructions fit the 1440 × 900 desktop, 390 × 844 phone, 320 × 568 narrow phone and 844 × 390 landscape views. The canvas focus indicator stays visible. Measurements and screenshots are in E and browser-results.json. Phone and touch coverage used browser emulation. |
| Encoded previews | Verified | Chrome decoded the three H.264 files and sought to the listed frames. See movie-results.json and the encoded contact sheets in D. |

The first repeat-click test took a screenshot before issuing its second click. On the software renderer that allowed the original gesture to finish, so the second click legitimately started a new performance. The corrected test issues both clicks while the gesture is active and checks the event count.

The front and rear materials preserve the supplied drawn features and pocket detail. The model's curls form a denser mass at the nape, and the draped fabric has softer folds than the illustration. The comparison plate uses equal-height silhouettes. The final native scene and web asset have separate geometry densities.

The standalone studio used its own build and acceptance checks. No application release or deployment was part of this work.
