# Milestone 1 Review Notes — Visuals (Antigravity)

Status: **Accepted**. Build passes (`tsc` strict + Vite), bridge renders live with no console errors, and screenshots match the preview set.

## Git / workspace
1. **Your 21 `src/visuals/` files are now committed** on `feat/visuals` as `99d156b` (integrator did this; only `src/visuals/` was staged). Do not commit `src/mechanics/` files on `feat/visuals`.
2. `feat/visuals` has been pushed to `origin`.
3. **Hold Presets 2 & 3 until you rebase/merge `main`** — M1 is now fully integrated there (bridge active, `#app` mount, chunk sync, HUD).

## Verified correct (no change needed)
1. Public API matches the bridge: `init(container, chunks)`, `syncTrackChunks(visuals, chunks)`, `render(visuals, telemetry, dt)`, `setPreset`, `updateGraphicsConfig`, `dispose`.
2. Preset IDs are kebab-case; `chill-morning` is implemented and extends `src/environments/chillMorning.ts`; `night-dystopian` / `japanese-spring` are deferred placeholders with fallback — correct M1 scope.
3. `enableBloom: false` and `enableMotionBlur: false` defaults preserved.
4. Guardrail offset (`halfTotal + 0.14`) and bank sign match Mechanics exactly.
5. Tunnel sun-shaft fade is intentional smoothing, not a bug.

## Integration note (already handled on `main`)
- Mechanics telemetry `rotation` is yaw + pitch only. `src/main.js` now applies road-bank roll to the telemetry quaternion before calling `render(visuals, telemetry, dt)`, so vehicle roots / camera already receive the banked orientation.
- **Do not add a second bank roll** in `carVisual.ts` / `bikeVisual.ts` unless the bridge roll is removed first.
- Your `preview.ts` + `mockDriver.ts` harness stays as-is for standalone visual iteration.

## Next steps
1. Rebase/merge `main` into `feat/visuals`.
2. Then proceed with Preset 2 (`night-dystopian`) and Preset 3 (`japanese-spring`).
3. Optional: if you want preview screenshots tracked, put them under `docs/previews/`.
