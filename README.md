# Signal Lost

A top-down shooter for the browser. You are a lone field tech in a dark valley. Repair the dead radio towers while drone swarms hunt your light. Every tower you bring back lights up more of the map.

## Play

- **Quick run:** 3 towers, about 5 minutes.
- **Full run:** 7 towers, new drone types, and a guardian at the final tower.
- **Maps:** Classic (the same valley every run, best for records) or Random.

| Action | Keyboard + mouse | Gamepad | Touch |
| --- | --- | --- | --- |
| Move | WASD / arrows | Left stick | Left stick |
| Aim and fire | Mouse, click | Right stick, RT | Right stick |
| Dash | Space / Shift | A or LB | DASH |
| Repair | Hold E in the ring | X | Stand in the ring |
| Flashlight | F | Y | LIGHT |
| Flare | Q | RB | FLARE |
| Pause | Esc / P | Start | II |

Your flashlight finds drones, and it lets them find you. Lit towers recharge your battery, and scouts won't enter their light. Each repair stage calls a wave. Pick an upgrade each time a tower comes online.

## How it's built

- **Phaser 3 + TypeScript (strict) + Vite.**
- **No asset files.** Every sprite is drawn in code with the Canvas API, and every sound is synthesized live with the Web Audio API.
- **Lighting:** a screen-sized darkness layer is refilled each frame and lights are erased out of it with gradient stamps. Colored glows sit on top with additive blending, and a low-res fog-of-war layer remembers what you have explored. Bloom and vignette run as WebGL post effects.
- **Drone AI:** steering behaviours (arrive, orbit, separation, obstacle avoidance) with patrol, hunt and search states, flare lures, and a three-phase guardian. A spatial grid keeps neighbour lookups cheap.
- **Game rules as pure, tested modules:** battery, staged repair, wave building, upgrades, seeded map generation, records and settings live in `src/logic` with Vitest tests and no Phaser dependency.
- **Input:** keyboard + mouse, gamepad and touch all feed one input state.

```
src/
  art/        palette and procedural textures
  audio/      synthesized sound
  config/     tuning numbers
  entities/   player, drones, towers
  logic/      pure game rules (tested)
  scenes/     boot, menu, game, HUD, upgrade, pause, end
  systems/    lighting, controls, run state, settings store
  ui/         buttons and panels
tests/        Vitest specs for src/logic
```

## Develop

```bash
npm install
npm run dev        # local dev server
npm test           # unit tests
npm run lint
npm run typecheck
npm run build      # production build in dist/
```

Add `?debug` to the address for debug tools: the backtick key opens an overlay, then 1 finishes a repair stage, 2 clears drones, 3 toggles god mode and 4 warps to the next tower.

## Credits

Design, code, art and sound by Tim, built with Claude.
