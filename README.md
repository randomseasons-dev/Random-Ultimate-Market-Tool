# Random Ultimate Market Tool

A free market viewer and screener for Windows and Android (Tauri 2). No account and no API key.

## Symbol Watch
- Real-time chart (TradingView Lightweight Charts): candles, bars, hollow candles, Heikin Ashi, line, area; volume; log scale — all in the **Chart** menu, with 18 colour schemes (one follows the app theme; MT5-style Yellow/Green on Black, Black/Color on White, dark and light trading schemes, Ocean, Solarized, Nord, Neon, High Contrast, See-through and more).
- **1 to 4 chart windows** (status bar): side by side, stacked, three columns, one big + two, or 2 × 2. Drag the dividers to resize; "Equal sizes" resets them. Click a window to make it the one the toolbar works on.
- **App colour themes** (🎨): 12 themes, backgrounds as solid colour, gradient, blended colours or patterns (stripes, dots, grid, checker, waves, grain), see-through panels.
- **CPU saver** (on by default): charts redraw every 1 s on 1m, 5 s on 2m–15m, 10 s on 30m–4h, 60 s on 1D and longer; windows you are not using at half speed; nothing while the app is minimised. All TradingView charts share one connection.
- 19 timeframes from 1m to 1M (1m 2m 3m 5m 10m 15m 30m 45m 1h 2h 3h 4h 6h 8h 12h 1D 3D 1W 1M). The ⚙ button picks which ones show in the bar. A timeframe a source does not offer is built from smaller candles.
- Drawing tools (left bar, MT5-style): crosshair measure, vertical and horizontal line, trend line, ray, equidistant channel, Fibonacci retracement, rectangle, arrow, text, and signs (thumbs up/down, arrows, stop, check, left/right price labels, buy, sell). The colour box sets colour, thickness and line type. Click a drawing to move it or its points, change its style, or remove it (Delete key). Choose which tools show in the bar. Hovering any drawing shows its numbers: price change, range, bar count, channel width, and the price and time of each point. Drawings are saved per symbol.
- Scroll left to load older history.
- **One search over every source.** The same symbol from different sources is listed once per source, so you can pick the feed you want:
  - **TradingView live feeds**: brokers and exchanges such as OANDA, Pepperstone, FXCM, Forex.com, IC Markets, Saxo, Capital.com, plus world stock exchanges and indices.
  - **Crypto exchanges**: Binance, Binance Futures, Bybit, Bybit Perp, OKX, OKX Perp, Bitget, Bitget Futures, Gate, Gate Futures, MEXC Futures, KuCoin Futures, Kraken, Coinbase, Hyperliquid. Gold appears as XAU perpetuals and as the XAUT / PAXG gold tokens.
  - **Yahoo Finance** (forex, stocks, futures) and **VNDirect** (VNINDEX, VN30, HOSE, HNX, UPCOM).
- **Favorites**: the ☆ next to the symbol name on each chart adds or removes it. "＋ List" makes named lists inside Favorites; drag symbols into them, drag a list head to reorder, click it to collapse. ◀ hides the whole side panel. Recent symbols are below, all with live prices.

## Market Analysis
Filter columns, left to right:
1. **Market**: Crypto, Forex, US, Tokyo, China, Hong Kong, Vietnam (VNINDEX), Korea, India, London, Germany.
2. **Sort by**: common values (volume, value traded, volatility, price, change %, relative volume, market cap, week).
3. to 9. **Seven criteria picked for that market** (for example turnover, % of ATH and circulating supply for crypto; ATR %, ADX and 52-week position for forex; P/E, ROE, margins and dividends for stocks). Each shows its top 3.
10. **Selected**: the chosen row with a **View** button.

Every choice sorts the table from high to low. The ▲ button shows the symbol list full size. **View** (or a double-click) opens the symbol on the Symbol Watch tab.

Screener data: TradingView scanner. **View** opens the symbol on its TradingView live feed (with Yahoo / VNDirect as the fallback).

The TradingView feeds and scanner are public, unofficial endpoints: they may change or stop working at any time, and some exchanges' data is delayed.

## Android
The same app with a phone layout; it needs Android 7 or newer. Favorites, Chart, Market, Draw and Theme are in the bottom bar; the timeframe bar scrolls sideways and its ⚙ button picks what it shows. Each device keeps its own favorites and drawings.

Chart gestures: drag = move, pinch sideways = time zoom, pinch up/down = price zoom, drag a scale = stretch it, double tap = automatic view, press and hold = crosshair. Tap a drawing to select it and see its numbers, then drag it or its points. Favorites: press and hold, then drag.

The connections close when the app leaves the screen and open again when it returns.

## Build
`build.bat` (needs the Visual Studio C++ tools and Node.js). The output goes to `src-tauri\target\release`.

Android: `build-android.bat` (needs the Android SDK, NDK and a signing key described in `src-tauri/gen/android/keystore.properties`).
