# Engineering the browser edition

## Which rendering path supports the visual direction?

### Takeaway

Choose TypeScript and Babylon.js for a desktop-first browser release. Approve the art against a WebGL 2 frame first. Add WebGPU where its initialization succeeds and measurements show that the higher-quality effects fit.

### Cited Findings

- Babylon documents an asynchronous WebGPU engine compatible with its WebGL implementation. Its ordinary engine tries WebGL 2 and may acquire WebGL 1 when unavailable. The app must inspect the actual acquired context to enforce a WebGL 2 minimum. [Babylon WebGPU](https://doc.babylonjs.com/setup/support/webGPU) · [Babylon WebGL 2](https://doc.babylonjs.com/setup/support/webGL2/)
- Three.js also offers a WebGPU renderer with a WebGL 2 fallback. Its manual calls the renderer experimental and specifies a node-material and post-processing pipeline that differs from its established WebGL renderer. This alternative suits a team already building materials with TSL. [Three.js renderer guide](https://threejs.org/manual/pages/webgpurenderer)
- Godot 4 offers a visual editor and web export, with WebGL 2 Compatibility as the web rendering path. Its stable manual lists no WebGPU export path. This option makes more sense if native builds and Godot asset authoring become priorities. [Godot web export](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html)
- WebGPU device loss can occur during play. Replacing the device requires creating its GPU resources again. Babylon offers WebGL context-loss notifications and recovery support. [MDN device loss](https://developer.mozilla.org/en-US/docs/Web/API/GPUDevice/lost) · [Babylon resource recovery](https://doc.babylonjs.com/features/featuresDeepDive/scene/optimize_your_scene/)

### Inferences

- Use one scene description across renderers. On HTTPS, try WebGPU where enabled. On initialization failure, dispose the failed engine, acquire a fresh canvas and try WebGL 2. If neither initializes, show an actionable compatibility message and keep access to saved games. A reduced-effects preset should still use the same scene, controls and combat rules.
- Begin with a single key light, environment reflections, baked hull detail, emissive engine strips, transparent directional impacts and a distant planet. Upgrade shield refraction, plume density and bloom only when the reference scene meets budget. Keep tactical overlays in a readability pass after bloom. Place ship markers on the actual combat plane and retain facing and selected target during camera changes.
- On device loss, stop the presentation, keep the committed turn and playback position, rebuild resources from the manifest, then resume. If that fails, reinitialize in WebGL 2 and reconstruct the view from the saved turn. Verify that a second commit cannot occur during recovery.

### Gaps

- Neither source compares live performance for this scene. No engine, browser, device or performance measurement was exercised in this research. Revisit the choice at the first playable duel if the approved look exceeds the baseline.

## How will a three-dimensional replay preserve turn outcomes?

### Takeaway

Treat a turn as a resolved board-game move. The renderer receives dated events it can play, pause, or scrub. An AI turn, a retry after a refresh, and a rendered cinematic all consume the same result.

### Cited Findings

- A dedicated web worker can exchange structured messages with a page. Browser animation callbacks follow display refresh and typically pause in background tabs. IndexedDB can store structured records in transactions. [MDN workers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers) · [MDN animation timing](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame) · [MDN IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API)

### Physical model for the flight solver

**Player promise.** A ship passing a station can cut its engines and turn to face the station while continuing past it. Matching the station’s velocity requires a later burn. Show separate hull-heading and velocity arrows, relative speed, time of closest approach and remaining delta-v. Burn handles specify start time, duration, throttle and desired attitude. The coast and burn previews, AI and committed turn all call the same propagator. This is a proposed modernization of the Atari movement rules.

**Scope and scale.** Store state in meters, seconds, kilograms and radians. Use a nonrotating local inertial frame for short deep-space engagements and a nonrotating planet-centered two-body frame for orbital scenarios. Model the common tactical plane as a physical coplanar case with initial vertical velocities and out-of-plane forces equal to zero. A flat command view can project true vectors, and a camera following a ship can subtract its position purely for display. General three-dimensional flight requires additional commands for inclination, pitch and roll, a full inertia tensor and acceptance cases for out-of-plane burns. Keep that distinction visible in the proposed scope. Define fictional thruster and power envelopes per hull. Simulate ordinary subrelativistic vacuum travel, with atmospheric entry and contact with a body treated as authored scenario boundaries. In a short deep-space encounter omit a distant body's gravity only when its *differential* effect across the encounter during the scenario is beneath the position tolerance. Active nearby planets must have physical positions, radii and gravitational parameters; draw any remote background with angular size and motion appropriate to its distance. [NASA, gravity and mechanics](https://science.nasa.gov/learn/basics-of-space-flight/chapter3-2/) · [NASA, orbital free fall](https://science.nasa.gov/learn/basics-of-space-flight/chapter3-4/)

**Equations and controls.** For each active thruster compute its world-space force from hull attitude, its throttle and rated vacuum thrust. Sum forces and divide by current wet mass, then add central gravity `−μr/|r|³` measured from the selected primary. In free flight with engines cold, linear velocity persists. In orbit with engines cold, gravity curves the path. For each thruster subtract propellant at `F/(Isp × g₀)` kg/s with `g₀ = 9.80665 m/s²`. An engine stops precisely when its propellant runs out. Fuel, payload and modules contribute to mass; extra armor therefore changes acceleration even with an unchanged drive. Use `Δv = Isp × g₀ × ln(m₀/m₁)` as the ideal displayed reserve for the selected drive and as a single straight-burn reference. Allocation of game power limits commanded thrust alongside each drive’s maximum. Propellant consumption is a separate cost. Direction changes and velocity matching take physical time and impulse. [NASA Glenn, specific impulse](https://www.grc.nasa.gov/www/BGH/specimp.html) · [NASA Glenn, ideal rocket equation](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/ideal-rocket-equation/)

**Attitude.** Planar net torque equals the sum of each thruster's signed lever arm crossed with its force. Apply angular acceleration `τ/I` for the coplanar fixed-inertia vehicle fixture. Author the ship’s moment of inertia and RCS locations, with mass/inertia changes from loadout resolved in the yard. Propellant tanks centered near the rotation axis are a stated slice simplification for inertia updates. Opposing reaction jets can couple to yaw without translating. Each jet still consumes propellant. Holding heading after a slew needs countertorque to remove the angular velocity. Model a damaged or disabled jet by its reduced available thrust. A cinematic bank or hull vibration can ornament replay without changing the underlying trajectory or aim. [OpenStax, rotational dynamics](https://openstax.org/books/university-physics-volume-1/pages/10-7-newtons-second-law-for-rotation)

**Simulation clock and scale.** Keep the documented 16 s committed turn. Let players place burns on 0.25 s boundaries as a proposed extension, with one-second marks for reading the plot and scheduling classic fire orders. Offer playback acceleration, pause at events and a longer coast preview. Longer intervals below are numerical test durations. Use fixed 0.25 s physics steps initially, split at exhaustion or an authored boundary, and benchmark with a 0.125 s reference. Kick-drift-kick integration with gravity recomputed at the new position and a midpoint mass/attitude thrust estimate is a suitable first candidate. Compute any constrained substep and simultaneous outcomes once on CPU. Pin math routines, use a documented state quantization and stable serialization for cross-engine hashes. An optional scalar Wasm numerical kernel with bundled trig functions is a fallback if the TypeScript implementation differs between runtimes. No frame deadlines enter an authoritative calculation.

**Regression cases with independent expected answers.** These are proposed tolerances and physically calculated references, not game benchmarks.

| Case | Expected result and acceptance |
| --- | --- |
| Coasting | Start at (0, 0) m and velocity (50, −20) m/s. After 60 s in deep space reach (3,000, −1,200) m. Changing orientation with a balanced thruster couple leaves this displacement unchanged to 1 cm. |
| Finite burn | In zero gravity, start from rest with wet mass 100,000 kg, thrust 100,000 N and Isp 300 s. A 10 s burn consumes 339.905 kg, gains 10.0170 m/s and covers 50.0567 m. Coasting 60 s more covers a further 601.022 m. Require 0.1% agreement in each quantity. A tank with only half the required propellant cuts the thrust after 5 s with no negative mass. |
| Slew and stop | For I = 2 × 10⁷ kg·m² and symmetric torque ±10⁶ N·m, a rest-to-rest 90° slew takes 11.210 s with one midcourse torque reversal. Permit one control tick in completion time, <0.1° heading error with substep burn cutoff and <0.001 rad/s residual spin. |
| Orbit | JPL Earth μ = 398,600.435507 km³/s². At geocentric radius 7,000 km, circular tangential speed is 7.546053 km/s and period is 5,828.517 s. Coast for one period; require radius drift and final inertial position error each below 100 m and a relative specific-energy error below 0.001%. A two-timestep run should converge toward the analytic result, allowing quantization noise. [JPL astrodynamic parameters](https://ssd.jpl.nasa.gov/astro_par.html) |
| Change of observer | Add the same translational velocity to every object of a deep-space fixture. Relative positions and closest approach must agree for the full turn. Orbit camera recentering must preserve saved state and replay checksum. |
| Tuning and fidelity | Given the same initial separation and velocity, a heavier fit needs a longer braking burn. Playtest whether both fits remain viable in the proposed objective. Record departures from original speed, acceleration and turn rounding in the rules ledger. Keep fictional devices in the authored combat layer. |

### Inferences

- Keep authoritative position, vector, facing, energy, damage and orders in a pure TypeScript rules package with no renderer or clock dependency. Define a ruleset version, discrete phase ordering, canonical integer units for serialized fields and explicit rounding rules, stable entity IDs and seeded integer PRNG. Keep visual randomness in a separate stream. Serialize and hash in a defined field order.
- Sequence the turn as validated private orders from both sides → frozen start state → rule-defined substeps and simultaneous batches → ordered observations and new state. Resolve batches against a common snapshot where effects are simultaneous. The camera may orbit or magnify hulls for clarity. Range, facing and line of fire continue to use the simulation plane.
- The AI submits ordinary legal orders based only on its observed state. Give its search a fixed expansion count to keep choices repeatable across machines. Replay should also record the submitted AI order, so upgrading the AI cannot silently rewrite past battles.
- One IndexedDB transaction per committed turn stores run ID, turn number, both order sets, current rules/content digest, RNG state, start/end checksums and the event stream. Enforce uniqueness on run ID + turn number. Keep editable drafts separately. Handle a refused storage write with an on-screen save state and exportable game. Snapshots support fast rewind. A read-only event replay can still show an older match after a rules update.
- Regression gates: same seed and commands produce the same per-turn hashes when played in Node and supported browser engines. Seek, skip or slow the replay, reload between turns, kill a rendering device mid-impulse and retry commit. Each run must agree on the final state, score and events. Test keyboard order entry and replay inspection from web controls associated with the canvas.

### Gaps

- Research does not establish the original RNG or tie-breaking implementation. Seeded repeatability is a new port guarantee. Authentic rule fidelity requires a separate casebook of manual examples and documented ambiguities.

## How can the team prove the art fits the browser?

### Takeaway

Commission one pilot hull and one effect sequence against real hardware before multiplying scenes or ship families. Measure a busy turn with a cold cache and again after the assets and shaders are warm.

### Cited Findings

- Babylon's glTF loader supports meshopt geometry and KTX2 textures. Its documentation identifies decoders downloaded at runtime and explains how to host them with the application. Khronos describes KTX2's GPU-memory advantage and the better suitability of UASTC encoding for normal and packed material maps. [Babylon glTF loader](https://doc.babylonjs.com/features/featuresDeepDive/importers/glTF/) · [Khronos KTX artist guide](https://github.com/KhronosGroup/3D-Formats-Guidelines/blob/main/KTXArtistGuide.md)
- Babylon exposes frame, shader-compilation, GPU-timing and draw-call counters. Some devices do not expose GPU timing. Instances can reduce draw calls when geometry and materials are shared. [Babylon instrumentation](https://doc.babylonjs.com/features/featuresDeepDive/scene/optimize_your_scene/)

### Inferences

- Author original hero hulls with named mounts and directional shield sectors. Export GLB, three authored levels of detail, PBR maps, emissives and shared trim sheets. Use meshopt for geometry and KTX2 for suitable maps, with decoders hosted alongside immutable assets. Keep low-detail ships and map markers available while cinematic assets stream. Build environment depth from sky, planet limb and sparse parallax debris before attempting realtime volumetrics.
- Initial **targets**, subject to profiling: WebGL 2 at 1280 × 720 on an M1 Air and an Intel Iris Xe laptop, 95th-percentile delivered frame interval ≤34 ms; high preset at 1920 × 1080 on an RTX 3060-class desktop, ≤18 ms on a 60 Hz display. Measure both over the same 60-second representative replay after shader warm-up; record model, GPU, browser/version, backend and resolution. Use three runs per device and report individual runs. Record first-use compilation stalls separately. No values have been measured.
- Cold-load target of ≤8 MiB transmitted before the player can place the first order, and ≤12 seconds to that state under 10 Mbit/s, 80 ms RTT, empty cache. Capture remaining bytes to full cinematic detail and decode stalls independently. Measure on a static staging deployment so bundling, compression and cache headers match release.
- Log delivered frame intervals and draw calls on every device; append GPU timings when available. Stress overlapping shield flashes, particle trails, markers and the largest supported encounter. Reduce internal pixel ratio, translucent layers and particles before shrinking text or hiding informational overlays. Test reduced motion, no camera shake, pattern-coded factions and text summaries against the same event log.
- For the owner's browser verification workflow, have Claude in Chrome drive the actual game and in-game benchmark on the reference machine, recording its build ID and measured frame stats alongside the captured frames. Other browser-engine or device coverage needs independently returned test evidence. Do not infer support from a Chrome screenshot.

### Gaps

- The device matrix, budgets, art assets, minimum screen size and any mobile launch scope await approval. Performance on Safari and Firefox, device-loss recovery, save persistence and fidelity to the comps require independent implementation and verification.
