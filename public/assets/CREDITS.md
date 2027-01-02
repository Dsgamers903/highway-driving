# Asset Credits (`public/assets/`)

All downloaded third-party assets in this folder are licensed under **CC0 1.0 Universal (Public Domain)** from [Poly Haven](https://polyhaven.com/). Original hero vehicles and LOD vegetation models were authored in **Blender 5.3.0** directly for this project.

## Original Blender 5.3.0 Models (`public/assets/models/`)
| File | Description | Size | License |
|---|---|---|---|
| `gt_coupe.glb` | Original sculpted GT fastback coupe (`Subsurf` + creased shoulders + carved wheel arches + upper arch flares + inner liners, named `wheel_FL/FR/RL/RR`, `car_paint`, `car_glass`, `lights_brake`) | 353.9 KB (8,112 tris) | Original (Project) |
| `sport_bike.glb` | Original sculpted sportbike (curved tank/nose/fairings/tail, named `front_fork` steering pivot, `wheel_F`, `wheel_R`, `lights_brake`) | 126.2 KB | Original (Project) |
| `pine_lod.glb` | Original low-poly Japanese cedar/pine LOD (`188` tris) | 12.5 KB | Original (Project) |

## Downloaded CC0 HDRIs (`public/assets/hdri/`, 1K)
| File | Asset ID | Author / Source | License |
|---|---|---|---|
| `chill_morning.hdr` | `kloofendal_misty_morning` | Poly Haven — https://polyhaven.com/a/kloofendal_misty_morning | CC0 |
| `night_dystopian.hdr` | `blaubeuren_night` | Poly Haven — https://polyhaven.com/a/blaubeuren_night | CC0 |
| `japanese_spring.hdr` | `horn-koppe_spring` | Poly Haven — https://polyhaven.com/a/horn-koppe_spring | CC0 |

## Downloaded CC0 PBR Photo-Scanned Textures (`public/assets/textures/`, 1K JPG: albedo, normal GL, roughness)
| Folder | Asset ID | Author / Source | License |
|---|---|---|---|
| `asphalt_02/` | `asphalt_02` | Poly Haven — https://polyhaven.com/a/asphalt_02 | CC0 |
| `brushed_concrete/` | `brushed_concrete` | Poly Haven — https://polyhaven.com/a/brushed_concrete | CC0 |
| `cliff_side/` | `cliff_side` | Poly Haven — https://polyhaven.com/a/cliff_side | CC0 |
| `aerial_grass_rock/` | `aerial_grass_rock` | Poly Haven — https://polyhaven.com/a/aerial_grass_rock | CC0 |
| `bark_brown_02/` | `bark_brown_02` | Poly Haven — https://polyhaven.com/a/bark_brown_02 | CC0 |
| `concrete_moss/` | `concrete_moss` | Poly Haven — https://polyhaven.com/a/concrete_moss | CC0 |
| `metal_plate_02/` | `metal_plate_02` | Poly Haven — https://polyhaven.com/a/metal_plate_02 | CC0 |

## Downloaded CC0 3D glTF Prop Models (`public/assets/models/`, 1K textures, active via `propScatter.ts`)
| Folder | Asset ID | Placed In | Author / Source | License |
|---|---|---|---|---|
| `shrub_02/` | `shrub_02` | `chill-morning`, `japanese-spring` embankments | Poly Haven — https://polyhaven.com/a/shrub_02 | CC0 |
| `concrete_road_barrier_02/` | `concrete_road_barrier_02` | `night-dystopian` shoulders, `chill-morning` overpass | Poly Haven — https://polyhaven.com/a/concrete_road_barrier_02 | CC0 |
| `street_lamp_01/` | `street_lamp_01` | `night-dystopian` elevated expressway | Poly Haven — https://polyhaven.com/a/street_lamp_01 | CC0 |
| `wooden_lantern_01/` | `wooden_lantern_01` | `japanese-spring` scenic stone plinths | Poly Haven — https://polyhaven.com/a/wooden_lantern_01 | CC0 |

## Downloaded CC0 Vehicle PBR Textures (`public/assets/textures/vehicle/`, 1K JPG)
Used by `src/visuals/vehicles/materials.ts` (car and bike GLB materials). Original ZIP downloads are not kept in the repo.

| Folder | Files | Asset ID | Source | License | Used For |
|---|---|---|---|---|---|
| `paint_001/` | `normal.jpg` | `Paint001` | ambientCG — https://ambientcg.com/view?id=Paint001 | CC0 | Clearcoat orange-peel normal on car/bike paint |
| `fabric_004/` | `albedo.jpg`, `normal.jpg`, `roughness.jpg` | `Fabric004` | ambientCG — https://ambientcg.com/view?id=Fabric004 | CC0 | Carbon-fibre weave on body aero parts |
| `metal_051a/` | `normal.jpg`, `roughness.jpg` | `Metal051A` | ambientCG — https://ambientcg.com/view?id=Metal051A | CC0 | Brushed alloy rims |
| `plastic_006/` | `albedo.jpg`, `normal.jpg`, `roughness.jpg` | `Plastic006` | ambientCG — https://ambientcg.com/view?id=Plastic006 | CC0 | Dark trim plastic |
| `metal_049a/` | `normal.jpg`, `roughness.jpg` | `Metal049A` | ambientCG — https://ambientcg.com/view?id=Metal049A | CC0 | Fine surface marks on chrome |

## Assets Intentionally Excluded
- Heavy Poly Haven foliage scans exceeding browser bundle budget (`pine_sapling_medium` 255 MB, `fir_tree_01` 465 MB, `island_tree_01` 63 MB, `coast_land_rocks_02` 38 MB) remain excluded in favor of fast alpha-cutout branch cards + `pine_lod.glb`.
