# Daily Breaker

Crypto futures signals site for the **Daily Break** strategy: live charts with drawing tools, the strategy's
zones and SHORT / SL / TP1 / TP2 drawings on live candles, a signal log, alerts, a members' chat and an owner console.

**To put it online for free, follow [SETUP.md](SETUP.md).**

## How it is built

| Part | What it uses (all free) |
| --- | --- |
| Website | Next.js on Vercel (Hobby plan) |
| Live prices and candles | MEXC futures public API (same feed as MEXC:xxxUSDT.P on TradingView, via the /api/mexc relay), falling back to Binance futures, Bybit, then Binance spot data |
| Charts | TradingView Lightweight Charts, plus our own SVG layer for drawings and strategy overlays |
| Accounts, chat, signal log, alerts | Supabase (free plan), with live updates |
| Scanner timer | cron-job.org calling `/api/scan` every 5 minutes (Vercel's own cron runs once a day as a backup) |

## The strategy port

`src/lib/engine/dailyBreak.ts` is a TypeScript port of `daily-break-v2.pine`. It runs in the browser for the
chart and on the server for the scanner, on closed candles only. Differences from the Pine script, on purpose:

- **Trades are no longer ended by the drawing length.** In Pine, "Position box length" (24 candles) also closed
  trades. Here a trade runs until the stop or target. An optional time limit exists (`maxHoldBars`, off by default).
- **Honest exit names.** Pine's "Fixed 2R" really closes 50% at 1R, moves the stop to entry and closes the rest at
  2R. That is the default here and is called exactly that. A true "whole position at 2R" exit is also available.
- **24h delta with full history.** Pine estimated buy-minus-sell volume from 1-minute candles that TradingView only
  keeps for a short time (and let the filter pass when data was missing). Here it is worked out from the
  strategy's own candles for every trade: from MEXC candles it uses the same candle-shape estimate as the
  script; on the Binance fallback it uses Binance's real taker-buy volume.
- **BTC trend counts in every score**, including the all-modes list.
- Every trade is tracked on its own, so the signal log keeps all of them.

The scanner only saves trades found **after its first run**, so the track record is forward-only.

Check the engine on a saved candle file: `npm run test:engine -- <tradingview-ohlcv-columns.json>`.

## Local development

```bash
npm install
cp .env.example .env.local   # optional: add Supabase keys to switch on accounts
npm run dev
```

Without Supabase keys the site runs in **test mode**: everything is open and signals are worked out live.

Not financial advice. Crypto futures are high risk.
