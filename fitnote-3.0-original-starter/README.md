# FitNote 3.0 — Clean Local Starter

## How to open FitNote 3.0 on your computer
1. Copy your existing `assets/` folder (`market-catalog.json`, `sg-catalog.json`, `verified-size-data.json`) into `fitnote-3.0/assets/`.
2. Copy `privacy.html`, `terms.html`, and `sizing-methodology.html` into `fitnote-3.0/` if you want the draft policy links to work.
3. On Windows, double-click **`Start_FitNote_3.0.bat`**.
   Or open a terminal inside `fitnote-3.0/` and run:
   ```
   python -m http.server 8000
   ```
4. Open **http://localhost:8000** in your browser.

## What is new in FitNote 3.0
- **Browse-first, uncluttered homepage:** No form blocking new visitors.
- **Featured 3-Item Verified Pilot shelf** at the top so shoppers see real checked size comparisons immediately.
- **Clear status badges** on every product card: *Verified chart*, *Retailer guide only*, or *No chart yet*.
- **Separate Admin Review page** (`admin.html`) to preview CSV/JSON uploads and check missing data.
- **Bug fixes:** Consistent safety checks on all retailer links, cleaned fabric spacing, and unified FitNote 3.0 branding.
