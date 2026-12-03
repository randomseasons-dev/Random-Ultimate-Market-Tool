# Random Ultimate Market Tool

A free desktop market viewer and screener for Windows (Tauri 2). No account and no API key.

## Symbol Watch
- Real-time candlestick chart (TradingView Lightweight Charts): candles, bars, hollow candles, Heikin Ashi, line, area; volume; log scale.
- Timeframes 1m, 5m, 15m, 30m, 1h, 4h, 1D, 1W, 1M. Scroll left to load older history (Binance, Vietnam).
- Search box: crypto (Binance), forex, world stocks, indices, futures (Yahoo Finance), Vietnam VNINDEX / VN30 / HOSE / HNX / UPCOM (VNDirect).
- Recent symbols and bookmarks (☆) with live prices in the side bar.
- Live updates: Binance websocket; Yahoo / VNDirect refresh every 5 s (15 s on D/W/M).

## Market Analysis
Filter columns, left to right:
1. **Market**: Crypto, Forex, US, Tokyo, China, Hong Kong, Vietnam (VNINDEX), Korea, India, London, Germany.
2. **Sort by**: common values (volume, value traded, volatility, price, change %, relative volume, market cap, week).
3. to 9. **Seven criteria picked for that market** (for example turnover, % of ATH and circulating supply for crypto; ATR %, ADX and 52-week position for forex; P/E, ROE, margins and dividends for stocks). Each shows its top 3.
10. **Selected**: the chosen row with a **View** button.

Every choice sorts the table from high to low. **View** (or a double-click) opens the symbol on the Symbol Watch tab.

Screener data: TradingView scanner (public endpoint, delayed by the exchange rules).

## Build
`build.bat` (needs the Visual Studio C++ tools and Node.js). The output goes to `src-tauri\target\release`.
