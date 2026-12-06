# Gravitaph local acceptance

December 5, 2026. The playable build uses a shared deterministic simulation for six missions. The local host serves the web client, WebSocket rooms and English voice services.

| Feature | Verification |
| --- | --- |
| Flight, shipyard and missions | The automated suite covers trajectory, propellant, gravity, damaged systems, sector boundaries, power allocation, mission objectives and scoring. |
| Private multiplayer | The WebSocket integration test uses two clients and a restarted server. It checks concealed orders, duplicate submissions, common outcomes, rejoin and a refitted same-seed rematch that requires both commanders. |
| Bridge conversation | Claude in Chrome entered a compound maneuver, corrected the burn from four to six seconds, undid the change, held fire, then scheduled all banks at nine seconds. The flight controls and timeline followed the readbacks. Unit coverage includes rescheduling one bank while preserving its target. |
| Speech capture and transcription | A synthesized English recording passed through the production worklet processor, silence detector, resampling and WAV encoder in a component harness. The running host transcribed it with Whisper. The bridge set Kestrel’s burn duration to four seconds. Both local voice services advertised availability. |
| Cinematics | Chrome showed chase and receiving-ship views, a beam and a shield impact during a resolved turn. Selecting an event paused at its timestamp and displayed the range and impacted sector. [Captured replay](Deepspace%20replay.jpeg) |
| Mounts and damage | Chrome showed four separately selectable Kestrel banks with sector counts and charge, hull, drive, reactor and eight shield facings. Browser inspection found an omitted same-time hit. The corrected report retains the whole turn, prioritizes the selected event and follows the ship it struck. Draft readiness now shares the resolver’s charge calculation. |
| Music and effects | A temporary analyser on the Chrome output measured a music-only peak near 0.058 and a firing-effects peak near 0.152 with music muted. A whole replay with both buses muted was silent. Master mute suspended the audio context. A subsequent mixer change makes zero-volume transitions immediate. |
| Flight recorder | A storage adapter test recovered a four-second draft and its recorded turn after a rematch, rejected a stale save, and switched between the original game, rematch and imported game. The suite also checks legacy imports and invalid checksums. |

The final production build and all 35 automated tests passed. The Chrome session covered play, cameras, bridge text and audio before the last report and mixer corrections. The Claude in Chrome connection subsequently became unavailable. The physical microphone permission and device path, and a final browser pass over those corrections, remain unverified. Release qualification also retains the design study’s independent player trial, historical executable comparison and target-hardware measurements.
