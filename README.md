# Wait, What? Podcasts

An installable, mobile-first web player for **Legendary Creature Podcast**, **MTGGoldfish Podcast**, and **MTGGoldfish Commander Clash Podcast**. A landing page and persistent podcast selector make each show independently browsable. The player uses the audio element's real `currentTime` to show the Magic card being discussed, so returning after a phone lock does not depend on background JavaScript timers.

## First milestone

The prototype is wired to both **The Hobbit | Legends Review** and **The Hobbit | Cards for the Other 99** from August 2026. It plays the episodes' Libsyn enclosures and includes reviewed full-episode cue sheets generated from the publisher's timestamped transcripts. The publisher's transcripts and player refer to the same Libsyn episode assets.

Each episode selector is populated from its current RSS feed snapshot. Episodes without cue sheets remain playable and show a clear card-syncing-pending state; run the processing workflow to add synchronized cards.

## Run locally

Requirements: Python 3 (only for the static server) and Node.js 22+ (for tests and processing utilities).

```bash
npm run dev
```

Open `http://localhost:4173`. Run the fast timestamp-selection tests with:

```bash
npm test
```

The local development server also exposes `http://localhost:4173/reviews`, a human-review workspace that is intentionally absent from the deployable `dist/` directory. It shows each unresolved name beside the matching transcript and a ten-second audio clip. Saving a correction writes `resolvedName` and `resolvedAt` back to that episode's `reviews/*.needs-review.json` file.

Paste the matching Scryfall card URL as the correction, then apply all completed reviews to their cue sheets with `npm run apply-reviews`. The command embeds canonical card data at the reviewed timestamps and adds each resolved name to the episode's approved-card list; review entries left blank are preserved and skipped.

Refresh the static episode lists from all three RSS feeds:

```bash
npm run refresh-feed
```

Refresh only one feed with `--show=legendary-creature`, `--show=mtggoldfish`, or `--show=commander-clash`.

No application server, database, account, or API key is required during playback.

## Automatic episode publishing

`npm run update-new-episodes` compares the live feeds with the checked-in snapshots and processes only episodes published after each snapshot's current head. When it finds new work, it first verifies the local MTGJSON `AtomicCards.json` against MTGJSON's current published SHA-256 and atomically refreshes the file when needed. It then downloads each new enclosure, creates a word-timestamped transcript with MLX Whisper, sends timestamped transcript chunks through an LLM card-analysis pass, validates the returned names against the refreshed MTGJSON catalogue while generating the cue sheet, validates the batch, and updates the feed files transactionally. Completed downloads and transcripts in `processing/` are reused after an interrupted run.

The LLM pass uses schema-constrained output to classify every explicit occurrence as either a main card or an incidental mention. Its prompt requires multiple back-to-back cards to be returned independently and warns against ordinary-speech collisions such as `brainstem`/`Brainstorm`. Each episode keeps an auditable `reviews/<episode>.llm-card-analysis.json` file plus the derived `approved-cards` and `incidental-cards` lists. The deterministic processor remains responsible for canonical catalogue records, card metadata, timestamps, confidence thresholds, and the final cue format.

The default model is `gpt-6-astra` with high reasoning; override these with `WAITWHAT_LLM_MODEL` (or `--llm-model`) and `WAITWHAT_CODEX_REASONING_EFFORT`. Analysis runs through the locally installed `codex exec` command using its cached **Sign in with ChatGPT** session, so it consumes the signed-in Codex subscription rather than API-key billing. The analyzer removes `OPENAI_API_KEY`, `CODEX_API_KEY`, and `CODEX_ACCESS_TOKEN` from the child environment to prevent an accidental authentication fallback. Confirm the machine is ready with `codex login status`; if needed, run `codex login` and choose ChatGPT access.

The pipeline is intentionally local. If the Mac is asleep, offline, signed out, or Codex times out, the run exits without publishing a partial episode. Downloaded audio and completed transcripts remain in `processing/`, and the next run detects the still-unpublished episode and resumes from those files.

On Apple silicon, install `mlx` and `mlx-whisper` in a Python environment, then run:

```bash
WAITWHAT_TRANSCRIBE_PYTHON=/path/to/venv/bin/python \
npm run update-new-episodes
```

Add `-- --publish` to require a clean `main` worktree, fast-forward from `origin/main`, run the tests, commit the generated episode files, and push them. The existing GitHub Actions workflow deploys `dist/` to GitHub Pages after that push.

To refresh the card data independently, run `npm run refresh-card-catalogue`. The refresh compares the local file with MTGJSON's published checksum, downloads and verifies a replacement only when it changed, and leaves the existing catalogue intact if a download or checksum validation fails.

To re-run a recent cross-show sample through the same pipeline, use `npm run reprocess-recent-episodes -- --count=3`. Each completed episode is checkpointed; rerunning reuses its transcript and Codex analysis. Add `--force-analysis` when the prompt or model changed and existing analysis must be replaced.

## Install on a phone

- iPhone/iPad: open the HTTPS deployment in Safari, use **Share → Add to Home Screen**, then launch the installed app.
- Android: open the HTTPS deployment in Chrome and choose **Install app** or **Add to Home screen**.

The service worker caches the app shell, episode metadata, and cue sheet. Podcast audio and Scryfall images remain network resources. A continuous HTML `<audio>` element is used so iOS and Android can keep audio playing in the background where the browser allows it.

Reviewed episodes have two switchable timestamped tracks: **Main cards** for the card currently under review and **Also mentioned** for every supporting card the LLM found. Discussion episodes with no reviewed-card structure omit the empty main track and open directly on **Also mentioned**. The current card remains the single dominant card view on mobile; timeline entries sit below it rather than stacking several full cards into the viewport.

During playback, incidental cards also appear in a compact **Also mentioned** shelf for 30 seconds beneath the current main card. Tapping one temporarily replaces the single card view, and **Show current card** returns to the episode's subject. Because availability is calculated from `audio.currentTime`, seeking back into that 30-second window restores the shelf automatically.

## Episode processing

The processor deliberately separates expensive preparation from playback:

1. Download the exact audio asset used by the player (or supply a local file).
2. Transcribe it ahead of time with the local Whisper CLI and segment timestamps.
3. Download and cache Scryfall's `default_cards` bulk catalogue.
4. Match normalized transcript windows to real catalogue names. Exact matches score `1`; fuzzy matches must clear the configured threshold.
5. Collapse repeated mentions and write static cue-sheet JSON with Scryfall IDs, names, timestamps, confidence, card text, and image data.
6. Mark matches below `0.94` with `needsReview: true` for human review.

Install the local Whisper CLI first (for example, `pipx install openai-whisper`) and ensure `ffmpeg` is available. Then process directly from an RSS enclosure URL:

```bash
npm run process-episode -- \
  --url 'https://traffic.libsyn.com/secure/legendarycreaturepocast/352-The_Hobbit_Legends_mixdown.mp3?dest-id=534396' \
  --sets hob,hoc \
  --output dist/data/hobbit-legends-review.generated.cues.json
```

For an existing audio file, use `--audio episode.mp3`. For a publisher-provided transcript or a prior transcription, use `--transcript episode.srt`; both SRT and Whisper JSON are accepted. The bulk catalogue is cached in `.cache/scryfall/` and subsequent runs do not make per-card API calls.

To match every correctly transcribed card name against TurnZero's local MTGJSON catalogue, use the AtomicCards file without a set filter:

```bash
npm run process-episode -- \
  --transcript episode.srt \
  --catalogue catalog/AtomicCards.json \
  --sets all \
  --exact-only \
  --output dist/data/episode.cues.json
```

MTGJSON does not carry a preferred printing image in `AtomicCards.json`, so generated cues use Scryfall's exact-name image endpoint while all names, rules text, mana costs, and type lines come from the local catalogue.

Exact spelling alone is not enough for common words that are also card names (for example `Consider`) or the first face of a split card (for example `Down // Dirty`). After reviewing matches in context, save the primary timeline cards as a JSON array and pass it with `--approved-cards reviews/episode.approved-cards.json`. The processor uses fuzzy matching only for that reviewed primary list; non-primary multiword names are tracked conservatively as exact incidental mentions. One-word incidental names still require `--one-word-allowlist`, and `--blocked-cards` applies to both primary and incidental matches. This makes a reviewed cue sheet reproducible without hand-editing generated JSON.

Review generated cues, correct or remove low-confidence items, add the final cue-sheet path to `dist/data/episodes.json`, and set that episode's `processed` field to `true`. The matcher can tolerate whole-name transcription errors such as "Keeley the Resourceful" because it scores word windows, but it never emits a cue unless the result maps to an actual Scryfall record.

Double-faced and Adventure layouts are retained through `card_faces`; the UI renders face-specific rules and falls back to a face image when top-level `image_uris` is absent.

## Timestamp and ad-insertion limitation

Dynamic ad insertion can make a publisher's enclosure change length or content after a cue sheet is produced. A cue sheet is valid only for the exact audio bytes used during processing. This milestone minimizes drift by using the current Libsyn enclosure together with its publisher-hosted transcript, but it does not checksum or self-host the MP3.

For production, record an audio checksum and duration in episode metadata. If the enclosure changes, reject the old cue sheet and reprocess. The most deterministic alternative is to host a licensed, immutable copy of the processed audio and point both the processor and player to that asset.

## Background-playback test checklist

Desktop browser testing cannot prove mobile background behavior. Before calling the PWA production-ready, test the HTTPS deployment on a physical iPhone and Android phone:

1. Start playback, lock for at least two minutes, and confirm uninterrupted audio.
2. Unlock and return to the installed PWA; the card should reconcile immediately from `audio.currentTime`.
3. Seek from the lock screen if the platform exposes controls, return to the app, and confirm the card changes.
4. Interrupt with a call or another audio app, resume, and verify position and card state.
5. Test Safari/installed PWA on the oldest supported iOS and Chrome/installed PWA on Android.

The app also reconciles on `seeking`, `seeked`, `play`, `playing`, `pageshow`, window focus, and `visibilitychange`. It does not use a timer to infer progress while hidden.

## Project layout

- `dist/` — deployable static PWA.
- `dist/data/` — show catalogue, per-show RSS snapshots, and static cue sheets.
- `scripts/fetch-rss.mjs` — multi-feed RSS ingestion.
- `scripts/process-episode.mjs` — audio download, transcription orchestration, bulk-catalogue matching, and cue generation.
- `scripts/analyze-transcript-cards.mjs` — chunked structured-output LLM analysis for main and incidental card names.
- `tests/` — cue selection, history, image fallback, and time-formatting tests.

Scryfall card data and images are used in accordance with Scryfall's public API guidance. This is an unofficial fan prototype and is not affiliated with Legendary Creature Podcast, MTGGoldfish, Wizards of the Coast, or Scryfall.
