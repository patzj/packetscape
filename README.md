# PacketScape

See what protocols put on the wire.

PacketScape teaches network protocols, binary encoding, and wire formats through pixel-art simulations. The first series covers NFS, and other protocols will follow.

## Chapters

PacketScape is organized in series, one per protocol stack, and each series teaches its stack bottom-up, one layer per chapter. Every series and chapter has its own prerendered route: `/nfs` lists the NFS series, and `/nfs/xdr`, `/nfs/rpc` and so on are its chapters. The series list lives in `src/lib/chapters/index.ts`.

The NFS series:

1. XDR (RFC 4506): integers, hyper, enums, padding, strings, opaque data, arrays, optional data, structs.
2. ONC RPC (RFC 5531): calls and replies, XIDs, program, version and procedure, AUTH_NONE and AUTH_SYS, accepted and rejected replies.
3. Record marking (RFC 5531 §11): fragments, the last-fragment bit, and reassembly from arbitrary TCP segments.
4. The file system model: file IDs, `fattr3`, opaque handles, and generations that make handles stale.
5. Portmapper and MOUNT (RFC 1833, RFC 1813 Appendix I): GETPORT and MNT.
6. NFSv3 procedures (RFC 1813 §3.3): GETATTR, LOOKUP and READ, with short reads, EOF and errors from state.
7. All together: the full simulator, with scenarios, server editing and playback.

Each chapter is a few steps. A step pairs a short explanation that cites its RFC sections with a bench where you act: you type values, send calls, edit bytes or change the server. The real codecs and the simulated server run on your input. Each step's task is checked against what they produced, and completed tasks are kept in the browser's local storage.

The simulator in chapters 5 to 7 runs a client against a simulated server host over TCP. Every message is real XDR inside ONC RPC, framed with record marking and decoded by the receiver, and the server answers from its in-memory file system. Playback steps forward and back through a deterministic event log. The packet inspector links every byte to its decoded field.

| Path                             | Responsibility                                                                                |
| -------------------------------- | --------------------------------------------------------------------------------------------- |
| `src/lib/protocols/`             | Framework-free codecs: `xdr`, `rpc`, `portmap`, `mount`, `nfs3`                               |
| `src/lib/engine/server/`         | Simulated server: file system, handles, RPC dispatch, procedures                              |
| `src/lib/engine/`                | Client model, scenarios, the deterministic event log, and playback state                      |
| `src/lib/chapters/`              | Series and chapter lists, step text and citations, bench models and task checks               |
| `src/lib/renderer/`              | Sprite frames, pipe layout, packet composition, byte coloring and the event-to-sprite mapping |
| `src/lib/components/chapters/`   | Chapter shell, chapter list, progress and each chapter's bench                                |
| `src/lib/components/simulation/` | Stage, pipe network and wire, scene, timeline, packet inspector, state panels and editors     |
| `src/lib/components/ui/`         | Window panel, buttons, pixel icons and prose                                                  |

Every chapter uses the same template: the lesson column on the left with the chapter's steps (each a lesson, then a task) and Back and Next, and a workbench on the right. The workbench is a grid that follows its own width: the stage runs across the top, controls and bytes share the next row when there is room, and the state comes last. Each region has a fixed size. Stages draw connections from pipe tiles and packets from composable parts. `docs/design.md` records the design rules and the reasons for them, including one pixel size for sprites and interface lines, a palette taken from the sprites, composed pipes and packets that show their layers, one composition for every stage and one layout for every window, one page scroll, and nothing that grows or shrinks as you work. The fonts are VT323 and Press Start 2P, served from `src/lib/assets/fonts/` under the SIL Open Font License (license texts beside them).

## Development

The stack is SvelteKit, Svelte 5, strict TypeScript, Tailwind CSS, and Bits UI. Vite builds the app, Vitest runs unit tests, ESLint checks code, and Prettier formats it.

Use Node.js 24 or later and the pnpm version pinned in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

| Command             | Purpose                               |
| ------------------- | ------------------------------------- |
| `pnpm check`        | Check TypeScript and Svelte           |
| `pnpm lint`         | Run ESLint                            |
| `pnpm format`       | Apply Prettier formatting             |
| `pnpm format:check` | Check formatting                      |
| `pnpm test`         | Run unit tests once                   |
| `pnpm test:watch`   | Rerun unit tests as files change      |
| `pnpm build`        | Prerender the static site to `build/` |
| `pnpm preview`      | Preview the production build locally  |

`build/` works on any static host. Production is a Cloudflare Worker with static assets only, configured in `wrangler.jsonc`; `pnpm exec wrangler dev` serves `build/` the way Cloudflare does.

## CI and deployment

Pull requests to `main` run the `CI` workflow: every check above plus `pnpm build`. Publishing a GitHub release (a `v*` tag, not a prerelease) runs the `Deploy` workflow, which builds that tag and deploys it to Cloudflare Workers from the `production` environment. `docs/deployment.md` covers the one-time Cloudflare and GitHub setup, the secrets, releasing, and rollback. The header shows the `version` from `package.json` and links it to the release tag `v<version>`, so bump the version before tagging a release.

## Sprites

Sprite assets are generated in a separate project and synced into `static/sprites/`, which serves them at `/sprites/`. The manifest describes each sprite's dimensions, anchor, and animation frames, and the parts for composing pipes (`pipeParts`) and packets (`messageParts`). Only the files the site uses are kept: idle images, animation sheets, pipe tiles and packet parts.

The logo and favicons are generated outside this repository, from the same palette, and copied into `static/`: `packetscape.svg` is the 32px header mark, and `favicon.ico`, `favicon-16.png`, `favicon-32.png` and `apple-touch-icon.png` are linked from `src/app.html`. As with sprites, change them at the source and copy them again.

Search engines and link previews read each page's title, description, canonical URL and JSON-LD from `src/lib/components/ui/PageMeta.svelte`. The text for series and chapters is `pageTitle` and `description` in `src/lib/chapters/index.ts`, and `src/lib/structured-data.ts` builds the JSON-LD. `/sitemap.xml` is prerendered from the series list. These need absolute URLs, so if the site's address changes, update `SITE_ORIGIN` in `src/lib/site.ts` and the `Sitemap` line in `static/robots.txt`. `static/social-card.png` is the 1200 × 630 link preview image: a screenshot of `docs/social-card.html`, which composes it from the sprites.

`static/robots.txt` lets crawlers index every page and names the sitemap. `static/.well-known/security.txt` (RFC 9116) points vulnerability reports to GitHub's private reporting, and its `Expires` date needs renewing each year (`docs/deployment.md`).
