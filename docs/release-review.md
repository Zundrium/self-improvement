# Release review: v0.44.0

This release makes storage reads and app refreshes lighter, counts steps from one source per day, and rebuilds how meals are added and viewed.

- Steps are totalled per Health Connect source and never added together. The source with the most steps counts, unless a fixed source is chosen in the steps settings. The next sync corrects the last seven days.
- A meal holds up to four photos, optional details, or both. Nothing is analyzed until the user asks for an estimate, which uses `google/gemini-4-hydrogen` through OpenRouter.
- A logged meal opens as a read-only page with whole photos and a full-screen viewer. Editing is a separate page.
- The backup limit is 100 MiB instead of 25 MiB.

## Stored data

The SQLite and Dexie schemas go from version 3 to 5. Existing entries and photo files stay in place. An older app version cannot open the upgraded database. Older backups restore in this version; an older app that restores a new backup loses its meal photos.

## Local validation

- `npm run check`: no errors or warnings.
- `npm run lint` and `npm run format:check`: passed.
- `npm run test`: 72 files, 341 tests passed, including migrations from versions 2, 3 and 4 and the one-year storage benchmark.
- `npm run test:browser`: 78 Chromium tests passed in four consecutive runs.
- `npm run build`: passed.
- `git diff --check`: passed.

The Java changes were not compiled locally, because no JDK or Android SDK is installed. A manual workflow run compiles and tests them before the release tag is pushed. The tag workflow repeats validation and owns signing and GitHub release publication.

## Remaining acceptance work

No physical Android device or emulator was used, and the AI model was only tested with mocked answers. Make a backup before updating, then run [the Android smoke-test checklist](android-smoke-test.md) on the signed release. Give extra attention to step totals per source, label sharpness, estimate quality and speed, Android Back in the camera and photo viewer, and the memory use of large backups.
