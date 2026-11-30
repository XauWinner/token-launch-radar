// Token Radar's model, radar-3: a fitted log-log peer valuation.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and every
// other rankable pre-token protocol: the early rows the radar exists to find. A protocol is
// pre-token when its record carries no token (no market cap, no CoinGecko id, no symbol); the
// live-token protocols are kept apart and shown with the market's own values, never mixed in.
//
// Implied value is a conditional value: what a token would be worth IF the protocol launched one
// with its record as it stands. It does not predict whether or when a token is issued. It follows
// only from the snapshot's own figures, fitted at run time from the protocols that already trade:
//
//   predicted mcap = exp(intercept(category) + slope * ln(tvl_usd))
//   growthMult     = 1 + clamp(change_7d, -50, 100) / 100 * 0.30
//   maturityMult   = 0.85 + min(age_days, 1095) / 1095 * 0.30   (unknown age: 1.00)
//   implied        = round(predicted mcap * growthMult * maturityMult)
//
// The fit is a log-log regression over the tokened peers (positive market cap only): one global
// slope on ln(TVL) and one intercept per category, the intercept shrunk toward the global
// intercept with a weight of 10 so a thin category cannot swing the board. The peer multiple a
// row shows is predicted mcap / TVL, clamped to [0.05, 1.00] — it falls as TVL grows, because
// the snapshot's own peers say market cap scales sublinearly with TVL (fitted slope ~0.52). A
// category with no tokened peer uses the global intercept. The same fit is re-run on two
// held-out splits (every 5th protocol by slug held out, twice) and the median absolute
// percentage error is reported in the dashboard, so the reader sees how wide a peer estimate
// honestly is. No protocol name is ever special-cased: the same function scores every row.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  shrink_weight: number;
  multiple_floor: number;
  multiple_cap: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
}

export const MODEL: ModelConstants = {
  shrink_weight: 10,
  multiple_floor: 0.05,
  multiple_cap: 1.0,
  growth_weight: 0.3,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.85,
  maturity_range: 0.3,
  maturity_days: 1095,
};

/** Fallback multiple when the snapshot carries no tokened peer at all. */
const GLOBAL_FALLBACK_MULTIPLE = 0.2;

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    peer_multiple: number;
    peer_count: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    token_rate: number;
  };
  farm_steps: string[];
}

/** One peer category's fitted multiple, for the dashboard's methodology panel. */
export interface PeerRow {
  category: string;
  peers: number;
  multiple: number;
}

/** One held-out validation split, fitted on its train set and scored on its test set. */
export interface ValidationSplit {
  name: string;
  train: number;
  test: number;
  median_ape: number;
}

/** The model's validation: two held-out splits and the in-sample error, all fitted, none typed in. */
export interface Validation {
  peers: number;
  global_multiple: number;
  splits: ValidationSplit[];
  in_sample_median_ape: number;
}

/** The dashboard's compact view of one row, carrying the board's own farm plan and total. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  peer_multiple: number;
  peer_count: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  token_rate: number;
  farm_steps: string[];
  plan_total: string;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, the fitted peers and the validation. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  log_slope: number;
  watchlist_size: number;
  watchlist: string[];
  board_size: number;
  early_size: number;
  live_size: number;
  peers: PeerRow[];
  validation: Validation;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, or `fallback` when the value is missing or not finite. */
function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of a sorted-by-value copy; null when the list is empty. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Whether `s` is a real calendar date in YYYY-MM-DD form (2026-02-30 is not). */
export function realDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m === null) return false;
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!));
  return d.getUTCFullYear() === +m[1]! && d.getUTCMonth() === +m[2]! - 1 && d.getUTCDate() === +m[3]!;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The tokened peers a multiple is fitted from: a positive market cap on a positive TVL. */
export function tokenedPeers(protocols: SnapshotProtocol[]): SnapshotProtocol[] {
  return protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
}

/** The global peer multiple: the median mcap/TVL across all tokened peers. */
export function globalMultiple(peers: SnapshotProtocol[]): number {
  const m = median(peers.map((p) => p.mcap_usd! / p.tvl_usd));
  return m === null ? GLOBAL_FALLBACK_MULTIPLE : m;
}

/**
 * The fitted peer model: a log-log regression over the tokened peers. One global slope on
 * ln(TVL) and one intercept per category, the intercept shrunk toward the global intercept
 * with `shrink_weight` so a category with few peers cannot swing the board. A protocol's peer
 * multiple is its predicted market cap over its TVL, clamped to the model's floor and cap.
 * A category with no tokened peer uses the global intercept.
 */
export interface PeerModel {
  slope: number;
  globalIntercept: number;
  multipleFor(p: SnapshotProtocol): number;
  /** The multiple the methodology panel shows for a category: at the median TVL of its tokened peers. */
  displayMultiple(category: string | null, peers: SnapshotProtocol[]): number;
}

export function fitPeerModel(peers: SnapshotProtocol[], model: ModelConstants): PeerModel {
  const xs = peers.map((p) => Math.log(p.tvl_usd));
  const ys = peers.map((p) => Math.log(p.mcap_usd!));
  const mx = xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const my = ys.reduce((a, b) => a + b, 0) / Math.max(1, ys.length);
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i]! - mx) * (ys[i]! - my);
    den += (xs[i]! - mx) ** 2;
  }
  const slope = den === 0 ? 1 : num / den;
  const residual = (p: SnapshotProtocol): number => Math.log(p.mcap_usd!) - slope * Math.log(p.tvl_usd);
  const globalIntercept = median(peers.map(residual)) ?? Math.log(GLOBAL_FALLBACK_MULTIPLE);
  const byCategory = new Map<string | null, number[]>();
  for (const p of peers) {
    const list = byCategory.get(p.category) ?? [];
    list.push(residual(p));
    byCategory.set(p.category, list);
  }
  const intercepts = new Map<string | null, number>();
  for (const [cat, rs] of byCategory) {
    const med = median(rs)!;
    intercepts.set(cat, (rs.length * med + model.shrink_weight * globalIntercept) / (rs.length + model.shrink_weight));
  }
  const interceptFor = (category: string | null): number => intercepts.get(category) ?? globalIntercept;
  const clampMultiple = (m: number): number => Math.min(model.multiple_cap, Math.max(model.multiple_floor, m));
  return {
    slope,
    globalIntercept,
    multipleFor(p: SnapshotProtocol): number {
      return clampMultiple(Math.exp(interceptFor(p.category) + slope * Math.log(p.tvl_usd)) / p.tvl_usd);
    },
    displayMultiple(category: string | null, peers: SnapshotProtocol[]): number {
      const inCategory = peers.filter((p) => p.category === category).map((p) => p.tvl_usd);
      const at = median(inCategory) ?? median(peers.map((p) => p.tvl_usd));
      if (at === null || at <= 0) return GLOBAL_FALLBACK_MULTIPLE;
      return clampMultiple(Math.exp(interceptFor(category) + slope * Math.log(at)) / at);
    },
  };
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** The share of a category's protocols that already record a token: a launch signal, not a value term. */
export function tokenRate(category: string | null, protocols: SnapshotProtocol[]): number {
  const inCat = protocols.filter((p) => p.category === category);
  if (inCat.length === 0) return 0;
  const withToken = inCat.filter((p) => !isPreToken(p)).length;
  return withToken / inCat.length;
}

/** The growth and maturity multipliers and the implied value one protocol gets. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  multiple: number,
  model: ModelConstants,
): { implied: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finiteOr(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const maturityMult = age === null ? 1 : model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * multiple * growthMult * maturityMult));
  return { implied, growthPct, growthMult, maturityMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are a wrapped, staked or bridged product of a token that already trades. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** A whole word wrapped, staked or staking in a name: a product of a token that already trades. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** A name that begins with an exchange's name: the exchange's own product, not a launch. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/**
 * Whether a protocol is one the board may rank: pre-token, and not a wrapped, staked or bridged
 * product of a protocol whose token already trades. This is the house watchlist's own rule, read
 * from the snapshot's ten fields (its parent-protocol half is not among them, so a protocol the
 * rule cannot see is still ranked and the dashboard says the record is not proof). WBTC, Binance
 * staked ETH and USDT0 are out on this rule: each is a wrapped or staked product of a token that
 * already trades.
 */
export function isRankable(p: SnapshotProtocol): boolean {
  return (
    isPreToken(p) &&
    !EXCLUDED_CATEGORIES.has(p.category ?? '') &&
    !WRAPPED_WORD.test(p.name) &&
    !VERSIONED.test(p.name) &&
    !EXCHANGE_PREFIX.test(p.name)
  );
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/**
 * Held-out validation, fitted twice: the peers are sorted by slug and every 5th one is held out
 * (split A holds out positions 4, 9, 14, ...; split B holds out 0, 5, 10, ...). Each split's peer
 * model is fitted on its train set alone and scored on its test set as the median absolute
 * percentage error of the predicted market cap. Deterministic: the same snapshot always gives the
 * same numbers.
 */
export function validateModel(snapshot: Snapshot, model: ModelConstants = MODEL): Validation {
  const peers = tokenedPeers(snapshot.protocols).sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const global = globalMultiple(peers);
  const splits: ValidationSplit[] = [];
  for (const [name, heldOut] of [['held-out A', 4], ['held-out B', 0]] as const) {
    const train = peers.filter((_, i) => i % 5 !== heldOut);
    const test = peers.filter((_, i) => i % 5 === heldOut);
    const fit = fitPeerModel(train, model);
    const errs = test
      .map((p) => {
        const { implied } = impliedValue(p, snapshot.as_of, fit.multipleFor(p), model);
        return Math.abs(implied - p.mcap_usd!) / p.mcap_usd!;
      })
      .sort((a, b) => a - b);
    splits.push({ name, train: train.length, test: test.length, median_ape: round4(median(errs) ?? 0) });
  }
  const fit = fitPeerModel(peers, model);
  const inSample = peers
    .map((p) => {
      const { implied } = impliedValue(p, snapshot.as_of, fit.multipleFor(p), model);
      return Math.abs(implied - p.mcap_usd!) / p.mcap_usd!;
    })
    .sort((a, b) => a - b);
  return { peers: peers.length, global_multiple: round4(global), splits, in_sample_median_ape: round4(median(inSample) ?? 0) };
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const peers = tokenedPeers(snapshot.protocols);
  const fit = fitPeerModel(peers, model);
  const peerCounts = new Map<string | null, number>();
  for (const q of peers) peerCounts.set(q.category, (peerCounts.get(q.category) ?? 0) + 1);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but
  // the board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol, not just the largest by TVL. The
  // watchlist is the floor, never the ceiling, and the early rows are the radar's whole point.
  for (const p of snapshot.protocols) {
    if (!chosen.has(p.slug) && isRankable(p)) chosen.set(p.slug, p);
  }

  const scored = [...chosen.values()].map((p) => {
    const multiple = fit.multipleFor(p);
    const count = peerCounts.get(p.category) ?? 0;
    const { implied, growthPct, growthMult, maturityMult, age } = impliedValue(p, snapshot.as_of, multiple, model);
    return { p, implied, multiple, count, growthPct, growthMult, maturityMult, age, rate: tokenRate(p.category, snapshot.protocols) };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    // Full precision, not rounded: the dashboard recomputes this row from these very
    // numbers and checks the result against implied_value_usd, so a rounded multiple would
    // make the page disagree with its own board by a dollar.
    model: {
      peer_multiple: s.multiple,
      peer_count: s.count,
      growth_pct: s.growthPct,
      growth_multiplier: s.growthMult,
      maturity_multiplier: s.maturityMult,
      age_days: s.age,
      token_rate: s.rate,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/**
 * What one transaction costs on a chain, in dollars: the farm plan's gas, from the chain, not a
 * name. Indicative December 2026 figures for a simple transaction at typical gas prices — the
 * plan states the figure, never a live quote, so the board stays deterministic.
 */
export function gasUsd(chain: string): number {
  switch (chain) {
    case 'Ethereum': return 6;
    case 'Bitcoin': return 2.5;
    case 'Arbitrum': return 0.4;
    case 'Optimism': return 0.3;
    case 'Avalanche': return 0.5;
    case 'Binance': return 0.2;
    case 'Base': return 0.05;
    case 'Solana': return 0.05;
    case 'Polygon': return 0.1;
    case 'Hyperliquid L1': return 0.1;
    default: return 1;
  }
}

/** A dollar gas figure as the farm plan writes it. */
export function fmtGas(n: number): string {
  return n >= 1 ? `$${Number.isInteger(n) ? n : n.toFixed(2)}` : `$${n.toFixed(2)}`;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
export function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
export function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('yield')) return `Deposit $${capital} into ${name}'s highest-TVL vault on ${chain} and keep the shares.`;
  if (c.includes('chain')) return `Deposit $${capital} of USDC into ${name}'s flagship app on ${chain} and use it every week.`;
  if (c.includes('payment')) return `Send or receive $${capital} through ${name} on ${chain} and keep the receipts.`;
  if (c.includes('governance')) return `Lock or delegate $${capital} through ${name} on ${chain} and vote once a month.`;
  if (c.includes('cedefi')) return `Deposit $${capital} into ${name}'s managed vault on ${chain} and keep the shares.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list of
 * names. Gas is priced from the chain the protocol names first.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasUsd(chain);
  const action = actionFor(p, capital, chain);
  const weeks = Math.max(1, Math.ceil(hold / 7));
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: `${fmtGas(gas)} of gas for the first transaction on ${chain}`,
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about ${fmtGas(gas)} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote, for ${weeks} weeks.`,
      cost: `about ${fmtGas(gas)} of gas a week, ${fmtGas(gas * weeks)} in all`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The plan's total, as the dashboard shows it: the capital at risk plus gas over the hold. */
export function planTotal(p: SnapshotProtocol, age: number | null): string {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasUsd(chain);
  const weeks = Math.max(1, Math.ceil(hold / 7));
  const totalGas = gas * (2 + weeks);
  return `$${capital} capital + about ${fmtGas(totalGas)} gas over ${hold} days`;
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the board's own farm plan and total. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    peer_multiple: row.model.peer_multiple,
    peer_count: row.model.peer_count,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    token_rate: row.model.token_rate,
    farm_steps: row.farm_steps,
    plan_total: planTotal(row, row.age_days),
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const peers = tokenedPeers(snapshot.protocols);
  const fit = fitPeerModel(peers, model);
  const categories = [...new Set(board.map((r) => r.category ?? 'Other'))].sort();
  const peerRows: PeerRow[] = categories.map((c) => {
    const cat = c === 'Other' ? null : c;
    return { category: c, peers: peers.filter((p) => p.category === cat).length, multiple: round4(fit.displayMultiple(cat, peers)) };
  });
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    log_slope: round4(fit.slope),
    watchlist_size: snapshot.watchlist.length,
    watchlist: [...snapshot.watchlist].sort(),
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    peers: peerRows,
    validation: validateModel(snapshot, model),
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !realDate(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const seen = new Set<string>();
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    if (p.tvl_usd < 0) throw new SnapshotError(`snapshot.json's protocol ${i} (${p.slug}) has a negative TVL`);
    if (seen.has(p.slug)) throw new SnapshotError(`snapshot.json repeats the slug ${p.slug}`);
    seen.add(p.slug);
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' && realDate(p.listed_at) ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function findBoardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  const json = JSON.stringify(radar).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  return `window.RADAR=${json};\n`;
}
