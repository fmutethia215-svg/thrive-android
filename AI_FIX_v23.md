# Thrive v25 AI & news deployment update

For v25, redeploy the updated root `index.ts` as the Supabase Edge Function named **thrive-ai**, and `thrive-news.ts` as **thrive-news** (news can be deployed with JWT verification disabled as before). Keep your existing secret keys and explicit custom model configuration. The updated client uses fast models for short prompts, bounded timeout and model fallback, and on-device provider streaming where supported. The news component loads RSS directly through the proxy, retains saved headlines during refresh and deduplicates requests. AI summaries are separate from source headlines.

The older v23 deployment notes below are retained for historical setup context. v25 keeps the existing filenames so no directory layout changes are needed.

# Thrive v23.0.0 — what changed

## Journal
- Rebuilt the note list as cards: date, notebook, tags, one-line preview and a pin marker.
- Locked notes show only a 🔒 badge and no preview until unlocked with the PIN.
- New slim editor toolbar: Undo, Redo, Bold, Italic, List, Checklist, Picture, Voice, AI and **Aa**.
- Real snapshot Undo/Redo (buttons and Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z) — no browser `execCommand` undo.
- **Aa** sheet: styles, fonts, sizes, colours, alignment, lists, table, link, divider, picture and draw.
- **✦ AI** panel is theme-aware (light/dark), keyboard-safe, and includes **✦ Picture** for preset brand illustrations, uploads and Gemini image generation.
- Uploaded and generated pictures are resized/compressed and stored in IndexedDB (not as large base64 in saved notes).
- Extras: mood, tags, pinned filter, "on this day", word goal and streak, templates, Trash with restore, notebook covers.
- Short in-app tutorial behind the **?** button.

- Full-screen writing button (⤢ Full / Exit) in the editor header: works on desktop and phone, focuses the note, hides the notes list and app navigation, and exits with Esc, Back or the same button.

## Finance (Money)
- Tabs reduced to **Overview · Entries · Plan**.
- Plain-language hero and summary: "Left to spend this month", "Left after spending", "Left after saving".
- Stacked layout on phones; always-visible **+ Add entry** button.
- Remember last category and account; add/edit form keeps the main fields up front with "More details".
- Shared Undo bar covers deleted entries, budgets, goals and repeating entries.
- Accounts with balances, transfers, filters (type/category/account), month-to-month comparison, tap-for-detail donut chart.
- Budgets show progress rings, days left, daily allowance and optional monthly carry-over.
- Savings are set by moving money to a goal (not counted as spending).
- Hide/show amounts toggle; one-time backup prompt.
- M-Pesa paste-to-log lives on the **Entries** tab and prefills the add form.
- Short in-app tutorial behind the **?** button.

## Fitness & Health
- New "Last 7 days" strip with date chips (Today, Yesterday and the previous five days). Each day is saved separately under `db.health['YYYY-MM-DD']`.
- Tap any day to correct or add steps, sleep, water, weight, resting heart rate, last heart rate and calories.
- Health Connect preview with checkboxes per day. Steps keep the higher value; sleep and heart rate update; manually entered water and weight are never overwritten by an empty import.
- Phone steps (all-day counting while Thrive is open) has an on/off switch.
- Health Connect (for example via Oraimo Health) is the only external source shown.
- Watch pairings, heart-rate-only device prompts, "Watch & auto-tracking" and "Import from watch app" are removed, along with Bluetooth permissions/plugin wiring in the Android kit.

## Illustrations
Five built-in brand SVGs in `illustrations/`:
- `empty-journal.svg` — empty journal
- `empty-finance.svg` — empty Money
- `savings-goal.svg` — savings goals
- `budget-on-track.svg` — budget on track / progress
- `welcome.svg` — welcome and calm covers

Used in empty states, goal covers, notebook covers and the AI picture picker.

## Build notes
- Website build marker: `window.THRIVE_BUILD = '23.0.0'`.
- Service worker cache: `thrive-shell-v23-2`.
- Android kit: run `npm ci`, then `npm run build`; sync Capacitor and build with Android Studio / Gradle as usual.
- Not verifiable from this environment: real-device keyboard/caret behaviour, Health Connect data from an Oraimo watch, widgets, notifications, Play signing and deployment of the `delete-account` Edge Function.
- Gemini image generation requires a Gemini API key with access to an image-capable model.
