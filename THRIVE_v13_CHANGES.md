# Thrive v13 changes

- Journal voice typing is back. Tap the microphone in the Journal toolbar to start and tap it (or Stop) to finish. In a browser it uses the browser's speech recognition; in the Android app it uses the phone's own speech service (new plugin: @capacitor-community/speech-recognition). If neither is available, Thrive asks you to use the microphone key on your keyboard.
- Journal line spacing: a "Spacing" menu in the toolbar (1.0, 1.15, 1.5, 2.0, 2.5, 3.0). With text selected it changes those lines; otherwise it changes the whole note. Spacing is kept when the note saves and syncs.
- Journal attachments: the paperclip button adds pictures (resized to keep notes light) and files (PDF, Word, Excel, PowerPoint, text, CSV, audio, zip, up to 2 MB each). Tap an attachment to open or share it.
- The Journal checklist button now inserts a tick box instead of failing.
- Exercise and Health screens now follow the app theme: your accent colour, light and dark mode.
- Service worker cache bumped to v13 so phones pick up the new version.
