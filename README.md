# Champions Deck

Three free tools for **Pokémon Champions** players, live at **[champions-deck.com](https://champions-deck.com)**:

| App | What it does |
|---|---|
| **Champions Deck** (desktop and phone) | Team builder: your Box, legality, stats, speed tiers, type coverage, a damage calculator, saved teams and a battle log. |
| **Champions Meta** | What the current regulation's tournaments are playing: Pokémon, items, moves, teams and matchups, from public results. |
| **Champions Match Extract** | Turns your game recordings, screenshots and Showdown replays into game logs, Deck battle records and replays. Runs in the browser or as a Windows app, with no uploads. |

![Champions Deck](champions-deck/site-pages/hub-deck-1.jpg)

Versions in this copy: Deck 8.8.1, Meta 4.1.1.

## Try it

- **Use the site:** [champions-deck.com](https://champions-deck.com). Your data stays in your browser; Google Drive sync is optional.
- **Run it locally:** each app is a single HTML file. Open `champions-deck/champions_deck_v*.html` in a browser, or serve everything the way the site does:
  ```
  node tools/preview.mjs        # then open http://localhost:8702
  ```

## How it fits together

```
champions-deck/   the Deck: source/ (desktop and mobile shells + data), built single-file apps, deploy/ (Cloudflare Worker), site-pages/
meta-analyzer/    Champions Meta: source/ built into one HTML file
match-extractor/  Match Extract: a local Node server + browser app (app/), and the web build (web/)
shared/           modules all three apps build in: Drive sync, dev/prod, merge, themes, item icons
pack/             the game-data pack, generated from Pokémon Showdown's Champions data
tools/            release check (headless Chromium) and the local preview server
```

- [docs/building.md](docs/building.md): building the apps and the data pack.
- [docs/hosting.md](docs/hosting.md): hosting your own copy on Cloudflare Workers (free plan).

## License

[GNU AGPL-3.0](LICENSE). You can copy, change and host your own version. If you share it or run it as a public site, you must publish your changed source under the same license, so improvements stay open and can flow back. Third-party data and art are listed in [NOTICE.md](NOTICE.md).

Pokémon and Pokémon Champions are trademarks of Nintendo, Game Freak and The Pokémon Company. This is a fan project, not affiliated with or endorsed by them.

## How this was built

Designed and directed by Mo-Venegas, written with Claude Code.
