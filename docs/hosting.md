# Hosting your own copy

The site is one Cloudflare Worker with static assets (free plan). The pages, pictures and data are static files, served free and without a request limit. A small script (`champions-deck/deploy/worker.js`) runs only for `/api/*` (a caching relay for the public Pokémon data sites the apps read, with an allow-list of hosts) and for the page addresses (to forward old addresses to the main domain).

1. A Cloudflare account and `npm install` in `champions-deck/deploy/`.
2. `npx wrangler kv namespace create KEEP`, and put its id in `wrangler.jsonc`.
3. In `wrangler.jsonc`, change `routes` to your own domain (or remove them and use the workers.dev address). In `worker.js`, change `HOME` to your domain. In `shared/CDEnv.js`, change `PROD`.
4. `node deploy.mjs prod --skip-dev-check` builds the site folder from the newest built apps and uploads it.

**Dev copy (optional):** add an `env.dev` block to `wrangler.jsonc` with `"routes": []`, its own KV and no crons, set a `DEV_KEY` secret on it (`npx wrangler secret put DEV_KEY --env dev`), and write `champions-deck/deploy/dev.local.json` as `{"url": "https://<your dev address>", "key": "<the same key>"}`. Then `node deploy.mjs dev` before `prod`. Open the dev copy once as `/?key=<key>`; without the key it answers 404.

**Google Drive sync** needs your own OAuth client: Google Cloud console → a web client with your site as an authorized origin, scope `drive.file`. Put its client id in `shared/CDDrive.js`.

**Costs:** on the free plan nothing is billed. If the script's 100,000 requests a day run out, `/api/*` and page addresses answer 429 until midnight UTC, while the static files keep working.
