<script lang="ts">
  interface Props {
    /** Paragraphs; text between backticks renders as code. */
    paragraphs: readonly string[];
    class?: string;
  }

  let { paragraphs, class: className = "" }: Props = $props();

  const parts = (text: string) =>
    text.split("`").map((part, index) => ({ part, code: index % 2 === 1 }));
</script>

<div class="flex flex-col gap-4 {className}">
  {#each paragraphs as paragraph, index (index)}
    <p>
      {#each parts(paragraph) as { part, code }, i (i)}{#if code}<code
            class="px-code">{part}</code
          >{:else}{part}{/if}{/each}
    </p>
  {/each}
</div>
