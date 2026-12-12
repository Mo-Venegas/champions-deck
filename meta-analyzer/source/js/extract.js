/* ===== CDExtract: the Match Extract button (keep identical in every app) =====
   The owner, 2026-10-25: "can we have that button check if it's installed and start it itself or link to
   the downloader". 2026-10-26 (6.0.0 / 2.2.1) the button was the champions-extract://open link the
   installer registers, but the owner's Waterfox never handed that link to Windows, and asked nothing.
   The owner, 2026-10-26: "I don't want it to start at startup, maybe pressing it without the app open just
   opens a dialogue to open the app then click next?" So (6.0.1 / 2.2.2):
   - the strip's link is the app itself, http://localhost:5178/ (a page may always open it);
   - a click first asks Match Extract whether it runs (/api/alive, no-cors: the answer can't be
     read, only that one came). The first time, the browser asks whether this site may reach apps
     on this device; allowed, the check takes milliseconds;
   - running: the app opens in a new tab of this browser;
   - not running: a card says open it from the Start menu, then Next. The card keeps checking, and
     its checks tell Match Extract (?site=1) not to open a tab of its own, so Next opens the only one.
   The check goes to 127.0.0.1: a refused localhost connection on Windows tries ::1 first and takes
   twice as long. The tab opens at localhost, where Match Extract keeps its settings.
   The owner, 2026-10-30, on dev: with the app's tab open the button "opens a new tab and closes the old one
   instead of just going to the already open tab". A website can't bring another tab forward
   (tested in Waterfox: focus(), named windows), so since 6.0.2 / 2.2.3 it doesn't open a second
   one: the check is an image whose size Match Extract 0.5.1 sets (2 px wide = a tab is open,
   1 px = running with none), and with a tab open the card says so and nothing reloads. An older
   Match Extract has no image; the no-cors /api/alive then still tells running from not.
   The card draws itself with inline styles, so the code works unchanged in any of the apps. */
const CDExtract = (() => {
  /* v7 (Deck 6.3.0, Meta 2.4.0, 2026-12-05): Match Extract runs on the website, in the browser, so the button
     just opens it, at the main site's address wherever this app runs (the games live in that site's browser
     storage, one place). The Windows app is still offered as a download. The owner, 2026-12-03: "if we can't host the
     match extractor at least the message can be 'available in desktop version' instead of the kind of weird
     back and forth the website and app have"; it can be hosted, so there is no back and forth at all. */
  const WEB = CDEnv.site + '/extract/';
  const APP = WEB, LINK = WEB, INSTALLED = 'http://localhost:5178/';
  const DOWNLOAD = 'https://drive.google.com/drive/folders/1UCtHxKl4ExTRtg7diC8ZuFh4NLbibU7P?usp=sharing';   /* The owner's Google Drive folder with the Windows installer zip (2026-10-26) */
  /* The strip's link (href = WEB, target _blank). If a browser blocks the new tab, the plain link still works. */
  function open(ev) {
    const w = window.open(WEB, '_blank');
    if (w) { if (ev && ev.preventDefault) ev.preventDefault(); return false; }
    return true;
  }
  return { open, APP, LINK, WEB, INSTALLED, DOWNLOAD };
})();
