# Thrive v18 changes

## Lock single journal notes
- Journal no longer locks as a whole. It opens straight to your notes.
- Each note has a lock button (🔓) where the save button used to be. Notes still save as you type, and Ctrl+S still saves.
- Tap 🔓 to lock the note with your 4-digit PIN (the same PIN as Finance). If you have no PIN yet, Thrive asks you to create one first.
- A locked note shows 🔒 and its name in the list, with no preview of its text. Search only matches its name, and "Ask your notes" leaves it out unless it is the note you have open.
- Opening a locked note asks for the PIN. It locks again when you leave the note or Journal, or after Thrive has been in the background for a minute.
- To remove the lock, open the note and tap 🔒.
- After 5 wrong PINs in a row, Thrive waits 30 seconds.
- The lock hides the note on screen. Its text is still saved to your account like every other note.
- Settings → Security: the "Stop locking Journal" button is gone.

## Fresher news
- "Top stories" now reads Google News' own top stories for Kenya, and World, Kenya, Business, Technology, Sports, Health and Science read Google News' sections for those topics. Other topics and a region are searched within the last 24 hours.
- Stories are ranked by how prominent they are on Google News and how new they are. Stories older than 24 hours are left out (48 hours if there are too few).
- Each headline links to the article and shows its source and how long ago it was published.
- Today refreshes the news when it is more than 30 minutes old (it was 6 hours).
- Fixed: story times were read 3 hours off, so some new stories were treated as old.

## Android home screen widgets
- **Thrive Today** (4×3): today's steps against your goal, tasks done today, your next open tasks and the verse of the day. Tap steps to open Health, tasks to open Today, the verse to open the Bible.
- **Thrive steps** (2×2): a ring that fills as you reach your step goal.
- **Verse of the day** (4×2): the day's verse on a paper card.
- The widgets follow the phone's dark mode. Thrive Today drops the verse, then the task lines, when you make it smaller.
- The widgets update whenever Thrive saves and when you leave the app, and every 30 minutes the phone refreshes them. They show the verse for the next week even if you don't open Thrive, but steps and tasks only change when Thrive has been opened that day.

- Service worker cache bumped to v18.
