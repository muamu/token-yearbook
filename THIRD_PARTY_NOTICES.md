# Third-Party Notices

> 本仓自有内容（`src/`、`tools/`、`docs/`、`data/`、`assets/` 等）采用 **MIT + No Capture License（MITNC-1.1）**，见 [`LICENSE.md`](LICENSE.md)。
> 下列第三方组件保持各自原许可，不受本仓许可变更影响。

This project incorporates anatomical ratios, procedural rigging techniques, and design concepts from the following reference projects located in the workspace reference archive.

---

## 1. pelican-multiverse-3track (MIT License)

Portions of the articulated kinematics (`solve2BoneIK`, `RIG_SPEC`, cadence/blink/wheel-angle math), the `Morph2Ghibli` sculpted pelican & vintage brass-kettle bicycle geometry (`buildTaperedCurveGeo`, `makeSculptedFeatherGeo`, LatheGeometry torso, S-neck, aviator cap & brass goggles, beak/pouch, 3-tier layered wings, flowing scarf, rear rack kettle, fenders), inverted-hull ink outline shader concept, and PBR/SSS material parameters in `src/shared/pelican.js` are directly adapted/reused with authorization from `pelican-multiverse-3track` (`tracks/track1_threejs_glsl/morphs_2_3_4.js`, `shaders.js`, `utils.js`).

```text
MIT License

Copyright (c) 2026 hobby-programmer-5000

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 2. The Pelican Test (MIT License)

Semantic part-role organization, parametric pose modifier design (`wind`, `billOpen`, `feetOff`, `lookBack`, `bob`), and bill/pouch proportional ratios in `src/shared/pelican.js` are referenced from `The-Pelican-Test` (`src/rig/pelican.js`, `src/rig/parts.js`).

Source code license: MIT. (Rendered film frames, video, music/audio, covers, and media in the upstream repository remain © 2026 Royce Bella, all rights reserved, and are not used in this project.)

```text
MIT License

Copyright (c) 2026 Royce Bella

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 3. Golden Pelican on a Bicycle (Authorized Design Reference)

High-level anatomical and animation concepts — unified single-feather shape grammar, forward-knee pedaling vs. backward-ankle standing avian IK switch, and pure-function-of-time pose determinism — were studied with permission from `golden-pelican` (idea & direction: Crystal; original code: Claude). Clean-room Three.js implementations are used in `src/shared/pelican.js`; no upstream media files are bundled.

---

## 4. Pelican Bay (`docs/GPT-6.3-Astra-Ultra-Codex.html`, Authorized Asset Integration)

The Surface-Net continuous plumage pelican rig, multi-shell sculpted bill, expressive eyes, striped double-ribbon scarf, and red Riviera bicycle (`src/shared/pelican-bay.js`) are extracted and adapted with explicit user authorization from `docs/GPT-6.3-Astra-Ultra-Codex.html` (which bundles MIT-licensed `three`, `RoundedBoxGeometry`, and `mergeGeometries`).

---

## 5. SUNEATER / 吞日 (`docs/suneater-main.zip`, MIT License)

Procedural underwater gothic colonnade arch/pillar geometry (`ruins.py`), underwater mist/caustics/light-portal shader concepts (`world.frag`, `stone.frag`), and instanced shimmering fish school geometry & swim motion (`swarm.py`, `swarm.vert`, `swarm.frag`) are adapted into Three.js/WebGL inside `src/scenes/ocean.js`.

```text
MIT License

Copyright (c) 2026 Henry-916

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
