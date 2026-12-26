# Birthday site

A static, encrypted birthday page: a passphrase opens an envelope, the first messages come out of it, then a 3D map with photos, and the map ends in the star sky of one particular night. No server, no framework. Everything personal is encrypted before it is published.

## Quick start, with invented content

Requires Node 24. Videos also need `ffmpeg` and `ffprobe` on the PATH.

```
npm install
npm run build:demo
npm run dev
```

Open `http://127.0.0.1:5180/docs/`. The passphrase is in `demo/passphrase.txt`. Add `?map=flat` to the address to use the drawn map and spend no Google Maps load.

To try it on a phone, use the published HTTPS address: browsers disable decryption on plain `http://` addresses other than the computer itself.

## Prepare the real content

Everything goes in `private/`, which git ignores:

- `private/photos/`: the photos and videos, in one flat folder. Photos as JPEG (HEIC is not supported), videos as MP4, MOV or M4V. Export the originals with their location, so places can be found automatically. Videos are re-encoded without their date and location, play once with their sound.
- `private/music/` and `private/montages/`: only for places that play a montage, see "Montages" below.
- `private/passphrase.txt`: the passphrase, on one line. At least 4 words and 20 characters.
- `private/maps-key.txt`: the Google Maps key, on one line. Without this file the site uses the drawn map.
- `private/content.json`: the texts and places. Create the first draft with:

```
npm run propose-places
```

The draft groups photos taken within about 120 m. It guesses that the place of the oldest photo is where you met: check this. Then edit the file:

- Put the screenshot of your first messages in `private/photos/` and describe it in `opening`. If the draft lists it in `photosToPlace`, delete it there.
- Replace every text containing `EDIT ME`. The build refuses to run while one is left.
- Move every photo from `photosToPlace` (photos without a location) into a place, or delete it.
- Running the command again refuses to replace your file. `npm run propose-places -- --force` replaces it and loses your edits.

Then build:

```
npm run build:content
```

The build checks everything, says what to fix, and reopens its own result with the passphrase before reporting `done`.

## Format of content.json

```json
{
  "recipientName": "Clara",
  "opening": {
    "file": "first-messages.jpg",
    "alt": "Our first messages. The last one asks: Did you find the way back?",
    "heading": {
      "title": "A sample conversation, all invented",
      "dateline": "Thursday 23 November 2023"
    },
    "focus": { "left": 0.29, "top": 0.78, "width": 0.71, "height": 0.05 },
    "answerLines": ["Not yet.", "I like it here."]
  },
  "places": [
    {
      "name": "Prešeren Square",
      "latitude": 46.0514,
      "longitude": 14.506,
      "altitudeMeters": 298,
      "isMeetingPlace": false,
      "photos": [
        { "file": "IMG_0012.jpg", "takenOn": "2024-04-06", "caption": "Rain, five minutes later." }
      ]
    }
  ],
  "meeting": {
    "localDateTime": "2023-11-25T21:50",
    "timeZone": "Europe/Ljubljana",
    "placeName": "Ljubljana"
  },
  "finalMessage": {
    "lines": ["First line", "Second line"],
    "signature": "Happy birthday."
  }
}
```

- `opening` is what comes out of the envelope: an image of `private/photos/`, shown whole under its `heading`. The page then zooms on `focus`, and `answerLines` are typed below, one after the other. The map follows by itself.
- `focus` is a rectangle given as fractions of the image: `left` 0.5 is the middle, `width` 1 the full width. To measure it, divide pixels by the width or the height of the image.
- `alt` says what the image shows, for a screen reader: include the sentence of the `focus`.
- A photo `file` can also be a video of `private/photos/`.
- A place can play one montage instead of showing photos: replace `photos` with `"montage": "first-trip.mp4"`, a file of `private/montages/`. It plays once, with its music.
- The visit is automatic: the camera zooms in on each address in this order, the media of the place plays by itself, then the camera steps back and flies to the next one. A photo is held 4.5 s, a video or a montage plays once. The only buttons are `Sound off` / `Sound on` and `Skip`, which ends the film. The name of the place is shown above its media.
- `latitude` and `longitude` are the exact point at the centre of the screen, seen from close by: use those of the building itself.
- Places that follow each other at the same address (within 30 m) are chapters of one place: the camera turns around the building instead of flying away.
- Places appear in this order. Exactly one has `"isMeetingPlace": true`, and it must be the last one.
- `altitudeMeters` is the height above sea level. It is optional, 320 by default.
- `viewRangeMeters` is the distance the camera stops at, between 200 and 3 000 000. It is optional: 180 by default, one building fills a good part of the screen. A large value shows a whole region, for a chapter that belongs to no single address.
- `closingView` is optional and belongs on the last place: the view the visit ends on, where the night falls and the two figures of light dance. `rangeMeters` (50 or more: closer, the 3D imagery falls apart), `tiltDegrees` (0 looks straight down, 90 is level) and `headingDegrees` (0 faces north, clockwise) set the camera around the point of the place. Without it, the camera steps back to three times its distance.
- `skyLine` is optional, at the top level of the file: one sentence shown for a few seconds when the sky of that night appears, before the constellations and well before the final message.
- `soundtrack` is optional, at the top level of the file: `{ "file": "song.mp3", "startSeconds": 10.5 }`. The file lives in `private/music/`. The song starts with the last place, whose film then plays without its own sound, and goes on through the dance, the sky and the final message until it ends. `startSeconds` is the moment of the song it is played from (0 by default): the published copy is cut there, re-encoded, stripped of its tags and encrypted like the photos. Her sound button turns it off and on during the last film.
- `closingView.still` is optional: a photograph of the place taken at eye level, a file of `private/photos/`, which takes over the map once the camera rests. It is encrypted like every photo. `feet` is where two people would stand in it (`x` and `y` as fractions of the image, from its top left corner), `figureHeightShare` the height of a 1.70 m person there as a share of the image height, `tiltDegrees` the tilt of the camera that took it, `fieldOfViewDegrees` the vertical field of view of the whole image, and `credit` an optional line shown in a corner.
- `takenOn` and `caption` are optional. Use `null` or leave them out.
- `localDateTime` is the time a clock showed there when you met. The sky is computed for the coordinates of the meeting place.
- Inside a text, write a double quote as `\"`, or use curly quotes.

`demo/content.json` is a complete example.

### Montages

A montage is one portrait video (720 x 1280) made of photos and clips of `private/photos/` over a passage of a song of `private/music/`. It is described by an edit file, `private/montages/<name>.json`:

```json
{
  "music": { "file": "song.mp3", "startSeconds": 31.2, "fadeOutSeconds": 2 },
  "segments": [
    { "file": "IMG_0001.JPEG", "seconds": 1.8 },
    { "file": "IMG_0002.JPEG", "seconds": 1.6, "rotateDegrees": 90, "fit": "contain" },
    { "file": "clip.MP4", "startSeconds": 0.8, "seconds": 2.6, "focus": { "x": 0.5, "y": 0.3 } }
  ]
}
```

- `seconds` is the time from the start of a segment to the start of the next one, between 1 and 6. Neighbours crossfade over 0.3 s, so a video must last at least `startSeconds + seconds + 0.3`.
- `rotateDegrees` (0, 90, 180, 270) turns a picture stored on its side. `fit` is `cover` (fills the frame, cropped around `focus`) or `contain` (whole picture over a blurred copy of itself).
- Photos zoom in slowly. Videos play without their own sound.

Render it next to its edit file, then build the content as usual:

```
node tools/build-montage.mjs --edit private/montages/<name>.json --preview
node tools/build-montage.mjs --edit private/montages/<name>.json
```

`--preview` writes a small `<name>.preview.mp4` quickly, to check an edit. The build re-encodes the montage for publication: same picture size and frame rate, but a lighter file (H.264 at 2 Mbit/s at most, AAC at 128 kbit/s), without metadata, encrypted like a photo. The phone downloads and decrypts it in one piece: keep each published file under about 40 MB, that is about two and a half minutes.

## Commands

| Command | Effect |
|---|---|
| `npm run dev` | Serve the folder on port 5180 |
| `npm run propose-places` | Draft `private/content.json` from the photos |
| `npm run build:content` | Encrypt `private/` into `docs/data/` |
| `npm run build:demo` | Write the invented content into `demo/` and encrypt it into `docs/data/` |
| `npm run check:publication` | Fail when `docs/data/` opens with the public demo passphrase |
| `npm run build:stars` | Regenerate the star catalog |
| `npm test`, `npm run lint` | Checks |

## How the encryption works

1. The passphrase is normalized: case, accents, punctuation and extra spaces do not matter.
2. PBKDF2-HMAC-SHA-256 (600,000 iterations, a random salt per build) turns it into an AES-256-GCM key.
3. Texts, coordinates, dates and the Maps key go into one encrypted file. Each photo, the opening screenshot included, is stripped of its metadata and encrypted under a random name.
4. The browser derives the same key and decrypts in memory. A wrong passphrase or a modified file is detected. Nothing is stored.
5. Only the salt, the number of files and their sizes are public. Anyone can download the encrypted files and guess offline, so **the passphrase is the only protection**: choose an unusual one, not a quote or a sentence she posted online.

## Publish with GitHub Pages

1. Run `npm run build:content`. It refuses real content protected by the public demo passphrase.
2. Run `npm run check:publication` right before the push. It fails when `docs/data/` opens with the demo passphrase: do not push then.
3. Commit, and check with `git status` that nothing from `private/` is listed.
4. On GitHub: Settings, Pages, "Deploy from a branch", branch `main`, folder `/docs`.
5. In the Google Cloud console, restrict the Maps key: websites `https://adk783.github.io/*`, API "Maps JavaScript API" only. Use the origin, not the `/for-you/` path: browsers drop the path of the address they send to another site, so a rule with the path would block the map. Keep a low daily quota. The key is readable by anyone who has the passphrase.
6. Open the published page afterwards and check that the 3D map still appears. The Maps demo key allows about 100 map loads a day, after which the site falls back to its drawn map.

To try real content on this computer with the demo passphrase, use a copy of the source folder and say so:

```
node tools/build-content.mjs --source <folder> --out docs/data --allow-demo-passphrase
```

This build is for local tests only: anyone can open it, and `npm run check:publication` refuses it.

## Never commit

- `private/`, in any form: photos, texts, passphrase, Maps key.
- A build made with a weak passphrase. Old versions stay in the git history, so changing the passphrase later does not protect files already published.
