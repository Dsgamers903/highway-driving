# Milestone 1 Review Notes — Mechanics (Codex)

Status: **Accepted**. Build passes (`tsc` strict + Vite), and `testPhysics.ts` passes 600 frames (peak 180.9 km/h) when independently bundled and run in Node.

## Verified correct in `a06ae5c` (no change needed)
1. **Guardrail offset is aligned with Visuals.** `collision.ts` limits the vehicle center to `roadWidth / 2 + shoulderWidth + 0.14 - halfWidth`, so the outer edge stops at `halfTotal + 0.14` — the same offset Visuals uses for its guardrail ribbon. Both sides match.
2. **Bank height sign matches Visuals.** `state.y = pos.y - location.offset * tan(bankAngle)` lowers the right edge for positive `bankAngle`, matching Visuals' `bankQuat.setFromAxisAngle(tangent, bankAngle)`. No sign flip needed.
3. **Telemetry shape** matches `src/shared/contracts.js`; suspension arrays are 4 (car) / 2 (bike).
4. **Workspace boundary respected** — only `src/mechanics/`, no contract edits.

## Integration note (already handled on `main`)
- `rotation` still carries yaw + pitch only. The bridge (`src/main.js`) now multiplies in road-bank roll (`q * q_z(-bankAngle)`) before handing telemetry to Visuals, so vehicles sit flush on banked corners.
- If you later move bank roll into `engine.ts`, remove the bridge roll in `src/main.js` so it is not applied twice. Coordinate first.
- HUD `1`/`2` vehicle switching is wired in `src/main.js`; your `V` toggle in `input.ts` remains unchanged and working.

## Next steps
1. Rebase/merge `main` (contains M1 integration) before further physics work.
2. `feat/mechanics` has been pushed to `origin`.
