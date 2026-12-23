# Updates members can see

Agreed with Leo, 2026-12-23.

**Why:** an update downloaded quietly and was only used the next time the app was closed fully and opened again.
Leo couldn't see the new Members tab on their own phone until then, and an app that's never closed could stay old for days.

## Opening the app afresh

- Behind the splash screen, the app waits for the update check (1.5 s at most). Nothing new, or no signal: straight in.
- An update: a full screen, "Just a few tweaks", with a bar and the time left. Then the app reopens by itself.
- Not finished after 10 seconds: they go in, and it's used next time.
- Opened from a notification or a link: the same, then on to what they tapped. Nothing opens before the update, so
  a one-time link in an email is only used once.
- It never reopens twice in a row. An update that crashes still goes back to the last version that worked.

## Coming back to an app that was still open

- After a minute or more away, it looks for an update (at most every 10 minutes) and downloads it quietly.
- Then a pop-up, "Update ready": **Later** or **Reopen now**, which brings them back to the same screen.
- Not while a message or photo is unsent, or on a form, a sheet or Admin's screens. "Later" isn't asked again for a day.

## Approaches considered

- **Time left:** from how long the last update took on this phone (picked; 6 seconds the first time). Expo's own progress
  counts files, not bytes, and one file is nearly all of the download, so it would sit at 98%.
- **App still open:** a pop-up (picked by Leo), or the full screen (takes over what they were doing).
- **Links and notifications:** update first, then open (picked by Leo), or skip the update that time.

## Limits

- Only versions of the app with this in show it. Live iPhone build 5 and Android build 4 have older code built in, so a
  fresh install's first open is the old way; it needs new store builds.
- `--urgent` updates still apply by themselves on return after 30 seconds.
