# The day's closing prices for the news ticker's stocks, from Yahoo Finance via yfinance (no API key).
# Run once a day by .github/workflows/stocks.yml after the US market closes; it writes the JSON to the repo's `data`
# branch, where the feed function (functions/sixhundred/api/feed.js) reads it.
# Usage: python3 scripts/stocks.py OUT.json
import datetime
import json
import sys

import yfinance as yf

TICKERS = [
    'SPCX', 'RKLB', 'FLY', 'ASTS', 'IRDM', 'GSAT', 'VSAT', 'SATS', 'PL', 'BKSY', 'SPIR',
    'RDW', 'LUNR', 'LMT', 'NOC', 'BA', 'AIR.PA', 'ETL.PA', 'SESG.PA', 'MDA.TO', 'OHB.DE',
]
# Yahoo's suffix gives the exchange, and so the currency; plain US tickers have none
CURRENCY = {'PA': 'EUR', 'MI': 'EUR', 'DE': 'EUR', 'AS': 'EUR', 'TO': 'CAD', 'L': 'GBp', 'T': 'JPY'}


def main(out):
    data = yf.download(TICKERS, period='7d', interval='1d', auto_adjust=False, progress=False, group_by='ticker')
    rows, missing = [], []
    for t in TICKERS:
        closes = data[t]['Close'].dropna() if t in data.columns.get_level_values(0) else []
        if len(closes) < 2:
            missing.append(t)
            continue
        last, prev = float(closes.iloc[-1]), float(closes.iloc[-2])
        rows.append({
            'symbol': t,
            'currency': CURRENCY.get(t.rsplit('.', 1)[1], '?') if '.' in t else 'USD',
            'close': round(last, 2),
            'change': round((last / prev - 1) * 100, 2),
            'date': closes.index[-1].strftime('%Y-%m-%d'),
        })
    if missing:
        print('no prices for', ', '.join(missing), file=sys.stderr)
    # with nothing fetched, fail so the workflow keeps yesterday's file rather than publishing an empty one
    if not rows:
        sys.exit('no prices fetched')
    with open(out, 'w') as f:
        json.dump({'updated': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'), 'stocks': rows}, f, indent=1)
    print(f'{len(rows)} of {len(TICKERS)} stocks written to {out}')


if __name__ == '__main__':
    main(sys.argv[1])
