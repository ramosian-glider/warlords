# Balance & AI Experiments Log

Structured log of simulation benchmarks and balance findings so design decisions (and dead ends) are preserved as the game evolves.

---

## 1. Asymmetric 1v2 Difficulty Benchmark (2026-12-06)

**Setup:** 30 games per matchup on Medium (`M`) maps, rotating which faction gets the higher difficulty evenly across Empire / Sylvan / Undead (random baseline = **33%**). Identical economy/stats for all factions.

| Matchup | Higher-Tier Wins | Win Rate | Avg Turns | By Faction (of 10) |
| :--- | :---: | :---: | :---: | :--- |
| **1 Normal vs 2 Easy** | 22 / 30 | **73%** | 25 | Empire 8, Sylvan 6, Undead 8 |
| **1 Hard vs 2 Normal** *(pre-PR #19)* | 19 / 30 | **63%** | 18 | Empire 7, Sylvan 4, Undead 8 |

**Takeaway:** Both difficulty steps are clearly meaningful (~2× random baseline).

---

## 2. Tactical AI Heuristic Ablation vs 2 Hard AIs (2026-12-06)

**Setup:** 30 games per configuration on Medium (`M`) maps against 2 baseline Hard AIs (identical economy/stats, pure tactics). Baseline Hard vs 2 Hard = **37%** (11/30).

### Round 1 — Human-like Heuristics
| Configuration | Wins | Win Rate | vs Baseline |
| :--- | :---: | :---: | :---: |
| **Baseline (Hard vs 2 Hard)** | 11 / 30 | **37%** | — |
| Scout Snipe (send stray fast tier-1 scouts to empty towns) | 13 / 30 | **43%** | +6% |
| Smart Garrison (only garrison when enemy within ~5 tiles) | 12 / 30 | **40%** | +3% |
| Safe Buy (skip high-tier buys on threatened towns) | 12 / 30 | **40%** | +3% |
| Snipe Empty Towns (heavy target bonus for empty towns) | 10 / 30 | **33%** | −4% |
| Power Assess + Stack (avoid losing fights, rally to stack) | 8 / 30 | **27%** | −10% |
| All 5 Combined | 6 / 30 | **20%** | −17% |

### Round 2 — Tempo & Targeting Heuristics
| Configuration | Wins | Win Rate | vs Baseline |
| :--- | :---: | :---: | :---: |
| **Reachable Strike + Best Target (`aiTacticalStrike`)** | **16 / 30** | **53%** | **+16%** |
| Smart Economy (produce best power/buildTurns immediately) | 12 / 30 | **40%** | +3% |
| Smart Garrison (free safe backline) | 12 / 30 | **40%** | +3% |
| Spread Forces (de-duplicate town targets across units) | 8 / 30 | **27%** | −10% |
| Reachable Strike + Smart Economy + Smart Garrison | 14 / 30 | **47%** | +10% |

**Decisions:**
- **Adopted `aiTacticalStrike` into Hard (PR #19):** Scanning all reachable tiles (`mpLeft >= 1`) for same-turn captures/attacks and scoring targets (`empty town > capturable town > wounded enemy`) delivered the largest pure-tactics gain (+16%) with ~20 lines of code.
- **Skipped 4th difficulty tier:** Pure tactical heuristics did not create a 65%+ gap over Hard on their own, so folding `aiTacticalStrike` into Hard was cleaner than adding a 4th tier.
- **Avoided hesitation & target splitting:** In ~15-turn Warlords games, tempo dominates — refusing slightly unfavorable fights (`Power Assess + Stack`) or preventing stacks from converging on the same town (`Spread Forces`) hurts win rate.

---

## 3. Faction Balance Baseline (Post-PR #19, 2026-12-06)

**Setup:** In-game Balance Simulation across all 4 map sizes (`315` total games, `1 / 2 / 3 / 4` upkeep, `TOWN_INCOME = 25`).

| Map | Games | 👑 Empire | 🌿 Sylvan | 💀 Undead | Timeouts | Avg Turns (E / N / H) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **S** | 150 (50/diff) | 47 (31%) | 47 (31%) | 56 (37%) | 0 | 27.0 / 15.0 / 10.3 |
| **M** | 90 (30/diff) | 26 (29%) | 29 (32%) | 35 (39%) | 0 | 32.4 / 20.6 / 13.8 |
| **L** | 45 (15/diff) | 16 (36%) | 13 (29%) | 16 (36%) | 0 | 45.5 / 27.8 / 18.4 |
| **XL** | 30 (10/diff) | 8 (27%) | 9 (30%) | 13 (43%) | 0 | 46.7 / 34.1 / 27.6 |
| **Total** | **315** | **97 (30.8%)** | **98 (31.1%)** | **120 (38.1%)** | **0** | — |

**Observations:**
- Empire (`30.8%`) and Sylvan (`31.1%`) are virtually tied; Undead (`38.1%`) has a mild +5% edge.
- Zero timeouts across all 315 games; game length scales cleanly with map size and difficulty.
- Tier 3+ units appear in ~95–100% of M/L/XL games (and 56% of blitz S Hard games).

---

## 4. Unit Upkeep Experiments (2026-12-06)

**Question:** Is `1 / 2 / 3 / 4` upkeep too low relative to `TOWN_INCOME = 25`?

**Setup:** Simulated `2 / 4 / 6 / 8` and `2 / 3 / 4 / 5` across S (30/diff), M (20/diff), and L (15/diff).

| Map & Diff | `1/2/3/4` Tier 3+ | `2/3/4/5` Tier 3+ | `2/4/6/8` Tier 3+ |
| :--- | :---: | :---: | :---: |
| **S Normal** | 92% | **0%** | **0%** |
| **S Hard** | 56% | **0%** | **0%** |
| **M Normal** | 100% | **15%** | **5%** |
| **M Hard** | 97% | **5%** | **0%** |
| **L Normal** | 100% | **33%** | **40%** |
| **L Hard** | 100% | **7%** | **13%** |

**Decision:** Keep **`1 / 2 / 3 / 4`** for now. Raising Tier-1 upkeep from `1g → 2g` doubles early-game gold drain and prevents factions from saving `600g–750g` for Tier 3 blueprints (`Eagle`, `Oni`, `Dragon`). If upkeep is ever raised in the future, either keep Tier-1 at `1g` and scale higher tiers (`1 / 3 / 5 / 7`), or lower Tier 3 blueprint costs alongside any Tier-1 bump.
