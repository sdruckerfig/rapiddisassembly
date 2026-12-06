# Repository Guidelines

## Project structure

Rapid Disassembly is a browser-based fleet tactics game. Put flight physics, combat rules, blueprint validation, and replay logic in `game/` so the browser and server resolve the same orders identically. Put Preact screens and Babylon.js rendering in `ui/`. The Shipyard starts in `ui/Yard.tsx`, and the shared 3D renderer lives in `ui/world.ts`.

`net/server.ts` serves the built client and hosts WebSocket matches. Edit shared message types in `net/protocol.ts`. Runtime assets live in `public/`, including ship meshes in `public/hulls/`. Asset generators and packaging scripts live in `tools/`. Make source changes outside the generated `dist/` directory.

## Build and run

Use Node.js 24.12 or later. Run these commands from the repository root.

- `npm ci` installs the dependencies pinned in `package-lock.json`.
- `npm run build` type-checks the project, builds the client with Vite, and packages assets.
- `npm start` serves the existing build at `http://127.0.0.1:4173/`.
- `npm run dev` builds once and starts the server. Rebuild after client edits to see them locally.

## Coding conventions

Use strict TypeScript, two-space indentation, single quotes, and explicit extensions on relative imports. Use `import type` for type-only dependencies. Name component files in PascalCase, such as `HullStudio.tsx`, and multiword utility modules in kebab-case, such as `photo-hull.ts`. Follow neighboring code for formatting. The project has no configured lint or format command.

## Testing and browser verification

Run `npm test` for the full Node test suite, or `node --test tests/flight.test.ts` for one module. Name tests `tests/<topic>.test.ts` and use `node:assert/strict`. For simulation changes, check that identical seeds and orders reproduce the same replay. For persistence changes, exercise a save/load or export/import round trip.

Use the **OpenAI Browser plugin** for Codex browser work and **Claude in Chrome** (claude-in-browser) for Claude browser work. Never install or run Playwright locally, including through helper scripts. If the extension is unavailable, report the outstanding browser check.

## Commits and pull requests

This checkout has no Git history to establish a commit convention. Use a short, imperative subject such as `Preserve hull colors on import`. In a PR, describe the player-visible change, link any relevant issue, and list the checks run. Include a screenshot from the designated browser plugin for visual changes when available.
