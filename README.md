# BTC Race Bot — Donchian Breakout on cbBTC

[![make.fun](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/Wiki100/btc-race-24h-20261201-1800/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/Wiki100/btc-race-24h-20261201-1800/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800)

A trading bot for the make.fun bounty
[Race a BTC trading bot live for 24 hours](https://make.fun/bounty/btc-race-24h-20261201-1800).
It trades Coinbase Wrapped BTC (cbBTC) against USDC on 1-minute on-chain bars
with $1,000 of paper money, long only, no leverage.

## Strategy

One-minute cbBTC returns are mostly noise (about 7 bps of standard
deviation) while a full round trip costs roughly 26–40 bps in fees,
slippage and pool impact, so anything that trades often bleeds to death.
This bot trades rarely and only on a confirmed breakout:

- **Enter:** the latest close prints above the highest high of the previous
  120 bars (two hours of new highs) — buy with the whole cash balance.
- **Exit:** the latest close prints below the lowest low of the previous
  90 bars — sell the whole position.

Being long only in confirmed uptrends also caps the damage when the market
trends down: the bot stays flat instead of riding the fall. One fallback
keeps it from ever ending a window with zero trades (which the guardrails
would rank below every trading entry): if nothing has filled by bar 1080,
it switches to a faster 30-bar breakout for the rest of the window.

## Dev window result (local grade, official harness)

| Metric | Value |
| --- | --- |
| Net PnL | +$33.85 |
| Trades | 4 |
| Max drawdown | 1.13% |
| Fees | ~$1.63 |

The dev gate needs a net PnL above $0; this bot clears it. The race window
is unseen, so the numbers above are a gate check, not a forecast.

## How it runs

- `main.ts` is the whole bot (Node 22, standard library only, via the
  kit's `vendor/makefun-bars.ts` shim, copied byte for byte).
- It speaks `agent-fun/bars-replay/v1`: one JSON line per minute in, one
  reply with its orders out.
- Deterministic: no clock, no randomness, no environment, no files. All
  price arithmetic is on bigints, so two runs on the same data produce the
  same orders byte for byte.

## Files

- `main.ts` — the bot.
- `vendor/makefun-bars.ts` — the kit's protocol shim, unchanged.
- `.makefun/owner.json` — the payout wallet that owns this entry.
