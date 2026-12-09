# Feature: playlist-copier

Objective: static, bring-your-own-credentials web tool that copies a Spotify playlist into a new YouTube playlist, entirely in the browser.
Branch: `feat/playlist-copier` · Delivery strategy: `ask-on-risk` · Test runner: Vitest (`npm test`) · Forecast: ~3,000 authored lines (over 400: chain strategy asked only when the owner publishes).

## Specs

Project name `playlist-bridge`, license MIT (owner confirmed 2026-12-09, L2).

- **S1 Static only.** "Vercel serves HTML/JS/CSS. No API routes, serverless functions, edge functions, database, or backend of any kind." Check: `npm run build` produces static files only; no `api/` dir.
- **S2 BYO credentials.** "Each user creates their own Spotify app and their own Google Cloud project, and pastes their own Client IDs into the site. The site never ships with my Client IDs." Check: grep build output for client IDs; form inputs validated for format.
- **S3 Browser-only storage.** "Access tokens live in `sessionStorage`. Client IDs, progress, and cached search results live in `localStorage`. Provide a visible "Delete all my data" button that clears both."
- **S4 No third-party scripts** "except Google Identity Services (`https://accounts.google.com/gsi/client`). No analytics, no trackers, no external fonts or CDNs."
- **S5 CSP** in `vercel.json`: "`connect-src` limited to the Spotify and Google endpoints the app calls; `script-src` limited to `'self'` and the GIS script."
- **S6 Open source.** Header link "Código abierto · Ver en GitHub" to the repo.
- **S7 Spotify.** PKCE, no secret; Redirect URI exact match `https://<domain>/callback`; on `429` wait `Retry-After` and retry automatically; "Show the user a clear message for any playlist the API refuses." Verified (L4): `GET /v1/me/playlists`, `GET /v1/playlists/{id}/items` (read `items ?? tracks`, `item ?? track`), scopes `playlist-read-private playlist-read-collaborative`; items readable only for the user's own playlists (others: 403, Spotify-owned: 404); `429` with reason `QUOTA_EXCEEDED` is not retried; loopback dev URI `http://127.0.0.1:5173/callback` (`localhost` is rejected).
- **S8 YouTube.** GIS token client, scope `https://www.googleapis.com/auth/youtube`; reset midnight Pacific. "Track it locally and treat a `403` with reason `quotaExceeded` as the source of truth." Verified (L4) quota model: `search.list` has its own bucket of 100 calls/day (1 per call); everything else shares 10,000 units/day: playlistItems.insert 50, playlists.insert 50, playlistItems.list 1. The tracker keeps both buckets.
- **S9 Setup guide page** with Spotify and Google steps, screenshot placeholders, "the exact values to paste (origin, redirect URI) generated from `window.location`, with copy buttons", explains the "unverified app" warning.
- **S10 Credentials form**: two inputs, validated for format, saved to `localStorage`.
- **S11 Connect** Spotify / YouTube buttons, "each showing connected/expired state".
- **S12 Pick a playlist**: name, track count, cover.
- **S13 Preview**: "track count, units required, estimated days at 10,000/day, units left today on this device, and the YouTube playlist name (default: same as Spotify) and privacy (default: private)." Adjusted for L4: show units and searches required, estimated days from both daily limits, and units and searches left today.
- **S14 Transfer**: create playlist once and store its ID; per track search `"<artist> - <title>"` with `type=video`, insert best match. Matching: "prefer results whose channel ends in "- Topic" or whose title contains "official audio" / "official video"; penalize "live", "cover", "karaoke", "remix", "sped up" unless the Spotify title contains the same word. Mark each match as confident or "to review"." Live progress: current track, done / total, units spent today.
- **S15 Quota exhausted**: stop cleanly, save progress, message "Llegaste al límite diario de YouTube. Podés seguir mañana desde las HH:MM." (reset converted to local time).
- **S16 Resume**: next pending track; "Never insert the same track twice. Cache search results so a resumed run does not pay for the same search again. If local state is lost, reconcile against the YouTube playlist with `playlistItems.list` (1 unit per page)."
- **S17 Report**: not found + "to review", each with link to chosen video and to a manual YouTube search; export CSV.
- **S18 Privacy section**: what is stored, where, how long, what is sent and to whom, how to delete, link to the CSP in the repo.
- **S19 Stack**: Vite + React + TypeScript, Vitest; ports: source, target, quota tracker, progress store; Spotify and YouTube are adapters.
- **S20 Tests written first**: "match scoring, quota accounting including the Pacific-midnight reset, resume without duplicates, search-cache reuse, `quotaExceeded` handling, `Retry-After` handling."
- **S21 Deliverables**: `npm run dev` / `npm run build` with no env vars; `vercel.json` with CSP and security headers; README (what, why BYO, privacy summary, guide link, local dev, deploy steps).
- **S22 Language**: UI copy in Rioplatense voseo (changed by L18: "cambia el español neutro de la web por voseo"), app name Cambalache; code, comments, commits English, Conventional Commits.
- **S23 Owner-only actions**: do NOT create the GitHub repo, push, or deploy.
- **S24 YouTube session** (L21, owner: "si hace esos cambios" to the proposal): (1) "Start" or "Continue" renews the token inside the same click when it has less than 15 minutes left; (2) if it expires mid-copy, "Conectar YouTube" resumes the copy by itself; (3) one notice instead of two saying "La sesión de YouTube venció".
- **S25 Review actions** (L21, owner: "sobre revisar: si hacelo asi"): (1) "Está bien" per "Revisar" row, plus checkboxes and "Aprobar seleccionadas"; no quota, the row leaves the report; (2) "Usar otro video": paste a youtube.com / youtu.be / music.youtube.com link, the video is inserted (50 units, no search), for all three row kinds; (3) replacing a "Revisar" video also removes the old one from the playlist (list items to find its playlistItem id, then delete: 50 units + 1 per 50 videos).
- **S26 Report and width polish** (L23): (1) "Me gustaria que esto este mejor resuelto [Image #27]" (report rows: actions stacked in three lines); (2) "al hacer click al video elegido, seria mejor abrir un modal y que pueda reproducir ahi el video en vez de tener que abrir una ventana nueva, o incluso que se expanda la fila para abajo con el video o similar"; (3) "Dale mas alto a la tabla, al menos un 50% mas de altura"; (4) "el ancho de la pagina deberia ser mas grande [Image #28] alineado con el header y lo digo para todas las paginas". (5) "si algo carga se ve un skeleton y siempre con la estructura final y con los tamaños definidos para evitar layout shifts" (L24, step 3 first). Decision: row expands with an embedded player (youtube-nocookie), CSP gains frame-src www.youtube-nocookie.com and img-src i.ytimg.com (both Google), privacy page and README updated.

Test seams (from S19/S20): `scoreCandidates` (match), `QuotaTracker` (quota), `fetchWithRetry` (HTTP), `runTransfer` with fake ports (resume, cache, quotaExceeded, reconcile).

## Tasks

| ID | Specs | Route | Status | Evidence |
|----|-------|-------|--------|----------|
| T1 Scaffold Vite/React/TS/Vitest, LICENSE | S19, S21 | inline | done | a7b5bf1; `npm run build` OK |
| T2 Match scoring | S14, S20 | inline | done | RED: module missing, then 8 failing rule tests; GREEN 15/15. Confidence tests passed on first run (implemented in the penalty cycle). |
| T3 Quota tracker + Pacific reset | S8, S15, S20 | inline | done | RED module missing, then 5 nextReset failures; GREEN 12/12 (winter, summer, DST start/end) |
| T4 HTTP retry (Retry-After) | S7, S20 | inline | done | RED module missing; GREEN 6/6 (seconds, HTTP date, CORS fallback 1 s, limit, QUOTA_EXCEEDED no retry). YouTube error mapping moved to T7. |
| T5 Transfer engine (resume, no dupes, cache, quota stop, reconcile) | S14-S16, S20 | inline | done | RED module missing; GREEN 12/12; tsc clean |
| T6 Spotify adapter (PKCE + source port) | S7, S12 | inline | done | source: RED module missing, GREEN 7/7; auth tests (6) written after the code, all green |
| T7 YouTube adapter (GIS + target port + error mapping) | S8, S11 | inline | done | target: RED module missing, GREEN 9/9 (quotaExceeded per bucket, 401, rateLimitExceeded retry); GIS auth 3/3 |
| T8 Browser stores + delete all | S3 | inline | done | RED module missing; GREEN; suite 85/85, tsc clean |
| T9 UI flow (credentials, connect, pick, preview, transfer, report/CSV) | S10-S17 | inline | done | 912b146 (estimate + CSV, RED module missing then GREEN), a33bd7e (UI); headless Chrome render of /, /guia, /privacidad with no console/CSP errors |
| T10 Setup guide + privacy pages | S9, S18 | inline | done | a33bd7e |
| T11 vercel.json CSP/headers + README | S5, S6, S21 | inline | done | ac17180; `npm run preview` serves the same headers (curl checked) |
| T12 Final verification (tests, build, CSP, network check) | all | delegated verifier | partial | Verifier: D1-D5 found, fixed in 485842b, recheck FIXED; residual stale-copy fixed in ed63704; 118/118 tests, build OK. Pending: real run with credentials + DevTools network check (owner); native review blocked by budget (L13). |

Route evidence: no Writer trigger reason (units are sequential and share the domain core); parent writes inline.
| T13 YouTube session renewal and resume | S24 | inline | done | RED auth.test `expiresWithin is not a function`, GREEN 4/4; Playwright with mocked GIS + YouTube: 10 min left → 1 popup, inserts use the new token; 50 min left → 0 popups; 401 at insert 4 → one notice, reconnect → copy finishes (8/8). Suite 134/134. ca26517. |
| T14 Review actions in the report | S25 | inline | done | RED review.test `Cannot find module './review'`, target.test 2 failing (itemId, DELETE); GREEN 154/154. Playwright on a seeded 30-song copy: list capped at 446 px (content 1462), approve 2 + Está bien → 0 API calls, replace Revisar → POST new, GET list, DELETE its own item; notFound + music.youtube.com link → POST only; bad link → error, 0 calls; reload keeps state. Risk: item 1 (deletes a playlist item on YouTube; guarded: only the song's previous match and only when no other inserted song uses it, tested). No independent verifier: owner said "no corramos revisiones ahora". |
| T15 Report rows, inline player, page width, step 3 skeleton | S26 | inline | done | RED report.test (videoId/videoChannel missing) → GREEN 154/154. Playwright: list 670 px (was 446), all rows 93 px incl. no-video rows; thumbnail opens youtube-nocookie embed in an expanded row, 0 API calls; paste link previews the video before inserting; replace → POST/GET/DELETE item3; CSP blocks 0; mobile cards, overflow 0. Step 3: skeleton grid same parts as real cards (cover 143, title 38, meta 17), CLS 0.0001. Header, h1 and footer at x=304 on /, /copiar, /guia, /privacidad (1920 px). Risk: item 2 (CSP widened: img-src i.ytimg.com, frame-src www.youtube-nocookie.com/embed/, both Google, documented in privacy page and README). No independent verifier: owner said "no corramos revisiones ahora". |

## Log

- **L1** (2026-12-09) Original request, verbatim:

> # Build: Spotify → YouTube playlist copier (static, bring-your-own-credentials)
>
> ## Goal
>
> A free web tool, hosted on Vercel, that copies a Spotify playlist into a new YouTube playlist. Anyone can use it: me, my friends, strangers. It must cost me nothing beyond free hosting, and no user data may pass through any server I control. Typical playlist size: ~320 tracks.
>
> ## Hard constraints
>
> These define the product. Every design decision must respect them.
>
> 1. **Static site only.** Vercel serves HTML/JS/CSS. No API routes, serverless functions, edge functions, database, or backend of any kind.
> 2. **Bring your own credentials (BYO).** Each user creates their own Spotify app and their own Google Cloud project, and pastes their own Client IDs into the site. The site never ships with my Client IDs. Reason: both platforms charge quota and user limits to the app owner, not to the person who logs in (see Platform facts).
> 3. **Everything stays in the user's browser.** Requests go browser → Spotify / Google directly. Access tokens live in `sessionStorage`. Client IDs, progress, and cached search results live in `localStorage`. Provide a visible "Delete all my data" button that clears both.
> 4. **No third-party scripts** except Google Identity Services (`https://accounts.google.com/gsi/client`). No analytics, no trackers, no external fonts or CDNs.
> 5. **Enforce it with a Content Security Policy** in `vercel.json`: `connect-src` limited to the Spotify and Google endpoints the app calls; `script-src` limited to `'self'` and the GIS script. The CSP is the technical proof of the privacy claim, so keep it as tight as the app allows.
> 6. **Open source.** Public GitHub repo. Vercel deploys from that repo, so every deployed version maps to a public commit. The site header has a visible "Código abierto · Ver en GitHub" link to the repo.
>
> ## Platform facts (verified December 2026; re-check before relying on them)
>
> ### Spotify
> - Development Mode (since Feb 2026): the app owner needs **Spotify Premium**, max **5 authorized users per Client ID**, reduced endpoint set. Quota is counted per developer account (since Jul 2026). Opening an app to the public requires partner approval, which is out of reach, hence BYO.
> - Auth: **Authorization Code with PKCE**, no client secret. The user must register the site URL (exact match, e.g. `https://<domain>/callback`) as a Redirect URI in their Spotify app.
> - Rate limits: on `429`, wait for the `Retry-After` header and retry automatically. There is no daily unit budget.
> - **Before coding**, read the February 2026 migration guide and confirm (a) the current endpoint and scopes for listing the user's playlists and reading playlist items, and (b) which playlists a Development Mode app may read (own, followed, public). Show the user a clear message for any playlist the API refuses.
> - Sources: https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security · https://developer.spotify.com/blog/2026-07-23-web-api-quota-updates · https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide · https://developer.spotify.com/documentation/web-api/concepts/quota-modes
>
> ### YouTube Data API v3
> - Quota is **per Google Cloud project** (per Client ID): **10,000 units/day**, reset at **midnight Pacific Time**.
> - Costs: `search.list` = 100, `playlistItems.insert` = 50, `playlists.insert` = 50, `playlistItems.list` = 1. One track ≈ 150 units → ~65 tracks/day → a 320-track playlist takes ~5 days.
> - The API does not report remaining quota. Track it locally and treat a `403` with reason `quotaExceeded` as the source of truth.
> - Auth: Google Identity Services **token client** (browser OAuth), scope `https://www.googleapis.com/auth/youtube`. The user must add the site origin to "Authorized JavaScript origins" in their OAuth client.
> - The user's OAuth consent screen stays in "Testing" with themselves as a test user, so Google shows an "unverified app" warning. That is expected; the guide must explain it.
> - `ytmusicapi` and YouTube Music's internal API are unusable here: they are unofficial and blocked by CORS in the browser, and a proxy would break constraint 3.
> - Source: https://developers.google.com/youtube/v3/determine_quota_cost
>
> ## User flow
>
> 1. **Setup guide** (its own page, linked from the home page). Step-by-step instructions for:
>    - Spotify: create an app at developer.spotify.com, add the Redirect URI, copy the Client ID, note the Premium requirement.
>    - Google: create a project, enable YouTube Data API v3, configure the OAuth consent screen (External, Testing, add yourself as test user), create an OAuth Client ID of type "Web application" with the site origin authorized, copy the Client ID.
>    - Leave clearly marked placeholders where screenshots go; I will add them. Show the exact values to paste (origin, redirect URI) generated from `window.location`, with copy buttons.
> 2. **Credentials form**: two inputs, validated for format, saved to `localStorage`.
> 3. **Connect Spotify** and **Connect YouTube** buttons, each showing connected/expired state.
> 4. **Pick a playlist** from the user's Spotify playlists (name, track count, cover).
> 5. **Preview**: track count, units required, estimated days at 10,000/day, units left today on this device, and the YouTube playlist name (default: same as Spotify) and privacy (default: private).
> 6. **Transfer**:
>    - Create the YouTube playlist once and store its ID.
>    - For each track: search `"<artist> - <title>"` with `type=video`, then insert the best match.
>    - Matching: prefer results whose channel ends in "- Topic" or whose title contains "official audio" / "official video"; penalize "live", "cover", "karaoke", "remix", "sped up" unless the Spotify title contains the same word. Mark each match as confident or "to review".
>    - Live progress: current track, done / total, units spent today.
> 7. **Quota exhausted**: stop cleanly, save progress, and show when the quota resets converted to the user's local time ("Llegaste al límite diario de YouTube. Podés seguir mañana desde las HH:MM.").
> 8. **Resume**: continue from the next pending track. Never insert the same track twice. Cache search results so a resumed run does not pay for the same search again. If local state is lost, reconcile against the YouTube playlist with `playlistItems.list` (1 unit per page).
> 9. **Report**: tracks not found and matches marked "to review", each with a link to the chosen video and to a manual YouTube search. Export as CSV.
>
> ## Privacy section
>
> A short page or section, written plainly: what is stored, where (which browser storage), for how long, what is sent and to whom (only Spotify and Google), how to delete everything, and a link to the CSP in the repo.
>
> ## Stack and structure
>
> - Vite + React + TypeScript, built to static files. Vitest for tests.
> - Keep the platform APIs behind ports so the core logic can be tested with fakes: a source port (read playlists and tracks), a target port (create playlist, search, insert), a quota tracker, and a progress store. Spotify and YouTube are adapters.
> - Tests (written first for each rule): match scoring, quota accounting including the Pacific-midnight reset, resume without duplicates, search-cache reuse, `quotaExceeded` handling, `Retry-After` handling.
> - UI copy in Spanish (neutral). Code, comments, and commit messages in English, Conventional Commits.
>
> ## Deliverables
>
> - Working app, runnable locally (`npm run dev`) and buildable (`npm run build`) with no environment variables.
> - `vercel.json` with the CSP and security headers.
> - README: what it does, why each user brings their own credentials, privacy summary, setup guide link, local development, deploy steps.
> - Header link to the GitHub repo.
>
> ## Ask the owner before
>
> - Choosing the project name and the license.
> - Creating the GitHub repo, pushing, or deploying to Vercel. I do those or confirm them myself.
>
> ## Out of scope
>
> Other platforms, YouTube → Spotify, automatic sync, user accounts, any server-side component.
>
> ## Done when
>
> - Every hard constraint holds; the built site makes network requests only to Spotify and Google (check in DevTools with a real run).
> - A 320-track playlist can be copied across several days with no duplicates and no repeated searches.
> - All listed tests pass.
> - A person who has never seen the project can finish the setup guide without asking anything.

- **L2** (2026-12-09) Owner asked to reply in Spanish always. Owner confirmed name `playlist-bridge` + MIT ("si").
- **L3** Platform-fact research launched (read-only agent) before adapter work; core tasks T2-T5 don't depend on it.
- **L4** (2026-12-09) Research (read-only agent, sources in agent report; parent spot-checked the YouTube quota page): YouTube `search.list` moved to its own bucket on 2026-06-01: "100 `search.list` calls, 100 `videos.insert` calls, and 10,000 units per day combined for all other endpoints", "Each call costs 1 quota". Practical limit ≈ 100 tracks/day (search) and 199 inserts/day (units); 320 tracks ≈ 4 days. Spotify: Dev Mode renamed "Personal" tier (2026-12-08); owner + 5 other users; non-allowlisted users get 403 "Check settings on https://developer.spotify.com/dashboard, the user may not be registered."; Dev apps read items only from the user's own playlists; per-developer quota returns `429` reason `QUOTA_EXCEEDED` (no auto-retry); `Retry-After` may not be readable via CORS, so fall back to 1 s. GIS CSP per docs: script `https://accounts.google.com/gsi/client`, connect/frame `https://accounts.google.com/gsi/`, style `https://accounts.google.com/gsi/style`. YouTube host: `https://www.googleapis.com` / `https://youtube.googleapis.com`.
- **L5** Assumption: "official music video" also counts as "official video" in match scoring.
- **L6** Design: every run on an existing target playlist re-reads it with `playlistItems.list` first (≈7 units for 320 tracks). That set blocks duplicates after a tab closes between insert and save, and lets a fresh browser reconcile: pending tracks with no cached search are matched against the playlist's own videos (confident matches only) before paying for a search. Search query uses the main artist without quotes: `Coldplay - Clocks` (assumption: the quotes in the spec delimit the string). Search results cached by query across jobs.
- **L7** Quota message keeps the requested wording, but says "hoy" instead of "mañana" when the Pacific reset falls later the same local day (users east of UTC-8). The rest of the UI uses neutral "tú"; the requested message keeps its voseo ("Podés"), verbatim. Owner to confirm.
- **L8** `REPO_URL` in `src/app/config.ts` is a placeholder (`OWNER`) until the owner creates the repo (S23).
- **L9** Risk: item 2 (security: OAuth PKCE, token storage, CSP). Independent verifier launched for T12.
- **L10** Independent verifier (T12): 94/94 tests, build OK, CSP covers exactly the called hosts, PKCE/state/storage correct. Findings: D1 blocker (two overlapping runs insert duplicates: no abort on unmount, no cross-tab lock), D2 (config errors fail every track and burn the search bucket; failed tracks never retried; reason not shown), D3 (storage write error leaves UI stuck), D4 (stale playlist load shows the wrong job), D5 (raw English messages; voseo in index.html), nits D6-D8.
- **L11** Correction batch 485842b fixes D1-D5 plus D6 (refresh kept on network error), D7 (revoke removed: unknown host, tokens die with the tab), D8 (403 on /me, paginated own playlists, settings disabled during a run, cached matches inserted after the search bucket runs out, path-limited connect-src, finished jobs labelled). Regression tests added from the verifier's probes; 117/117 green, build OK, preview CSP render clean. Recheck limited to D1-D5 launched.
- **L12** Recheck of 485842b: D1, D2, D3, D5 FIXED; D4 FIXED with a stuck "Leyendo…" status nit, fixed in ed63704. Residual from the recheck, also fixed in ed63704 with a regression test: a stale in-memory copy of a job run from another tab created a second playlist; the engine now adopts the saved progress after taking the lock, and "retry failed" became a run option. Accepted residuals: the lock renews only on saves (a single step stalled over 120 s could let another tab take over) and acquire is read-write-read, not atomic.
- **L13** RDD on (global). `gentle-ai review assess --base-ref 60fd9f9 --committed-only --escalate-item 2` → risk high, review_due true. START stopped with `lens_context_budget_exceeded` (7,173 changed lines in one candidate); no authority created. Route: review smaller candidates commit by commit; awaiting owner decision on that cost.
- Risk: item 2 (security: PKCE, GIS tokens, token storage, CSP) and item 4 (concurrency: per-job run lock).
- **L14** (2026-12-09) Owner: "compilalo local asi puedo verlo y probar / el repo crealo vos, tenes acceso a mi github, dejalo publico. / no corramos revisiones ahora. / dame el paso a paso para conseguir las credenciales que pide y despues a que sacar captura y como y donde guardarlas". Done: public repo https://github.com/ArroyoLeandro/playlist-bridge (main fast-forwarded to the feature branch and pushed), REPO_URL set, guide loads screenshots from `public/guia/<name>.png` with a placeholder fallback, local preview on http://127.0.0.1:5173. Native review skipped by owner decision.
- **L15** (2026-12-09) Owner: "Quiero que estilices toda la web con el estilo visual de https://fde-guia.vercel.app/ (nosotros tenemos una copia en local de este repo) C:\developer\Inacabados\repos interesantes\fde-guia" plus 12 screenshots, "subi las imagenes vos". Done: restyle with fde-guia's VitePress tokens (Inter bundled via @fontsource-variable/inter, CSP `font-src 'self'`, indigo accent, dark by default with a theme switch stored as `pb.theme` and listed on the privacy page), hero with a Spotify/YouTube mark, numbered steps under top rules, doc-style guide and privacy pages. Screenshots saved in `public/guia/` (10 files): marker strokes replaced by solid blocks because text under them stayed readable; the Spotify one cropped to the Credentials card; the OAuth-created dialog cropped above the client secret. Guide copy aligned with the real UI (Basic Information, Usuarios externos, Add users, "Google no ha verificado esta aplicación"). 120 tests, build OK.
- **L16** (2026-12-09) Owner: "mira [Image #19] se ve bastante feo, quizas deberia ser una especie de formulario multipasos y mejor estilizado en general, mas que nada estructuralmente porque en colores esta ok, faltan espacios, y mejorar mucho la visual, quiero que hagas eso. Mejora todo y pensa como mostrar mejor las cosas, lo del formulario fue una sugerencia no es obligatorio que lo hagas, pensa vos la mejor forma de hacer una app de este estilo, quizas el hero no tiene mucho sentido, quizas la home deberia ser la landing y la guia pero la funcionalidad en otra pagina, quizas deberian haber tabs que separen cosas, quizas simplemente organizando mejor la estructura quede bien. en el header elimina el texto del repo, deja solo el icono de github". Done: `/` is a landing (hero, how it works, facts before starting); the tool moved to `/copiar` as a four-step wizard (stepper, one panel per step, auto-advance on save, connect and playlist pick; playlists load on entering step 3; cover grid with search; step 4 splits settings and quota). Spotify callback returns to `/copiar`. Header keeps only the GitHub icon (label "Código abierto · Ver en GitHub" as aria-label and title); "Borrar todos mis datos" moved to the footer. Step rules in `src/ui/wizard.ts` with tests. Visual QA with mocked Spotify and GIS responses (Playwright in scratch, not committed). 123 tests, build OK.
- **L17** (2026-12-09) Owner: "me gustaria que sumes [Image #20] un contador con la hora de la renovacion asi se entiende facil que me faltan por ejemplo 5 horas para renovar / No me gusta el nombre "playlist bridge"  de app, para el repo no hay problema, pero la app tiene que ser original. / Tampoco me gusta que para la funcionalidad de la web se llame "copiar" no se entiende". Done: quota card shows "Se renueva en 5 h 12 min" with the local reset time (`formatCountdown`, `resetDay`, tested), figures read "quedan N hoy" under "Esta playlist necesita"; the tool is now "Pasar a YouTube" (nav, page title, CTAs; page component TransferPage; step 4 "Revisión", button "Pasar a YouTube" / "Continuar donde quedó"). App name: pending owner choice.
- **L18** (2026-12-09) Owner on the name: "Ninguna me gusta, quizas algun juego de palabra con switch? o quizas algo mas argentino como "cambiaso"", then "usemos cambalache y cambia el español neutro de la web por voseo". Mid-turn: "al boton "borrar todos mis datos" hacele una ventana de confirmacion vos, no uses el alert del navegador que es horrible". Done: app named Cambalache (header, <title>, meta description, README, YouTube playlist description); every UI string moved from tú to voseo (errors and their tests included); ConfirmDialog on <dialog> (Escape and backdrop cancel, focus on Cancelar) replaces window.confirm for "Borrar todos mis datos" and "Olvidar". Checked with Playwright in dark, light and mobile; Escape keeps the data.
- **L19** (2026-12-09) Owner: "todo esto sigue mal [Image #21] porque mira todo el espacio vacio que queda alrededor, mira lo comprimido que queda el "couta de youtube" es horrible como lo armaste. / El loading al seleccionar una playlist es malo, no se entiende que estas esperando, quizas hasta sea mejor cambiar el paso y mostrar skeletons en ese paso de la informacion que falte conseguir. / Deberias sumar un svg de logo y favicon para usar". Done: step 4 is stacked full width: a Spotify → YouTube pair of cards (YouTube name and privacy side by side, the "otro navegador" disclosure inside), then QuotaSummary (four-figure strip with a live countdown cell, full-width day plan), then the start button with todayNote ("Hoy se pasan 100 de 320 canciones; el resto, en los próximos 3 días."). Picking a playlist opens step 4 at once; the lead says which playlist is being read, the source card shows a spinner, and unknown figures show skeletons; a read failure shows on step 4 with Reintentar. YouTube-playlist listing errors now show on step 4 (they were set but only rendered on step 3). New favicon.svg (note turning into an arrow, return arrow) also used as the header logo. 128 tests pass; checked dark 1920, light 1280, mobile 390, loading and ready.
- **L20** (2026-12-09) Owner real run: stopped at 6 of 320. Failing request `POST playlistItems?part=snippet` answered `409 {"status":"ABORTED","errors":[{"domain":"youtube.CoreErrorDomain","reason":"SERVICE_UNAVAILABLE"}],"message":"The operation was aborted."}`; screen showed "La API respondió con un error (409, SERVICE_UNAVAILABLE)". Cause: YouTubeTarget retried only TRANSIENT_REASONS or status >= 500, so this 409 became a run-level ApiError and stopped the copy. Not in YouTube's documented errors; Google's ABORTED status means a conflict that can be retried. Fix: SERVICE_UNAVAILABLE reason and ABORTED/UNAVAILABLE statuses retry with the 2/4/8 s backoff; after the last retry the stop message says YouTube failed and progress is kept. Also: leftover tú "revisa" → "revisá"; numbers group thousands always ("9.600"). RED/GREEN: target.test.ts with the captured body (1 call → 2 calls), errors.test.ts, format.test.ts; 133 tests pass. Unverified: whether pacing inserts would lower how often YouTube aborts; needs a real run.
- **L21** (2026-12-09) Owner on the report: "sobre estos [Image #25] no se guardan o porque aparece ahi? no tengo forma de aprobarlos? un selector multiple y la accion o algo asi? o buscar el link correcto y pasarlo, etc?". Owner on the session: "[Image #26] me paso esto tambien no entiendo porque es tan corta la sesion". Answered: "Revisar" rows are already in the YouTube playlist; GIS token model has no refresh token and the hour counts from connecting. Owner approved both proposals: "sobre revisar: si hacelo asi. / si hace esos cambios". Specs S24, S25; tasks T13, T14.
- **L22** (2026-12-09) Owner mid-T14: "al listado de revisar, ponele una altura maxima y con un scroll interno asi no queda la pagina gigante". Done in T14: `.report-list` max-height 28rem, own scroll, sticky header. Shared quota wrapper extracted from runTransfer as `billable()` (same behavior, transfer tests unchanged and green). New persisted values are additive: MatchConfidence 'confirmed', PlaylistVideo.itemId.
- **L23** (2026-12-09) Owner: "Me gustaria que esto este mejor resuelto [Image #27] / ademas al hacer click al video elegido, seria mejor abrir un modal y que pueda reproducir ahi el video en vez de tener que abrir una ventana nueva, o incluso que se expanda la fila para abajo con el video o similar. / Dale mas alto a la tabla, al menos un 50% mas de altura porque sino queda demasiado chica. / el ancho de la pagina deberia ser mas grande [Image #28] alineado con el header y lo digo para todas las paginas." Spec S26, task T15.
- **L24** (2026-12-09) Owner mid-T15: "[Image #29] esta vista tambien hace falta mejorarla, si algo carga se ve un skeleton y siempre con la estructura final y con los tamaños definidos para evitar layout shifts". Added to S26/T15: step 3 shows the playlist grid as skeleton cards of the final size while loading.
- Next: owner retries the real copy, deploys on Vercel.
