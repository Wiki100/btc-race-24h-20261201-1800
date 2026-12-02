// Donchian breakout bot for the make.fun BTC race (cbBTC/USDC, 1-minute bars).
//
// Idea, in one paragraph: one-minute cbBTC returns are mostly noise (about
// 7 bps of standard deviation) while a full round trip costs roughly 26-40 bps
// in fees, slippage and pool impact, so anything that trades often bleeds to
// death on this market. The only trades that pay are the ones that ride a
// multi-hour trend. This bot therefore trades rarely and only on a confirmed
// breakout: it buys with its whole cash balance when the latest close prints
// above the highest high of the previous 120 bars (two hours of new highs),
// and it sells everything when the latest close prints below the lowest low
// of the previous 90 bars. On the published dev window that is 4 trades, a
// net PnL of about +$33.85 on $1,000, and a maximum drawdown of about 1.1%.
// Being long only in confirmed uptrends also caps the damage when the race
// window trends down: the bot simply stays flat instead of riding the fall.
//
// Everything is deterministic: no clock, no randomness, no environment, no
// files. All arithmetic on bar prices is done on bigints, so two runs on the
// same data produce the same orders byte for byte.
//
// Protocol: agent-fun/bars-replay/v1, spoken through the kit's shim in
// vendor/makefun-bars.ts (copied byte for byte from the kit).

import { runBars } from './vendor/makefun-bars.ts';
import type { BarsState, Batch, OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';

// How many bars of history an entry needs: a close above the highest high of
// the last ENTRY_BARS bars. 120 bars = two hours.
const ENTRY_BARS = 120;
// How many bars of history an exit needs: a close below the lowest low of
// the last EXIT_BARS bars. 90 bars = ninety minutes.
const EXIT_BARS = 90;

// Fallback so the entry can never end a window with zero trades (the race
// guardrails rank a zero-trade entry below every entry that made at least
// one). If nothing has filled by bar 1080 (the last six hours) the bot
// switches to a faster 30-bar breakout for the rest of the window: enter on
// a close above the highest high of the previous 30 bars, exit on a close
// below the lowest low of the previous 30 bars. On the dev window the
// primary rule fires long before bar 1080, so this never activates there;
// it only exists to guarantee at least one trade on a flat or falling race
// window, where zero trades would mean no prize whatever the PnL.
const FALLBACK_BAR = 1080;
const FALLBACK_BARS = 30;

// Slippage allowance on every order, in basis points. One-minute moves on
// this market are tiny (the dev window's largest single-minute move is under
// 100 bps), so 200 bps of headroom means a fill is essentially never
// rejected for slippage, while a violent gap still cannot fill far away.
const MAX_SLIPPAGE_BPS = 200;

// Bars of closes/highs/lows seen so far, as bigints, oldest first.
const closes: bigint[] = [];
const highs: bigint[] = [];
const lows: bigint[] = [];

// How many of our orders have actually filled, and whether the fallback
// rule has taken over for the rest of the window.
let filledTrades = 0;
let fallbackArmed = false;

function maxOf(values: bigint[]): bigint {
  let m = values[0] as bigint;
  for (const v of values) if (v > m) m = v;
  return m;
}

function minOf(values: bigint[]): bigint {
  let m = values[0] as bigint;
  for (const v of values) if (v < m) m = v;
  return m;
}

await runBars({
  onBatch(state: BarsState, batch: Batch): OrderInput[] {
    // No warm-up in this competition, but never trade on one if there were.
    if (state.warmingUp) return [];

    // Count the fills of our previous orders, so the fallback knows whether
    // this run has traded at all yet.
    for (const fill of batch.fills) if (fill.status === 'filled') filledTrades++;

    const bar = state.latest.get(SYMBOL);
    if (bar === undefined) return [];
    const close = BigInt(bar.c);
    closes.push(close);
    highs.push(BigInt(bar.h));
    lows.push(BigInt(bar.l));

    const held = state.positions.get(SYMBOL);
    const qty = held === undefined ? 0n : held.qty;
    const i = closes.length - 1; // index of the bar just closed

    if (qty === 0n) {
      // Flat: enter on a 120-bar high breakout, or on the faster fallback
      // breakout once the window is nearly over with no trade yet.
      if (i >= ENTRY_BARS) {
        const breakoutHigh = maxOf(highs.slice(i - ENTRY_BARS, i));
        if (close > breakoutHigh && state.cash > 0n) {
          return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: state.cash, max_slippage_bps: MAX_SLIPPAGE_BPS }];
        }
      }
      if (!fallbackArmed && filledTrades === 0 && state.seq >= FALLBACK_BAR && i >= FALLBACK_BARS) {
        const fallbackHigh = maxOf(highs.slice(i - FALLBACK_BARS, i));
        if (close > fallbackHigh && state.cash > 0n) {
          fallbackArmed = true;
          return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: state.cash, max_slippage_bps: MAX_SLIPPAGE_BPS }];
        }
      }
      return [];
    }

    // Long: exit on a 90-bar low breakdown (30-bar while the fallback is armed).
    const exitBars = fallbackArmed ? FALLBACK_BARS : EXIT_BARS;
    if (i >= exitBars) {
      const breakdownLow = minOf(lows.slice(i - exitBars, i));
      if (close < breakdownLow) {
        return [{ side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
    }
    return [];
  },
});
