# Asset Credits (`public/assets/`)

All downloaded assets in this folder are licensed under **CC0 1.0 Universal (Public Domain)** from [Poly Haven](https://polyhaven.com/).

## HDRIs (`public/assets/hdri/`)
| File | Asset ID | Source | License |
|---|---|---|---|
| `chill_morning.hdr` | `kloofendal_misty_morning` | https://polyhaven.com/a/kloofendal_misty_morning | CC0 |
| `night_dystopian.hdr` | `blaubeuren_night` | https://polyhaven.com/a/blaubeuren_night | CC0 |
| `japanese_spring.hdr` | `horn-koppe_spring` | https://polyhaven.com/a/horn-koppe_spring | CC0 |

## PBR Photo-Scanned Textures (`public/assets/textures/`, 1K JPG: albedo, normal GL, roughness)
| Folder | Asset ID | Source | License |
|---|---|---|---|
| `asphalt_02/` | `asphalt_02` | https://polyhaven.com/a/asphalt_02 | CC0 |
| `brushed_concrete/` | `brushed_concrete` | https://polyhaven.com/a/brushed_concrete | CC0 |
| `cliff_side/` | `cliff_side` | https://polyhaven.com/a/cliff_side | CC0 |
| `aerial_grass_rock/` | `aerial_grass_rock` | https://polyhaven.com/a/aerial_grass_rock | CC0 |
| `bark_brown_02/` | `bark_brown_02` | https://polyhaven.com/a/bark_brown_02 | CC0 |
| `concrete_moss/` | `concrete_moss` | https://polyhaven.com/a/concrete_moss | CC0 |
| `metal_plate_02/` | `metal_plate_02` | https://polyhaven.com/a/metal_plate_02 | CC0 |

## 3D glTF Prop Models (`public/assets/models/`, 1K textures)
| Folder | Asset ID | Source | License |
|---|---|---|---|
| `shrub_02/` | `shrub_02` | https://polyhaven.com/a/shrub_02 | CC0 |
| `concrete_road_barrier_02/` | `concrete_road_barrier_02` | https://polyhaven.com/a/concrete_road_barrier_02 | CC0 |
| `street_lamp_01/` | `street_lamp_01` | https://polyhaven.com/a/street_lamp_01 | CC0 |
| `wooden_lantern_01/` | `wooden_lantern_01` | https://polyhaven.com/a/wooden_lantern_01 | CC0 |

## Assets Skipped / Pending External Drop-In
- **Large Poly Haven trees/rocks skipped due to browser bundle size** (no local Blender CLI or connected Blender MCP server was available to decimate/bake LODs): `pine_sapling_medium` (255 MB), `fir_tree_01` (465 MB), `island_tree_01` (63 MB), `coast_land_rocks_02` (38 MB).
- **Photo-scanned Car & Sportbike `.glb` models**: Poly Haven does not host CC0 production cars or motorcycles (`covered_car` only). High-detail procedural GT coupe and sportbike rigs remain in `src/visuals/vehicles/` until external CC0/licensed `.glb` vehicles are dropped into `public/assets/models/` or Blender becomes available.
- **Japanese Sakura tree `.glb`**: Not present in Poly Haven's CC0 catalog; `japanese-spring` uses multi-branch gnarled trunks with layered alpha-cutout blossom foliage cards and photo-scanned `bark_brown_02` PBR bark.
