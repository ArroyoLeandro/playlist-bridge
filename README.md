# Cambalache

The repository is `playlist-bridge`; the app is called Cambalache. It copies a Spotify playlist into a new YouTube playlist, from your browser. It is a static site: there is no backend, and your tokens and playlists travel only between your browser, Spotify and Google.

The interface is in Rioplatense Spanish (voseo).

## How it works

1. You create your own Spotify app and your own Google Cloud project, and paste their Client IDs into the site.
2. You connect both accounts and pick one of your Spotify playlists.
3. For each track the site searches YouTube for `<artist> - <title>`, picks the most likely video and adds it to a new YouTube playlist.
4. When YouTube's daily quota runs out, the site saves its progress and tells you when you can continue. The next day it picks up at the next pending track.

Matching prefers auto-generated `- Topic` channels and titles with "official audio" or "official video". It penalizes live, cover, karaoke, remix and sped-up versions unless the Spotify title has the same word. Uncertain matches, tracks not found and failed inserts end up in a report you can export as CSV. In the report you can approve uncertain matches (one by one or several at once, at no quota cost) or paste the right YouTube link for any row: it is inserted for 50 units, and for an uncertain match the previous video is removed from the playlist (about 51 more units).

## Why you bring your own credentials

Both platforms charge usage to the app owner, not to the person who signs in:

- **Spotify.** Apps in Development Mode (now the "Personal" tier) need an owner with Spotify Premium and accept at most 5 users besides the owner. Opening an app to the public requires partner approval. Spotify also counts quota per developer account.
- **YouTube.** Each Google Cloud project gets 100 `search.list` calls and 10,000 units per day for everything else. Adding a video costs 50 units. One shared project would run out after about 100 tracks a day for everybody.

With your own apps, your quota is yours alone and the site's author never holds your credentials.

## How long a copy takes

Each track needs one search and one insert, so the search bucket sets the pace: about 100 tracks per day. A 320-track playlist takes 4 days. The quota resets at midnight Pacific Time, and the site shows that moment in your local time.

Progress, chosen videos and search results stay in your browser, so a resumed run never inserts a track twice and never pays for the same search twice. Every run also re-reads the YouTube playlist first (1 unit per 50 videos), which catches inserts whose save was interrupted. If you continue from another browser, you can point the site at the YouTube playlist you already started.

Spotify only returns the tracks of playlists you created. To copy someone else's playlist, or one made by Spotify, add its tracks to a playlist of your own first.

## Privacy

| Data | Where | For how long |
| --- | --- | --- |
| Client IDs | `localStorage` | Until you delete them |
| Transfer progress and chosen videos | `localStorage` | Until you delete them |
| YouTube search results | `localStorage` | Until you delete them |
| YouTube quota used today | `localStorage` | Resets daily |
| Spotify and YouTube access tokens | `sessionStorage` | Until the tab closes |

The page talks to `accounts.spotify.com`, `api.spotify.com`, Spotify's image servers, `accounts.google.com` and `www.googleapis.com`, plus two YouTube hosts in the review list: thumbnails from `i.ytimg.com` and, when you open a row, the player from `www.youtube-nocookie.com`. Nothing else. The only third-party script is Google Identity Services. There are no analytics, trackers or CDNs; the Inter font ships with the site. The "Borrar todos mis datos" button in the footer clears both storages.

The Content Security Policy in [`vercel.json`](vercel.json) enforces this: the browser refuses to connect to any other host.

## Setup guide

The site has a step-by-step guide at `/guia`, with the exact Redirect URI and JavaScript origin to paste, generated from the address you open it at. In short:

- **Spotify:** create an app at [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard), add `<site>/callback` as Redirect URI, select Web API, copy the Client ID.
- **Google:** create a project, enable YouTube Data API v3, configure Google Auth Platform as External in Testing with yourself as test user, create an OAuth client of type Web application with the site origin authorized, copy the Client ID. Google will warn that the app is unverified; that is expected for a personal app in Testing.

## Local development

Requires Node.js 22.12 or later.

```sh
npm install
npm run dev       # http://127.0.0.1:5173
npm test          # Vitest
npm run build     # type-check and build to dist/
npm run preview   # serve dist/ with the production security headers
```

No environment variables are needed. Open the site at `127.0.0.1`, not `localhost`: Spotify rejects `localhost` redirect URIs. For local use, register `http://127.0.0.1:5173/callback` in your Spotify app and `http://127.0.0.1:5173` as an authorized origin in your Google client.

`npm run dev` serves without the CSP, because Vite's dev server needs inline scripts. Use `npm run preview` to test with the same headers Vercel sends.

### Structure

```
src/core/       domain logic, no browser or network code
  match.ts      scores YouTube candidates against a Spotify track
  quota.ts      local quota tracker, two buckets, Pacific-midnight reset
  transfer.ts   resumable transfer engine
  ports.ts      source, target, progress and cache interfaces
src/adapters/   Spotify, YouTube, HTTP retry and browser storage adapters
src/ui/         React pages and components
src/app/        composition root, router, config
```

The core runs against fakes in tests (`src/test/`), so its rules are covered without network access.

## Deploy

1. Push the repository to GitHub and set `REPO_URL` in [`src/app/config.ts`](src/app/config.ts) to its URL.
2. Import the repository in Vercel. It detects Vite; `vercel.json` sets the build command, the output directory, the SPA rewrites and the security headers.
3. Open the deployed site's `/guia` page and register the values it shows in your Spotify app and Google client.

## License

[MIT](LICENSE)
