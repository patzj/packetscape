<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    /** Shown in the title bar. */
    title: string;
    /** Short context at the right of the title bar, cut to one line. */
    meta?: string;
    class?: string;
    /** Classes for the body, such as a fixed height that its content scrolls in. */
    bodyClass?: string;
    actions?: Snippet;
    children: Snippet;
  }

  let {
    title,
    meta,
    class: className = "",
    bodyClass = "p-4",
    actions,
    children,
  }: Props = $props();
  const id = $props.id();
</script>

<section class="window {className}" aria-labelledby={id}>
  <div class="window-bar">
    <h2 {id} class="window-title">{title}</h2>
    {#if meta}<span class="ml-auto min-w-0 truncate text-line" title={meta}
        >{meta}</span
      >{/if}
    {#if actions}<div class="flex items-center gap-2 {meta ? '' : 'ml-auto'}">
        {@render actions()}
      </div>{/if}
  </div>
  <div class="min-h-0 {bodyClass}">
    {@render children()}
  </div>
</section>
