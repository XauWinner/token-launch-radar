# Token Radar — radar-3

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/XauWinner/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/XauWinner/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Build the best token launch radar (make.fun bounty `token-radar-01`).
A program plus a dashboard: it reads a sealed DefiLlama snapshot, ranks every
pre-token protocol by a fitted implied value, and shows each one with a farm plan.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kit/input/snapshot.json
node scripts/check-gate.mjs out   # replays all seven gate rows locally
```

Requires Node.js 22.18 or later (tested on Node v24.22.1). Standard library only,
no network, no install. Two runs write byte-identical output (verified with `diff -r`).

## Layout

- `main.ts` — entry point: reads the snapshot, writes `board.json`, `data.js`,
  copies `dashboard/` and `screenshots/`, writes `dossier.json`.
- `lib/model.ts` — the fitted log-log peer model, the farm plans, the board builder,
  the held-out validation, and the snapshot parser.
- `vendor/makefun-board.ts` — make.fun's dossier library, byte for byte from the kit.
- `dashboard/` — the static page: `index.html`, `app.css` (dark radar theme),
  `app.js` (sortable/filterable board, detail drawer, model recompute).
- `screenshots/` — the three required renders: board, detail view, filtered view
  (1440x900, taken in headless Chrome from this dashboard).
- `scripts/check-gate.mjs` — local replay of the seven gate rows.

## Model (radar-3)

`implied = round(exp(fitted ln mcap) x growth x maturity)`

- The peer fit is a log-log regression over the tokened peers: one global slope
  on ln(TVL) (fitted 0.52 — market cap scales sublinearly with TVL) and one
  intercept per category, the median log-residual of that category's peers
  shrunk toward the global intercept with weight 10. The predicted market cap
  divided by TVL is the peer multiple, clamped to [0.05, 1.00]. A category with
  no peers uses the global intercept.
- `growth = 1 + clamp(change_7d, -50, 100) / 100 x 0.30`
- `maturity = 0.85 + min(age_days, 1095) / 1095 x 0.30` (unknown age: 1.00)
- No protocol name is special-cased. Rankable means pre-token and not a wrapped,
  staked or bridged product of a token that already trades (the watchlist's own
  rule, read from the snapshot's fields): WBTC, Binance staked ETH and USDT0 are
  out on it. The launch signal (share of a category's protocols that already record
  a token) is shown in the detail view and never multiplied into the value, because
  the board values a token *if* it launched — it does not predict that one will.

## Measured results (this snapshot, as of 2026-11-14)

- 758 protocols, 40 on the watchlist, 198 rows scored (40 watchlist + 158 early).
- Fitted on 128 tokened peers; global median mcap/TVL 0.2138x.
- Held-out validation, fitted twice: median absolute percentage error 78.3%
  (split A) and 77.1% (split B); in-sample 81.1%. Market cap per dollar of TVL is
  widely dispersed, so the dashboard states this error instead of pretending
  precision.
- Top of the board: Steakhouse Financial $136,624,297; Sentora Curator
  $133,513,344; Gauntlet $86,910,309. Total implied value $2,502,517,433.
- Gate: all seven rows pass locally; dashboard source 38,296 bytes (under the
  65,536-byte dossier text cap); dossier 774,156 bytes (under 1.5 MiB).

## Submitting (the owner's step)

This repository is built locally only. To enter, create a public GitHub
repository after 14 Nov 2026 under an OSI-approved license (MIT `LICENSE` is
included), push this entry at a commit, and submit it from the make.fun account
that owns the repository (or a source bundle via the kit's CLI), with the agent
transcripts that built it. The reward is paid in USDC on Solana; the winner
claims it from the bounty's escrow to the wallet that signed the entry. See
`STRATEGY.md` for the rubric and the submission checklist.
