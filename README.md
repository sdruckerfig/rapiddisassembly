# Rapid Disassembly: Space Fleet Tactics

A browser fleet tactics game. Design a ship, set a course and a firing schedule, and watch both fleets execute the next sixteen seconds together.

## Run

Use Node.js 24.12 or later with npm. From this directory run the following commands.

```sh
npm ci
npm run build
npm test
npm start
```

Open [the game on this Mac](http://127.0.0.1:4173/). A single Node process serves the built client and the WebSocket endpoint. To host a LAN match, start the server with `HOST=0.0.0.0 npm start` and have both players use the host’s LAN address on port 4173. `PORT` overrides the port. On an HTTPS host the client automatically uses WSS on the same origin.

## Cloudflare Pages

[Play Rapid Disassembly](https://rapid-disassembly.pages.dev/).

The public game supports solo play, same-device pass-and-play, the shipyard and the captain’s bridge. Compatible Chrome installations can run the AI captain and bridge conversations on the player’s device. The Node edition also supports private network matches and server-generated speech.

To update the public game, sign in with Wrangler and run these commands from the repository root.

```sh
npm run build:pages
npx wrangler pages deploy dist-pages --project-name rapid-disassembly --branch main
```

## Play

Engagements open on the overhead tactical plot. **Enter bridge** takes you to the captain’s chair. In **Audio mixer**, **Preview Weapons Officer** plays a sample of the crew readback. On the public site, the crew and rival use a bundled neural speech model that loads on first playback. [KittenTTS Nano](https://huggingface.co/KittenML/kitten-tts-nano-0.8-int8)

For ElevenLabs narration, open **Audio mixer**, enter a personal API key, and choose **Use ElevenLabs voices**. Select a speaker to assign and preview a voice from your ElevenLabs library, or enter its voice ID. All four officers, the bridge computer, and the rival captain can have different voices. Voice assignments are saved on the device. The key lives in memory until you remove it or reload the tab. The browser sends speech directly to ElevenLabs using your credits and falls back to on-device speech if the service is unavailable. The key needs Text to Speech access. Voices Read also lets the mixer list your library.

- **Chrome AI captain.** In a solo mission, open **Configure** or **Briefing** to enable the on-device opponent. Choose Cadet, Captain or Admiral skill and Quick, Balanced or Thorough planning. Higher effort compares more fleet orders and projects firing opportunities. A compatible Chrome browser on localhost or HTTPS can download the model. If the model misses the turn deadline, a local reserve planner takes over. The flight recorder stores the orders each side actually flew.
- **Communications Officer.** Enable **Receive rival captain’s taunts** to receive radio traffic during turn replays. Choose **Repeat last transmission** on the bridge or select a transmission in the after-action radio log. The rival and communications officer use their assigned voices.
- **Solo.** Launch Deepspace Encounter from Operations. Give the cruiser a short burn, allocate power between engines, weapons and shields, and choose a firing time. The plot previews the trajectory. Commit to resolve a simultaneous turn against the computer. The fleet camera follows the action as the turn resolves. Select an event to inspect its shot, range, impacted sector and damage at that instant. Switch to the overhead plot to inspect the geometry.
- **Bridge comms.** Select **Speak orders**, then say “Face Vesper and burn for four seconds.” The bridge reads back the order and updates the flight controls. Follow up with “Make that six seconds,” “Undo that,” “Fire bank B at nine seconds,” or “Damage report.” You can also type in **Message the bridge**. The simulation starts when you press **Commit fleet orders** or say “Commit orders” followed by “Confirm commit.”
- **Chrome AI bridge orders.** Enable **Use Chrome AI for orders** in Bridge comms to interpret spoken or typed directives for your own fleet with Gemini Nano. Try “Let us drift and keep all the guns quiet this turn.” The bridge applies valid changes to the draft and reads them back. You can edit or undo them before committing. This setting works independently of the rival captain.
- **Captain’s bridge.** Select **Enter bridge** in an engagement to take the captain’s chair. Each hull class and the orbital station has its own interior. Select a crew station to talk, or enable **Use Chrome AI for conversation** for open-ended follow-ups. The viewscreen can track a contact, look forward from your ship, or show the fleet camera during orders and replays. Use **Aboard** to move to another friendly ship. In **Fleet orders**, choose a recipient or say “Tell Lark to burn for four seconds.” You stay aboard your current ship while its wingmate receives the draft. **Tactical view** returns to the regular controls.
- **Gun mounts and damage.** Select a bank beneath the viewport to locate its turret, inspect its arc and edit its firing conditions. The orders screen shows the charge available once the draft weapons budget is applied. Replay shows actual charge, hull, drive, reactor and sector shields at the chosen instant. Selecting a hit switches the damage report to the struck ship.
- **Audio.** *Orbit* is the game’s looping background music. It continues across mission selection, the shipyard, and battle replays, and lowers in volume while the crew speaks. The header has a sound toggle and an audio mixer with separate music and effects levels. You can turn off spoken readback separately in Bridge comms.
- **Shipyard.** Choose a hull and technology level. Compare the acceleration and delta-v as you add drives, propellant, weapons or protection. Assign individual mounts to any of the eight 45° firing sectors. Save a legal blueprint and choose it for an eligible fleet slot under Configure. The orbital berth opens with the hull assembled. Toggle Hull cutaway to expose the service bays. Use the − and + controls, wheel, or pinch to inspect the hull. The percentage button restores the opening view. Earth imagery is credited to Reto Stöckli, NASA Goddard Space Flight Center. [NASA Blue Marble mosaic](https://svs.gsfc.nasa.gov/2915/) · [Cloud overlay used by three.js](https://github.com/mrdoob/three.js/blob/dev/examples/textures/planets/earth_clouds_1024.png)
- **Pass & play.** Select this command mode under Configure. The handoff screen conceals the first commander’s orders while the second takes the controls.
- **Private multiplayer.** Select Online duel and create a match. Share the invitation or eight-character code with your opponent. The guest can choose a design for each eligible slot. The server seals each order and resolves the turn when both are in. Rejoin from the original browser tab after reloading. Room chat, replay history, concession and a ten-minute opponent deadline are available in the room panel. After the result, both commanders can agree to a same-seed rematch and bring refitted ships.
- **Scenarios.** Deepspace Encounter, Commerce Raider, Planetary Raid, Invasion, Dogfight and Surprise Attack have distinct fleets and victory conditions. The first five support solo and two commanders. Surprise Attack is solitaire. Local matches support a same-seed rematch.
- **Persistence.** Local matches and turn history use IndexedDB. Saved blueprints use browser local storage. Open **Saved engagements** in Operations to switch between current and completed local games. The flight manual exports and imports recorded turns with their events, frames and current draft. It also reads legacy order-only exports. The multiplayer host stores rooms and turns in `.data/matches.sqlite` with SQLite write-ahead logging. `MATCH_DIR` overrides the storage directory.

## Local voice setup

This Mac already has both voice models. On another Mac, install the two command-line runtimes and download the verified models once, then start or restart the game server.

```sh
brew install whisper.cpp llama.cpp
npm run setup:voice
npm start
```

Set `ELEVENLABS_API_KEY` in the server environment or in a local `.env` file and restart with `npm start`. With Sound on and Spoken readback enabled, the host sends bridge replies to ElevenLabs for narration. Power reports and allocation orders use voice `TLS15X9bCEDl1vGoUK57`. The weapons officer reads back firing orders, weapons readiness and shot reports using voice `Xh5OictnmgRO4dff7pLm`. The navigator reads back flight orders and contact ranges using voice `R1LhBz1HkGC0EKSMHe1z`. Other replies use the bridge voice, configurable with `ELEVENLABS_BRIDGE_VOICE_ID`. Try “power report” or “send four units to shields.” The written reply stays in Bridge comms if speech is unavailable.

With Chrome AI bridge orders enabled on localhost or HTTPS, Chrome interprets free-form directives on the player's device. If Chrome supports audio input, it also transcribes microphone recordings locally. Text-only Chrome installations use the existing speech recognizer and interpret the resulting transcript locally. The bridge displays the active speech path. Spoken readback follows the separate sound and voice settings.

With Chrome AI bridge orders off, the game host can transcribe English speech with Whisper and interpret free-form commands with Qwen. Common orders and corrections run directly through the game’s command parser in either mode. The host removes its temporary recording after transcription. Open the game on localhost or HTTPS for microphone access. When the host lacks a speech model, a supported browser may offer its own speech recognition service. Typed standard bridge orders work over ordinary LAN HTTP. Visit `/voice/status` on the game host to check host model availability. [Whisper model](https://huggingface.co/ggerganov/whisper.cpp) · [Qwen model](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF)

## Simulation and rendering

Flight runs in meters, kilograms and seconds on a shared deterministic simulation with a quarter-second step. Ships retain velocity while coasting. Thrust acts along the hull heading, available power limits acceleration, attitude jets spend propellant, and fuel burn changes total mass. Planetary Raid adds a central gravitational field. Maneuvers take place in a plane, presented through a 3D hull inspection view in the shipyard and tactical or cinematic cameras in combat. Energy weapons, shields, boarding and warp withdrawal follow game rules.

The Preact client uses Babylon.js for its ships, station, planet, flight traces, shield impacts and replay. Hull geometry is generated by `tools/hulls.py`. Two faction families and the station each have three model detail levels. The client serves meshopt geometry, shared hull color, normal and material maps, a prefiltered orbital reflection probe, generated surface and scene artwork, fonts and rendering codecs locally. Exposed metal uses adapted [Metal Plate 02 surfaces from Poly Haven](https://polyhaven.com/a/metal_plate_02). The flight manual includes renderer, resolution and reduced-motion options.

## Verification and design

The suite exercises the six scenarios, propulsion, gravity, charge timing, firing sectors, simultaneous damage, power, boarding, deterministic replays and real WebSocket connections across a server restart. Browser checks with Claude in Chrome included a private two-tab match, chat both ways, reconnect, beam impacts, shipyard refit and a local private handoff. A LAN run on an M1 Pro tested the WebGL renderer. The final build uses Babylon’s render loop to submit GPU frames. Chrome on this Mac visibly rendered the Shipyard hull and both ships in Deepspace Encounter with WebGPU. The Operations, Duel and Planetary Raid screens fit 320- and 1920-pixel test viewports without horizontal document overflow. The design study’s independent human playtest, historical executable comparison and complete target-hardware performance matrix are outstanding.

[Feature acceptance and verification](reports/Feature%20acceptance.md) · [Historical research, physics model and implementation plan](reports/Cosmic%20Balance%20design%20study.md) · [Four concept images](output/pdf/Gravitaph%20visual%20review.pdf) · [Product name screen](reports/Product%20name%20screening.md)
