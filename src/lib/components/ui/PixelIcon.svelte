<script lang="ts" module>
  /** Pixel icons drawn as solid rectangles. */
  // One unit is one sprite pixel, drawn at the sprite scale, so icons match
  // the sprites' pixel size (docs/design.md, rule 1).
  const ICONS = {
    back: {
      box: "0 0 6 7",
      path: "M0 0h1v7H0zM2 3h1v1H2zM3 2h1v3H3zM4 1h1v5H4zM5 0h1v7H5z",
    },
    forward: {
      box: "0 0 6 7",
      path: "M0 0h1v7H0zM1 1h1v5H1zM2 2h1v3H2zM3 3h1v1H3zM5 0h1v7H5z",
    },
    play: {
      box: "0 0 4 7",
      path: "M0 0h1v7H0zM1 1h1v5H1zM2 2h1v3H2zM3 3h1v1H3z",
    },
    pause: { box: "0 0 5 7", path: "M0 0h2v7H0zM3 0h2v7H3z" },
    reset: {
      box: "0 0 7 7",
      path: "M2 0h3v1H2zM6 0h1v1H6zM1 1h1v1H1zM5 1h2v1H5zM0 2h1v3H0zM4 2h3v1H4zM6 4h1v1H6zM1 5h1v1H1zM5 5h1v1H5zM2 6h3v1H2z",
    },
    check: {
      box: "0 0 9 7",
      path: "M7 0h2v1H7zM6 1h3v1H6zM0 2h2v1H0zM5 2h3v1H5zM0 3h3v1H0zM4 3h3v1H4zM1 4h5v1H1zM2 5h3v1H2zM3 6h1v1H3z",
    },
  } as const;

  export type IconName = keyof typeof ICONS;
</script>

<script lang="ts">
  import { PIXEL_SCALE as unit } from "$lib/renderer/sprites";

  interface Props {
    name: IconName;
    class?: string;
  }

  // One icon unit is one sprite pixel on screen (docs/design.md, rule 1).
  let { name, class: className = "" }: Props = $props();
  const icon = $derived(ICONS[name]);
  const size = $derived(icon.box.split(" ").map(Number));
</script>

<svg
  viewBox={icon.box}
  width={size[2]! * unit}
  height={size[3]! * unit}
  class="shrink-0 fill-current {className}"
  shape-rendering="crispEdges"
  aria-hidden="true"><path d={icon.path} /></svg
>
