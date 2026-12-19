<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    /** Shown in the title bar. */
    title: string;
    /** Short context beside the heading. */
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
    {#if meta}<span class="window-meta">{meta}</span>{/if}
    {#if actions}<div class="window-actions">
        {@render actions()}
      </div>{/if}
  </div>
  <div class="window-body min-h-0 {bodyClass}">
    {@render children()}
  </div>
</section>
