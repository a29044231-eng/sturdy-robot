# Songmail — Cloudflare D1 edition

A no-account Songmail site with a public Explore gallery, private share links, animated envelope openings, song/audio links, guestbook notes, hearts, scheduled delivery, QR sharing and printable keepsakes.

## Included
- Cloudflare Worker + static assets
- Cloudflare D1 schema (`schema.sql`)
- Create letters with public/private visibility
- Three opening styles: wax seal, drag-to-cut, and classic tap
- On-screen opening instructions and skip/replay controls
- YouTube / Spotify embed support and optional direct audio URL player
- Public gallery search, hearts, guestbook and report button
- Scheduled letters (hidden until the delivery time)
- QR code and print/save option

## Before deploying

1. In Cloudflare, open **Workers & Pages → D1 SQL database** and confirm the database you want to use.
2. Open `wrangler.toml` and replace `REPLACE_WITH_YOUR_D1_DATABASE_NAME` with the exact D1 database name shown in Cloudflare.
3. The `database_id` is prefilled with the ID you previously shared: `46ac3c67-eb13-49d9-be23-38f09979b283`. If you created a different D1 database, replace it with that database's ID.
4. In Cloudflare's D1 database, open **Console** and run the complete contents of `schema.sql` once. This creates the tables.

## Deploy (recommended: Wrangler)

You need Node.js on a computer for this route:

```bash
npm install
npx wrangler login
npx wrangler deploy
```

Cloudflare will give you a `workers.dev` URL. You can connect a custom domain from the Worker settings.

## Deploy from GitHub / Cloudflare dashboard

This project is a Worker with a D1 binding and static assets, not a plain drag-and-drop static site. Push the files to a GitHub repository, then create a Worker from that repository using the Cloudflare Workers Git integration. Make sure the build/deploy command is `npx wrangler deploy` and the D1 binding is named `DB`. The `wrangler.toml` file declares the binding and static asset directory.

If the dashboard asks you to create the D1 binding separately, use:
- Variable name: `DB`
- Database: your Songmail D1 database

## Important notes

- There are no user accounts or profiles. A private letter is reachable by anyone who has its unique link, so only share that link with the intended recipient.
- Public letters are visible in Explore. The report button stores reports in D1, but this starter does not include an admin moderation dashboard or automatic takedown workflow.
- Scheduled delivery hides the letter until its scheduled time; it does not send an email or push notification.
- The voice-message player accepts a direct audio-file URL. Upload hosting is not included; add Cloudflare R2 if you want people to record/upload audio directly.
- Hearts are limited to one per browser/device using a local visitor key. This is lightweight abuse prevention, not strong identity verification.
- For production use, add Cloudflare Turnstile/rate limiting and a moderation process to reduce spam and abuse.
