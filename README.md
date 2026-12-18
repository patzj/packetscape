# Wirecraft

Network protocols, one byte at a time.

Wirecraft is an educational platform for exploring network protocols, binary encoding, and wire formats through pixel-art simulations. The first series covers NFS, and other protocols will follow.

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

Serve `build/` with any static host, including Cloudflare Pages or Cloudflare Workers Static Assets. Start at `build/index.html`.

## Sprites

Sprite assets are generated in a separate project and synced into `static/sprites/`, which serves them at `/sprites/`. The manifest describes each sprite's dimensions, anchor, and animation frames.
