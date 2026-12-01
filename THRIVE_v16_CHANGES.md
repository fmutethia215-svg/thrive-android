# Thrive v16 changes

## Finances redesign (the 4-digit PIN is unchanged)
- Same PIN screen, same saved PIN, same Change PIN and Reset PIN in Settings. Any PIN you already set keeps working.
- The PIN is now asked again every time you come back to Finances from another page. Before, it was only asked the first time after opening the app.
- New layout, in the same style as Exercise: a gradient summary card at the top with this month's net cash flow (big number), income, expenses, debt paid and saved, plus "+ Add entry" and "Export CSV".
- Month switcher (‹ month ›) sits next to the page title.
- Five tabs instead of one long page: Overview (6-month chart, spending by category, how it adds up), Add (the entry form), Entries (search, entries grouped by day, repeating entries), Budgets, Goals.
- Entries show an icon for the type, the amount on the right, and Edit, Copy, Repeat and Delete buttons under each one, all large enough to tap.
- Fits 360, 390 and 412 px phone widths. All colours follow your accent colour and dark mode.
- Nothing about how entries, budgets, goals and repeating entries are saved has changed.

## Staying signed in
- When you open Thrive and you are already signed in, it opens straight into your app using the copy saved on this device, then quietly loads the cloud copy. The login screen no longer flashes for a few seconds first.
- With no internet, Thrive keeps you signed in and saves changes on the device ("Offline · changes saved on this device").
- You only see the login screen after you log out, or if your sign-in was really ended (for example, the password was changed on another device).

## Cloud data
- Edits made on two devices now merge item by item (tasks, notes, entries and so on) instead of stopping sync with a "Sync conflict" message. A deletion on one device is kept when the other device did not change that item.
- The app no longer reloads your own saves as if they came from another device.
- Changes from your other devices are picked up when you switch back to Thrive and every 30 seconds, but never while you are typing.
- Before merging, the device keeps a copy of its own version (thrive_v16_premerge_<email> in local storage).
- Service worker cache bumped to v16.

Not changed in this version: the full per-item cloud sync rework (one row per note, task and entry, attachments in Supabase Storage) is still on the to-do list.
