# Graphics, World & Rendering Reference — Visual Artist (Antigravity)

**Read this before changing `src/visuals/` or `public/assets/`.**
This is the quality bar and technical direction for making the game look like a modern driving
simulator, not a low-poly prototype. Asset sourcing/Blender pipeline details live in `./ASSETS.md`.

---

## 1. Non-negotiable rules

| Rule | Detail |
|---|---|
| Workspace | Only create/edit files in `src/visuals/` and `public/assets/`. Never touch `src/mechanics/`, `src/main.js`, `index.html`, `src/style.css`, `src/shared/contracts.js`. |
| Read-only sim | Consume `telemetry` and `TrackChunk` strictly per contract. Never mutate telemetry or simulate physics. Mechanics' `rotation` is yaw+pitch; the bridge adds bank roll — do **not** add a second bank roll. |
| Public API | Keep `init`, `syncTrackChunks`, `render`, `setPreset`, `updateGraphicsConfig`, `dispose` signatures compatible. Preset IDs kebab-case: `chill-morning`, `night-dystopian`, `japanese-spring`. |
| Graphics flags | Keep `enableBloom: false`, `enableMotionBlur: false` defaults in `graphicsConfig.ts` until coordinator wires Settings UI. Other flags may be honored. |
| Shared datum | **Sea level = y 0.** Mechanics keeps road centerline y ∈ [6, 30] m. Ocean/water at y = 0, never covering road/tunnel/terrain. |
| Strict TS / build | `.ts` files, strict TS (`noUnusedLocals/Parameters`), `npm run build` passes. |
| Cleanup | Every preset switch and `dispose` frees geometries, materials, textures, render targets, event listeners, workers. No console errors, no leaks. |
| Honesty | If licensed photo-scanned assets or Blender/network downloads are blocked, report the exact blocker and missing list. Do not claim procedural placeholders are photo-scanned. |

### Current module map (`src/visuals/`)

- `index.ts` — public API, scene, preset lifecycle, telemetry -> camera/vehicles/world.
- `pipeline.ts` — renderer, tone mapping, IBL/PMREM, post-processing (bloom/motion blur deferred), soft particles.
- `cameraRig.ts` — chase camera (needs free/orbit mouse camera).
- `vehicles/` — `carVisual.ts`, `bikeVisual.ts`, `materials.ts`, `index.ts`; realistic models + telemetry binding.
- `world/` — `index.ts`, `roadBuilder.ts` (road/terrain/structures/foliage), `asphaltShader.ts` (POM/wet/dapple/neon), `terrainShader.ts`, `foliage.ts`, plus new continuous world modules (e.g. `terrainField.ts`, `assetLibrary.ts`).
- `presets/` — `chillMorning.ts`, `nightDystopian.ts`, `japaneseSpring.ts`, `types.ts`, `index.ts`.
- `preview.ts`, `mockDriver.ts` — standalone preview.
- `graphicsConfig.ts`, `types.ts`.

---

## 2. World generation: fix the glitches (critical)

Screenshots showed broken terrain fins/sheets, floating cliffs with seam gaps, tunnel portals as
black blobs, ocean intersecting road/tunnel, and road underwater. Root causes to eliminate:

- Terrain was built **per chunk** using chunk-local hint weights and `worldZ/chunkId` noise, so adjacent
  chunks didn't share boundary heights (cracks, fins, floating ribbons).
- Terrain profiles (tunnel/valley) grew to huge heights/slopes forming 60–80 m fins.
- Ocean plane sat at y ≈ -14 while track elevation could go below it.
- Tunnel vault built per chunk with abrupt open ends, overlapping terrain.

### Required architecture

1. **One continuous world-space deterministic terrain surface**
   - Height function keyed by stable world coordinates (`x,z` or arc-length `s` + lateral offset `d`),
     not chunk-local kernels/hint weights and never `chunkId`/local frame indices for shared boundaries
     in a way that changes values at seams.
   - Adjacent chunk meshes sample the **exact same height function at shared boundary vertices**, plus
     add downward skirts / overlap strips to hide any sub-pixel cracks. Normals computed from the same
     continuous field (or analytically) so lighting matches across seams.
   - No floating sheets, inverted triangles, non-manifold fins, or overlapping duplicate geometry.
2. **Believable landforms, capped**
   - Coastal cliff (rising ridge on ocean side or land side consistent with ocean placement), rolling
     valley, hills/embankments, tunnel hill: smooth profiles with capped height/slope; no sheer 80 m fins.
   - Use smooth blending from road shoulder outward (start near road height with a safe embankment,
     transition to terrain profile); keep road always clear of terrain penetration.
3. **Tunnels**
   - Tunnel as a proper bore: portal frames/retaining walls, interior lining/ceiling, subtle ribs/lights,
     good depth interior (no light leak/black void), terrain/landform above the tunnel matching the hill
     around it; no terrain poking through the bore or road; portals visible and readable in all presets
     (especially night — lit portal, not black blob).
   - Tunnel road elevation stays safely above sea level (Mechanics guarantees y ≥ 6 m).
4. **Ocean / water**
   - Water plane at **y = 0** (sea level). Road centerline is y ∈ [6, 30] m, so roads, tunnels, piers
     stay above water.
   - Only render/allow ocean on the coastal side / horizon where appropriate; never allow water to
     intersect road, tunnel, or terrain interiors (terrain shoreline should dip smoothly below water,
     with depth fade/foam or cheap shoreline blending).
   - Check horizon/far-plane edges; no visible plane edge from typical camera heights.
5. **Streaming chunks**
   - `syncTrackChunks` must add/remove/update chunks without re-creating the whole world every frame;
     adjacent chunks share seam geometry; stale chunks disposed properly.
   - Test seams by driving through coastal_cliff, tunnel, overpass, open_valley, and chunk seams in all
     three presets. Capture screenshots at seams and tunnel approaches/interiors.

---

## 3. Photo-scanned / realistic assets & PBR materials

See `ASSETS.md` for sourcing, licensing, Blender and optimization workflow.

- **Replace low-poly placeholder props/vegetation** (cones, spheres, flat boxes) with realistic models
  or properly authored realistic procedural/branch-card assets prepared in Blender. No "blob trees".
- **PBR texture sets** for every major surface: asphalt (clean, worn/cracked, wet/puddle masks), concrete,
  rock/cliff, soil/grass/moss, bark, guardrail/metal, painted signs, stone wall, wood, buildings.
  - Albedo/baseColor (sRGB), normal (OpenGL convention for Three.js unless flipped), roughness (linear),
    ambient occlusion, optional height/displacement.
  - Correct scale: real-world texel density, no stretched/blurry textures; use UV triplanar for
    rocks/cliffs/terrain to avoid stretching; anisotropy 8–16 on road/markings.
  - Keep mipmaps + proper color spaces (`SRGBColorSpace` for albedo/emissive, linear for data maps).
- **Realistic geometry**:
  - Trees: real multi-branch trunk + blossom/leaf cluster cards or scanned meshes with alpha-tested/
    dithered foliage, wind vertex sway, translucency; varied species, scale and rotation; instanced.
  - Guardrails, lamp posts, signs, gantries, barriers, buildings, stone lanterns, torii, poles with
    proper proportions/detail; no giant flat placeholder boxes.
- **Asset budget**: keep total runtime smooth (aim 60 fps on mid GPU). Use instancing, LODs/HOLOD for
  far props/trees, 1K–2K textures mostly, 4K only hero assets, compressed textures (WebP/KTX2),
  Draco/meshopt GLBs. Avoid loading unused assets; lazy-load per preset if helpful; dispose per switch.
- **Credits**: every third-party asset listed in `public/assets/CREDITS.md` with source URL, author,
  license and files. Prefer CC0; CC-BY allowed with attribution; no copyrighted game rips.

---

## 4. Realistic vehicles + real-time reflections

### Vehicles
- Replace boxy placeholder cars/bikes with realistic licensed/scanned glTF models or substantially
  upgraded realistic models prepared in Blender: accurate proportions, wheels/tyres/rims, lights, glass,
  trim, mirrors, exhaust, rider/bike silhouette.
- Material quality: clearcoat car paint, metallic flake, glass with proper transmission/reflection,
  rubber, brake discs/calipers, emissive lights; dark/clean studio-like presentation under scene IBL.
- Hierarchy/binding: wheels spin with `wheelSpin`/speed, front wheel steering, suspension travel from
  `suspensionCompression`, bike `leanAngle`, braking lights; correct scale, ground contact and forward
  orientation (player drives toward -Z; account for bridge-applied bank roll). No floating/sunk vehicles.
- Preview car front/side/rear and bike in all presets.

### Reflections (replace pixelated/laggy 128px CubeCamera)
Current dynamic reflection was 128 px updated every 18 frames / 5 m — visibly blocky and laggy on wet
night road and paint. Requirements:
- HDRI/PMREM environment IBL per preset (already present; upgrade with proper HDRIs).
- **Crisp real-time local reflections**:
  - Planar reflection (or SSR pass) for the wet road/puddles (the main visible mirror plane) with
    roughness-aware blur/fade and puddle mask so neon/sign/headlight reflections look sharp and move
    smoothly with the camera — no pixel blocks or frame-delay ghosting.
  - High-resolution PMREM/reflection probe near the vehicle (≥512, ideally 1024 half-float, updated
    incrementally/temporally stable) for car/bike paint, glass, chrome, wet guardrails. Avoid a tiny
    128px cube map; avoid updating the whole cube every frame if costly — update visible faces / use
    temporal accumulation / probe blend.
  - Reflections must remain stable (no flicker) during camera motion and preset switch; must not
    reflect hidden/back faces incorrectly; cap cost and dispose render targets.
- Verify in `night-dystopian` wet road close-ups and on car/bike paint in day/night presets.

---

## 5. Japanese Spring — authentic touge

Current preset read as pastel blob trees on flat green hills. Make it a credible Japanese mountain pass:

### Environment & composition
- Winding **touge** mountain pass feel: narrower-feeling two-lane asphalt road, tight curves, mountain
  drop-off/retaining walls on one side, mossy cut slope/forest on the other, layered ridges fading into
  mist/aerial perspective.
- Bright airy spring daylight IBL with soft sun, pale blue sky, gentle valley mist and subtle god rays
  through canopy; dappled canopy sunlight projected onto road; realistic color grading (vivid but not
  flat pastel/plastic).

### Flora
- Realistic **sakura** trees: branch structure + clustered blossom cards/meshes (not spheres), several
  size/shape variants, overhanging road sections, soft translucency; petal accumulation at road edges
  and falling petals swirling in vehicle slipstream (soft particles).
- Mixed forest: tall Japanese cedar (sugi) / pines, broadleaf/maple greens, ferns/undergrowth, moss on
  rocks/walls — variation and density, no copy-paste rows.

### Road & roadside detail (Japanese identity)
- Japanese road markings: white edge lines, center line (yellow no-overtaking where appropriate),
  dashed lane/edge details, stop markings/kanji only if accurately referenced; slight wear.
- White/silver guardrails or guard cables with posts, reflector delineator posts (white with orange/red
  reflectors), concrete retaining walls, drainage gutters/grates, utility poles with sagging wires,
  Japanese road signs (speed limit 30/40, curve warning chevrons, etc.), tunnel portal, bus stop/
  vending machine or small roadside structure tastefully placed.
- Tasteful shrine elements: torii gate, stone lanterns, small roadside shrine/stone markers nestled in
  trees (not overdone/touristy theme-park).
- Stone walls, mossy embankments, small waterfalls/streams optional.

### Reference (study, don't copy copyrighted assets)
- Real places: Irohazaka (hairpins), Hakone Turnpike, Mt. Haruna/Akina, Mt. Akagi, Shomaru Pass.
- Games: Gran Turismo 7 (touge/Scapes lighting, paint, Japanese roadside), Forza Horizon (foliage/
  lighting density), Assetto Corsa touge mods (road feel/markings), Driveclub (wet/atmosphere).
- Use as behavior/composition/palette reference; build/license our own assets.

---

## 6. Night Dystopian & Chill Morning consistency

- **night-dystopian**: rain-slicked elevated Tokyo expressway: wet POM asphalt with puddles, crisp
  neon/sodium reflections (see §4), overhead gantries with calibrated emissive signs, brutalist towers
  with lit windows, concrete piers, rain/ash particles, rolling smog/height fog. No pixelated
  reflections; bloom stays off via config flag.
- **chill-morning**: Pacific Coast Highway golden hour: crisp warm sun, sky IBL, valley fog, god rays,
  realistic coastal cliffs/ocean at y=0, natural vegetation/rocks/guardrails. Preserve/upgrade with same
  asset/terrain system; check preset round-trip resets world state cleanly.
- All presets: preset switch resets materials/shaders/foliage/structures/water/reflections cleanly, no
  leftovers, no console errors.

---

## 7. Free / orbit camera with mouse

Implement inside `src/visuals/` (works in main app + preview), reading telemetry only:
- Default remains **Chase** camera (existing behavior).
- `C` key toggles **Chase ↔ Free/Orbit** camera. Listen on window/canvas; ignore when typing in inputs
  (if any), don't break WASD/arrows/Space/Shift/V/1/2/R driving keys.
- In orbit mode: **right-mouse drag** (or drag on canvas) orbits 360° yaw and clamped pitch around the
  vehicle; **mouse wheel** zooms distance; smooth damping/inertia; prevent browser context menu on
  right-drag; pointer capture so drag doesn't get stuck outside canvas.
- **Double-click** (or a reset key — e.g. `R` when in orbit? report choice) recenters/resets orbit offset;
  orbit target follows the vehicle smoothly while driving.
- Camera must respect telemetry orientation/bank (vehicle may be banked/leaning); no sudden flips,
  clip through ground if avoidable (clamp pitch/min height).
- Report exact HUD hint text to coordinator because `index.html`/`src/main.js` are outside your workspace.
  Suggested: `C: Camera (Chase/Free) · Right-drag: Orbit · Wheel: Zoom · Double-click: Recenter`.

---

## 8. Verification & report

Run `npm run build`, test preview and main app on `http://127.0.0.1:5173/`:
- Zero console errors/warnings while switching all 3 presets round-trip (Chill → Night → Spring → Chill)
  and driving both car and bike.
- Screenshots required with report:
  - All 3 presets in chase view.
  - Fixed world seams / terrain / tunnel approach + interior / ocean not intersecting road.
  - Night wet-road reflections close-up + vehicle paint reflection.
  - New car & bike models (front 3/4 / rear).
  - Japanese spring touge road + sakura/forest + roadside details.
  - Free camera orbit view (zoomed out/in).
  - Preset round-trip returning to Chill Morning state correctly.
- Report assets used (source/license/credit file), Blender usage or blocker, asset sizes/bundle/draw
  call impact, files changed, and any coordinator HUD/contract notes.
- Tests must be honest: if you couldn't verify a view due sandbox rules, say so explicitly.

### Reference tools/docs
- Three.js docs/examples (r174): `webgl_materials_physical_clearcoat`, `webgl_loader_gltf_compressed`,
  `webgl_postprocessing_gtao`, `webgl_postprocessing_unreal_bloom` (deferred), `webgl_shadowmap_csm`,
  `webgl_reflector`/`Reflector.js`, `Water.js`, `OrbitControls.js` (as orbit reference).
- Poly Haven / ambientCG / Blender / glTF-Transform — see `./ASSETS.md`.
