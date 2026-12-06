# Thrive v22.1 - AI request fix

## What the error meant

`I could not complete that request: Failed to send a request to the Edge Function`

The assistant was calling the Supabase function `thrive-ai`, not your API key. That happens when Thrive thinks there is no key on the device, or when an older copy of the assistant code is still running from the browser cache. The function only answers after it has been deployed, so a correct key could still look broken.

## What changed in this build

1. **Your key is used first.** A saved key (or one just typed into Settings) always runs AI on the device. The `thrive-ai` function is optional and is only tried when no key exists.
2. **Typing a key is enough.** The key is stored as soon as you leave the field, even if you never press Save. Pressing Save still works as before.
3. **No more raw Edge Function text.** If the server route is unavailable, Thrive says exactly what to do instead of showing a transport error.
4. **Stale cache is easier to beat.** The service worker cache is bumped to `thrive-shell-v22-2` and the registration forces an update check.
5. **Visible build marker.** Settings > AI assistant shows `Build 22.1.0`, whether a key is stored, and the exact model in use.

## How to turn AI on

1. Open **Settings > AI assistant**.
2. Provider: **Google Gemini (free)**.
3. Paste your key from <https://aistudio.google.com/apikey>.
4. Leave **Model** empty. The app uses `gemini-3.6-flash`, then `gemini-3.5-flash-lite`, then `gemini-flash-latest` if one is unavailable to your key.
5. Press **Test connection**. It should say "Connected - Google Gemini replied using ...".

The status line just above the form should read "Using your own Google Gemini key on this device."

## If the old copy keeps loading

- Website: reload twice, or use the browser menu > Clear site data for the Thrive address.
- Android: fully close and reopen the app after installing the new APK.
- Check that Settings shows **Build 22.1.0**. If it does not, the new files are not being served.

## Optional: the server AI

Only needed if you want one shared key for every signed-in device. It is no longer required for the assistant to work.

```bash
supabase functions deploy thrive-ai
supabase secrets set THRIVE_AI_API_KEY=your-key
```

Optional secrets: `THRIVE_AI_PROVIDER` (`gemini`, `openai` or `anthropic`), `THRIVE_AI_MODEL`, `THRIVE_AI_FAST_MODEL`, `THRIVE_AI_BASE_URL`.
