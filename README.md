# Thrive v25.0.1 Android build kit

This kit builds the Thrive Android app. It uses the same `index.html` as the Thrive website, wrapped in a Capacitor Android shell that adds native Android Back, all-day step counting, the phone's own speech service for Journal voice typing, local reminders, Health Connect, all-day steps, home-screen widgets, Clock → **Focus** (native app blocker) and saving/sharing files.

v25 adds a fully integrated calendar, faster and deduplicated news requests, shorter AI request paths, native internet connectivity status, precise Focus duration (1 second–23:59:59) and an optional daily movement challenge. Focus appears only in the installed Android app because a website cannot block other apps.

### v25.0.1 daily challenge hotfix

Rebuild and install the Android APK (version name 25.0.1, version code at least 26). The sync command now refreshes the Java bridge, so the daily challenge method is included even when reusing a generated Android project. The Focus card displays any permission, old-bridge, or service startup error rather than silently doing nothing.

### v25 setup notes

- Re-deploy the updated root `index.ts` as the `thrive-ai` Edge Function and `thrive-news.ts` as `thrive-news` for the server-side improvements. The website and Android app share the updated client code.
- Set daily Focus using Clock → Focus → Apps to block → Daily movement challenge. Selected apps prompt once per local calendar day. Start the camera, place the phone so your body is fully visible from the side, and the offline ML Kit pose detector counts completed repetitions. There is a Skip today option for discomfort, accessibility or camera permission. No camera frames are saved or uploaded. Ordinary timed sessions remain independent.
- The build patch automatically installs the bundled ML Kit pose SDK and adds optional CAMERA and ACCESS_NETWORK_STATE permissions. Camera is requested only when the challenge starts.
- Calendar is available from the Today task card and main navigation. It uses existing task storage and schedules existing Android task notifications; on the web, reminders require permission and Thrive open.
- Existing source filenames such as v24.js/v24.css are intentionally retained so replacing the v24 files does not change the directory structure.
- Test on a real Android phone: toggle connectivity, start a timed session with seconds, select an app and turn on the daily challenge, deny/grant camera, confirm all 10 reps, skip, and check notification delivery. Android foreground restrictions and battery settings can affect app blocking. Pose detection is approximate and depends on lighting, framing and device performance.

## Build the APK or Play Store bundle

1. Upload the **extracted contents** of this ZIP to the root of your `thrive-android` GitHub repository. Do not upload the ZIP itself.
2. Keep `.github/workflows/build-android.yml`, `scripts/`, `public/`, `v20.css`, `v20.js`, `v21.css`, `v21.js`, `v23.css`, `v23.js`, `v24.css`, `v24.js` and the `android-widgets` folder in those exact places.
3. Commit to `main`.
4. Open **Actions → Build Thrive Android APK and Play Store bundle** (or press **Run workflow**).
5. Without signing secrets, the workflow builds a debug APK artifact (`Thrive-Android-Debug-APK`). With signing secrets, it builds and uploads `Thrive-Android-Release-APK` and `Thrive-Android-Play-Store-AAB`.

The workflow installs Node 22 and Java 21, installs dependencies, builds the web files with Vite, creates the Android project, patches the manifest, configures release signing, syncs Capacitor and builds the requested outputs.

### Play Store signing secrets

Add these under **Settings → Secrets and variables → Actions**:

| Secret | Meaning |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Your `.keystore` file encoded as base64 |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Key alias inside the keystore |
| `ANDROID_KEY_PASSWORD` | Key password |

Create the base64 value on Linux/macOS with `base64 -w0 thrive.keystore`, or on PowerShell with `[Convert]::ToBase64String([IO.File]::ReadAllBytes('thrive.keystore'))`.

`scripts/configure-release.mjs` adds a signing step that only switches on when the keystore and all three passwords are present. Without them, release builds still finish and come out unsigned, and debug builds are never affected. The keystore and passwords are never committed.

## Build on your own computer (optional)

You need Node 22, Java 21 and the Android SDK. In the kit folder:

1. `npm install`
2. `npm run android:setup` (once): builds the web files, creates the `android` folder and adds the permissions, widgets and signing step.
3. `npm run android:debug`: a test APK in `android/app/build/outputs/apk/debug/`.
4. `npm run android:bundle`: a Play Store bundle in `android/app/build/outputs/bundle/release/`. It is signed only if `THRIVE_KEYSTORE_PASSWORD`, `THRIVE_KEY_ALIAS` and `THRIVE_KEY_PASSWORD` are set and the keystore is at `android/app/thrive-release.keystore` (or `THRIVE_KEYSTORE_PATH`). Without them you get an unsigned bundle, which the Play Store will not accept.

On Windows, run these in Git Bash, or replace `./gradlew` with `gradlew`.

## What the patch script adds

`scripts/patch-android-manifest.mjs` edits the generated Android project:

- Permissions: location (GPS workouts), microphone (voice typing), notifications (Android 13 and later), exact alarms (reminders), physical activity (step counting) and boot restart. There is no Bluetooth permission any more.
- Health Connect read permissions for steps, sleep, heart rate, resting heart rate and history, plus the package query needed on Android 13 and older.
- The `thrive://auth` link, so email confirmation and password-reset links open the app and finish signing in there.
- The `thrive://quick/...` links used by the quick-add widget.
- A start-up request for notification permission. Physical activity is asked only when the person turns on all-day steps in Health.
- The three home screen widgets (Thrive Today, Thrive steps, Thrive quick add) and the `ThriveWidget` / `ThriveSteps` plugins in `MainActivity`.
- Task reminder scheduling and Health Connect come from the bundled Capacitor plugins (`@capacitor/local-notifications` and `@capgo/capacitor-health`), so no extra native class is needed.
- v24 Focus: `PACKAGE_USAGE_STATS` and `SYSTEM_ALERT_WINDOW` permissions (no AccessibilityService is used), `FOREGROUND_SERVICE` and `FOREGROUND_SERVICE_SPECIAL_USE`, `<queries>` for the app picker and the phone/messages/home protections, two special-use foreground services (`ThriveFocusService` for the countdown and `ThriveFocusGuardService` for the app guard), the `ThriveFocusOverlayActivity` block screen, the `ThriveFocusBootReceiver` and the `ThriveFocus` plugin in `MainActivity`. On an Android project created by an earlier kit it only adds the missing Focus lines.

## Focus (Clock → Focus, installed Android app only)

- **Permissions:** usage access lets Thrive notice which app is open; display over other apps shows the block screen. Both are opened from the walkthrough inside Thrive.
- **Never blocked:** phone/dialer, SMS/messages, emergency dialer, Settings, the home screen, system UI and Thrive itself — the guard skips them and the native start method removes them from any selection.
- **Modes:** strict has no breaks. Gentle gives two 5-minute breaks per session; each starts after a 10-second wait. A break lifts the block for 5 minutes, then the guard blocks again if time remains.
- **Persistence:** the session lives in `SharedPreferences` (`thrive_focus`), so closing Thrive or swiping it away does not stop it. The timer and guard are foreground services, and the boot receiver restores a running session after a restart or app update. Finished sessions are logged locally for the history and streak; nothing leaves the phone.
- **Play Console:** because Focus uses the `specialUse` foreground service type, declare "Focus session timer and app guard" in the Play Console foreground service declaration when releasing an AAB. `SYSTEM_ALERT_WINDOW` and `PACKAGE_USAGE_STATS` also need the usual Play Console declaration (core app-blocking feature).

## Supabase cloud accounts

The Thrive project URL and publishable key are built into `index.html`. The publishable key is meant for app code; never put a secret or service-role key in this project.

1. In Supabase, run the updated `supabase_setup.sql` in the SQL Editor. It is safe to run again.
2. Deploy `thrive-news.ts` as an Edge Function named `thrive-news` with JWT verification off (`supabase functions deploy thrive-news --no-verify-jwt`). News then comes straight from Google News through your own project. Until it is deployed, Thrive falls back to a public feed service and says so in Settings.
3. Deploy the assistant. Deploy `index.ts` as `thrive-ai` (`supabase functions deploy thrive-ai`), then add the secret `THRIVE_AI_API_KEY` under Edge Functions → Secrets. Optional secrets: `THRIVE_AI_PROVIDER` (`gemini`, `openai` or `anthropic`), `THRIVE_AI_MODEL`, `THRIVE_AI_FAST_MODEL` and `THRIVE_AI_BASE_URL` for an OpenAI-compatible server. Until it is deployed, the assistant and weekly review still use their local replies; add a personal key in Settings → AI assistant to use a provider directly.
   The assistant does not need this function. A Gemini key pasted in Settings > AI assistant is used on that device straight away, even before the function exists. Typing the key is enough; Save just keeps it explicitly. The key never leaves the device except in the request to Google.
4. Deploy `supabase/functions/delete-account/index.ts` as `delete-account` (`supabase functions deploy delete-account`). This is what removes the auth user after the app has deleted the person's rows and files.
5. Confirm the `user_data` and `thrive_items` tables have owner-only row-level security policies.
6. Confirm the `journal` Storage bucket exists and has the four owner policies.
7. Turn on email confirmation under Authentication.
8. Under Authentication → URL Configuration, allow both your GitHub Pages address and `thrive://auth`.
9. Create an account, confirm its email and sign in. Make a change, then sign in on a second device and check it appears.

`thrive_items` stores one row per task, note, money entry, meal, workout, health day, habit and recurring rule. A deleted row keeps a tombstone so the deletion reaches other devices. The old whole-document `user_data` row is still written as a backup.

## Put a widget on your home screen

1. Install the new APK and open Thrive once, signed in, so it can send today's steps and tasks to the widgets.
2. Go to your home screen, then touch and hold an empty space.
3. Tap **Widgets**, then find **Thrive** in the list.
4. Touch and hold **Thrive Today**, **Thrive steps** or **Thrive quick add**, drag it to where you want it, and let go.
5. To resize a widget, touch and hold it, then drag the handles.

If a widget still shows a dash, open Thrive and go back to the home screen: it updates as you leave the app.

## Health Connect

1. Install Health Connect from the Play Store on Android 13 or older. Android 14 and newer include it in Settings.
2. Open Thrive → Fitness → Health → **Health Connect** and tap **Connect**.
3. Allow steps, sleep and heart rate, then tap **Sync now**.
4. Keep any watch or phone app that writes to Health Connect running, so Thrive has fresh daily totals.

Thrive reads daily totals only. It does not write to Health Connect.

## What is in the app

- **Today, Fitness, Journal, Calendar and More.** More holds Exercise, Progress, Money, Clock, Settings and Report a problem.
- **Today:** habits with gentle streaks, quick add, the weekly review and the day's tasks.
- **Journal:** card notes list (date, notebook, one-line preview), tags, pinned filter, on-this-day notes, word goal and streak, templates, trash with restore, and a per-note PIN lock that hides the preview. The editor opens full screen on a phone with one slim toolbar above the keyboard: Undo, Redo, Bold, Italic, List, Checklist, Picture, Mic, AI and Aa. Undo uses the app own snapshots, so Android keyboards cannot break it. Aa holds fonts, sizes, colours, alignment, headings, tables, picture and draw.
- **Fitness:** Today, Exercise, Health and Meals tabs. Health shows the last 7 days as date chips with a day editor and a Health Connect preview with checkboxes. Steps come from Health Connect, the phone motion sensor while Thrive is open, or the all-day native step counter when enabled (off by default, with an on/off switch).
- **Money:** Overview, Entries and Plan. Left to spend, left after spending and left after saving are spelled out in plain words; budgets show a progress ring, days left and a daily allowance, and carry over month to month; accounts and transfers; a donut or trend chart that opens category detail; hide amounts; KES by default. Every delete - entry, goal, budget or repeating item - lands in one shared Undo bar. Savings goals are transfers, not spending.
- **Tasks:** an optional reminder and daily, weekday, weekly or custom repeats. Calendar displays existing scheduled tasks and their reminders.
- **Search:** one box in the top bar across tasks, notes, money and habits.
- **Backup:** Settings can download JSON and CSV, import a JSON backup, and delete the account and its files.
- **Stays signed in offline:** after one successful sign-in, Thrive opens from the device's saved copy even with no connection. Changes save locally and sync when the connection returns.
- **Finance and locked notes** are protected by one 4-digit PIN. Resetting the PIN or deleting all data asks for the account password first.
- **Reminders:** water, workout and evening review, each with a chosen time. Android schedules them locally, so they can arrive while Thrive is closed. Task reminders are scheduled the same way. Allow notifications in Settings.
- **Home screen widgets:** Thrive Today, Thrive steps and Thrive quick add.
- **Android Back** closes open panels, returns from a note to the notes list, goes back to Today from other pages, and minimises the app from Today.

## Known limits

- The all-day step counter needs the ACTIVITY_RECOGNITION permission and a phone with a step sensor. It is off until enabled in Health.
- Health Connect needs a real phone with the Health Connect app and at least one app writing health data. The Android emulator can fake it, but it cannot prove real watch data arrives.
- There is no watch pairing inside Thrive. For an Oraimo watch: install the watch maker's app, allow it to write to Health Connect, then open Thrive → Fitness → Health → Preview Health Connect. Thrive reads daily totals only.
- Reminders are local notifications. They do not need a server, but the phone must allow notifications and not be in a restrictive battery mode.
- Account deletion needs the `delete-account` Edge Function deployed. The app always deletes the person's rows and files first.
- The Android project could not be compiled where this kit was prepared (there is no Android SDK there), so the first real build is the GitHub workflow run. If it fails, copy the log of the failed step and send it. Then test on a real phone.

See `THRIVE_v21_CHANGES.md` for the full list and phone-only checks.
