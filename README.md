# Random Ultimate Market Tool

A free desktop market viewer and screener for Windows (Tauri 2). No account and no API key.

## Symbol Watch
- Real-time chart (TradingView Lightweight Charts): candles, bars, hollow candles, Heikin Ashi, line, area; volume; log scale.
- 19 timeframes from 1m to 1M (1m 2m 3m 5m 10m 15m 30m 45m 1h 2h 3h 4h 6h 8h 12h 1D 3D 1W 1M). The ⚙ button picks which ones show in the bar. A timeframe a source does not offer is built from smaller candles.
- Drawing tools: trend line, ray, horizontal and vertical line, rectangle, parallel channel, Fibonacci retracement, arrow, text. Click a drawing to move it, change its colour, width and style, or remove it (Delete key). Drawings are saved per symbol.
- Scroll left to load older history.
- **One search over every source.** The same symbol from different sources is listed once per source, so you can pick the feed you want:
  - **TradingView live feeds**: brokers and exchanges such as OANDA, Pepperstone, FXCM, Forex.com, IC Markets, Saxo, Capital.com, plus world stock exchanges and indices.
  - **Crypto exchanges**: Binance, Binance Futures, Bybit, Bybit Perp, OKX, OKX Perp, Bitget, Bitget Futures, Gate, Gate Futures, MEXC Futures, KuCoin Futures, Kraken, Coinbase, Hyperliquid. Gold appears as XAU perpetuals and as the XAUT / PAXG gold tokens.
  - **Yahoo Finance** (forex, stocks, futures) and **VNDirect** (VNINDEX, VN30, HOSE, HNX, UPCOM).
- Recent symbols and bookmarks (☆) with live prices in the side bar.

## Market Analysis
Filter columns, left to right:
1. **Market**: Crypto, Forex, US, Tokyo, China, Hong Kong, Vietnam (VNINDEX), Korea, India, London, Germany.
2. **Sort by**: common values (volume, value traded, volatility, price, change %, relative volume, market cap, week).
3. to 9. **Seven criteria picked for that market** (for example turnover, % of ATH and circulating supply for crypto; ATR %, ADX and 52-week position for forex; P/E, ROE, margins and dividends for stocks). Each shows its top 3.
10. **Selected**: the chosen row with a **View** button.

Every choice sorts the table from high to low. **View** (or a double-click) opens the symbol on the Symbol Watch tab.

Screener data: TradingView scanner. **View** opens the symbol on its TradingView live feed (with Yahoo / VNDirect as the fallback).

The TradingView feeds and scanner are public, unofficial endpoints: they may change or stop working at any time, and some exchanges' data is delayed.

## Build
`build.bat` (needs the Visual Studio C++ tools and Node.js). The output goes to `src-tauri\target\release`.
