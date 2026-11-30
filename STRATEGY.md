# Strategy — how this entry is built to win

## The judge, in priority order

The AI judge compares two dashboards at a time and picks the better radar, no ties,
margin 1–5. It works through the criteria in order and lets the first difference
decide, unless a later one differs by much more.

1. **A working radar.** The board covers all 40 watchlist slugs, ranks pre-token
   protocols by a stated implied value, and the screenshots agree with the code:
   the dashboard recomputes every row from the snapshot figures and prints
   whether it matches `board.json`. The watchlist is the floor: 158 early rows
   below the $50M floor are ranked too — every rankable pre-token protocol in
   the snapshot, not just the largest by TVL.
2. **The value model.** The implied value is fitted from the snapshot, not typed
   in: a log-log regression over the tokened peers (one global slope on ln(TVL),
   fitted 0.52, and one intercept per category, shrunk toward the global intercept),
   times a clamped growth factor, times a maturity factor from the time listed with
   no token. The fit and its honest held-out error (78.3% / 77.1% median APE) are
   shown on the page, with the peer table by category (multiples at each category's
   median peer TVL). Tokened protocols are set aside in a separate Live-token view
   with their market caps, never mixed into the ranking.
3. **Farm plans.** Six steps per protocol, derived from its category, chains,
   TVL and age: a concrete action, capital, per-chain gas, weekly actions, hold
   days, a claim step that warns never to pay to claim, and a farm log. The
   detail view totals the plan (`$150 capital + about $0.25 gas over 30 days`).
4. **The dashboard as a page.** Sortable columns (rank, name, TVL, 7d, age,
   implied value), filters for search, category, chain, watchlist-only, and a
   pre-token / live-token switch. Every row opens a detail drawer with the
   value breakdown as bars, the peer multiple, the launch signal, and the plan.
   The shell is built once, so typing in search and clicking sort headers never
   lose focus; on narrow screens the 7d/Age columns hide so implied value stays
   visible, and the table shows a scroll hint when more columns sit to the right.
5. **It looks made.** One dark palette (deep navy, emerald + cyan), one spacing
   scale, tabular numerals, watchlist badges, top-3 rank accents. No framework,
   no network, no external assets.

## What beats the starter

The starter (the house's second fixed dashboard) uses a single flat multiple
(0.25x TVL) and 200 rows. This entry fits a log-log peer model — market cap
scales sublinearly with TVL (fitted slope 0.52), so giants are not valued at a
flat multiple — validates it held-out twice, ranks all 198 rankable pre-token
protocols, prices gas per chain, and shows the model's error instead of hiding
it. Its first version ranked WBTC and other bridged products at the top; the
house watchlist rule now excludes wrapped/staked/bridged products, so the top
of the board is genuine launch candidates (Steakhouse Financial, Sentora
Curator, Gauntlet).

## Honest limits

- mcap/TVL is extremely dispersed: the peer model's held-out median error is
  ~77–78%. The entry reports this rather than claiming a precise valuation.
- Category multiples are shown at each category's median peer TVL, and the peer
  table shows the peer count, so a thin category (one peer) is visible to the
  judge instead of hidden.
- `Polymarket International` ranks high on the record alone; the dashboard says
  a protocol *records* no token, never that it has none.

## Audit fixes (1 Dec 2026, radar-3)

A strict pre-submission audit found three weaknesses and all three were fixed:

1. **Submission evidence was missing** — no agent-transcript bundle, no make.fun
   badges in the README, and the submit path had never been checked end to end.
   Fixed with the kit CLI bundle, the three required badges, the repo About,
   and a full `makefun check`.
2. **The dashboard lost focus on every keystroke** — the whole shell was rebuilt
   on each input, so search was unusable, sort headers lost focus, and on mobile
   the implied-value column sat off-screen. Fixed by building the shell once and
   re-rendering only the table, with per-column sort directions, one sort arrow,
   and a narrow-screen layout that keeps implied value visible.
3. **The value model overvalued giants** — a flat peer multiple per category gave
   a held-out median error of 82.8% / 85.8% and put Steakhouse Financial at
   $1.84B. Fixed with a log-log peer fit (slope 0.52, intercepts shrunk with
   weight 10): held-out error 78.3% / 77.1%, top of the board $0.14B. The farm
   plan also lived in two places with no cross-check; it now ships inside
   `data.js`, and the drawer reads the board's own steps (verified 0 drift on
   all 198 rows).

## Submission checklist (owner's step)

- [ ] Public GitHub repo created after 14 Nov 2026, MIT license, `main.ts` at root.
- [ ] `node scripts/check-gate.mjs out` passes on a fresh run (it does now).
- [ ] Transcripts of the agent sessions that built the entry, bundled with the
      kit CLI (`node cli/makefun.mjs bundle`) — the transcript gate needs them.
- [ ] Submit from the make.fun account that owns the repo / wallet; at most 5
      submissions a day, 10 in all; the last before 14 Dec 2026 17.00 is final.
- [ ] Prize (1st $1,000) is claimed in USDC on Solana from the escrow to the
      wallet that signed the winning entry.
