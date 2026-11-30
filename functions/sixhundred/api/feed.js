// The game's news feed, served at /sixhundred/api/feed (the Worker forwards the full /sixhundred/ path to Pages, so
// the file sits under functions/sixhundred/). It merges three sources into one JSON reply:
//   news      space headlines from the Spaceflight News API, which only collects space outlets
//   launches  the next launches from Launch Library 2, written once a day to the repo's data branch by
//             .github/workflows/launches.yml (Launch Library refuses Cloudflare's shared addresses)
//   stocks    the day's closes, written once a weekday to the data branch by .github/workflows/stocks.yml
// Each source is cached at Cloudflare on its own schedule, so however many people play, a source is asked at most
// once per period. A source that fails is left out; the game falls back to its own items for whatever is missing.
const SOURCES = {
  news: { url: 'https://api.spaceflightnewsapi.net/v4/articles/?limit=30&ordering=-published_at', ttl: 1800 },
  // the data branch by its full ref, not just `data/`: the short form went on answering 404 after the branch was made
  launches: { url: 'https://raw.githubusercontent.com/SiddharthVarma/600/refs/heads/data/launches.json', ttl: 3600 },
  stocks: { url: 'https://raw.githubusercontent.com/SiddharthVarma/600/refs/heads/data/stocks.json', ttl: 3600 },
};
// headlines that aren't news: the daily astronomy picture
const NOT_NEWS = /^APOD:/;

// only answers that worked are kept; a failure (a rate limit, a missing file) is asked again next time rather than
// cached for the whole period
async function get({ url, ttl }) {
  const r = await fetch(url, {
    cf: { cacheTtlByStatus: { '200-299': ttl, '300-599': 0 }, cacheEverything: true },
    headers: { 'User-Agent': 'sixhundred-feed (https://varmasiddharth.com/sixhundred/)' },
  });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

export async function onRequestGet() {
  const [news, launches, stocks] = await Promise.allSettled(Object.values(SOURCES).map(get));
  const now = Date.now(), out = { generated: new Date(now).toISOString() };
  if (news.status === 'fulfilled')
    out.news = news.value.results
      .filter(a => !NOT_NEWS.test(a.title))
      .slice(0, 15)
      .map(a => ({ title: a.title, site: a.news_site, url: a.url, at: a.published_at }));
  // the list is up to a day old, and Launch Library keeps launches in it for a while after lift-off: drop those gone
  if (launches.status === 'fulfilled')
    out.launches = launches.value.launches.filter(l => Date.parse(l.at) > now).slice(0, 5);
  if (stocks.status === 'fulfilled') out.stocks = stocks.value.stocks;
  return Response.json(out, { headers: { 'Cache-Control': 'public, max-age=600' } });
}
