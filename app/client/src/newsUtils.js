// Shared helpers for economic calendar events (ForexFactory feed shape:
// { title, country, date, impact: "High"|"Medium"|"Low"|"Holiday", forecast, previous })

export function impactColor(impact) {
  if (impact === "High") return "red";
  if (impact === "Medium") return "orange";
  return "green";
}

const EXPLAINERS = [
  [/cpi|consumer price/i,
    "The main inflation gauge. Hotter than forecast → markets price in tighter Fed policy → typically bearish indices (NQ/ES), bullish USD. Cooler → the opposite. One of the most violent releases of the month — spreads widen and stops get run in the first minutes."],
  [/non-?farm|nfp|payrolls/i,
    "Monthly US jobs report. Strong jobs → economy running hot → hawkish rates pressure. Weak jobs → rate-cut hopes but also recession fear. Expect a whipsaw in the first 1–5 minutes; many funded traders sit this one out."],
  [/fomc|federal funds|rate decision/i,
    "The Fed's rate decision and statement. Directly sets the cost of money — the single biggest scheduled mover for indices, bonds, and USD. The 2:00pm ET statement moves markets, and the 2:30pm press conference often reverses that move."],
  [/gdp/i,
    "Broad growth measure. Beats → risk-on for indices unless it stokes inflation fear. Misses → growth worry. Usually a moderate mover unless far from forecast."],
  [/ppi|producer price/i,
    "Wholesale inflation — feeds into future CPI. Same direction of impact as CPI but usually smaller moves."],
  [/unemployment claims|jobless/i,
    "Weekly layoffs pulse. Rising claims → cooling labor market → dovish. A steady drip rather than a bomb, but big surprises move indices."],
  [/retail sales/i,
    "Consumer spending health. Strong → growth confidence but hawkish risk; weak → slowdown fear. Moderate-to-strong mover for ES/NQ."],
  [/\bpmi\b|ism/i,
    "Business activity surveys. Above 50 = expansion. ISM releases (10am ET) regularly produce sharp intraday moves in indices."],
  [/consumer confidence|sentiment/i,
    "Forward-looking consumer mood. Usually a modest mover unless it surprises hard; the inflation-expectations component gets extra attention."],
  [/crude|oil inventories/i,
    "Weekly oil supply data. Directly moves CL; indices react mainly through energy stocks and inflation implications."],
  [/speaks|speech|testimony/i,
    "Central-bank speaker. Impact depends entirely on whether they surprise vs. current policy expectations — usually quiet, occasionally explosive (especially the Fed chair)."],
];

export function explainEvent(title, impact) {
  for (const [re, text] of EXPLAINERS) {
    if (re.test(title)) return text;
  }
  if (impact === "High")
    return "Red-folder event: markets often go quiet before the release, then move sharply on the print vs. forecast. Volatile spreads and slippage in the first minutes — size down or wait for the dust to settle.";
  if (impact === "Medium")
    return "Orange-folder event: can produce a tradeable move if the number deviates from forecast, but usually less violent than red-folder releases.";
  return "Green-folder event: low expected impact — markets typically absorb it without a meaningful move unless it surprises massively.";
}
