# Thrive v17 changes

## Your PIN now locks Journal too
- The same 4-digit PIN you use for Finance now also locks Journal. If you already have a Finance PIN, nothing changes about it: use it for Journal as well.
- If you have no PIN yet, the first time you open Journal (or Finance) Thrive asks you to create one.
- Journal locks again whenever you go to another page, and when Thrive has been in the background for more than a minute. A quick switch to another app (copying text, the microphone or file picker) does not lock it.
- Your open note is saved the moment Thrive goes to the background, before anything locks.
- After 5 wrong PINs in a row, Thrive waits 30 seconds before it accepts another try.
- Settings → Security: "Change PIN", "Reset PIN (account password)" and a new "Stop locking Journal" / "Lock Journal with PIN" button. Turning the Journal lock off asks for your PIN first. The choice syncs to your other devices.
- Fixed: Finance stayed unlocked if you went from Finance to Health or Workouts and back. It now asks for the PIN again.

## Health and Exercise share one set of data
- One weight everywhere: the weight you log in Health (Today tile or Body) is the weight Workouts and the guided workouts use for calories, and the "Your weight" box in guided workouts logs today's weight in Health.
- Saving the older "Daily activity log" in Meals & tools no longer wipes today's steps, heart rate and weight. It now only updates the fields in that form.
- One step counter: the step button in the watch card starts the same counter as Health, so steps are no longer counted twice.
- One activity goal: the guided workouts' weekly minutes goal and the daily "Active min" goal are the same synced number (weekly = daily × 7). It used to live only on one device.
- Calories: steps taken during a saved walk or run are no longer counted a second time on top of the workout.
- Resting heart rate from watch imports and from the Body form is the same value.
- The Today ring's distance now includes workout distance and watch imports ("km today"), and Heart rate falls back to your resting rate when no live reading exists.
- The Workouts tab shows a "Today so far" card with today's steps, active minutes and calories, and a button to open Today.

- Service worker cache bumped to v17.
