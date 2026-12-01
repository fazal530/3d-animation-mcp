# 3D → SVG Studio · Ahmad's Garden

**▶ Live: [fazal530.github.io/3d-animation-mcp](https://fazal530.github.io/3d-animation-mcp/)**

![From Ahmad's garden out to the solar system](docs/garden-to-space.gif)

Animate a real 3D scene, export any frame to editable SVG, then edit and animate that SVG.

| Layer | Library | Where |
|---|---|---|
| Language | TypeScript | everywhere |
| 3D objects, lights, camera | Three.js | `src/scene/Scene.tsx` |
| Declarative 3D scene | React Three Fiber (+ drei `OrbitControls`) | `src/scene/Scene.tsx` |
| Animation | GSAP | 3D timeline in `Scene.tsx`, SVG tweens in `SvgEditor.tsx` |
| 3D → SVG | `SVGRenderer` (three/addons) | `src/svg/renderToSvg.ts` |
| Editable SVG | SVG.js | `src/editor/SvgEditor.tsx` |

## Run

```bash
npm install
npm run dev
```

## Flow

1. GSAP timeline animates the R3F meshes (play/pause, orbit with the mouse).
2. **Export frame → SVG** renders the live scene/camera through `SVGRenderer`; every triangle becomes a `<path>`.
3. The markup is imported into SVG.js: click faces (Shift for multi-select), recolour, select by colour, run GSAP *Explode*/*Wave* tweens, and **Download SVG**.

## SVGRenderer constraints

- Supported materials: `MeshBasic`, `MeshLambert`, `MeshPhong`, `MeshStandard` (flat-lit), `MeshNormal`, line and sprite materials. Textures, shadows and shaders are not exported.
- Ambient light **intensity is ignored** — its colour is added at full strength, so keep it dim.
- Point lights use linear `distance` falloff, not WebGL's physical decay; prefer directional lights for matching output.
- Output size scales with triangle count — keep geometry segment counts modest.

## 3D logo generator

```bash
npm run logo -- "Drupify" "#ff7a59"
```

Extrudes the text in Three.js, renders it with an isometric orthographic camera through `SVGRenderer`, and writes `logos/<name>-3d.svg` (transparent), `-dark.svg` and `-light.svg`.

### Spinning version (animated SVG)

```bash
npm run logo:spin -- "Drupify" "#ff7a59"
```

Renders 40 eased rotation frames through `SVGRenderer` and packs them into one SVG that flips frames with CSS keyframes (1.6 s hold facing front, 2.6 s turn, loops). Writes `logos/<name>-3d-spin.svg` plus `-dark` / `-light`. Each frame is drawn in passes (letters back-to-front, side walls before caps) so faces never overlap incorrectly. Respects `prefers-reduced-motion` by showing the front frame only.

## Low-poly 3D dog

```bash
npm run dog
```

Builds a dog from Three.js primitives (capsule body, cylinder legs, icosahedron head, box snout/ears/paws, torus collar) on an isometric grass tile, renders it through `SVGRenderer` and writes `art/dog-3d.svg` plus `-dark` / `-light`. Edit colours and proportions at the top of `scripts/make-dog.mjs`.

## Ahmad's Garden (interactive life simulation)

The **Ahmad's Garden** tab (default) is a living isometric world rendered entirely as SVG:

- **Ahmad** (`src/models/human.js`) — a low-poly human with hip/knee/shoulder/torso joints, posed procedurally: walking, standing in prayer, ruku, sujood, sitting, reading on the bench, eating, watering, feeding birds, supplicating.
- **The garden** (`src/models/garden.js`) — house, fruit trees, pines, flower bed, pond with birds, bench, prayer mat, stepping-stone path.
- **His day** (`src/garden/life.ts`) — follows the commands: the five daily prayers at their times, reciting the Quran, eating with gratitude, tending the garden, kindness to creatures, remembrance of Allah, rest at night. Edit `DAY_PLAN` and `COMMANDS` to change his life.
- **His parents** — his father and mother live in a cottage with a porch in the back-right corner (the mother is the same rig with `createHuman(colors, { style: 'woman' })`: headscarf and long dress). Every morning after work Ahmad brings them fruit from the garden: they greet him, his mother takes the fruit, his father makes dua for him, and the visit counts toward "Honour your parents". The conversation lines are in `VISIT_LINES` and rotate day by day. When he isn't visiting, his mother reads and his father does dhikr on the porch. They stand and pray with him at every prayer time and go indoors at night. They age with him, and the status panel shows their ages.
- **His wife and children** (`src/garden/family.ts`) — his wife Aisha lives with him from day 1. Their son Yusuf is born on day 2 and their daughter Fatima on day 4: the birth is announced and written in the book. The children are carried as babies and grow up as the years pass. The family joins Ahmad through the day:
  - Prayer: his son stands beside him once he is 7, and his wife and daughter pray in the row behind.
  - Quran on the bench: his wife sits beside him and the children listen from the grass.
  - Meals at the fruit trees, feeding the birds, the evening walk, and visits to his parents (where the children greet their grandparents).
  - A new "Be good to your wife and children" command: a game of catch on the lawn every evening.
  - Their own time: she sweeps in the morning and reads in the afternoon, and older children help water the flowers. Otherwise the children run about and play.
  Names and birth ages are in `WIFE` and `CHILDREN`.
- **Time** — day/night cycle (sun, moon, stars, lit windows), age grows each day (beard greys, he walks slower and stoops slightly), every fulfilled command is written into the book of deeds, and a bar shows the Day of Judgement approaching. When it arrives, his record is shown.
- **Life around him** (`src/garden/ambient.ts`, models in `src/models/creatures.js`) — all automatic:
  a cat that follows Ahmad (sits beside him while he prays or works, sleeps by the door at night),
  hens that wander and peck, sheep that graze and lie down at night, butterflies over the flowers by day,
  fireflies at night, a fish that leaps from the pond with ripples, trees swaying in the wind,
  drifting clouds, bird flocks crossing the sky, and rain on some afternoons (darker sky, ripples on the pond).
- **Controls:**
  - Pause, 1×–16× speed and restart.
  - 🔇/🔊 Sound.
  - Scroll or pinch to zoom.
  - Tap or click anyone (family, parents, cat, hens, sheep, birds) for an info card.
  - On phones the commands panel folds behind a "☰ Commands & deeds" button.
- **Seasons** (`src/garden/seasons.ts`): each game day is one season (spring blossom, summer, autumn leaves, then winter snow), changing overnight. Rainy winter afternoons bring snow instead of rain.
- **Sound** (`src/garden/sound.ts`): everything is synthesised with the Web Audio API, so there are no audio files. It plays birdsong by day, crickets at night, rain and wind, and a soft chime when each prayer begins. It is off until you turn it on.
- **Saved progress:** his life (age, book of deeds and speed) is kept in the browser's `localStorage`. A returning visitor continues the next morning. **Restart** begins a new life.
- **Performance:**
  - Objects that never move (ground, houses, bench, rocks) are drawn once and reused until the light changes. Out-of-date ones are redrawn a few per frame, oldest first, and swaying trees and flowers every few frames.
  - On slow devices the shadow blur is switched off, and if drawing still takes over 30 ms, the garden is drawn every other frame while the simulation keeps running.

- **Realism (all still SVG)** (`src/garden/realism.ts`):
  - Soft sun shadows that follow the sun: one blurred outline per object, made from its vertices projected onto the ground and clipped to the garden, plus darker contact shadows under feet.
  - A sky fill light and a warm bounce light from the grass.
  - Per-face colour variation and smoother trees and animals.
  - Haze over the far side of the garden, a vignette, fine grain and glowing fireflies.
  - People breathe and blink, and dresses swing as they walk.

- **The universe** (`src/garden/space.ts`): scroll, or use the 🌿 Garden / 🌍 Earth & Moon / ☀ Solar system buttons, to zoom out. The garden shrinks into its spot on a turning Earth, with clouds, an atmosphere glow and the Moon. Further out are the Sun, all eight planets on their orbits, Saturn's rings, the asteroid belt, the Milky Way and a starfield. Drag to turn around the system.
  - **Day and night:** the Earth turns once per game day, and the garden faces the Sun at its noon.
  - **Orbits:** these follow Ahmad's years (1.5 years per day).
  - **The Moon:** it circles every 3 days, and its phase is drawn in the garden's night sky.
  - **Scale:** sizes and distances are compressed so everything fits on screen.
  - **Dev tip:** `__zoom.current.target = 0.5` jumps to a zoom level.

How the stack is used: R3F/Three.js for the scene and rig, **SVGRenderer** for every frame (ground first, then props depth-sorted back-to-front in separate passes), **GSAP** for speech bubbles and deed effects, **SVG.js** for the sky layer and bubbles.

Dev tip: `__ahmad.current` in the browser console is the live simulation (dev builds only), e.g. `__ahmad.current.T += 24 * 10` to skip ten days.

The dog model (`src/models/dog.js`) is still used by `npm run dog`.
