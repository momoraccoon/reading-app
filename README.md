# Reading

A personal reading app (PWA): EPUB reader, your own covers, mood marks and mood maps, book club invites, music while you read.

Books, covers, marks and reading progress live only on the phone, in the browser's storage. The server stores only book club invites: name, book, small cover, date, call link and an anonymous count of who is going.

## Run it on this Mac

```bash
npm run build
```

```bash
npm run server
```

Then open http://localhost:8787. For live editing, keep the server running and start `npm run dev` in a second terminal.

## Put it online

It runs on a free Cloudflare account. The first time, sign in:

```bash
npx wrangler login
```

Then, now and after every change:

```bash
npm run deploy
```

This prints the address of the app. Open it on the phone, choose Share → Add to Home Screen, and add books from the installed app: on iPhone, Safari and the installed app keep separate storage.

## Where things are

- `src/screens` – one file per screen
- `src/epub.ts` – opens and cleans EPUB files
- `src/moods.ts` – the six emotions and how the mood map is drawn
- `src/sound.ts` – ambient sounds and music links
- `src/store.ts` – everything saved on the phone
- `worker/index.ts` – the invite server
