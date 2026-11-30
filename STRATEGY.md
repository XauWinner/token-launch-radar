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
   in: a category peer multiple (median mcap/TVL of tokened peers, shrunk toward
   the global median), times a clamped growth factor, times a maturity factor
   from the time listed with no token. The fit and its honest held-out error
   (82.8% / 85.8% median APE) are shown on the page, with the full peer table by
   category. Tokened protocols are set aside in a separate Live-token view with
   their market caps, never mixed into the ranking.
3. **Farm plans.** Six steps per protocol, derived from its category, chains,
   TVL and age: a concrete action, capital, per-chain gas, weekly actions, hold
   days, a claim step that warns never to pay to claim, and a farm log. The
   detail view totals the plan (`$150 capital + about $0.25 gas over 30 days`).
4. **The dashboard as a page.** Sortable columns (rank, name, TVL, 7d, age,
   implied value), filters for search, category, chain, watchlist-only, and a
   pre-token / live-token switch. Every row opens a detail drawer with the
   value breakdown as bars, the peer multiple, the launch signal, and the plan.
5. **It looks made.** One dark palette (deep navy, emerald + cyan), one spacing
   scale, tabular numerals, watchlist badges, top-3 rank accents. No framework,
   no network, no external assets.

## What beats the starter

The starter (the house's second fixed dashboard) uses a single flat multiple
(0.25x TVL) and 200 rows. This entry fits the multiple per category from the
tokened peers, validates it held-out twice, ranks all 198 rankable pre-token
protocols, prices gas per chain, and shows the model's error instead of hiding
it. Its first version ranked WBTC and other bridged products at the top; the
house watchlist rule now excludes wrapped/staked/bridged products, so the top
of the board is genuine launch candidates (Steakhouse Financial, Sentora
Curator, Gauntlet).

## Honest limits

- mcap/TVL is extremely dispersed: the peer model's held-out median error is
  ~83–86%. The entry reports this rather than claiming a precise valuation.
- The Risk Curators multiple (0.674x) rests on a single tokened peer; the peer
  table shows the count, so the judge can see it.
- `USDD` and `Polymarket International` rank high on the record alone; the
  dashboard says a protocol *records* no token, never that it has none.

## Submission checklist (owner's step)

- [ ] Public GitHub repo created after 14 Nov 2026, MIT license, `main.ts` at root.
- [ ] `node scripts/check-gate.mjs out` passes on a fresh run (it does now).
- [ ] Transcripts of the agent sessions that built the entry, bundled with the
      kit CLI (`node cli/makefun.mjs bundle`) — the transcript gate needs them.
- [ ] Submit from the make.fun account that owns the repo / wallet; at most 5
      submissions a day, 10 in all; the last before 14 Dec 2026 17.00 is final.
- [ ] Prize (1st $1,000) is claimed in USDC on Solana from the escrow to the
      wallet that signed the winning entry.
