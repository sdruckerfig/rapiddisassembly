# The Atari rules and their design consequences

## What must the shipyard preserve?

### Takeaway

A blueprint defines a ship's feasible decisions during the next battle. The limited volume has to buy power production, tactical mobility, protection, weapons and, for some missions, noncombat equipment. A saved design is an invitation to fight, diagnose a loss, refit and try again. [SSI rule book, printed pp. 5–12](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=8) · [Atari catalog and contemporary Electronic Games review](https://www.atarimania.com/games/atari-400-800-xl-xe-games-cosmic-balance-the-1347)

### Cited Findings

| Original decision | Proposed fidelity check | Evidence |
|---|---|---|
| Pick technology 1–6 and one of five hull sizes, from corvette through frigate, destroyer, cruiser and dreadnought. Capacity in cubic sectors is (9 + tech) × 2^(size − 1). | Tech-6 dreadnought starts at 240 total and 220 free after crew hull. Adding a single fighter bay consumes 30, leaving 190. | [SSI pp. 5–7](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=8) |
| Engines supply energy, drives set maneuvering capability, warp drives supply operational range. More crew space improves gunnery and boarding efficiency. | Keep three distinct shipyard rows. Adding one intact engine should cost two sectors and add eight units of turn power at ordinary difficulty. | [SSI pp. 6–9](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=9) · [setup transcription](https://thecosmicbalance.spacecombatgame.com/manual/04-setup) |
| Up to 12 mounted weapons. Most mounts buy extra coverage by arc. Plasma tracks its target. Shields defend eight independently built 45° facings. | Bow straddles arcs 8 and 1. A light phaser covering those two arcs costs 11/16 of a sector; display rounding must leave underlying fractions intact. | [SSI pp. 10–12](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=13) |
| Racks carry light/heavy seekers. Bays carry robot fighters. Charged orbiting phaser satellites, called belts, intercept guided attacks. Armor, sensors, jamming, marines, transporters and tractors have distinct functions. | A hit need not feel identical against a shield-heavy cruiser, a plated transport or a carrier with a charged defensive belt. Vary response by the actual system event. | [SSI pp. 7–10, 20–23](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=10) · [setup transcription](https://thecosmicbalance.spacecombatgame.com/manual/04-setup) |

### Inferences

- Build the arc editor and volume arithmetic before detailing the ships. A rendered broadside should correspond to the bought arcs across the entire approved ship family.
- Floor displayed capacity separately from the internal ledger. Keeping capacity in sixty-fourths of a sector represents the printed shield and weapon costs exactly.
- Freeze the fitted blueprint when battle starts. Store a distinct damage state so a destroyed drive impairs the current battle but the saved blueprint remains a reusable design.

### Gaps

- These are printed rules and examples. The linked source is the rulebook associated with the Atari release. That alone does not establish exact integer arithmetic, tie ordering or AI behavior in the executable. The existing Apple II reconstruction explicitly documents disk/manual divergences, including boarding direction. Record Atari-specific reference behavior and make deliberate decisions about quirks before advertising exact parity. [Apple II reconstruction methodology](https://thecosmicbalance.spacecombatgame.com/)

## What is the player's decision each turn?

### Takeaway

Each commander privately scripts a sixteen-second interval. Execution reveals both plans simultaneously. Predicting the enemy's intentions is a source of tension. [SSI pp. 1, 13–15, 22](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=16) · [Floyd Mathews, Computer Gaming World, March–April 1983](https://device.report/m/9a1cc76b7654eab2f46aa0994ba02536c1de7dbee9e85ef03ee026e4585a5067)

### Cited Findings

| Original decision | Proposed fidelity check | Evidence |
|---|---|---|
| Preview own position at time points 1–16 against the opponent's last observed position. Prior-turn launched guided weapons may appear. Change course at nominated seconds. | Label an enemy extrapolation explicitly as a hypothesis if provided. The printed example turns 180° toward 200° at 4° per second, reaching 200° on the fifth second. | [SSI pp. 13–15](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=16) · [orders transcription](https://thecosmicbalance.spacecombatgame.com/manual/05-orders) |
| Spend finite energy on maneuver, charging shields or weapons, belts, jamming, sensors and transport. Charging a damaged shield cannot regenerate destroyed batteries. Draining a shield for general power and transferring power between shields have different losses. | In the manual's general-power example, draining 40 battery units adds 10 power. Show recoverable vs destroyed capacity separately. | [SSI pp. 16–17](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=19) |
| Phasers and photons may charge and fire this turn. Disruptors take two consecutive turns, plasma three. The commander sets a target and orders time, range or last-instant firing. Last-instant requires an initial firing solution. | Demonstrate the same mount in three scripts. Resolve a shot against actual bearing and fit at execution. Show why a scheduled shot missed its opportunity. | [SSI pp. 18–19](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=21) |
| Damage reaches systems based partly on occupied volume and equipment protection. Drives lost can limit turning. Accumulated damage increases extraordinary/critical risk; exhaustion of the mass-based critical allowance destroys a ship. | Replaying drive damage should change the feasible next-turn maneuver. A surviving ship can be seriously impaired before it runs out of critical capacity. | [SSI pp. 23–24](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=26) · [execution and damage transcription](https://thecosmicbalance.spacecombatgame.com/manual/06-execution) |
| An exposed or sufficiently breached facing permits transport to an enemy ship. Boarding fights can span turns and transfer control. Tractors can assist eligible withdrawal. | Permit an objective to resolve through capture or escape with survivors. Include these in full-scope mission acceptance. | [SSI pp. 21–22](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=24) |

### Inferences

- Put the tactical timeline, energy ledger and arc overlay on one screen. Give playback separate camera and speed controls. Simulation results should be identical with automatic camera cuts disabled.
- Simultaneous resolution is compatible with a seeded random stream. “Deterministic replay” describes repeatability of the same inputs and seed, while attacks and damage still have probabilistic outcomes.
- Record tick, both poses, arc, weapon, defense state and damage transition. This makes it possible to explain an unsuccessful shot in the debrief and to jump to a decisive instant.

### Motion in the source and the modern design

- The Atari-associated manual exposes a planar compass course and scalar speed. The drive-derived acceleration factor limits how quickly course can change and higher speed consumes drive capacity. Slowing normally costs energy. A special rule lets a ship shed one speed pulse per turn without energy when its drives are unavailable or fully committed, at the cost of all course changes that turn. It calls this a solar-panel drag chute. The printed orders interface has no separate nose-attitude command. [SSI pp. 14–16](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=17)
- NASA distinguishes spacecraft orientation from motion during free fall. With negligible external force, velocity persists; thrust changes velocity in the direction of the net force. Attitude determines where body-mounted thrusters point. Gravity remains relevant in orbital encounters, so label any zero-gravity tactical fixture as deep-space or a local approximation. [NASA, Gravity and Mechanics](https://science.nasa.gov/learn/basics-of-space-flight/chapter3-2/) · [NASA, Attitude and Articulation Control](https://science.nasa.gov/learn/basics-of-space-flight/chapter11-2/)
- Proposed adaptation: separate attitude, angular velocity, position and velocity. Plot a coast vector and an independent nose marker, then add time-bounded burns or rotations. Retain the sixteen-second orders clock, limited energy and uncertain enemy intent. Derive firing sectors from body orientation. A 180-degree rotation during an unpowered deep-space coast preserves translation, an opposite burn changes speed gradually, and zero relative speed is always relative to an identified ship or frame. Replace the fictional drag-chute brake with a physically bounded action.
- Numerical acceptance example for a tabletop-scale, gravity-free fixture: a craft drifts at 10 m/s along +X for 16 seconds with zero net force; it travels 160 m regardless of orientation. A second fixture starts aligned for a constant 1 m/s² retrograde burn for 4 seconds, then coasts for 12 seconds. Expected final +X speed is 6 m/s and along-track distance is 104 m. These are proposed motion tests and use arbitrarily small test speeds, independent of combat balance.

### Gaps

- The manual says withdrawal becomes an option from turn ten and also forbids escape during the first ten combat phases. Include an explicit turn-10/11 reference test with an eligible ship, against the Atari version, before fixing this boundary. [SSI p. 22](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=25)

## Which missions and scoring rules distinguish a complete conversion?

### Takeaway

Six scenarios support different tests of a ship. Surviving ship value, damage and mission cargo can matter more than kills. Solitaire and private shared-machine two-player orders are part of the original. [SSI pp. 1–5](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=4) · [scenario transcription](https://thecosmicbalance.spacecombatgame.com/manual/03-scenarios)

### Cited Findings

| Scenario | Source-backed design characteristic | Evidence |
|---|---|---|
| Deepspace Encounter | Two prebuilt tech-5 cruisers, Enterprise and Reliant, with unequal escape requirements. No time limit. Starts directly in orders, allowing players to learn before fitting. | [SSI pp. 2–3, 5](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=5) |
| Planetary Raid | One attacking dreadnought, three defending destroyers and an immobile armored base. Ten turns. Defending destroyers count at one quarter their usual value. | [SSI p. 3](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=6) |
| Commerce Raider | Cruiser versus transport dreadnought carrying seven holds. Ten turns. Intact cargo increases the defender's score. | [SSI pp. 3–4](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=6) |
| Invasion | Four ships per side. Preserving at least three troop battalions on the battlefield decides the territorial bonus. | [SSI p. 4](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=7) |
| Dogfight | Each commander assembles up to four ships. No time limit. This is the clearest scenario for testing player-built designs. | [SSI pp. 4–5](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=7) |
| Surprise Attack | Solitaire only. Player chooses one to four opposing tech-6 robot dreadnoughts; their hidden loadouts make counter-design uncertain. | [SSI pp. 5, 13](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=8) |

- Victory value begins with size and technology, falls with critical damage and transfers on capture. An intact tech-6 dreadnought has 250 points. Eight critical hits out of sixteen halve its value. At solitaire level four, the manual describes a crew-efficiency and engine-power advantage. [SSI p. 2](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=5)
- The surviving ship can be inspected after the battle. A contemporary tactical article singles out both ship design and simultaneous movement/fire, and announces a community starship design tournament. [SSI p. 25](https://www.atarimania.com/8bit/files/The_Cosmic_Balance.pdf#page=28) · [Computer Gaming World, March–April 1983](https://device.report/m/9a1cc76b7654eab2f46aa0994ba02536c1de7dbee9e85ef03ee026e4585a5067)

### Inferences

- Start a player in a prepared duel; immediately offer a copy of the surviving fit to edit and fight again. Test the second milestone using Commerce Raider to prove that ship allocation, objective scoring and an asymmetric encounter are real, beyond a duel.
- Use newly authored names and silhouettes in concept work. Museum reconstruction and a modern 3D interpretation are different product offerings. Keep legacy scenario names in the research mapping so fidelity remains auditable.
- Suggested acceptance fixture: two battles with the same number of surviving ships but different surviving cargo counts must produce different defender scores in Commerce Raider. A generic kill/death score misses the original decision.

### Gaps

- Reconstruct objective adjudication, rounding, withdrawal and any manual bookkeeping from authenticated Atari observations before calling all six scenarios release-faithful. No original runtime or browser session was exercised for these notes. The modern site describes itself as a reconstruction of the Apple II edition and a correction of some transcription tables using its disk. [Reconstruction documentation](https://thecosmicbalance.spacecombatgame.com/)
