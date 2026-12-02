// Patient trend bot for the make.fun BTC 24-hour race (agent-fun/bars-replay/v1).
//
// A 24-hour race rewards patience over activity: this bot waits for the
// slow trend to turn up (close over a 90-bar average, confirmed by a
// 20-bar average), then builds a position in a few large slices, adding
// one more on any sharp dip while the trend holds. It trims into strength,
// exits in slices when the trend breaks, and hard-stops the whole position
// if the trade goes badly wrong. A rare keeper trade covers the case where
// the trend never turns up at all, so the bot always trades at least once.
//
// Paper money only; orders fill at the next bar's open per the replay.
// Integer arithmetic on bar closes only: no clock, no network, no files,
// no randomness, so two runs on the same bars agree exactly.

import { runBars, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

// --- tuning constants (basis points unless noted) ---
const SLOW_BARS = 90; // slow trend average length, bars
const FAST_BARS = 20; // fast confirmation average length, bars
const BREAK_BPS = 25n; // trend broken: close this far under the slow average
const DIP_BPS = 35n; // add-on dip: close this far under the fast average
const SLICE = 250_000_000n; // position slice, 250 USDC in quote units (6 decimals)
const STEP_GAP = 10; // minimum bars between position steps
const MAX_WEIGHT_BPS = 9000n; // stop building at this share of equity
const TRIM_BPS = 350n; // trim half when value this far over cost
const STOP_BPS = 250n; // hard exit: value this far under cost
const OUT_FRAC_DEN = 3n; // trend-break exit step sells qty / OUT_FRAC_DEN
const KEEPER_IDLE = 24; // bars without a fill before the keeper trades (flat only)
const KEEPER_HOLD = 4; // bars the keeper holds before exiting
const KEEPER_BPS = 40n; // keeper exits early on a move this size either way
const MIN_NOTIONAL = 100_000_000n; // 100 USDC, quote units at 6 decimals
const SLIP_BPS = 500; // max slippage the bot accepts on a fill

/** Running mean of the last `span` closes, in bigint. */
function makeAverage(span: number) {
  const window: bigint[] = [];
  let sum = 0n;
  return {
    push(x: bigint): bigint | null {
      window.push(x);
      sum += x;
      if (window.length > span) sum -= window.shift() as bigint;
      return window.length === span ? sum / BigInt(span) : null;
    },
  };
}

const slowAvg = makeAverage(SLOW_BARS);
const fastAvg = makeAverage(FAST_BARS);

let barsSinceFill = 0;
let barsHeld = 0;
let keeperTrade = false;
let lastQty = 0n;
let lastCash: bigint | null = null;

await runBars({
  onBatch(state, batch) {
    const symbol = state.hello.symbols[0].symbol;
    const pos = state.positions.get(symbol);
    const qty = pos?.qty ?? 0n;

    if (lastCash !== null && (qty !== lastQty || state.cash !== lastCash)) {
      barsSinceFill = 0;
    }
    lastQty = qty;
    lastCash = state.cash;
    barsSinceFill += 1;

    const bar = batch.bars.find((b) => b.symbol === symbol);
    if (bar === undefined) return [];
    const close = BigInt(bar.c);
    const slow = slowAvg.push(close);
    const fast = fastAvg.push(close);
    if (state.warmingUp || slow === null || fast === null) return [];

    const trendUp = close > slow && fast > slow;
    const trendBroken = close * 10_000n < slow * (10_000n - BREAK_BPS);
    const dipped = close * 10_000n <= fast * (10_000n - DIP_BPS);

    const buy = (size: bigint): BuyInput => ({
      side: 'buy',
      symbol,
      notional_quote_units: size < state.cash ? size : state.cash,
      max_slippage_bps: SLIP_BPS,
    });
    const sell = (amount: bigint): SellInput => ({
      side: 'sell',
      symbol,
      qty: amount,
      max_slippage_bps: SLIP_BPS,
    });

    if (qty > 0n && pos !== undefined) {
      barsHeld += 1;
      const value = state.value(symbol, qty);
      const cost = pos.cost;
      if (keeperTrade) {
        if (
          value * 10_000n >= cost * (10_000n + KEEPER_BPS) ||
          value * 10_000n <= cost * (10_000n - KEEPER_BPS) ||
          barsHeld >= KEEPER_HOLD
        ) {
          barsHeld = 0;
          keeperTrade = false;
          return [sell(qty)];
        }
        return [];
      }
      if (value * 10_000n <= cost * (10_000n - STOP_BPS)) {
        barsHeld = 0;
        return [sell(qty)];
      }
      if (value * 10_000n >= cost * (10_000n + TRIM_BPS)) {
        return [sell(qty / 2n)];
      }
      if (barsSinceFill >= STEP_GAP) {
        if (trendBroken) {
          const step = qty / OUT_FRAC_DEN;
          return [sell(step > 0n ? step : qty)];
        }
        const room = value * 10_000n < state.equity * MAX_WEIGHT_BPS;
        if (room && state.cash >= MIN_NOTIONAL && (trendUp || dipped)) {
          return [buy(SLICE)];
        }
      }
      return [];
    }

    barsHeld = 0;
    if (trendUp && state.cash >= MIN_NOTIONAL) {
      keeperTrade = false;
      return [buy(SLICE)];
    }
    if (barsSinceFill >= KEEPER_IDLE && state.cash >= MIN_NOTIONAL) {
      keeperTrade = true;
      return [buy(MIN_NOTIONAL)];
    }
    return [];
  },
});
