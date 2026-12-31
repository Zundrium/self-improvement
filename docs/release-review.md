# Release review: v0.45.0

This release syncs up to one year of steps and keeps the counts in the app drawer current.

- **Sync now** asks Health Connect for access to past data and reads 365 days of steps. Without that access it reads 29 days. Automatic syncs still read seven days.
- An old day without Health Connect records keeps its stored count.
- The app drawer reloads its counts each time it opens, so they match the tracker pages after a sync.
- Older step days can unlock step achievements. Days before the app was first used earn no points.

## Stored data

The database schemas are unchanged. The app requests one new read-only permission, `READ_HEALTH_DATA_HISTORY`.

## Local validation

- `npm run check`: no errors or warnings.
- `npm run lint` and `npm run format:check`: passed.
- `npm run test`: 72 files, 345 tests passed.
- `npm run test:browser`: 79 Chromium tests passed.
- `git diff --check`: passed.

The production and Android builds were not run locally. A manual workflow run builds and tests them before the release tag is pushed. The tag workflow repeats validation and owns signing and GitHub release publication.

## Remaining acceptance work

No physical Android device or emulator was used. Run [the Android smoke-test checklist](android-smoke-test.md) on the signed release, with extra attention to the past-data permission, the duration of the first one-year sync, and the drawer counts afterwards.
