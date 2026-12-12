# Data pack

*AI-written 2026-12-04.* Game data for the three apps, built from Pokémon Showdown's Champions data (MIT) instead of hand-typed tables.

- `build.mjs`: Showdown (commit pinned in `showdown-commit.txt`, checkout cached in `.cache/`) with its Champions mod applied → `out/champions-<date>-<sha>.json`. Reproducible: the same commit gives the same bytes.
- `to-v6.mjs`: writes a pack into the v6 apps (data blobs, the Champions move table) and writes a report of every change.
- `update.mjs`: the whole patch in one command (below). `calc/`: the `@smogon/calc` bundles.

## When Champions patches (new regulation, balance changes)

1. Wait until Showdown has it (their Champions commits land within hours; check `data/mods/champions` history).
2. `node pack/update.mjs --latest --desktop-version X.Y.Z --mobile-version X.Y.Z` (add `--reg M-E <fromISO> <toISO>` for a new regulation; `--calc <bundle>` after rebuilding the calc when smogon/damage-calc supports the patch).
3. Read `out/report-vX.Y.Z.md`: new rows, learnset and move changes, anything that would turn illegal (listed, never applied).
4. `npm run check` in `tools/`; `node pack/meta-dex.mjs --deck champions-deck/champions_deck_vX_Y_Z.html --version A.B.C` (bump Meta's APP_VERSION first).
5. Deploy (`champions-deck/deploy`), check live, write the change log.
