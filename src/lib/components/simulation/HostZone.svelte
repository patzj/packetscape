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

<!-- The machine at the far end of the network: a zone from the top of the
     floor to the bottom, reaching its right edge. Its ink line is the
     boundary where the network ends, and a wire's end cap sits on it like a
     socket (docs/design.md, rule 3). The simulator's scene draws the same
     zone on its pipe grid. -->
<div
  class="flex flex-none items-center justify-evenly gap-6 self-stretch border-l-4 border-ink bg-card px-8"
  role="group"
  aria-label={label}
>
  {@render children()}
</div>
