# PacketScape engineering guidelines

PacketScape teaches network protocols, binary encoding, and wire formats through pixel-art simulations. The first series covers NFS, starting with NFSv3 and the protocols and encodings beneath it. PacketScape builds to a static website.

## Architecture and technical correctness

- Keep protocol models and binary codecs in `src/lib/protocols/`. Use standard Web APIs and keep these modules independent of Svelte, rendering, and platform-specific services. Organize by protocol, such as XDR, RPC, Portmapper, and NFS.
- Follow the applicable RFC. Cite the relevant RFC section when it explains a wire-format decision. Check for existing logic before reimplementing it. Verify wire behavior with known byte fixtures, including endianness, widths, padding, bounds, and malformed input where applicable.
- Put deterministic state transitions in `src/lib/engine/`. Keep simulation state and presentation state separate. As playback requirements arrive, model play, pause, forward and backward stepping, reset, replay, and speed without letting animation timing determine simulation results.
- Keep rendering in `src/lib/renderer/` and simulation-facing components in `src/lib/components/simulation/` as those needs emerge. Start with Svelte, HTML, and CSS. Prefer programmatic animation and sprite compositing, and render variable technical data dynamically from state.
- Keep reusable UI in `src/lib/components/ui/` and compose it in routes. Use Svelte 5 conventions, prefer composition, and keep state local. Use native semantic elements and reach for Bits UI for accessible interactive primitives where appropriate. Support keyboard navigation and reduced motion.
- Keep browser-only APIs out of prerender-time execution. Preserve the static build when adding routes or features.

## Code and dependency standards

- Use strict TypeScript, meaningful types, and `unknown` for unchecked input. Document any unavoidable use of `any`. Use pure functions for protocol and simulation logic where practical.
- Prefer direct control flow and small, focused modules. Use descriptive camelCase for values and functions, PascalCase for types and Svelte components, and kebab-case for ordinary multiword filenames. Keep SvelteKit route filenames and established protocol acronyms.
- Name significant protocol constants. Handle errors explicitly with concise technical messages and useful error types. Preserve actionable failure context and surface errors to users where they can respond.
- Read neighboring code and tests before making changes. Follow established patterns, preserve callers' behavior outside the requested change, and reuse existing logic where it fits. Remove unused code and avoid speculative abstractions.
- Add a dependency only when the task authorizes the change and it provides a clear benefit. Prefer platform APIs, keep the direct dependency set small, and regenerate the pnpm lockfile when dependencies change.

## Tests and documentation

- Use deterministic Vitest unit tests that assert observable behavior. Exercise protocol logic independently of Svelte and simulation transitions independently of rendering. Cover relevant invalid inputs and regressions using controlled inputs and clocks.
- Run `pnpm check`, `pnpm lint`, `pnpm format:check`, `pnpm test`, and `pnpm build` before completing changes. Fix issues at their source and report any blocked or failing checks.
- Explain decisions, invariants, or workarounds in comments when the code cannot explain them. Update the README when commands, prerequisites, responsibilities, or deployment assumptions change.

## Sprites and animation

- Sprite assets are generated in a separate project and synced into `static/sprites/`. Do not edit them here; change them at the source and sync again.
- Keep the approved pixel density, outlines, palette, perspective, shading, and silhouettes. Preserve transparent backgrounds.
- Display sprites at integer scales with nearest-neighbor interpolation. Keep canvas dimensions and anchor points fixed across frames in a sequence.
- Treat static sprite layers as immutable. Compare frames programmatically at their logical resolution to verify static pixels stay unchanged and edits are confined to intended animated regions.
- Use the established animation states and their technical meanings. Keep technical labels and values dynamic and keep protocol timing independent of sprite playback.

## Git

- Use `main` as the default branch and concise Conventional Commit subjects. Review the diff and status before committing. Include the lockfile and exclude generated files, local configuration, and secrets.
- Commit, push, publish, and modify remote state only with explicit authorization. Preserve existing changes and Git identity settings.
