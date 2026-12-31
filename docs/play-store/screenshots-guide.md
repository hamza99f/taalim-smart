# Store screenshots — what is required and how to capture it

**Status: NOT produced by the coding agent.** No browser engine, emulator or device is available in the
build sandbox, so any “screenshot” generated here would be a mock-up, and Play rejects misleading
assets. Capture them from the real app (2–8 phone screenshots are mandatory).

## Required sizes (Play Console, 2026)

| Asset | Requirement |
| --- | --- |
| Phone screenshots | 2–8 images, PNG/JPEG, each side between 320 px and 3840 px, 16:9 or 9:16 preferred (e.g. 1080×1920) |
| 7-inch tablet (optional) | 1024×600 – 3840×3840 |
| 10-inch tablet (optional) | 1080×720 – 3840×3840 |
| App icon | 512×512 PNG — **provided**: `store/play/icon-512.png` |
| Feature graphic | 1024×500 PNG/JPEG — **provided**: `store/play/feature-graphic-1024x500.png` |

## Capture recipe (10 minutes)

1. Install the debug APK from the GitHub Release on a phone (or run
   `npx cap run android --target <device>` after `npx cap sync android`).
2. Set the language you want to show (Arabic for the AR listing, French for the FR listing).
3. Capture, in this order, and hide personal data:
   1. Accueil (`index.html`) — value proposition.
   2. Tableau de bord établissement, onglet « Aperçu » (metrics + public link).
   3. Onglet « Demandes » with 2–3 fictitious test leads.
   4. Onglet « Cours » with 2 courses.
   5. Page publique de l'établissement (courses + request form).
   6. Espace étudiant / profil.
4. `adb exec-out screencap -p > shot-1.png` (or the phone's screenshot button), or on the emulator use
   the camera icon in the toolbar.
5. Upload in Play Console → Store listing → Phone screenshots. Keep the same order for AR and FR.

## Tips

- Use a device with a modern aspect ratio (1080×2400) and hide the status bar clock if it shows personal
  information.
- Do not use stock photos of other products; Play compares screenshots with the real app.
- Adding short captions/arrows is allowed, but keep the UI legible.
