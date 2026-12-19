<script lang="ts" module>
  // Small icons for rows and lists, drawn on the sprites' pixel and with
  // their two-pixel outline (docs/design.md, rule 1). Each is 12 × 10 sprite
  // pixels: the Directory, File and File handle sprites in miniature.
  const ICONS = {
    folder: {
      ink: "M0 0h6v1H0zM0 1h6v1H0zM0 2h2v1H0zM6 2h6v1H6zM0 3h12v1H0zM0 4h2v1H0zM10 4h2v1H10zM0 5h2v1H0zM10 5h2v1H10zM0 6h2v1H0zM10 6h2v1H10zM0 7h2v1H0zM10 7h2v1H10zM0 8h12v1H0zM0 9h12v1H0z",
      fill: "M2 2h4v1H2zM2 4h8v1H2zM2 5h8v1H2zM2 6h8v1H2zM2 7h8v1H2z",
      fillColor: "#ffd442",
    },
    file: {
      ink: "M1 0h7v1H1zM1 1h8v1H1zM1 2h2v1H1zM7 2h3v1H7zM1 3h2v1H1zM7 3h4v1H7zM1 4h2v1H1zM9 4h2v1H9zM1 5h2v1H1zM9 5h2v1H9zM1 6h2v1H1zM9 6h2v1H9zM1 7h2v1H1zM9 7h2v1H9zM1 8h10v1H1zM1 9h10v1H1z",
      fill: "M3 2h4v1H3zM3 3h4v1H3zM3 4h6v1H3zM3 5h6v1H3zM3 6h6v1H3zM3 7h6v1H3z",
      fillColor: "#f3f7fc",
    },
    handle: {
      ink: "M4 0h8v1H4zM3 1h9v1H3zM2 2h2v1H2zM10 2h2v1H10zM1 3h2v1H1zM5 3h2v1H5zM11 3h1v1H11zM0 4h2v1H0zM5 4h2v1H5zM11 4h1v1H11zM0 5h2v1H0zM11 5h1v1H11zM1 6h2v1H1zM11 6h1v1H11zM2 7h2v1H2zM10 7h2v1H10zM3 8h9v1H3zM4 9h8v1H4z",
      fill: "M4 2h6v1H4zM3 3h2v1H3zM7 3h4v1H7zM2 4h3v1H2zM7 4h4v1H7zM2 5h9v1H2zM3 6h8v1H3zM4 7h6v1H4z",
      fillColor: "#ffd442",
    },
  } as const;

  export type NodeIconName = keyof typeof ICONS;
</script>

<script lang="ts">
  import { PIXEL_SCALE } from "$lib/renderer/sprites";

  interface Props {
    name: NodeIconName;
    /** Draw the fill in the selection colour. */
    selected?: boolean;
    class?: string;
  }

  let { name, selected = false, class: className = "" }: Props = $props();
  const icon = $derived(ICONS[name]);
</script>

<svg
  viewBox="0 0 12 10"
  width={12 * PIXEL_SCALE}
  height={10 * PIXEL_SCALE}
  class="shrink-0 {className}"
  shape-rendering="crispEdges"
  aria-hidden="true"
>
  <path
    d={icon.fill}
    fill={selected ? "var(--color-cyan)" : icon.fillColor}
  /><path d={icon.ink} fill="var(--color-ink)" />
</svg>
