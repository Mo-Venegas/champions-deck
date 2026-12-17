# Third-party material

This project's own code is under the GNU AGPL-3.0 (LICENSE). It uses or downloads the following, which keep their own terms:

| What | Where it's used | Terms |
|---|---|---|
| [Pokémon Showdown](https://github.com/smogon/pokemon-showdown) data (species, moves, items, learnsets, Champions mod) | `pack/` builds the data pack from it; the apps carry the result | MIT, © Guangcong Luo and contributors |
| [@smogon/calc](https://github.com/smogon/damage-calc) | `pack/calc/`, the damage calculator bundle | MIT, © Smogon contributors |
| Smogon's Champions sets, via [pkmn/smogon](https://github.com/pkmn/smogon) (pkmn.github.io/smogon/data/sets) | read at run time by the Deck's damage tab; not stored in this repository | the sets are Smogon's work; credit to Smogon and its contributors |
| Showdown sprites and item icons | loaded at runtime from play.pokemonshowdown.com; `pack/item-icons.mjs` builds the item sheet | Pokémon art © Nintendo, Game Freak, The Pokémon Company; used by fans with credit to Showdown |
| [PokeAPI sprites](https://github.com/PokeAPI/sprites) | fallback sprites, loaded at runtime | CC0 for the repository; Pokémon art © as above |
| [Tesseract.js](https://github.com/naptha/tesseract.js), mp4box.js | Match Extract's text reading and video demuxing (installed by npm) | Apache-2.0, BSD-3-Clause |
| Champions menu icons from [Bulbagarden Archives](https://archives.bulbagarden.net) | downloaded by `match-extractor/tools/fetch-champions-icons.js` for icon matching, not in this repository | Pokémon art © as above |
| Tournament results ([Limitless](https://play.limitlesstcg.com), [Victory Road](https://victoryroad.pro), Showdown usage stats) | read live by Champions Meta through the site's caching relay | public data, owned by those sites |

Game art and captures (Match Extract's `app/data/icons-champs/` and `app/data/sprites/`) are not in this repository; `match-extractor/tools/fetch-champions-icons.js` and `fetch-sprites.js` download them.

Pokémon and Pokémon Champions are trademarks of Nintendo, Game Freak and The Pokémon Company. This project is not affiliated with or endorsed by them.
