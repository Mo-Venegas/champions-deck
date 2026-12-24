# Security

Champions Deck, Champions Meta and Champions Match Extract are free fan tools. They have no accounts and keep each person's data in their own browser or their own Google Drive, but the site at champions-deck.com and its relay (`/api/fetch`) and Claude connector (`/mcp`) are public, so problems there matter.

## Reporting

Please email **momagician123@gmail.com** with what you found and how to reproduce it. Please don't open a public issue for a security problem. You'll get an answer as soon as the owner can; this is a one-person hobby project, so there is no bounty.

The same contact is published at https://champions-deck.com/.well-known/security.txt.

## In scope

- champions-deck.com: the apps, the relay and the connector.
- The code in this repository.

Out of scope: the third-party sites the apps read (Pokémon Showdown, Smogon, Limitless, Victory Road, championsbattledata), and Google Drive itself.
