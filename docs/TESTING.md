# Testing and iteration

Run `npm test` (8 tests) and `npm run validate`. NOAA values were retrieved on 10 December 2026 and are stored in `data/`.

## 1. Is our offline tide math right?
| Check | n | Mean height error | Worst | Mean time error |
|---|---|---|---|---|
| NOAA high/low predictions, San Francisco, Nov 2026 | 116 | 0.04 ft | 0.09 ft | 2 min |
| Pillar Point lows quoted by two independent pages | 10 | 0.07 ft | 0.08 ft | under 2 min |

## 2. How wrong was the table? (San Francisco, Nov 2026, UTC dates)
- Measured minus predicted at 115 highs and lows: mean +1.22 ft, range +0.71 to +2.11 ft
- Low tides above the prediction: 58 of 58
- "Minus tides" predicted: 17. Measured below zero: 5
- Point Reyes agrees: +1.22 ft, against +1.19 ft in San Francisco for the same days (16 to 30 Nov)

## 3. Does the offset hold long enough to be useful?
Each low tide is estimated using only measurements that existed at forecast time. The replay averages the residuals of the highs and lows in the previous 25 hours; the app averages hourly readings over the same span. It is a stand-in, not the identical estimator.

| Lead | Tide table mean error | With measured offset | n |
|---|---|---|---|
| 1 day | 1.16 ft | 0.21 ft | 55 |
| 3 days | 1.16 ft | 0.28 ft | 51 |
| 1 week | 1.18 ft | 0.38 ft | 43 |

One month at one gauge during a strong El Niño. In a calm month the offset would be near zero and the gain small.

## 4. Browser checks
Rendered in headless Chromium at 1440×900 and 390×844 with no script errors. No test on a physical phone has been done yet.

## What we changed after testing
| Found | Fix |
|---|---|
| The tide library's point query snaps to a 10-minute grid, which put up to 0.12 ft of error into readouts | Interpolate between grid points; a test now compares the fast sampler with the exact value |
| The first backtest included a "0 hours ahead" row that used the very tide it was predicting | Removed; a test now proves no future data can leak in |
| Sky shader failed to compile, leaving a blank backdrop | Fixed the include placement |
| Labels slid under the water-level box | Boxes are now reserved space in the label layout |
| A November chart label read "Nov 31" because of a time-zone shift | Chart uses UTC dates and says so |
| On phones the visit verdict sat below the day picker | Reordered so the verdict follows the 3D view and time slider |
| Independent AI review: negative offsets broke the slider and comparison wording | Slider covers −1 to +3 ft; wording follows the sign |
| Same review: shared links did not scroll to their day; bad dates and times were accepted | Strip scrolls; links are validated |
| Same review: a saved measurement could look current weeks later | Its age is shown |
| Same review: calendar entry left out the walk back; times not labelled | Fixed; times marked Pacific |
