# Token Radar — radar-2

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
- `lib/model.ts` — the fitted peer-multiple model, the farm plans, the board builder,
  the held-out validation, and the snapshot parser.
- `vendor/makefun-board.ts` — make.fun's dossier library, byte for byte from the kit.
- `dashboard/` — the static page: `index.html`, `app.css` (dark radar theme),
  `app.js` (sortable/filterable board, detail drawer, model recompute).
- `screenshots/` — the three required renders: board, detail view, filtered view
  (1440x900, taken in headless Chrome from this dashboard).
- `scripts/check-gate.mjs` — local replay of the seven gate rows.

## Model (radar-2)

`implied = round(tvl_usd x peer_multiple(category) x growth x maturity)`

- `peer_multiple` is fitted at run time: the median mcap/TVL of the category's
  tokened peers (positive market cap only), shrunk toward the global median with
  weight 5, clamped to [0.05, 1.00]. A category with no peers uses the global median.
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
- Held-out validation, fitted twice: median absolute percentage error 82.8%
  (split A) and 85.8% (split B); in-sample 82.6%. Market cap per dollar of TVL is
  widely dispersed, so the dashboard states this error instead of pretending
  precision.
- Top of the board: Steakhouse Financial $1,841,577,601; Sentora Curator
  $1,799,644,640; Gauntlet $1,079,965,654. Total implied value $9,106,257,935.
- Gate: all seven rows pass locally; dashboard source 38,817 bytes (under the
  65,536-byte dossier text cap); dossier 776,578 bytes (under 1.5 MiB).

## Submitting (the owner's step)

This repository is built locally only. To enter, create a public GitHub
repository after 14 Nov 2026 under an OSI-approved license (MIT `LICENSE` is
included), push this entry at a commit, and submit it from the make.fun account
that owns the repository (or a source bundle via the kit's CLI), with the agent
transcripts that built it. The reward is paid in USDC on Solana; the winner
claims it from the bounty's escrow to the wallet that signed the entry. See
`STRATEGY.md` for the rubric and the submission checklist.
