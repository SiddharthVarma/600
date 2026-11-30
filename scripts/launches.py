# The next launches for the news ticker's COMING UP items, from Launch Library 2 (The Space Devs; free, no key).
# Run once a day by .github/workflows/launches.yml; it writes the JSON to the repo's `data` branch, next to the stock
# prices, where the feed function (functions/sixhundred/api/feed.js) reads it. Fetched here rather than by the feed
# itself because Launch Library limits each address to 15 requests an hour, and Cloudflare's shared addresses are
# always over it.
# Usage: python3 scripts/launches.py OUT.json
import datetime
import json
import sys
import urllib.request

URL = 'https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=10&mode=list'


def main(out):
    req = urllib.request.Request(URL, headers={'User-Agent': 'sixhundred-feed (https://varmasiddharth.com/sixhundred/)'})
    with urllib.request.urlopen(req, timeout=30) as r:
        results = json.load(r)['results']
    # the feed and the ticker drop any whose time has passed, so a day-old list still only shows what's to come
    launches = [{'name': l['name'], 'at': l['net'], 'status': (l.get('status') or {}).get('abbrev')} for l in results]
    # with nothing fetched, fail so the workflow keeps yesterday's file rather than publishing an empty one
    if not launches:
        sys.exit('no launches fetched')
    with open(out, 'w') as f:
        json.dump({'updated': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'), 'launches': launches}, f, indent=1)
    print(f'{len(launches)} launches written to {out}')


if __name__ == '__main__':
    main(sys.argv[1])
