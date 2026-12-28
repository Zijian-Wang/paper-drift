# Paper Drift

An endless watercolor river. Steer a paper boat with the arrow keys, A/D, or drag on a touch screen.

- **Develop:** run `python3 -m http.server 8080 -d game`, then open http://127.0.0.1:8080/.
- **Publish:** GitHub Actions checks the game runtime. Deploy this repository to its own Cloudflare Worker with `npx wrangler@4 deploy`. A site can mount this Worker using a service binding; the game does not own a public domain or the host navigation. For automatic deployments, connect this repository to the independent Worker using Cloudflare Workers Builds (production branch: `main`).
- **Optional visual mode:** add `?foliage=shader` for the experimental GPU wetland pigment pass. The default uses the normal foliage grade. The procedural shoreline treatment is always on.

The browser build in `game/` is the current release. The older prototypes, concept art, and editable boat studies are preserved separately under `prototypes/`, `art/`, and `models/`. They are not part of deployment.

## [MIT + NO CLAUDE 1.0](LICENSE)

This license applies to the game code in game/ (HTML, CSS and JavaScript).
It does not grant rights in visual artwork, textures, models or renders.
This exclusion also covers embedded textures and rendered previews. The license does not extend to prototypes or Worker code.

No portfolio source, credentials, or account configuration are needed.
