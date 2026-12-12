# Champions Match Extract

Turns Pokémon Champions screen recordings, Switch screenshots and downloaded Showdown replays into, for each game:

1. **A full game log** (`.md`): both teams (lead, back or not brought, items, abilities, moves), HP at the start of every turn (your exact HP, their %), every battle message and popup in order, your move targets, and the result.
2. **A Champions Deck battle record** (`.json`): both sixes, brought, leads, moves, items, abilities, result, opponent and the saved team. Import it on **Battles → Import**; importing twice never duplicates.
3. **A Showdown replay** (`.html`): watch it on the game page's **Replay** tab, or open the file, in Showdown's own player (needs the internet for the player and sprites).

It runs on this laptop only: a small Node server and in-browser OCR, with no uploads and no AI.

## Running it

- **Installed (since 2026-10-26):** `Champions-Match-Extract-Setup-<version>.exe` installs it for one Windows user, with no administrator prompt and its own Node.js. Open it from the Start menu or the desktop shortcut; it opens its own tab after 3 s. The **Extract** button in Champions Deck and Champions Meta opens it when it runs (it asks `/api/alive`; the browser asks once whether the site may reach apps on this device). When it doesn't run, the button's card says to open it from the Start menu, then Next; the card's checks (`/api/alive?site=1`) tell the app to skip its own tab, so Next opens the only one (0.4.1, after Waterfox never handed the `champions-extract://` link, which the installer still registers, to Windows). Update by running a newer setup over it (Settings says when one is out); uninstall from Settings → Apps (its files go to the Recycle Bin). The download is linked on Champions Deck → Data.
  - **App:** `%LOCALAPPDATA%\Programs\Champions Match Extract`.
  - **Settings and games:** `Documents\Champions Match Extract` (`config.json`, `data\`, `exports\`), or wherever that `config.json` points. Updates and uninstalling never touch them.
  - **Building it:** `installer\README.md`.
- **From this folder** (needs Node.js): the first time, double-click `setup.cmd`. It installs the OCR engine, builds the Pokémon data from your team builder, and downloads Champions' menu icons. Then double-click `Champions Match Extract.vbs`.
- **Either way** the app opens in your browser with no other window. Since 0.5.0 (`--tray`) it keeps running after you close its tab, with an icon by the clock or in the taskbar overflow (`tools/tray.ps1`: click to open, right-click → Quit); Settings → **Close the app** stops it too. `--auto-exit` (stop 3 minutes after the last tab) is still there for other launchers. `start.cmd` runs a folder copy with its black window, which shows what the server is doing.
- **One tab:** a new Match Extract tab takes over from an open one, which hands over its page and closes itself (`BroadcastChannel('cme-tabs')` in `app/js/app/main.js`). A tab busy with a read or unsaved changes stays, and the new one says so. Tabs ping `/api/alive?tab=<id>` and say `/api/bye` on closing, so the server knows whether one is open; the Extract button in Champions Deck and Meta reads that from `/api/state.png` (2 px wide = a tab is open, 1 px = running with none; a website can read an image's size but not a no-cors answer) and, with a tab open, says so instead of opening another (0.5.1, Deck 6.0.2, Meta 2.2.3). A website can't bring an existing tab forward.
- **Read a recording:** press **Read** next to it under *Your recordings*. Or tick several (or **Select unread**) and press **Read selected**, which reads them one by one. You can also drop videos, screenshots or Showdown replays on the page.
- *Your recordings* lists the recordings folder plus any folders you add with **Add folder…** (or paste a path). **✕** stops listing a folder without touching it.

**The pages** look like Champions Deck's. In any window from 1000×520 up, each one fits the window and long lists scroll inside their panel; below 1400 wide a game shows one team at a time, with a switch. Narrower windows and phones stack the panels, each at most a screen tall.
- **New game:** three columns.
  - **Add:** drop files, options, Extract.
  - **Reading:** the video as it's read, with the areas being read outlined; the battle lines; then the games it gave.
  - **Your recordings:** grouped by day, each with the results of the games it gave as W/L chips. Click a chip to open that game.
- **A game:** your team on the left, theirs on the right. In the middle, tabs:
  - **Log**;
  - **Fix lines**, with the attached recording to jump to any line's time;
  - **Replay**, Showdown's player in the page;
  - **Team screens**;
  - **Details**: result, opponent, team, mode, tags, note, and what to check.

  The header has **‹ ›** to step through games in the order they were played, and the exports.
- **All games:** your record, filters, then cards grouped by day with each day's record. Brought Pokémon are bright, leads glow, and the rest are dimmed.

## Exports

Kept up to date automatically in the export folder, rewritten whenever a game is saved, corrected, imported or deleted:

```
Battle-Exports\                       (exportDir in config.json; exports\ in the app folder by default)
  All-Games_champions-deck.json       every game, for Champions Deck → Battles → Import
  All-Games_full-game.md              every game's full log, oldest first
  Individual-Games\                   both files for each game: <date>_<RESULT>-vs-<Opponent>_champions-deck.json and _game.md
  Showdown-Replays\                   <date>_<RESULT>-vs-<Opponent>_replay.html
```

- **Unknown result:** a game whose result wasn't read stays out of the Champions Deck files until you set it, because Champions Deck would count it as a win.
- **What the app removes:** only files it wrote itself (listed in `exports-index.json`). They go to the data folder's `trash\exports\`, never deleted.
- **Deleted games:** a game deleted here is listed as `retired` in the All-Games file. Champions Deck 5.0.4+ only counts these; it never deletes a match.
- **Team links:** a game is linked to the saved Champions Deck team with the same six, by the team's permanent id, so it follows renames. You can change the team on the game page.
- **The replay:**
  - HP between turns is worked out: damage follows the hit that caused it, and residuals take their real size (Salt Cure is 1/16 in Champions, measured).
  - Nameplate readings that can't be right are skipped.
  - Showdown has no sprites for some Champions-only Megas.

## Long recordings, pieces and re-reads

- **A whole session in one recording:** read it as it is. Each game is found by its team-select screen and named from where it starts (`…_124535-g1`, `-g2`…). Tested on a 47-minute session of seven games; Edge read it in 15 minutes.
- **Part of a game is enough.** A recording that starts late or stops early gives what it shows: the battle text (both sides' Pokémon, moves, faints, and the result if the end is in it), Battle Info, HP. Without team select:
  - their six are only the ones that came out;
  - your six come from the one saved Champions Deck team that holds at least three of the Pokémon you used, with every other name you used fitting it too. Otherwise your six stay unknown rather than guessed.
- **Pieces cut with LosslessCut:** keep its default names (`…12-45-35_1-00.09.46.009-00.21.35.818-seg2.MP4`). Each piece is dated from its offset in the original.
- **The same game read again** (starting within 30 s of a saved one, from any file) replaces it and keeps its name and Champions Deck id; the old version goes to `trash/`.
  - From a different file, only a read at least as good replaces: one with a result where the saved one had none, then more turns.
  - A "game" starting inside a saved game's time is a piece of it and isn't saved.
  - Re-reading the same file always replaces, so app fixes reach it.
- **A different game never replaces one:** if two files would give the same name, the second gets `-2`.

## Showdown replays

Drop downloaded replays (the `.html` Showdown's *Download* saves, one or many) on the page or into **Import**, or paste the log. Each becomes a game like a recorded one, but exact:
- both teams' moves, items and abilities, from the open team sheets
- HP at every turn, and each move's target
- the original replay

Other details:
- **Your side:** a Showdown name you've imported before, else the side whose six match a saved team, else player 1.
- **The game's name:** `showdown-` plus the battle's start time. Champions Deck 5.1.0+ uses the same id when it imports a replay directly, so a game is one match either way.
- **Tag:** `showdown`.

## Import and Export

**Import** and **Export** in the top bar open one window on their own side (Champions Deck 5.1.1+ has the same pair everywhere).
- **Export:** *This game* or *All games*, *For Champions Deck* or *Full game log*. Then **Copy text**, **Show file** (the file in the export folder) or **Download**.
- **Import:** drop, pick or paste any number of these, and games already here are skipped:
  - this app's files
  - Champions Deck battle exports and its full backup
  - Showdown replays

  A game log, or a Champions Deck record carrying its log, comes back as a full game.

## What it reads

| From | It gets |
|---|---|
| Team select | your six with items, their six (icons checked against each card's type badges), their name, Ranked/Casual |
| The field | singles or doubles: two nameplates on a side means doubles |
| Battle Info / Show Summary | each of your Pokémon's exact moves, PP, ability and item; which of theirs were brought, with HP % |
| Standing By | your picks in order (the first one or two lead) |
| Battle text and popups | switches, moves, effectiveness, crits, stats, status, weather, terrain, side conditions, Mega Evolution, faints, the result |
| Move buttons and target picker | your movesets, and who each move was aimed at |
| Nameplates | who is out and their HP each turn |
| Your saved teams (Settings → Your teams): the newest Champions Deck save on Google Drive, or a backup file | which saved team it was, and your builds (they only fill empty move slots; nothing is written back) |

Tip: open **Battle Info** once per game. It gives exact movesets, and helps tie nicknames to species.

- **Nicknames:** a name is tied to its species by, strongest first:
  1. the Mega line or Mega Stone;
  2. the Battle Info slot that first shows an HP % after the name is sent out (this catches "MetalGreymon", and a Maushold named "Sinistcha");
  3. a move its species can't learn;
  4. elimination (only for names seen more than once).

  An unsettled name is flagged under *Not certain* and never displaces a known Pokémon from the brought list.
- **The opponent's name:** voted on across the team screen and every battle line naming them, because arena lights put junk in front of it. Names in Japanese or Korean script can't be read; blank or odd-looking ones are flagged, but a junk read that looks like a name ("ELS") isn't.
- **Icons:** matched against Champions' own menu icons plus ones you've confirmed. Your own icons are learned automatically. A card of yours whose name can't be read is named by its icon when one species clearly wins.
- **Soft or tinted lettering** (streams, re-encodes): text is first cut out as white-on-dark, which compression breaks (thin letters blur and take on the purple or scenery behind them). Whenever a read isn't understood, the same frame is also read as a greyscale picture (`vision.textGray`) and the better read is kept. This covers battle text, popups, team cards and nameplates. Measured on 152 reads of a 1080p stream: 13 usable lines the old way, 56 now; on an iPhone recording, 72 → 78.
- **Whose Pokémon:** "The opposing" is recognised even when it and the name are both misread ("The cppaung Toaapes fainted!" is their Toxapex). A name still unreadable is matched against that side's six, or, with no team screen, against the Pokémon that side was clearly named using elsewhere in the game ("mstcha fainted!" after "Sinistcha used…"); a title glued on ("Sinistcha the Sleepy" read as one word) doesn't stop it.
- **One message read twice** (the same Pokémon using the same move again within 4 s, with no other move between) counts once; it used to split a turn in two.

## Any screen

Recordings and screenshots from any device Champions runs on are read the same way: iPhone, other phones and tablets, a Switch (720p handheld or 1080p docked), a capture card, or a re-encoded copy. Before reading, about 16 frames spread over the recording show:
- **Black borders** (a copy saved as 16:9, a capture card, a stream): cut off. A logo the streaming app lays over a border ("PRISM Live") is ignored: only parts of the frame that change between frames count as picture.
- **Where the HUD sits.** Champions sizes it to the screen's height and puts it at the edges, but an iPhone keeps it clear of the notch and a Switch doesn't. The two HP bars (yours bottom left, theirs top right) are found, and the frame is mapped so they land where they are on an iPhone. Everything the reader knows was measured there. In doubles each side's two plates sit a fixed 0.368 of the height apart, so frames showing only the inner plate (the outer Pokémon fainted) still place the outer one.

Your iPhone recordings pass through untouched. Each game records what was done (`source.picture`). For a picture under 1000 tall, the team screens and move buttons are read from a copy drawn 1080 tall (items and moves read better); battle text is read at the picture's own size (it reads worse enlarged).

Tested on two of the owner's games (doubles, singles) shown as other screens would show them, against reading the original:

| Shown as | Same game, teams, picks, result | Battle lines |
|---|---|---|
| 720p, the smallest Champions draws | yes | 25 of 25; 67 of 71 |
| 720p with no notch (other phones, Switch) | yes | 24 of 25; 67 of 71 |
| Boxed into 1920×1080 | yes | 25 of 25 |
| Boxed into 4:3 (a tablet) | yes | 22 of 25 |
| the owner's real 1080p copy (boxed, re-encoded) | yes, except the result: the copy stops before the game ends | 62 of 64 |

- **What goes missing first** is an ability or item popup ("Mold Breaker", "Leftovers").
- **The real 1080p copy, before this change:** split into two games, with the wrong team.
- **A picture smaller than any device makes** (587 tall) starts losing the held Mega Stone too.
- **An official Switch screenshot** lines up after mapping: HP bars, move buttons, and the lit Battle Info button (lower on a Switch).
- **Streams saved to a server** (PRISM Live, OBS and the like write "fragmented" MP4s in one-second chunks): read like any recording. Re-read on 2026-10-19 with the greyscale fallback:

  | Stream | Before | After |
  |---|---|---|
  | 1080p, 6½ min | none of your six, 25 lines, no HP | all six, 57 lines, HP each turn |
  | 1080p, 12 min | two of your six wrong | all six, 124 lines, HP readings 138 → 342 |
  | 720p, starts mid-game | their Toxapex filed as yours | both sides right, format found |

  720p at about 2.5 Mbps still garbles many lines; 1080p reads well.
- **Not tried yet:** a real Switch or Android recording.

## Speed and browsers

- **Only lettering goes to OCR.** A cheap shape check skips arena lights and HUD, and move buttons are read only while you pick a move. Measured: 37% fewer OCR calls, no useful read lost.
- **Edge/Chrome** decode iPhone (HEVC) video directly, so they're fast and work with the window hidden. An 8½-minute recording reads in about 4½ minutes.
- **Firefox/Waterfox** read by playing the video at up to 4×. Keep the window visible; hidden, it falls back to frame by frame. The New game page offers **Open in Edge**.
- **They play HEVC only with hardware acceleration on** (Settings → General → Performance). With it off, every iPhone recording fails. The New game page tests this on your newest recording and says so, and a batch stops after three such failures with the reason.
- Each run logs which decoder it used in the data folder's `logs/`.

## Files and settings

The app writes only to the data folder (`dataDir`), the export folder (`exportDir`), and your browser's downloads when you press **Download**.

| In the data folder | What |
|---|---|
| `matches/<id>.json`, `matches/<id>/` | one game, with every raw OCR read (so fixes re-derive it), plus its frames and icon crops |
| `icons/`, `profiles.json` | learned icons; screen regions per screen shape |
| `trash/` | deleted or replaced games and exports (nothing is destroyed) |
| `exports-index.json`, `retired.json` | export files this app wrote; ids of games deleted here |
| `recordings/`, `logs/` | the default recordings folder; decoder logs |
| `deck-from-drive.json`, `deck-live/` | the newest Champions Deck save from Google Drive (your teams); a newer live Champions Deck the Pokémon data was rebuilt from |

Settings changes the folders and where your teams come from, and writes `config.json` (in `Documents\Champions Match Extract` for an installed copy, next to `package.json` for a folder copy; relative paths are relative to that folder). For example:

```json
{
  "exportDir": "C:\\Users\\you\\OneDrive\\Pokemon\\Battle-Exports",
  "recordingsDir": "D:\\Recordings\\champions",
  "builderHtml": "C:\\Users\\you\\pokemon\\champions-deck",
  "deckBackup": "C:\\Users\\you\\OneDrive\\Pokemon\\champions-deck.json",
  "teamsFrom": "drive"
}
```

- **No `dataDir`:** the default, `data\` beside `config.json`.
- **`teamsFrom`:** `drive` (Settings → Your teams → Google Drive: signs in with Champions Deck's Google registration, reads its newest save in `Champions_Deck/deck/`, never writes) or `file` (`deckBackup`, only read).
- **`builderHtml`:** a Champions Deck file or a folder of them (`latest` = `../champions-deck` or Downloads). The live Deck site is checked too, after start-up; whichever is newest rebuilds the Pokémon data.
- A copy whose folders don't exist on another computer falls back to its own `data\` and `exports\`.

## When something is wrong

On the game page:
- **Fix lines** tab: click a line to correct it, or ✕ to remove it. Orange lines were read but not understood.
- **Icons:** in the team columns, pick the right match for one marked "please check".
- **By hand:** set roles and moves in the team columns, and the result, format, opponent and team on **Details**. Hand changes survive re-reads. **Save changes** appears in the header once something has changed.

Settings → **Adjust screen regions** is only for a device that places text somewhere new. It shows frames as the reader sees them (mapped to the iPhone layout), and a change applies to every recording.

**Limits:**
- The app reads English game text only.
- HP is read once per turn.
- An opponent Pokémon that never came out is known only from its icon.
- The View Log screen and Switch screenshots are untested with real captures.

## Sharing it

The installer is the easy way: one 42 MB file, nothing else to install. Windows SmartScreen warns about it the first time because it isn't signed (*More info → Run anyway*). It isn't published anywhere yet.

The folder is self-contained too; another computer needs [Node.js](https://nodejs.org), and `start.cmd` sets up the rest.
- **Size:** 79 MB, 65 MB of it the OCR engine in `node_modules`. Without that it zips to 13.5 MB, and setup downloads the engine.
- **Your games stay out** of a copy if they live outside the app folder, as in the example above.

## Development

- `npm test`: 149 tests: the parser, name matching, the model, import/export round trips, replay order and the screen mapping.
- **Any screen:** `app/js/cv/geometry.js` (borders, HP-bar landmarks, the mapping). The pipeline runs it before every read; the readers only ever see the reference layout.
- `node test/score.js test/fixtures/<recording>.reads.json -v`: scores the current code against a real game's hand-made ground truth. Measure parser changes with it.
- **Raw reads are kept:** raise `READER_VERSION` (`app/js/core/model.js`) and every older game is rebuilt from its stored reads at the next start; hand corrections are kept. `node tools/rebuild.js <match.json> [--save]` does one game.
- **The pre-OCR check:** `worthReading()` / `TEXT_GATE` in `app/js/cv/pipeline.js`, `inkShape()` in `vision.js`. In the console, `CME.debugShapes = true` records shapes for re-tuning; `CME.noTextFilter = true` turns the check off.
- **Showdown:** `app/js/core/showdown.js` writes the replay (served at `/replay/<id>`); `showdown-import.js` reads downloaded replays.
- **Dev pages:** `app/dev/realtest.js` and `/dev/decodecheck.html?f=<file>` work on recordings in the recordings folder (served at `/upload/`).
