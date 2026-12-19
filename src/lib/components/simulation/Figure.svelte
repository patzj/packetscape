<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    /** Actors are 64 × 64 sprites; objects are smaller sprites in a narrower slot. */
    role?: "actor" | "object";
    /** Name shown under the sprite. */
    label: string;
    children: Snippet;
  }

  let { role = "actor", label, children }: Props = $props();
</script>

<!-- Every figure has the same height and stands its sprite on the same floor
     line, so actors and objects line up and nothing resizes when a sprite
     changes (docs/design.md, rules 3 and 5). -->
<figure
  class="flex flex-none flex-col items-center {role === 'actor'
    ? 'w-32'
    : 'w-28'}"
>
  <div class="flex h-32 w-full items-end justify-center">
    {@render children()}
  </div>
  <figcaption class="plate mt-2 max-w-full truncate text-center" title={label}>
    {label}
  </figcaption>
</figure>
