# Technical Design Document: *Lords of Ilduria*

## 1. Overview & Architectural Principles
* **Target Platform:** Mobile-first web browsers (portrait orientation primary, responsive touch controls).
* **Packaging:** Standalone, single-file `.html` containing all CSS, JavaScript, game data tables, rendering engine, AI, and embedded unit test suite. Zero external runtime dependencies.
* **Design Philosophy:**
  * **Data-Driven Tables:** All unit definitions, faction rosters, terrain movement costs, terrain combat modifiers, and production schedules are stored in declarative configuration tables (`CONFIG.*`).
  * **Event / Hook System:** Game mechanics communicate via a lightweight publish/subscribe hook system (`Hooks.on(event, fn)` / `Hooks.emit(event, payload)`), keeping core combat, movement, AI, UI rendering, and test assertions cleanly decoupled.
  * **Deterministic & Pure Core:** All state mutations operate on a single serializable `gameState` object, enabling trivial JSON save/load, undo/replay debugging, and headless unit testing.

---

## 2. Core Data Tables (`CONFIG`)

### 2.1 Terrain Definitions (`CONFIG.TERRAIN`)
Each map tile has a `terrain` key, movement cost (in MP), and visual representation.

| ID | Name | Base Color | Move Cost (MP) | Combat Notes |
| :--- | :--- | :--- | :--- | :--- |
| `PLAINS` | Plains | `#8bc34a` | `2` | Baseline terrain; cavalry bonus. |
| `WOODS` | Woods | `#388e3c` | `3` | High defense for Elves/Beasts; cavalry penalty. |
| `MOUNTAINS` | Mountains | `#78909c` | `5` | High defense; impassable to heavy cavalry unless flying. |
| `SNOW` | Snow | `#eceff1` | `4` | Movement penalty for non-adapted units; Undead/Frost bonus. |
| `TOWN` | Town | `#d7ccc8` | `2` | Overlay structure on a tile. Defender always strikes first. |

### 2.2 Factions & Unit Rosters (`CONFIG.FACTIONS` & `CONFIG.UNITS`)
All units use single-codepoint people/creature emojis. Each faction has 5 unit tiers (Scout, Core Infantry, Heavy/Elite, Cavalry, Apex/Flyer).

#### Faction A: The Crown Empire (`EMPIRE`) — Color: `#1976d2`
| Unit ID | Emoji | Name | Cost (Buy Prod.) | Build Turns | Max HP | ATK | DEF | Max MP | Traits / Hooks |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `EMP_SCOUT` | 🥷 | Shadow Scout | `100` | `1` | `10` | `3` | `2` | `14` | `WOODS_STRIDE` (MP cost -1 in Woods) |
| `EMP_GUARD` | 💂 | Royal Guard | `150` | `1` | `14` | `4` | `5` | `10` | `TOWN_DEFENDER` (+2 DEF in Towns) |
| `EMP_PALADIN` | 🦸 | Paladin | `350` | `2` | `20` | `7` | `7` | `8` | `HOLY_AURA` (+1 ATK to band allies vs Undead) |
| `EMP_KNIGHT` | 🏇 | Heavy Knight | `400` | `3` | `22` | `8` | `6` | `12` | `CHARGE` (+2 ATK on Plains), `NO_MOUNTAIN` |
| `EMP_EAGLE` | 🦅 | Giant Eagle | `600` | `4` | `24` | `9` | `6` | `16` | `FLYING` (All terrain MP cost = 2) |

#### Faction B: Sylvan Covenant (`SYLVAN`) — Color: `#2e7d32`
| Unit ID | Emoji | Name | Cost (Buy Prod.) | Build Turns | Max HP | ATK | DEF | Max MP | Traits / Hooks |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `SYL_PIXIE` | 🧚 | Forest Pixie | `100` | `1` | `8` | `3` | `3` | `14` | `FLYING` |
| `SYL_ELF` | 🧝 | Sylvan Archer | `160` | `1` | `12` | `5` | `4` | `10` | `WOODS_MASTER` (+1 ATK, +1 DEF in Woods) |
| `SYL_TROLL` | 🧌 | Moss Troll | `360` | `2` | `26` | `7` | `6` | `8` | `REGENERATE` (+2 HP at start of owner's turn) |
| `SYL_UNICORN` | 🦄 | Unicorn | `420` | `3` | `20` | `8` | `7` | `14` | `WOODS_STRIDE`, `PLAINS_BONUS` (+1 ATK) |
| `SYL_DRAGON` | 🐉 | Emerald Dragon | `750` | `5` | `32` | `11` | `9` | `16` | `FLYING`, `MOUNTAIN_HOME` (+2 DEF in Mountains) |

#### Faction C: Blight Legion (`UNDEAD`) — Color: `#6a1b9a`
| Unit ID | Emoji | Name | Cost (Buy Prod.) | Build Turns | Max HP | ATK | DEF | Max MP | Traits / Hooks |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `UND_BAT` | 🦇 | Dread Bat | `90` | `1` | `9` | `4` | `2` | `14` | `FLYING` |
| `UND_SKEL` | 💀 | Skeleton | `120` | `1` | `13` | `4` | `4` | `10` | `SNOW_WALKER` (MP cost = 2 in Snow) |
| `UND_GHOUL` | 🧟 | Rotting Ghoul | `300` | `2` | `24` | `7` | `6` | `8` | `SNOW_BONUS` (+2 ATK, +2 DEF in Snow) |
| `UND_WOLF` | 🐺 | Dire Wolf | `350` | `2` | `18` | `8` | `5` | `14` | `PACK_HUNTER` (+1 ATK per friendly wolf in band) |
| `UND_DEMON` | 👹 | Abyssal Oni | `700` | `4` | `30` | `11` | `8` | `10` | `MOUNTAIN_STRIDE` (MP cost = 2 in Mountains) |

### 2.3 Terrain Modifier Table (`CONFIG.TERRAIN_MODS`)
Applied dynamically during movement and combat calculations via table lookup, overridden or extended by unit trait hooks.

```javascript
TERRAIN_MODS: {
  PLAINS:    { defaultAtk: 0, defaultDef: 0 },
  WOODS:     { defaultAtk: 0, defaultDef: 1 },
  MOUNTAINS: { defaultAtk: 0, defaultDef: 2 },
  SNOW:      { defaultAtk: -1, defaultDef: 0 },
  TOWN:      { defaultAtk: 0, defaultDef: 2, firstStrike: true }
}
```

### 2.4 XP & Veterancy Table (`CONFIG.XP_LEVELS`)
Units gain XP for surviving combat (`+10 XP` per battle participated, `+15 XP` bonus for landing a killing blow).

| Level | XP Threshold | Stat Bonus | Badge Indicator |
| :--- | :--- | :--- | :--- |
| `1` | `0` | Base Stats | None |
| `2` | `25` | `+1 ATK`, `+1 DEF`, `+2 MaxHP` | `Lv2` |
| `3` | `60` | `+2 ATK`, `+2 DEF`, `+4 MaxHP` | `Lv3` |
| `4` | `110` | `+3 ATK`, `+3 DEF`, `+6 MaxHP` | `Lv4` |

---

## 3. Game Mechanics & Rules Engine

### 3.1 Procedural Map Generation (`MapGen`)
* **Map Sizes (`CONFIG.MAP_SIZES`):** Selectable in the New Game setup modal (`M` default):
  * `S` (Small): `16 × 22`, `12–15` towns, `minDist = 4`
  * `M` (Medium): `20 × 28`, `18–22` towns, `minDist = 5`
  * `L` (Large): `26 × 36`, `26–32` towns, `minDist = 6`
  * `XL` (Extra Large): `32 × 44`, `36–44` towns, `minDist = 7`
* **Generation Pipeline:**
  1. Seeded 2D value/simplex noise generates elevation (`MOUNTAINS` > `0.75`, `PLAINS`/`WOODS` middle, `SNOW` at extreme north/south latitudes or high elevation).
  2. **Town Placement:** Places `12–16` towns across valid non-mountain tiles with a minimum Manhattan/Euclidean distance constraint (`minDist = 4`) so towns are evenly distributed.
  3. **Starting Positions:** Selects 3 maximally separated towns (farthest-point sampling) and shuffles faction assignment using the seeded RNG. Each starting town begins with `1` Tier-1 Scout and `1` Tier-2 Core Infantry unit, with Tier-2 Core Infantry unlocked and active in its production queue. All remaining neutral towns spawn `1` hidden `NEU_MILITIA` unit.
  4. **Connectivity Guarantee:** Runs a flood-fill/A* check from each starting town to ensure no town is isolated by impassable terrain.

### 3.2 Movement, Bands & Stacking (`MovementSystem`)
* **Tile Capacity:** Up to `6` friendly units can occupy a single tile.
* **Banding & Disbanding:**
  * Each unit has an individual `bandId` (or `null` if ungrouped).
  * **Band Action:** Groups selected friendly units on the same tile into a shared `bandId`. When a band moves, it moves together at the **lowest remaining MP** among its members, paying the **highest terrain MP cost** required by any member on each step.
  * **Disband Action:** Clears `bandId` for selected units (or splits a subset out), allowing individual units with remaining MP to move independently. If combat or bankruptcy reduces a band to `1` surviving unit, its `bandId` is automatically cleared so it becomes a singleton.
* **Pathfinding & Next-Unit Cycling:**
  * Tapping a unit/band computes reachable tiles via Dijkstra's algorithm and highlights valid destination tiles.
  * Tapping a reachable tile moves the unit/band step-by-step along the shortest path.
  * **Next Unit Button:** Cycles focus to the next friendly unit/band with `mp > 0` that has not been marked `skip/wait` for the turn.

### 3.3 Combat Resolution (`CombatSystem`)
* **Initiation:** Long-pressing an adjacent or reachable hostile unit/band or enemy/neutral town automatically moves to the best adjacent tile (if needed) and initiates combat if the attacker has `mp >= 1` (attacking costs `2 MP` or all remaining MP if `< 2`).
* **Town Defense Rule:** Neutral towns spawn `1` neutral militia unit (`NEU_MILITIA`) at map generation, hidden on the map and bottom HUD until the town is first attacked (`revealed = true`). If both the attacker and militia die in a mutual kill, the militia does not respawn and the town remains undefended. Towns themselves do not have HP.
* **Turn-Based Dice Simulation:**
  1. **Combatants Lineup:** Attacker stack (`A[]`) and Defender stack (`D[]`) are ordered by unit role (frontline infantry/cavalry first, heroes/flyers/ranged behind).
  2. **Initiative & Simultaneous Exchange:** Emit `onCombatInit` hook. If Defender is inside a `TOWN` tile, Defender gets **First Strike on Round 1 only** (attacker counter-strikes if it survives). All open-field rounds and Round 2+ in Towns resolve **simultaneously**.
  3. **Dice Exchange Loop (1v1 Duel until one unit dies, then next unit steps up on the next round):**
     * Compute effective `ATK` and `DEF` each round by querying `CONFIG.TERRAIN_MODS` and firing `onCalculateCombatStats` hooks (`CHARGE` applies on Round 1 only; `PACK_HUNTER` and `HOLY_AURA` scale from living `hp > 0` allies).
     * Roll `1d6` per point of `ATK` (hits on `4+`) vs `1d6` per point of `DEF` (blocks on `5+`), dealing `Math.max(1, atkHits - defBlocks)` damage per strike so combat never stalemates (no round cap).
     * Emit `onCombatRound` hook (records dice rolls for the battle replay modal).
  4. **Resolution:**
     * Surviving units receive XP via `onUnitGainXP` hook.
     * If all defenders are defeated and at least one attacker survives, the surviving attacking unit/band advances onto the defender's tile (and captures the town if it was a town tile).

### 3.4 Economy & Town Production (`EconomySystem`)
* **Income:** Each owned town generates `+25 Gold` per turn (plus optional variance `20–35 Gold` assigned per town at map generation).
* **Unit Upkeep & Bankruptcy:**
  * Every active unit deducts a flat per-turn upkeep at the start of its owner's turn on a flattened scale (`1g` Tier 1, `1g` Tier 2, `2g` Tier 3, `3g` Tier 4, `4g` Tier 5; `0g` for neutral militia), rewarding upgrades to elite units while capping runaway swarms.
  * If total upkeep exceeds town income, the deficit is drawn from the treasury. If the treasury drops below `0`, it floors at `0` and units automatically disband (highest upkeep first, then lowest HP) until remaining upkeep `<=` town income.
  * Players can **Pause** production in any town at any time from the town modal to cap upkeep and save gold; AI factions similarly pause excess towns when net income gets low.
* **Production Slots:** Each town has **1 active production slot** (`producingUnitId`, `turnsRemaining`).
* **Buying & Switching Production:**
  * The player opens a town's management sheet, views the faction's 5 available unit blueprints, and pays a **one-time Unlock Cost** (`unit.cost` in Gold) to permanently unlock that blueprint for that town (`town.unlockedUnits`).
  * Once unlocked, switching between any unlocked blueprints in that town is **free**. If a town is captured and later recaptured, the faction's unlocked blueprints in that town are preserved (only the active queue resets on capture).
  * **Immediate vs. Queued Switching:** If the town is idle or no turns have been invested in the current unit (`turnsRemaining >= unit.buildTurns`, including all 1-turn units), switching takes effect immediately. If a multi-turn unit is already partway done, switching queues the new blueprint (`nextProdUnit`) so the current unit finishes and spawns first before switching automatically.
  * Once active, the town automatically produces `1` unit of that type every `unit.buildTurns` turns indefinitely (until the player switches to another blueprint or pauses production).
  * **Spawn Placement & Overflow:**
    * If the town tile has `< 6` units (`MAX_STACK`), the produced unit spawns directly on the town tile and `turnsRemaining` resets to `unit.buildTurns`.
    * **Overflow:** If the town tile is full (`6` units), the engine scans the 8 adjacent tiles (top-left to bottom-right) and spawns the unit on the first in-bounds tile that is not `MOUNTAINS`, contains no hostile/neutral units, and has `< 6` friendly units.
    * **Blocked / Deferred:** If both the town tile and all valid adjacent tiles are full or blocked, spawning is deferred with `turnsRemaining = 0` (the active blueprint is preserved and no progress is lost) and retried automatically at the start of the owner's next turn until space clears.

### 3.5 Victory & Elimination (`WinConditionSystem`)
* Checked immediately after any town capture (`onTownCaptured` hook):
  * If a faction reaches `0` owned towns, that faction is immediately eliminated: all of its remaining units on the map are destroyed (`onFactionEliminated` hook), and a **Faction Eliminated** modal is shown.
  * If the human faction is eliminated while 2 AI factions remain, the modal offers **New Game** or **Watch AI** (automatically running the remaining AI turns in spectator mode until a winner emerges).
  * If only `1` faction remains with towns, trigger the Victory / Defeat modal (chained after the Battle Report when triggered by human combat).

---

## 4. Hook Architecture (`Hooks`)
To keep code modular and avoid sprawling `if/else` chains, all systems register handlers on a central `Hooks` registry:

```javascript
const Hooks = {
  _listeners: {},
  on(event, fn) { (this._listeners[event] ??= []).push(fn); },
  emit(event, ctx) {
    for (const fn of (this._listeners[event] || [])) fn(ctx);
    return ctx;
  }
};
```

**Core Hook Events:**
* `onTurnStart` (`{ state, factionId }`) — Income collection, production ticks, `REGENERATE` trait healing, MP reset.
* `onMoveCost` (`{ unit, tile, cost }`) — Trait hooks (`WOODS_STRIDE`, `FLYING`, `SNOW_WALKER`) modify `ctx.cost`.
* `onCalculateCombatStats` (`{ unit, tile, allies, enemies, atk, def }`) — Trait hooks (`HOLY_AURA`, `PACK_HUNTER`, `CHARGE`, `WOODS_MASTER`) modify `ctx.atk` / `ctx.def`.
* `onCombatInit` (`{ attackerBand, defenderBand, defenderTile, defenderStrikesFirst }`) — Sets `defenderStrikesFirst = true` when `defenderTile.hasTown`.
* `onUnitDeath` (`{ unit, killer, tile }`) — Awards kill XP, cleans up empty bands.
* `onTownCaptured` (`{ town, oldOwner, newOwner, state }`) — Resets town production, checks faction elimination and victory condition.

---

## 5. AI Opponent Controller (`AIController`)
Executed sequentially for the two PC factions during their turn with a `240ms` step delay (`160ms` in spectator mode) and `200ms` unit glide animations so players can watch enemy movements and attacks. Economy and unit rules are **100% symmetric** for all factions; difficulty (`CONFIG.DIFFICULTIES`) tunes AI behavior only:
* **Easy:** Garrisons all owned towns, expands slowly (`40%` hold chance on non-adjacent moves), bands up to `2` units, buys new production at a `45%` pace, upgrades at `> 700g`.
* **Normal:** Garrisons its capital, expands steadily (`15%` hold chance), bands up to `3` units, buys new production at an `80%` pace, upgrades at `> 500g`.
* **Hard:** No garrison holdback, bands up to `4` units, buys production immediately (`100%`), upgrades at `> 420g`, never skips moves, and enables `aiTacticalStrike` (scans reachable tiles for same-turn town captures/attacks and prioritizes empty towns > capturable towns > wounded enemies).

Turn steps:
1. **Production & Upkeep Phase:** Pauses excess non-capital towns when net income `<= 2`. Otherwise, for idle towns (when net income `> 4`) or when sitting on excess gold (`> aiUpgradeGold`), unlocks or switches to the highest-tier affordable unit blueprint.
2. **Banding Phase:** Group co-located idle units into bands of up to `aiMaxBand` units before moving.
3. **Target Scoring & Movement:** Each unit/band evaluates visible/known targets using a utility score:
   * Unprotected neutral or enemy towns within reach (`+80` / `+100` priority).
   * Enemy bands (`+60` priority).
   * Moves via reachable-tile scoring toward the highest-scoring target and initiates combat if adjacent.

---

## 6. Mobile UI / UX Layout
Designed for one-handed portrait play (`100dvh` viewport, no page bounce):

1. **Top Status Bar (48px):**
   * Current Faction Badge & Color | Gold Balance & Net Income (`💰 240 (+45)`, red when negative) | Town Count (`🏰 3/14`) | Turn (`T1`) | Menu Button (`☰`).
2. **Interactive Canvas Map (Flexible Center):**
   * HTML5 `<canvas>` rendering crisp terrain colors, subtle grid lines, town icons (`🏰` tinted with owner faction badge), unit emojis, stack count badges (`×3`), HP bars, `200ms` smooth movement animations, and a high-contrast reachable-tile overlay (cyan border + dimmed unreachable tiles).
   * Supports single-finger pan, Google Maps-style pinch-to-zoom anchored to the finger midpoint, **short-tap** to select/inspect (friendly units, enemy stacks, towns), and **long-press (`~450ms`)** to move/stack or move-and-attack.
3. **Bottom Contextual Action Drawer (132px+):**
   * **When Unit/Band/Tile Selected:** Displays unit emoji(s), HP, ATK/DEF, XP, remaining MP, a horizontally scrollable `#stack-strip` of clickable unit & `🏰` town chips (for both friendly and enemy/neutral tiles), and touch-friendly buttons: `[Band / Disband]`, `[Wait]`, `[Next Unit ⏭️]`, `[End Turn]`.
   * **When Town Selected:** Displays town name, gold yield, current production progress (`🐉 2/5 turns`, with `→ <emoji>` when a switch is queued). Tapping opens the **Town Modal** with a top production status banner (`🔨 Building` + `⏸️ Pause`), unit cards showing stats + `g/t` upkeep, and `Select` / `💰 cost` controls (staying open and refreshing in place on selection).
   * **Battle Modal:** Animated 2-row stack viewer (defenders on top, attackers on bottom, ordered in attack order with the leftmost pair clashing until one falls and the stack shifts left), showing a town defense indicator (`+2 DEF • First Strike`) when attacking a town. Displays a single `Skip` button during the battle (which stops battle SFX immediately and resolves/chains to results without spoiling the outcome early), then switches to `Close` or `Manage Town` once finished. Chains into **Manage Town** on town capture, **Faction Eliminated** when a faction loses its last town, or **Victory** on conquering the final enemy town.
4. **Main / Pause Menu Modal (`☰`, shown automatically on startup):**
   * Opening the menu during an active game pauses AI and spectator turn execution (`waitWhilePaused()`) until the menu is closed (`Resume Game` or starting/loading a game).
   * During enemy (`AI_TURN`) or non-player phases, all bottom action buttons (`Band`, `Wait`, `Next`, `End Turn`), Town Management, and long-press move/attack actions are locked while tile/unit inspection remains allowed; controls restore automatically on `PLAYER_TURN`.
   * Centered hero header (`⚔️` icon above **Lords of Ilduria** title) and a single column of emoji-free buttons: `New Game`, `Resume Game` / `Continue Autosave`, `Save Slot 1`, `Load Slot 1`.
   * `New Game` opens a dedicated **New Game Setup Modal** with a 3-card radio-button faction picker, an Easy / Normal / Hard difficulty slider with live description, `Start Game`, and `Back`.
   * `🎓 Tutorial` launches a scripted 10×10 1v1 scenario (`TutorialScenario.build()`) with 3 towns (Crown Keep, neutral Millbrook, Undead Bonehold) and a floating 5-step hint banner driven by `Hooks` (`onTownCaptured`, `onProductionBought`, `onTurnStart`, `onCombatRound`).
   * `Run Unit Tests` and `Run Balance Simulation` are hidden by default and unlocked via a 4-corner tap gesture on the main menu (`bottom-left → top-left → top-right → bottom-right`).

---

## 7. Save / Load Serialization (`StorageSystem`)
* **State Schema:**
  ```json
  {
    "version": 1,
    "turn": 14,
    "activeFaction": "EMPIRE",
    "humanFaction": "EMPIRE",
    "difficulty": "normal",
    "factions": { "EMPIRE": { "gold": 320, "alive": true }, ... },
    "map": { "width": 16, "height": 22, "tiles": [...] },
    "towns": [ { "id": "t1", "x": 4, "y": 5, "owner": "EMPIRE", "prodUnit": "EMP_GUARD", "nextProdUnit": null, "turnsLeft": 1, "unlockedUnits": ["EMP_GUARD"] } ],
    "units": [ { "id": "u1", "type": "EMP_KNIGHT", "owner": "EMPIRE", "x": 4, "y": 6, "hp": 22, "mp": 12, "xp": 10, "bandId": "b1" } ]
  }
  ```
* **Persistence:** Saves to `localStorage` under `lords_of_ilduria_save_1` plus an automatic `autosave` at the start of every human turn.

---

## 8. Embedded Unit Test Suite (`TestRunner`)
Accessible from the main menu after unlocking with the 4-corner gesture (`BL → TL → TR → BR`), rendering a pass/fail diagnostic overlay inside the single HTML file without external test frameworks. The same suite also runs automatically in headless Chrome via `node scripts/run-tests.mjs` locally and in GitHub Actions CI.

### Test Cases (26):
1. **`test_map_generation_connectivity`:** Generates a map, verifies 3 distinct starting towns, verifies minimum spacing between towns, and confirms all towns are reachable.
2. **`test_terrain_movement_and_traits`:** Verifies base MP deduction across terrains and trait hooks (`FLYING`, `WOODS_STRIDE`, `NO_MOUNTAIN`).
3. **`test_banding_and_disbanding`:** Bands 3 units with different MPs (`10`, `14`, `16`), verifies band MP equals `10`, moves 1 tile, disbands, and verifies unspent individual MP.
4. **`test_town_first_strike_combat`:** Verifies town defender executes the first attack roll and every strike deals at least `1` damage.
5. **`test_xp_and_leveling`:** Verifies XP award, Level 2 threshold at `25 XP`, and increased `MaxHP`.
6. **`test_economy_and_production_loop`:** Buys a `2-turn` Paladin blueprint, advances 2 turns, and asserts gold deduction and Paladin spawning.
7. **`test_faction_elimination_and_victory`:** Captures a faction's last town and asserts immediate unit removal and victory trigger.
8. **`test_save_load_roundtrip`:** Serializes mid-game state to JSON, mutates live state, reloads, and asserts preserved gold and towns.
9. **`test_mixed_band_reachability_and_stack_cap`:** Verifies a `FLYING` + `NO_MOUNTAIN` band is blocked by Mountains and cannot exceed `MAX_STACK` (`6`).
10. **`test_ai_turn_execution`:** Verifies `AIController.runTurn` executes cleanly.
11. **`test_difficulty_levels`:** Verifies symmetric starting gold/build turns across difficulties and Easy AI town garrisoning.
12. **`test_town_blueprints_and_queued_switch`:** Verifies immediate switching from 1-turn units, free switching to unlocked blueprints, and queued switching for mid-production multi-turn units.
13. **`test_upkeep_and_bankruptcy`:** Verifies `pauseProduction` and bankruptcy disbanding when upkeep exceeds income at `0` gold.
14. **`test_neutral_militia_no_respawn`:** Verifies neutral towns spawn `1` `NEU_MILITIA` at map gen and do not respawn militia after a mutual kill.
15. **`test_map_sizes`:** Verifies `S`, `M`, `L`, and `XL` map presets generate valid dimensions and town counts.
16. **`test_turn_order_and_turn1_symmetry`:** Verifies cyclic turn order and Turn 1 starting-resource symmetry across factions.
17. **`test_hard_ai_tactical_strike`:** Verifies Hard AI executes reachable tactical strikes on enemy targets.
18. **`test_tutorial_scenario`:** Verifies `TutorialScenario.build()` layout, passive Undead AI in tutorial, and step progression hooks.
19. **`test_music_engine_delay_and_toggle`:** Verifies `MusicEngine` 20s startup delay and mute/unmute toggle state.
20. **`test_audio_options_and_sfx`:** Verifies independent Music/SFX toggles, volume persistence, and `SfxEngine` triggers.
21. **`test_straight_attack_approach`:** Verifies attackers pick the straightest adjacent approach tile when charging a target.
22. **`test_turn_phase_machine`:** Verifies `TurnPhaseMachine` transitions (`IDLE`, `PLAYER_TURN`, `AI_TURN`, `HOTSEAT_HANDOFF`, `SPECTATING`, `GAME_OVER`) and toast/SFX signaling.
23. **`test_completed_anim_included_in_stack_render`:** Verifies completed movement animations are pruned before tile rendering so stack count chips (`×N`) never show stale counts.
24. **`test_pixel_art_ui_portraits`:** Verifies `PixelArt` PNG data URLs (`getUnitDataUrl`, `getTownDataUrl`, `getFactionDataUrl`, `getSwordDataUrl`, `getNeutralFlagDataUrl`) and Pixel Art vs. Emoji fallback in the bottom drawer, Town modal, and Tutorial banner.
25. **`test_camera_pan_clamping`:** Verifies `clampCamera()` keeps zoomed maps within viewport bounds and centers small maps.
26. **`test_hotseat_min_one_human_guard`:** Verifies Hotseat setup prevents unchecking the last remaining human faction.
27. **`test_combat_replay_events`:** Verifies `CombatSystem.resolveCombat` emits structured replay events (hits, deaths, town defense flag) and `showBattleModal` renders the 2-row animated stack viewer with `Skip` behavior.
28. **`test_ai_turn_locks_controls_and_menu_pause`:** Verifies bottom action buttons and Town modal are locked during `AI_TURN`, restored on `PLAYER_TURN`, and that opening/closing the menu pauses/resumes the game.
29. **`test_connected_terrain_bake_and_cache`:** Verifies the connected terrain canvas is `24px` per tile, cached per map, and rebaked when a new map loads.
30. **`test_connected_terrain_deterministic`:** Verifies the connected terrain bake is pixel-identical across cache clears and rebakes (no flicker on save/load or redraw).
31. **`test_connected_terrain_grid_faithful`:** On a synthetic map (isolated peak, E-W/N-S chains, 3×3 massif, lone snow tile, 1-tile snow peninsula, diagonal woods) and a generated map, verifies every passable tile's core (≥ 7px from its edges) shows its true biome, rock never enters a passable tile except the bottom 6 rows directly above a mountain tile, every mountain tile's core is ≥ 55% rock, no rock crosses a mountain tile's east/west edge unless the tile across it is also a mountain (no bridges, lintels or side walls), the 3×3 massif is one continuous range (a summit over each interior 2×2 corner and rock across every interior seam), the N-S chain has no gap at its seams, and 1-tile peninsulas are not thinned.

---

## 9. Suggested Implementation Order for the Coding Agent
1. **Scaffold Single HTML + CSS Layout:** Mobile viewport, canvas container, bottom HUD drawer, and modal containers.
2. **Implement `CONFIG` Tables & `Hooks` Bus:** Populate all terrain, faction, unit, and trait definitions.
3. **Build Pure State & `MapGen`:** Implement deterministic state factory and procedural map/town generator.
4. **Build `MovementSystem` & Banding Logic:** Pathfinding, MP validation, banding/disbanding, and next-unit selector.
5. **Build `CombatSystem`:** Dice resolution, Town First Strike hook, terrain/trait stat modifiers, and XP progression.
6. **Build `EconomySystem` & `WinConditionSystem`:** Gold ticks, production queue buying/spawning, and town-capture faction wipeout.
7. **Implement Canvas Renderer & Touch Input:** Pan/zoom, tile rendering, unit stacking badges, and contextual HUD binding.
8. **Implement `AIController` & `StorageSystem`:** AI turn loop and `localStorage` save/load.
9. **Implement `TestRunner` & Run All 8 Unit Tests:** Verify all tests pass green from the menu.

---

## 10. Procedural Audio (`MusicEngine`, `SfxEngine`) & Options
- **Options Menu (`⚙️ Options`):** Submenu from the Main Menu containing independent **Music** and **SFX** On/Off toggles and `0–100%` volume sliders, persisted in `localStorage` (`lords_of_ilduria_music`, `lords_of_ilduria_music_vol`, `lords_of_ilduria_sfx`, `lords_of_ilduria_sfx_vol`).
  - **Default Levels:** Both Music and SFX default to `50%` (`MusicEngine` max gain `0.36`, default `0.18`; `SfxEngine` max gain `2.0`, default `1.0`).
- **Procedural Background Music (`MusicEngine`):** Zero-asset Web Audio synthesis of a medieval D-Dorian soundtrack (`Ballad Epic 48` form, `Estampie` 4/4 rhythm, `Rising` D–F–C–D harmony, `Lament` melody with `C` section recombination, `Rebec` lead, `Harp / Psaltery` pluck, `Low Cello / Strings` chord-following drone, `Frame drum` occasional boundary percussion, `Woodwind` counter-voice, and a `1.4 s` procedural stone-hall reverb) at `86 BPM` with an evolving 4-pass seed.
- **Music Lab (`music_lab.html`):** Standalone interactive workbench committed alongside `index.html` for auditioning forms, rhythms, harmonies, melodies, voices, phrasing, room reverb, A/B snapshots, and clipboard recipe import/export.
- **Procedural Sound Effects (`SfxEngine`):**
  - **Movement Footsteps:** Hooked to `onUnitMoved` for active human faction moves only (silent during AI turns, unit tests, and balance simulations). Synthesizes heavy earth thuds (210 Hz low-passed noise + 64→30 Hz sub-thud + 10% surface rustle) through a `DynamicsCompressorNode`.
  - **Distance & Animation Sync:** Plays `1–4` thuds (`1–2` tiles → 1, `3` → 2, `4` → 3, `5+` → 4) at a `433 ms` cadence. Unit slide duration scales to match (`240 ms`, `483 ms`, `917 ms`, `1350 ms`) so the final thud lands on arrival; animating unit stacks render above terrain tiles, and non-adjacent attacks wait for the approach slide to finish before opening the Battle modal.
  - **Battle SFX (`playBattle` / `stopBattle` / `playVictory` / `playDefeat`):** Triggered when `showBattleModal` opens for human battles (after the approach footstep tail finishes). Loops a `~1.6 s` 3-exchange **Melee Clash** combining lead-in blade whooshes (`240→1250 Hz`), heavy wooden/leather shield slams (`95→40 Hz` + `420 Hz` low-pass), and a 6-mode high-passed (`1.6 kHz`) steel clash (`2290, 2602, 3045, 3490, 4070, 4380 Hz`) with rectangular contact grind and edge chatter for the duration of the animated battle. When the battle finishes, stops the clash loop and plays either a **Victory horn** (`D4 293.66 Hz → A4 440 Hz` rising brass fifth) when the player wins or a somber **Low horn dirge** (`A3 220 Hz → D3 146.83 Hz` falling brass fifth) when the player loses (`survivingAttackers.length === 0`). Pressing `Skip` calls `stopBattle()` immediately and closes the modal.
  - **New Day / Turn Start (`playNewDay`):** Triggered via `TurnPhaseMachine` on `PLAYER_TURN` entry (Turn 1, Turn 2+, Tutorial, Hotseat handoff; silent during AI turns, unit tests, and balance simulations). Synthesizes a warm D-major plucked harp dawn arpeggio (`D4–F#4–A4–D5–E5–A5`) over a soft morning flute fifth bloom (distinct from the brass Battle Victory horn).
  - **Town Management (`playTownBell`):** Triggered when opening `showTownModal` (not on internal re-renders). Synthesizes a cast-bronze **Chapel toll (`D4 293.66 Hz`)** with an inharmonic FM clapper clang, two-stage minor-third bronze partial sustain, subtle beating, and warm stone-belfry early reflections.
- **Music Playback Lifecycle Rules:**
  - **Silent (never plays):** Initial Main Menu before a game starts, Victory / Defeat screen, Unit Tests, and Balance Simulations.
  - **Wait 20 seconds, then start from Bar 1:** Starting a New Game, Hotseat Game, or Tutorial (the `AudioContext` is unlocked synchronously on the start tap so mobile Chrome allows playback when the 20s timer fires).
  - **20 seconds of silence between loops:** After Bar 48 finishes, the drone fades out and waits `20 s` before starting the next evolving pass.
  - **Keep playing uninterrupted (do NOT pause or restart):** Opening or closing the in-game Menu, Options modal, Town modal, or Battle modal during an active game.
  - **Pause in place (no click, no restart):** Switching to another app or hiding the browser tab (`visibilitychange` / `pagehide`) fades master gain out over `25 ms` and suspends `AudioContext`; returning resumes from the exact same beat with a `35 ms` fade-in (or stays silent if in a 20s gap).
  - **Immediate start/stop:** Toggling `Music: On/Off` while a game is active starts or stops immediately.
  - **SFX Mix & Chapel Toll:** Opening the Town modal plays a procedural **Chapel Toll** church bell (`playTownOpen`). In-game SFX volumes are balanced so footsteps remain clear alongside battle clashes, horns, and dawn chimes.

---

## 11. Visual Modes, Pixel Art UI & Offline Support
- **Dual Visual Modes (`Options → Visual Mode`):** Segmented toggle between **Pixel Art** (default) and **Emoji** mode, persisted in `localStorage`. All UI and HUD surfaces preserve clean Emoji fallback when toggled back.
- **Procedural Pixel Art (`PixelArt`) & Inline SVGs (`UI_ICONS`):**
  - `24×24` unit sprites, neutral/owned Town castle sprites (with masonry trim, stepped plinth, warm lit windows on owned towns, and swallowtail banners), `24×24` faction crests (`EMPIRE` crown, `SYLVAN` branch, `UNDEAD` skull), and `24×24` Hotseat role icons (`HUMAN` bust, `AI` crystal orb).
  - `16×16` pixel-art UI icons (tilted broadsword, waving neutral pennant, brass upkeep bell) rendered with `.pixel-sprite { image-rendering: pixelated; }`.
  - Skeuomorphic warm charcoal-slate, aged iron, and vellum framing; dark-outlined sprites on dark UI cards/drawers sit inside warm-vellum inset wells (`.unit-portrait-well`, `.unit-avatar.pixel-well`).
  - Bottom HUD drawer places `#stack-strip` on its own full-width row when populated so unit stats and `Lv2`/`Lv3`/`Lv4` level badges never truncate on narrow phones.
  - Camera panning is bounded via `clampCamera()` so the map remains inside the viewport.
- **Connected Terrain (`Options → Terrain`: `Connected` / `Classic`):** see §11.1. Pixel Art mode only; `Classic` draws the per-tile `24×24` sprites from `PixelArt.getTerrainTile` (which the Sprite Editor keeps using).
- **Opt-In Offline Mode (`sw.js`, `manifest.json`):** Toggleable in `Options` to register a Service Worker caching the single-file app for offline/flight play (automatically reports `LOCAL` when opened directly from `file://`).

### 11.1 Connected Terrain Renderer (`PixelArt.getConnectedTerrainCanvas`)
Visual-only: the map is baked once per map/towns signature into an offscreen `map.width*24 × map.height*24` canvas and drawn under reachability highlights, towns and units with `imageSmoothingEnabled = false`. Map data, movement, combat and hit-testing are untouched. All randomness is hashed from pixel/tile coordinates, so rebakes are pixel-identical.
- **Ground (`PLAINS`, `WOODS`, `SNOW`):** mountain tiles first take their surrounding ground biome. Each pixel is then classified from the **exact tile union** with bounded corner rounding, looking only at the 3×3 tile neighbourhood:
  - *Convex corners* (both orthogonal neighbours differ) are cut with radius `ROUND_R = 8` — the same cut forms the *concave fillet* of the neighbouring biome.
  - *Checkerboard saddles* (diagonal tile is the same biome): the higher-priority biome (`WOODS > SNOW > PLAINS`) keeps its corner and the other biome's corners are cut with `NECK_R = 10`, so diagonal woods join with a thick neck.
  - 3-way junctions without a dominant neighbour stay square.
  - Boundaries wobble by ±`JITTER = 2px` of 10px-cell value noise, then slivers < 3px are removed.
  - Nothing is pruned: a lone snow tile is an honest rounded patch and a 1-tile peninsula keeps its full width. Pixels ≥ 7px from a tile edge always show the true biome (unit-tested).
  - Details: 1px darker lip on plains/snow directly south of woods or snow, sparse speckles, feathered snow flecks within 2px outside snow regions, organic dirt patches under towns, and a y-sorted, jittered pine canopy (smaller/sparser trees within 5px of the forest edge, trunks only on the southern edge).
- **Mountains (transparent overlay after ground/forest):** every mountain tile gets a fill of small peaks, and clusters get **slightly bigger feature peaks** placed by local rules rather than by cutting the range into stamps, so a 2×4 block reads as one range instead of two 2×2 clusters.
  - *Feature peaks:* a summit (20–22px tall, half-base ≈ 9–10px, heavy snow) straddles the shared corner of every 2×2 window of mountain tiles. Windows overlap, so a 2×4 block gets three summits in a row and a 3×3 block gets four. Every N-S pair of mountain tiles gets a seam peak (15–17px) on the chain spine. Every E-W pair gets one too. If that seam belongs to a 2×2 window, its peak is smaller (12–14px) and shifted 3px off the seam, so it doesn't stack directly in front of or behind a corner summit but still keeps clusters as dense as 1×2 pairs.
  - *Confinement:* a peak only paints inside the contiguous run of mountain tiles in its base tile row (with a 2px margin, so the `#1f1916` outline stays inside). It may straddle the seam between two mountain tiles, because both squares are blocked, but it never enters a passable tile sideways. It may rise into the tile row directly north by at most `UP_OVERLAP = 6` px over passable ground, or up to nearly the whole tile if every column under it is mountain. Slopes are **fitted** to the run, never clipped, so there are no vertical cliff walls. Peaks that would become needle-thin are lowered.
  - *Style (inspired by Tolkien's pen-and-ink maps):* dense, graded clusters of small peaks with a near-black shadow face, so a range reads as a dark ink spine.
  - *Row and isolated tiles:* one steep dominant summit (13–19px tall, half-base ≈ 6.5–8px, the same scale as chain peaks) within ±2px of the tile centre, plus front-rank foothill peaks at the bottom-left and bottom-right. The foothill on an open side is lower, giving a graded `^^^` silhouette. An isolated peak gets a third tiny foothill.
    - Rows (E-W chains) use non-repeating height tiers (from distance to the range edge), so neighbours alternate between spire and broad massif.
    - Isolated peaks are a mid or tall summit.
  - *N-S chains (Tolkien's Misty Mountains):* a mountain tile with a mountain directly north or south (and not part of any 2×2 window) gets three overlapping rows of small peaks (12–14px) instead of one summit.
    - Each row's spine peak zig-zags ±2px around a spine line. The spine drifts ±2px as a function of the global y, so it continues across tile seams.
    - Ridges lean west, so the near-black east faces join into one wobbling ink line.
    - Painting north→south hides each row's base behind the row in front, and mid-tile shelves get the light pen line instead of a heavy base line. Together these avoid the stacked-pine-tree look.
    - Each row also gets one side spur on the side the spine peak leaves open. Sides alternate by row, so every tile has rock reaching both margins and stays readable with a unit standing on it.
    - The chain's north end gets a taller snow-capped summit and its south end gets small foothills on both sides.
    - Rows overlap across every seam, so stacked blocked squares never show a gap (unit-tested).
  - *2D clusters:* tiles that belong to any 2×2 window get only a sparse fill, because the feature peaks cover the seams and corners. Two small peaks (9–12px) per tile fill the band between rows of corner summits, with one more on an open north rim and a front rank of foothills on an open south rim.
  - *Rasterisation:* peaks are painted north→south (foothill mounds first). Each has a lit west face and a shaded east face, split by a near-vertical ridge line with a `#b0bec5` highlight.
    - The shadow face is near-black `#263238`, with a `#37474f` rim and sparse pen strokes parallel to the east slope.
    - The lit face carries short 1px `#78909c` hatching strokes parallel to its slope, 1–2 creases, optional blunt tops and 1px crag notches. Snow styles are heavy (jagged fingers, extra snow down creases), patchy, light tip and bare; shaded snow is a cool lavender `#aab4c8`.
  - *Depth lines:* a front peak gets a `#263238` line where its crest or flank overlaps an earlier peak. The merged silhouette gets a variable-weight exterior ink line: heavy `#1f1916` on the shadow (east) side and along the base (bottom 4 rows of a tile with passable ground below), where it forms the contact line with one darker ground row beneath; a lighter `#455a64` pen line on the lit west and top edges.
- **Grid:** a faint 1px grid (`12%` black, `7%` on snow) is drawn in screen space over the baked terrain, under highlights, towns and units.

