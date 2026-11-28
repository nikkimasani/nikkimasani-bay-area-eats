# Bay Area Eats — Food Lovers Card 💳🦐

Where to use the [Bay Area Houston Food Lovers card](https://bayareahoustonfoodlovers.com/the-card/), from Pearland and Clear Lake down to Galveston. A sister app to Inner Loop Eats.

- **Pick** — choose a mood (seafood & Cajun, Tex-Mex, by the water, biggest discount…), towns, party size and extras, then 🎲 *Pick for me* or 📍 *Near*. Warns when your party is bigger than a spot's guest limit.
- **Map** — an isometric diorama of the whole bay. Zoomed out: one badge per town with the count and best discount. Zoom in: streets, houses, trees and every card spot as a little storefront with its % pin. Locals with plumbobs walk to the spots they're craving (tap one), cars run I-45 and SH 146, boats drift around the bay, the Kemah Boardwalk wheel turns. Day/night follows the clock (🌗 to switch).
- **Week** — plans a different spot for each night you choose, spreading out towns and cuisines; 🔒 keep, 🔄 swap.
- **Browse** — search and filter by town, cuisine and favorites; sort by discount or distance.
- **Card** — validity countdown from the month you bought it, a savings log that shows when the $30 card has paid for itself, and a passport of spots you've tried. Export/import your data.
- **Ask** — optional Claude picks (set `ANTHROPIC_API_KEY`).

Everything you log stays in your browser (localStorage).

## Data
| File | What | Updated |
|---|---|---|
| `public/places.json` | every card spot: town, address, offer, %, guest limit, exclusions, cuisines, coordinates | daily by GitHub Actions (`scripts/refresh.mjs`) |
| `data/overrides.json` | hand fixes keyed by listing slug, e.g. `{"aki-sushi-ramen": {"lat": 29.49, "lng": -95.1}}` | by hand |
| `data/refresh-report.json` | what the last refresh found and which spots are missing an address, offer or map spot | each refresh |
| `data/geocode-cache.json` | address → coordinates (US Census geocoder, Nominatim fallback) | each refresh |

Run it yourself: `node scripts/refresh.mjs` (Node 20+, no dependencies), or **Actions → Refresh card spots → Run workflow**. The repo ships with the first 24 listings until the first refresh runs.

## Deploy
Static site, no build step — output directory is `public/`.
- **Vercel**: import the repo; `vercel.json` sets `outputDirectory: public`. `api/ask.js` powers the Ask tab when `ANTHROPIC_API_KEY` is set.
