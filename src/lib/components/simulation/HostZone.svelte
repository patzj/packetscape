<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    /** The machine's name for assistive technology, such as "Server host". */
    label: string;
    /** The figures that run on the machine, left to right. */
    children: Snippet;
  }

  let { label, children }: Props = $props();
</script>

<div
  class="endpoint relative flex flex-none items-center gap-4 self-stretch pr-4"
  role="group"
  aria-label={label}
>
  {@render children()}
</div>

<style>
  /* The final pipe tile crosses the receiving host's edge. This marks
     where a message arrives, independent of how the service handles it. */
  .endpoint::before {
    content: "";
    position: absolute;
    inset: 0 0 0 -32px;
    z-index: -1;
    background:
      repeating-linear-gradient(
          to bottom,
          var(--color-mute) 0 8px,
          transparent 8px 16px
        )
        left center / 4px 100% no-repeat,
      linear-gradient(
        to right,
        color-mix(in srgb, var(--color-blue) 12%, transparent),
        color-mix(in srgb, var(--color-blue) 5%, transparent) 86%,
        transparent
      );
  }
</style>
