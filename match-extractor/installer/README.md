# Building the installer

`node installer\build.js` builds `installer\out\Champions-Match-Extract-Setup-<version>.exe`, with the version from `package.json`. Add `--install` to install it quietly on this PC afterwards: an update keeps the shortcut choices, settings and games.

- **Needs** Inno Setup 6 (`winget install JRSoftware.InnoSetup --scope user`) and Node.js with `npm install` done. The installer carries a copy of this PC's `node.exe`, so whoever installs it needs neither.
- **What goes in** (`build.js`): `app\`, `tools\`, `server.js`, `package.json`, `README.md`, the `.vbs`, and `node_modules` without the OCR engine variants and language data the browser never loads. Never `config.json`, `test\` or the `.cmd` files.
- **What it does** (`setup.iss`), to the contract on the Match Extract book page *The Extract button and what the installer must do*:
  - installs to `%LOCALAPPDATA%\Programs\Champions Match Extract` for the current user only;
  - writes `install.json` there on a first install, naming `Documents\Champions Match Extract` as the home of `config.json` and the data (`tools\config.js` reads it);
  - registers `champions-extract://` under `HKCU\Software\Classes`, which starts the `.vbs` (since 0.4.1 the Extract button no longer uses it: the owner's Waterfox never handed it to Windows; the button checks the running app and otherwise says to open it from the Start menu);
  - adds Start menu and desktop shortcuts and an uninstall entry (they run the `.vbs`, which starts the app with `--tray`: an icon by the clock, and it keeps running after its tab closes);
  - stops its own running copy before an update or uninstall (never a folder copy run with the system's Node.js);
  - on uninstall sends its files to the Recycle Bin and removes the link and shortcuts.
- **The icon:** `icon.svg` (the app-strip logo in Champions Deck and Champions Meta). `node installer\make-icon.js` renders `icon.ico` with Edge.
- **Version:** raise `version` in `package.json` for each release (feature = minor, fix = patch), and in `extract.json` when the release is out: `deploy.mjs` (Champions Deck) ships that file to prod as `/extract.json`, which Settings reads to say an update is out.
- **The download:** zip the setup with a short "How to install.txt" as `Champions-Match-Extract-Setup.zip` (no version in the name) and replace the one in the owner's Google Drive folder (the link in `extract.json`).
