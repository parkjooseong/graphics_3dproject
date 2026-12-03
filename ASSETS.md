# 에셋 목록과 라이선스

이 팩의 에셋은 던지기 소리 두 개(아래 효과음 표 참고)와 프로젝트에서 추가한 대피소 모델 일부(CC BY, 아래 "대피소 모델" 참고)를 빼면 모두 **CC0 (Creative Commons Zero, public domain)** 입니다.
출처 표기 없이 수정하고, 공개하고, 상업적으로도 쓸 수 있습니다.
그래도 보고서와 발표 자료에 출처를 적어 주면 좋습니다.

## 3D 모델 (Kenney, kenney.nl)

| 폴더 | 키트 (버전) | 개수 | 내용 | 받은 곳 |
|---|---|---:|---|---|
| `assets/models/mini-characters` | Mini Characters (2.0) | 43 | 캐릭터 20명(skinned, 애니메이션 32개), 무기, 방패, 보조기구. 플레이어(female-b)와 경보해제 때 광장에 모여 만세하는 주민 12명 | https://kenney.nl/assets/mini-characters |
| `assets/models/cube-pets` | Cube Pets (2.0) | 24 | 동물 24종(부위별 rigid 애니메이션 8개: idle, walk, run, eat, dance, gesture 등) | https://kenney.nl/assets/cube-pets |
| `assets/models/city-kit-suburban` | City Kit Suburban (2.0) | 40 | 주택 21종, 진입로, 울타리, 길, 나무 | https://kenney.nl/assets/city-kit-suburban |
| `assets/models/car-kit` | Car Kit (3.1) | 50 | 승용차, 트럭, 카트, 바퀴, 부서진 부품 | https://kenney.nl/assets/car-kit |
| `assets/models/nature-kit` | Nature Kit (2.1) | 329 | 나무, 바위, 꽃, 절벽, 다리, 텐트, 캠프파이어 | https://kenney.nl/assets/nature-kit |
| `assets/models/city-kit-roads` | City Kit Roads (2.2) | 95 | 도로 타일(직선, 교차로, 횡단보도, 곡선, 다리), 가로등, 신호등, 표지판, 전봇대 | https://kenney.nl/assets/city-kit-roads |
| `assets/models/city-kit-commercial` | City Kit Commercial (2.1) | 41 | 상가 건물, 고층 빌딩, 차양, 파라솔 | https://kenney.nl/assets/city-kit-commercial |

- 키트마다 `Preview.png`(전체 미리보기)와 원본 `License.txt`가 들어 있습니다.
- 원본 키트에는 FBX, OBJ 형식도 있습니다. 이 팩에는 GLB만 넣었습니다.
- **Nature Kit 보정:** 원본 GLB는 색 값(baseColorFactor)을 sRGB로 저장하고 metallic을 1로 두어 glTF 규격과 맞지 않습니다. 그대로 쓰면 three.js에서 금속처럼 어둡게 보입니다. 이 팩의 파일은 색 값을 linear로 바꾸고 metallic을 0으로 고친 것입니다. 각 파일의 `asset.extras.p3_fixed`에 그 기록이 있습니다.
- **크기 단위가 키트마다 다릅니다.** 도로와 상가 키트는 타일 한 장이 1 단위라 배율 8(타일 8 m)을 씁니다. `scene.json`의 `kitScale`이 키트별 기본 배율입니다(캐릭터 키 약 1.7 m 기준).

## 대피소 모델 (프로젝트에서 추가, `assets/models/shelter`, `subway`, `signs`, `supplies`, `kenney-furniture-kit`)

집, 지하 대피소, 상가 1층 로비(계단·엘리베이터)와 위층 실내(`web/interiors.js`)와 지하철 입구(`scene.json`)에 쓰는 모델입니다.

### CC BY (출처 표기 필수)

| 파일 | 원본 | 제작자 | 라이선스 | 받은 곳 |
|---|---|---|---|---|
| `shelter/parking_garage.glb` (4.1 MB) | Parking garage [FREE DOWNLOAD] | Idmenthal | CC BY 4.0 | https://sketchfab.com/3d-models/parking-garage-free-download-5310b7d77b70427d936ec4253fff679c |
| `shelter/bunker_metal_door.glb` (3.6 MB) | Metal door bunker | ittoKubashi7 | CC BY 4.0 | https://sketchfab.com/3d-models/metal-door-bunker-e46c4b1b423b482084170a5fe72acfa6 |
| `shelter/concrete_stairs.glb` (3.7 MB) | Concrete Stairs | Periltek Games | CC BY 4.0 | https://sketchfab.com/3d-models/concrete-stairs-b552862f1bff4a968fa65da90c6a9e6b |
| `subway/subway_entrance_small.glb` | Small Subway Entrance | sonik52 | CC BY 4.0 | https://sketchfab.com/3d-models/small-subway-entrance-13ac84e382a046de9ccf066c57d5c6e0 |
| `signs/exit_sign_lowpoly.glb` | Low poly emergency exit sign | Mckai | CC BY 4.0 | https://sketchfab.com/3d-models/low-poly-emergency-exit-sign-c722867b5bf5457daf598bb3bc68dd24 |
| `supplies/fire_extinguisher.glb` | Fire Extinguisher | dook | CC BY 3.0 | https://poly.pizza/m/LtrzDvRya9 |
| `supplies/flashlight.glb` | Flashlight | Robert Ramsay | CC BY 3.0 | https://poly.pizza/m/bJaT8R5j3uD |
| `building/elevator.glb` (0.9 MB) | Elevator - Low Poly Animated | JeffK | CC BY 4.0 | https://sketchfab.com/3d-models/elevator-low-poly-animated-3a9cc99aeb284a4080c03374277231ae |
| `building/staircase.glb` | Staircase | Poly by Google | CC BY 3.0 | https://poly.pizza/m/0pEtBW3giNY |
| `war/ruin.glb` | Ruin | nha pham | CC BY 3.0 | https://poly.pizza/m/6eGK7_Kbswf |
| `war/cinder_blocks.glb` | Cinder Blocks | Jarlan Perez | CC BY 3.0 | https://poly.pizza/m/foHHxq42TQC |
| `war/road_block.glb` | Road block | Luca Regazzi (okon3) | CC BY 3.0 | https://poly.pizza/m/e3QRTZLNQU5 |

- 괄호 안 크기가 큰 세 파일은 대부분 1024x1024 텍스처입니다. 로딩이 느리면 텍스처를 512로 줄이면 됩니다.
- 모델 파일은 고치지 않았고, 크기와 위치만 코드에서 맞춥니다.

### CC0

| 파일 | 원본 | 제작자 | 받은 곳 |
|---|---|---|---|
| `kenney-furniture-kit/*` (벽, 문, 창, 가구 23개) | Furniture Kit | Kenney | https://kenney.nl/assets/furniture-kit |
| `shelter/bunk_bed.glb` | Bunk Bed | Quaternius | https://poly.pizza/m/XpysaEDXJQ |
| `shelter/bench.glb` | Bench | Quaternius | https://poly.pizza/m/jLxjFxFRpw |
| `supplies/backpack.glb` | Backpack | Quaternius | https://poly.pizza/m/2g9Jm7kvIU |
| `supplies/crate.glb` | Cube Crate | Quaternius | https://poly.pizza/m/YAghI6GBls |
| `supplies/water_bottle.glb` | Water Bottle | Quaternius | https://poly.pizza/m/KpxDpidn1Z |
| `supplies/can.glb` | Can | Quaternius | https://poly.pizza/m/YnowJvWqxE |
| `supplies/first_aid.glb` | First Aid Kit | Quaternius | https://poly.pizza/m/Hp80p6148W |
| `war/debris_pile.glb` | Debris Pile | Quaternius | https://poly.pizza/m/WrIiMMxyEP |
| `war/bricks.glb` | Bricks | Quaternius | https://poly.pizza/m/Tvlvh8AAbs |

### 보고서용 출처 문구 (CC BY)

- "Parking garage [FREE DOWNLOAD]" by Idmenthal, licensed under CC BY 4.0, via Sketchfab
- "Metal door bunker" by ittoKubashi7, licensed under CC BY 4.0, via Sketchfab
- "Concrete Stairs" by Periltek Games, licensed under CC BY 4.0, via Sketchfab
- "Small Subway Entrance" by sonik52, licensed under CC BY 4.0, via Sketchfab
- "Low poly emergency exit sign" by Mckai, licensed under CC BY 4.0, via Sketchfab
- "Fire Extinguisher" by dook, licensed under CC BY 3.0, via Poly Pizza
- "Flashlight" by Robert Ramsay, licensed under CC BY 3.0, via Poly Pizza
- "Elevator - Low Poly Animated" by JeffK, licensed under CC BY 4.0, via Sketchfab
- "Staircase" by Poly by Google, licensed under CC BY 3.0, via Poly Pizza
- "Ruin" by nha pham, licensed under CC BY 3.0, via Poly Pizza
- "Cinder Blocks" by Jarlan Perez, licensed under CC BY 3.0, via Poly Pizza
- "Road block" by Luca Regazzi (okon3), licensed under CC BY 3.0, via Poly Pizza

## 효과음 (`assets/sounds`)

모두 mono 44.1 kHz WAV이고, 피크를 -3 dBFS로 맞추고 앞쪽 무음을 잘랐습니다. 역할별 파일과 음량은 `sounds.json`입니다.

| 파일 | 역할 | 원본 | 라이선스 |
|---|---|---|---|
| `step_grass_0..4.wav` | 잔디 위 발소리 | Kenney Impact Sounds `footstep_grass_000..004` (https://kenney.nl/assets/impact-sounds) | CC0 |
| `step_hard_0..2.wav` | 포장도로 발소리 | Kenney Impact Sounds `footstep_concrete_001..003` | CC0 |
| `bounce_0..4.wav` | 공이 땅에 튐 | Kenney Impact Sounds `impactGeneric_light_000..004` | CC0 |
| `wall_0..1.wav` | 공이 벽에 부딪힘 | Kenney Impact Sounds `impactSoft_medium_000..001` | CC0 |
| `select_0.wav` | 물체 선택 | Kenney Interface Sounds `tick_001` (https://kenney.nl/assets/interface-sounds) | CC0 |
| `move_0.wav` | 클릭 이동 | Kenney Interface Sounds `toggle_001` | CC0 |
| `bark_0..1.wav` | 강아지 짖기 | OpenGameArt "dog barking mono" by HaelDB, 0.49-0.80 s와 1.65-2.03 s 구간 (https://opengameart.org/content/dog-barking-mono) | CC0 (OGA-BY 3.0과 이중 라이선스, CC0 쪽을 따름) |
| `throw_0..1.wav` | 공 던지기 | earshot 0.4.1 소리 은행 `swish/cane`, `swish/stick`을 코드로 렌더링 (https://github.com/Leonxlnx/earshot) | earshot 코드는 MIT. 녹음이 아니라 코드로 만든 소리 |
| `explosion_far.mp3` | 먼 곳의 폭발 (전쟁 분위기, 속도와 저역 통과를 매번 다르게) | OpenGameArt "Explosion somewhere far" by pauliuw (https://opengameart.org/content/explosion-somewhere-far) | CC0 |
| `fire_loop.mp3` | 불타는 차·집·잔디의 불 소리 (24 s 반복, 가장 가까운 불 기준, 거리와 방향에 따라 크기와 좌우가 바뀜) | Freesound "Trees and bush burning in a wildfire.OWI.wav" by Legand569, 2-26 s 구간을 mono 96 kbps로 (https://freesound.org/people/legand569/sounds/659951/) | CC0 |
| `radio_static.wav` | 라디오를 켤 때 찌지직 잡음과 주파수 맞추는 소리 (2.4 s) | 직접 생성 (`tools/make_radio_static.py`: 대역 통과 노이즈 + 지직거림 + 튜닝 휘파람) | 자체 제작 |
| `jet_flyby.mp3` | 가끔 머리 위로 지나가는 전투기 (좌우로 이동) | Freesound "Jet Plane Flyby.flac" by qubodup, mono 112 kbps로 (https://freesound.org/people/qubodup/sounds/189446/) | CC0 |

소리는 earshot(소리를 직접 들을 수 없는 AI용 분석 도구)으로 후보를 비교해 골랐습니다. 예: 짖기 구간은 "a dog barking" 일치도 z 3.4와 3.9, 던지기는 "a fast whoosh" z 5.0. 아주 짧은 소리(발소리, 클릭)는 분류 모델이 잘 구별하지 못해 Kenney 원래 분류를 따랐습니다.

### 효과음 라이브러리 (`assets/sounds/library`, 489개, 모두 CC0)

게임에서 쓰지 않는 소리까지 원본 그대로 넣었습니다. 목록과 쓰는 법은 `assets/sounds/library/SOUNDS.md`.

| 폴더 | 원본 | 개수 |
|---|---|---:|
| `kenney-impact-sounds` | Kenney Impact Sounds, https://kenney.nl/assets/impact-sounds | 130 |
| `kenney-interface-sounds` | Kenney Interface Sounds, https://kenney.nl/assets/interface-sounds | 100 |
| `kenney-music-jingles` | Kenney Music Jingles, https://kenney.nl/assets/music-jingles | 85 |
| `kenney-digital-audio` | Kenney Digital Audio, https://kenney.nl/assets/digital-audio | 62 |
| `kenney-rpg-audio` | Kenney RPG Audio, https://kenney.nl/assets/rpg-audio | 51 |
| `kenney-ui-audio` | Kenney UI Audio, https://kenney.nl/assets/ui-audio | 51 |
| `opengameart-dog-sounds` | OpenGameArt "dog sounds" (pauliuw), "dog barking mono" (HaelDB) | 10 |

## 민방위 경보 방송 음성 (`assets/sounds/broadcast`)

음성: Microsoft Azure AI Speech 신경망 TTS(ko-KR-InJoonNeural)

- 실제 방송 녹음은 쓰지 않았습니다. 대본(`lines.json`, `web/stages.js`에서 뽑음)을 Azure AI Speech 공식 REST API로 합성했습니다(무료 F0 등급, 속도 +25%).
- 문장마다 mp3 하나(`line_01.mp3` …)이고, 확성기 느낌(대역 제한, 울림)은 게임이 재생할 때 `web/alerts.js`에서 입힙니다. 파일 자체는 효과 없는 원음입니다.
- 다시 만드는 법: `node tools/broadcast_lines.mjs`로 대본을 갱신하고, Azure 키와 지역을 환경 변수에 넣은 뒤 `python tools/make_broadcast_voice.py --force`. 키는 저장소에 넣지 않습니다.
- 보고서 출처 칸에는 위 "음성:" 문구를 그대로 적습니다.

## HDRI (Poly Haven, polyhaven.com)

| 파일 | 내용 | 받은 곳 |
|---|---|---|
| `assets/hdri/kloofendal_48d_partly_cloudy_puresky_1k.hdr` | 맑은 하늘 (처음 web 트랙 환경광) | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky |
| `assets/hdri/kloofendal_overcast_puresky_1k.hdr` | 흐린 하늘 (전쟁 분위기, web 트랙 환경광) | https://polyhaven.com/a/kloofendal_overcast_puresky |
| `assets/hdri/venice_sunset_1k.hdr` | 해 질 녘 | https://polyhaven.com/a/venice_sunset |
| `assets/hdri/studio_small_09_1k.hdr` | 작은 스튜디오 | https://polyhaven.com/a/studio_small_09 |

## 파티클 텍스처 (`assets/textures/particles`)

Kenney Particle Pack 1.1 (https://kenney.nl/assets/particle-pack, CC0)의 `PNG (Transparent)`에서 골라 256 px로 줄이고 2 x 2 아틀라스로 붙였습니다.

| 파일 | 칸 (0 1 / 2 3) | 쓰는 곳 |
|---|---|---|
| `smoke_atlas.png` | smoke_01, smoke_02, smoke_04, smoke_07 | 연기 기둥 (atmosphere.js) |
| `fire_atlas.png` | fire_01, flame_02, flame_05, spark_05 | 불꽃 (0-2), 불티 (3) |
| `scorch.png` | scorch_02 | 불타는 차 밑 그을음 |

## 미니맵 아이콘 (`assets/icons/twemoji`)

Twemoji (https://github.com/jdecked/twemoji)의 SVG 네 장입니다. npm 패키지 `@twemoji/svg` 15.0.0에서 받았습니다. 그림은 **CC BY 4.0**이라 출처 표기가 필요합니다(폴더의 `LICENSE.txt`).

| 파일 | 그림 | 미니맵에서 |
|---|---|---|
| `1f3e0.svg` | 🏠 집 | 우리 집 |
| `1f3e2.svg` | 🏢 빌딩 | 고층 건물 |
| `1f683.svg` | 🚃 전동차(철도 객차) | 지하 대피소 (지하철역) |
| `26f2.svg` | ⛲ 분수 | 광장 (주민 집결지) |

보고서용 출처 문구: "Twemoji" by Twitter, Inc and other contributors (jdecked/twemoji), licensed under CC BY 4.0

## PBR 텍스처 (ambientCG, ambientcg.com)

각 폴더에 Color, NormalGL(OpenGL 방향 normal map), Roughness, AmbientOcclusion 네 장이 있습니다(1K JPG).

| 폴더 | 받은 곳 |
|---|---|
| `assets/textures/Grass001` | https://ambientcg.com/view?id=Grass001 |
| `assets/textures/PavingStones070` | https://ambientcg.com/view?id=PavingStones070 |
| `assets/textures/Planks021` | https://ambientcg.com/view?id=Planks021 |
| `assets/textures/Bricks090` | https://ambientcg.com/view?id=Bricks090 |

## 에셋을 더 쓰고 싶다면

- Kenney에는 이 밖에도 CC0 3D 키트가 많습니다(가구, 우주, 성, 음식, 플랫포머 등). 같은 스타일이라 섞어 쓰기 좋습니다.
- 다른 곳의 에셋을 쓸 때는 라이선스를 확인하고 보고서에 출처를 적으세요. CC-BY는 출처 표기가 필수입니다.
