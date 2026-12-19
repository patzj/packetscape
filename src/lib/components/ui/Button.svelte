<script lang="ts">
  import type { Snippet } from "svelte";
  import type { HTMLButtonAttributes } from "svelte/elements";

  interface Props extends HTMLButtonAttributes {
    variant?: "primary" | "secondary" | "danger";
    size?: "sm" | "md";
    children: Snippet;
  }

  let {
    variant = "secondary",
    size = "md",
    class: className = "",
    type = "button",
    children,
    ...rest
  }: Props = $props();

  const variants = { primary: "primary", secondary: "", danger: "danger" };
</script>

<button
  {type}
  class="px-btn {variants[variant]} {size === 'sm' ? 'small' : ''} {className}"
  {...rest}
>
  {@render children()}
</button>
