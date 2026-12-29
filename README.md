# Reading

A personal reading app you add to your phone's home screen (PWA): EPUB reader, your own covers, mood marks and mood maps, book club invites, music while you read.

There is no server. Books, covers, marks and clubs live only on your device, in the browser's storage. A book club invite carries its details inside the link itself.

## Run it

```bash
npm install
```

```bash
npm run dev
```

Every push to `main` publishes the app to GitHub Pages.

## Install it on a phone

Open the published address, choose Share → Add to Home Screen, and add books from the installed app: on iPhone, Safari and the installed app keep separate storage.

## Where things are

- `src/screens` – one file per screen
- `src/epub.ts` – opens and cleans EPUB files
- `src/moods.ts` – the six emotions and how the mood map is drawn
- `src/sound.ts` – ambient sounds and music links
- `src/store.ts` – everything saved on the device
- `src/invite.ts` – packs a book club into a link and reads it back

## The version with a server

The `with-server` branch keeps the earlier version, where a small Cloudflare server stores book clubs. It adds an "I'm going" button with a participant count, edits that reach invites already sent, and message previews with the book cover.
