# Thrive v18 — Android build kit

This kit builds the Thrive Android app. It uses the same `index.html` as the Thrive website, wrapped in a Capacitor Android shell that adds native Android Back, Bluetooth watch pairing, the phone's own speech service for Journal voice typing, and saving and sharing files.

## Build the APK

1. Upload the **extracted contents** of this ZIP to the root of your `thrive-android` GitHub repository. Do not upload the ZIP itself.
2. Keep `.github/workflows/build-android.yml`, `scripts/patch-android-manifest.mjs` and the `android-widgets` folder in those exact places.
3. Commit to `main`.
4. Open **Actions → Build Thrive Android APK** (or press **Run workflow**).
5. When the run is green, open its **Summary** and download the `Thrive-Android-APK` artifact. It holds `app-debug.apk`.

The workflow installs Node 22 and Java 21, installs the dependencies, builds the web files, creates the Android project, runs the patch script, syncs Capacitor and builds a debug APK. A debug APK installs on your own phone; it cannot be uploaded to the Play Store.

## What the patch script adds

`scripts/patch-android-manifest.mjs` edits the generated Android project:

- Permissions: location (GPS workouts), Bluetooth (watch pairing), microphone (voice typing), notifications (Android 13 and later) and physical activity (step counting).
- The `thrive://auth` link, so email confirmation and password-reset links open the app and finish signing in there.
- A start-up request for notification and physical activity permission, so Android asks once when the app first opens.
- The three home screen widgets: it copies `android-widgets/` into the Android project, registers the widgets in the manifest and the `ThriveWidget` plugin in `MainActivity`.

## Supabase cloud accounts

The Thrive project URL and publishable key are built into `index.html`. The publishable key is meant for app code; never put a secret or service-role key in this project.

1. In Supabase, run `supabase_setup.sql` in the SQL Editor.
2. Confirm the `user_data` table has owner-only row-level security policies.
3. Turn on email confirmation under Authentication.
4. Under Authentication → URL Configuration, allow both `https://fmutethia215-svg.github.io/thrive/` and `thrive://auth`.
5. Create an account, confirm its email and sign in. Make a change, then sign in on a second device and check it appears.

## Put a widget on your home screen

1. Install the new APK and open Thrive once, signed in, so it can send today's steps, tasks and verse to the widgets.
2. Go to your home screen, then touch and hold an empty space.
3. Tap **Widgets**, then find **Thrive** in the list.
4. Touch and hold **Thrive Today**, **Thrive steps** or **Verse of the day**, drag it to where you want it, and let go.
5. To resize Thrive Today, touch and hold it, then drag the handles. Smaller sizes leave out the verse, then the task lines.

If a widget still shows a dash, open Thrive and go back to the home screen: it updates as you leave the app.

## What is in the app

- **Today, Tasks, Journal, Exercise and Health, Money, Progress, Clock, Growth Lab and Settings.**
- **Journal:** one notes list (no notebook categories), a Word-style toolbar, line spacing (↕), attachments (📎), voice typing (🎤), drawing, AI writing tools, and a 🔓 lock button that locks that one note with your PIN (notes save as you type). A note with no name is listed by its first line.
- **Exercise and Health:** Today rings, Workouts with a GPS tracker, Body, and Meals & tools, all reading the same steps, weight, goals and workouts. Steps come from the phone's motion sensor while Thrive is open.
- **Finance and locked notes** are protected by one 4-digit PIN. Journal itself opens without a PIN; you lock the notes you choose. Resetting the PIN or deleting all data asks for the account password first.
- **Home screen widgets:** Thrive Today, Thrive steps and Verse of the day.
- **Android Back** closes open panels, returns from a note to the notes list, goes back to Today from other pages, and minimises the app from Today.

## Known limits

- Steps only count while Thrive is open; there is no all-day native step counter yet, so the steps widget shows the steps Thrive counted today.
- The Bluetooth bridge reads standard heart-rate and battery data. Steps or sleep stored by a watch maker's own app need that app's export file (Health → Import from watch app).
- This kit has not been built here; run the GitHub workflow and test on a real phone.

See `THRIVE_v18_CHANGES.md` for what changed in this version.
