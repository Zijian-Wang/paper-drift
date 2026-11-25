# Paper Drift: long lens, hand-placed banks, and gradual vegetation

This handoff contains the playable static HTML, fixed same-world evidence, and reproducible source for the three follow-up changes. Production deployment and Git pushes are outside this verification.

## Changes
- Camera: a 2.85× focal-length/stand-off pair, preserving boat scale and its local projection derivative. Typical 402×714 mobile frame sees about 1,487 world units ahead rather than 2,959. The full scrollable scene is reprojected; there is no crop, vertical bitmap stretch, or re-authoring of river world coordinates. Exotic viewports use a bounded tangent continuation outside the calibrated perspective range.
- Boulders: large angular features sit partly on dry bank, with projected wet-edge shadow and foam drawn separately. The shallow left/right bookends are now at z=3254 and z=3380. The middle keeps a clear lane, and smaller submerged stones remain noncolliding.
- Vegetation: the transition is longer, with receding reeds shortening in place and golden grasses establishing nearby. The same biome blend feeds ground color/material and plant placement. Stems, roots and bank textures are anchored in the world, not in screen coordinates.

## Exact reproducibility
Open `Paper_Drift_Bank_and_Long_Lens.html` as a standalone file with JavaScript. To rebuild this exact file from the included prior integration baseline and three patch sources:
```sh
python3 rebuild.py regenerated.html
node verify-lens.cjs baseline.html regenerated.html
```
The baseline is the exact prior integrated five-track art from Paper_Drift_Art_Integration_Handoff.zip, SHA-256 `3bf53b4a70330dcc3ba05f4eed2da4e6d40a613fdc9c9408256f53fe43398c6b`. Earlier raw art, asset-generation and board sources are in that handoff; no new source imagery is needed for this patch set.

## Evidence and limits
The fixed frames use the same z, weather, steering, screen geometry and boat position in both builds. Compare camera/near-bank hierarchy against `approved-concept.png`. Desktop and forced 402×714 portrait layout were captured in Chromium. The controlled run used phone projection, normal 2× hull size and 3× speed, and 1/60 s solver steps. Both center-line transition runs progressed continuously with no out-of-bank or nonfinite states and no rock contact. An intentional near-bank hit on `bank-rock-16` slid clear after 91 consecutive solver ticks. This is a collision test, not a physical frame-rate measurement.

The lens round-trip test hit 23,317 paired coordinates over six internal heights and observed no change in authored shoreline coordinates. Tall near reeds can overlap the boat silhouette in a few poses; as in the baseline, the boat is painted last for visibility. This is not a full GPU reimplementation, an FPS claim, or physical iPhone verification. Visual and unit evidence is available under `evidence/`.
