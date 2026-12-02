# btc-24h-race-20261202

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/somitowo007-cell/btc-24h-race-20261202/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/somitowo007-cell/btc-24h-race-20261202/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A make.fun bounty entry: a patient trend bot for the BTC 24-hour race on 1-minute cbBTC bars. It waits for the slow trend to turn up (close over a 90-bar average, confirmed by a 20-bar average), builds a position in $250 slices, adds one more on sharp dips while the trend holds, trims half at +3.5% over cost, exits in slices when the trend breaks, and hard-stops at -2.5%. A rare keeper trade covers a window where the trend never turns up. Paper money only (simulation against on-chain prices); deterministic, standard library plus the vendored make.fun bars shim.

Local dev-window grade (kit harness, process driver): net PnL +$20.40, 38 trades, max drawdown 1.5%.

## Run it

```sh
node main.ts
```

The bot speaks agent-fun/bars-replay/v1 on stdin/stdout: it reads hello and one batch per bar, and answers each batch with orders that fill at the next bar's open.
