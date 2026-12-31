# Release review: v0.46.0

This release makes adding a meal match the rest of the app and shows clearly when a photo is taken.

- **Take photo**, **Gallery**, **Enter manually** and **Estimate meal** share one row in the fixed bottom bar. The first three are icon buttons.
- The camera flashes for every photo. With reduced motion the flash is softer.
- The camera shows all four photo places at the top. A photo can be removed there right away.
- Adding, checking and editing a meal show their title and close button in the tracker title bar, in place of **Nutrition** and its settings button.
- The remove button no longer covers the middle of a small photo.

## Stored data

The database schemas, backups and Android permissions are unchanged.

## Local validation

- `npm run check`: no errors or warnings.
- `npm run lint` and `npm run format:check`: passed.
- `npm run test`: 72 files, 345 tests passed.
- `npm run test:browser`: 81 Chromium tests passed.
- `git diff --check`: passed.

The production and Android builds were not run locally. A manual workflow run builds and tests them before the release tag is pushed. The tag workflow repeats validation and owns signing and GitHub release publication.

## Remaining acceptance work

No physical Android device or emulator was used. Run [the Android smoke-test checklist](android-smoke-test.md) on the signed release, with extra attention to the camera flash, removing photos in the camera, and the bottom bar while the keyboard is open.
