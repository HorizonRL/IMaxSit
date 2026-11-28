# Sightline: the best seat in any IMAX theatre

Pick any of ~1,500 IMAX theatres worldwide (search by country, city or cinema), then sit in any seat:
a 360° first-person view from human eye height, plus a 0–100 ranking of every seat.
Within a country, theatres are ranked against each other.

```
npm install
npm run dev     # local dev server
npm test        # geometry, scoring and data tests
npm run build   # static site in dist/
```

## Deploying
`.github/workflows/deploy.yml` tests, builds and publishes `dist/` to GitHub Pages on every push to `main`
(repo Settings → Pages → Source: GitHub Actions). The build uses relative paths, so it works at
`user.github.io/` or `user.github.io/<repo>/`.

## How seats are scored
Each seat is scored from its real geometry (the screen surface sampled from the seat's eye point):

| Factor | Weight | Measures |
|---|---|---|
| Immersion | 32% | Horizontal/vertical angle the image fills (ideal ≈ 72° wide on flat screens) |
| Neck comfort | 20% | Elevation to the image centre and top edge |
| Centring | 20% | Head turn + off-axis keystone skew (dome: distance from projection centre) |
| Sound field | 14% | Distance from the mix's tuned listening position |
| Clear sightline | 14% | C-value: clearance of your line to the image bottom over the eyes in front |

**Theatre rating** (for comparing venues): 50% physical screen size, 30% best-seat score,
20% share of seats scoring 80+.

## Data
The theatre list (`src/data/imax-venues.json`) comes from the
[LF Examiner theatre directory](https://lfexaminer.com/theaters/) and is a few years old.
Refresh it with:

```
curl -sL https://lfexaminer.com/theaters/ -o lfe.html
npm run venues:import -- lfe.html
npm run venues:score
```

Seat layouts are modelled from each theatre's screen size and capacity. They are not official seating charts.

*Unofficial project. Not affiliated with or endorsed by IMAX Corporation. IMAX® is a trademark of IMAX Corporation.*
