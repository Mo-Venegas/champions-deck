# Building

Needs Node.js 20 or newer. Built files are versioned (`champions_deck_vX_Y_Z.html`): bump the version in the code and in the file name together, and never edit a built file, build the next version.

## Champions Deck

```
cd champions-deck
node source/build.mjs desktop --out champions_deck_vX_Y_Z.html
node source/build.mjs mobile  --out champions_deck_mobile_vX_Y_Z.html
```

`source/<app>/shell.html` is the app, `source/<app>/data/*.json` its data, and `../shared/*.js` are put in at the `/*@@shared:NAME@@*/` markers. Set `APP_VERSION` (desktop) or `MOBILE_VERSION` (phone) first.

## Champions Meta

```
cd meta-analyzer/source
node build.mjs --out ../champions_meta_vX_Y_Z.html
```

It takes its data block (baked tournament teams, the dex) from the newest built Meta file, or `--data <file>`. Set `APP_VERSION` in `js/app.js`.

## Match Extract

```
cd match-extractor
npm install
node tools/build-lexicon.js            # Pokémon data, from the newest Deck build in ../champions-deck
node tools/fetch-champions-icons.js    # the game's menu icons, for matching team preview
node tools/fetch-sprites.js            # fallback sprites
node server.js            # opens the app in your browser
```

On Windows, `setup.cmd` does the setup and `start.cmd` starts it. `installer/README.md` builds the Windows installer. `node web/build.mjs` builds the browser version served at `/extract/`.

## The data pack

`pack/` turns Pokémon Showdown's Champions data into the apps' data: `node pack/update.mjs --latest --desktop-version X.Y.Z --mobile-version X.Y.Z` (see `pack/README.md`). `node pack/item-icons.mjs` rebuilds the item icon sheet.

## Checking a build

```
cd tools && npm install && npm run check
```

Boots the newest desktop, phone and Meta builds in headless Chromium on empty data, prints facts to compare across versions, and fails on any page error.
