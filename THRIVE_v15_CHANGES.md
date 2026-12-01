# Thrive v15 changes

- Login screen: fixed the script error ("Cannot read properties of null (reading 'tasks')") that appeared before and just after signing in.
- Exercise and Health: the page now fits phone screens. Cards, the "Meals & tools" tab and the third stat tile are no longer cut off on the right.
- Journal: a note with no name now shows its first line in the notes list, and the first line becomes its name when you save or leave the note.
- Journal: the "Notes" and "Goals" filter chips and the notebook picker are gone. All notes are in one list.
- Journal: new 💾 save button at the top of a note. It saves and uploads the note and briefly shows "Saved ✓". Ctrl+S does the same on a computer.
- Ask Thrive: on phones the floating button is now a small ✦ circle, it hides while you type, and pages have extra space at the bottom so it no longer covers the last items.
- Android: email confirmation and password-reset links now open the app (the manifest was saved before the `thrive://auth` link was added, so the link was lost). The app also finishes signing in from the link.
- Android: added notification (Android 13+) and physical activity permissions, and the app asks for them when it first opens.
- Android: `package.json` is now 15.0.0 and the README describes the current app.
- Service worker cache bumped to v15 so phones pick up the new version.
