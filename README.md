# StatVault — Sports Analytics & Fantasy Hub

A single-page sports analytics, fantasy and betting-research hub: live scores and standings, deep player and team stats, fantasy tools, prediction models and AI scouting reports.

> Cloudflare version: [sports-analytics-hub-cloudflare](https://github.com/nikkimasani/sports-analytics-hub-cloudflare) · https://statvault-cloudflare.pages.dev

**Live:** https://sports-analytics-hub-eight.vercel.app

## What's inside

- **Scores & news** — dashboard, live scores, league standings, sports news
- **Ask StatVault** — type a question ("Hakeem career blocks", "Giannis last 10 games", "lowest ERA") and get a sentence and a table; answers can be shared as `/?ask=...` links
- **Stats** — player and team statistics, compare players, leaderboards, advanced metrics, player deep dive, head-to-head, career arcs, depth charts, streaks, injury impact
- **Models** — prediction and projection models, season simulator, playoff probability, win-probability charts, matchup heatmaps, power rankings, trends & insights
- **Fantasy** — draft assistant, mock drafts, roster optimizer, waiver wire, trade analyzer, league import, custom scoring builder, DFS lineup optimizer
- **Betting research** — betting models, prop bet analyzer, bankroll tracker
- **AI scouting reports** and a research-papers section
- Watchlist, settings and data export; installable PWA

## How it's built

Plain HTML/CSS/JS (no build step) plus three Vercel serverless functions.

| Path | What it does |
|---|---|
| `index.html`, `styles.css` | The app |
| `live-data.js` | Teams, stats, rankings, injuries and trends, live from ESPN |
| `players.js` | Player names and app ids only (no stats or teams) |
| `ask.js`, `past-stars.js` | Ask StatVault: question parser and answers; names and ESPN ids of retired players (no stats) |
| `my-team.js` | My Team: one team per league (Rockets, Texans, Astros and Texas by default) |
| `forecast.js` | Projections (ESPN), season simulator, playoff odds, power rankings, props, DraftKings lineups, PER |
| `api/espn.js` | Proxies ESPN's public site API for scores, standings and stats |
| `api/odds.js` | The Odds API proxy (needs `ODDS_API_KEY`) |
| `api/scout.js` | AI scouting reports via Anthropic (needs `ANTHROPIC_API_KEY`) |
| `sw.js`, `manifest.json` | PWA |
| `vercel.json` | Routes `/api/*` to functions and everything else to `index.html` |

`api/espn.js` loads `api/_espn-core.mjs`, which is the same code as `functions/api/espn.js` in the Cloudflare repo. Keep them identical.

DraftKings blocks salary requests from Cloudflare, so the lineup optimizer works on the Vercel copy only; the Cloudflare copy links there.

## Run locally

```bash
npx vercel dev
```

## Environment variables

| Variable | Used for |
|---|---|
| `ODDS_API_KEY` | Betting odds |
| `ANTHROPIC_API_KEY` | AI scouting reports |

## Deploy

Push to `main`; Vercel deploys automatically.
