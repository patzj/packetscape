<script lang="ts">
  interface Props {
    /** Shown on a red tint and announced. */
    error?: string;
    /** Quiet text for when there is no error. */
    note?: string;
    class?: string;
  }

  let { error, note, class: className = "" }: Props = $props();
</script>

{#if error || note}
  <p
    class="min-w-0 wrap-anywhere {error
      ? 'bg-red-tint px-2'
      : 'text-mute'} {className}"
    role={error ? "alert" : undefined}
    title={error ?? note}
  >
    {error ?? note ?? ""}
  </p>{/if}
