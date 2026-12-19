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

<!-- One line under a form or beside its button. It keeps its height when
     empty, so a message never moves what is below (docs/design.md, rule 5). -->
<p
  class="h-6 min-w-0 truncate {error
    ? 'bg-red-tint px-2'
    : 'text-mute'} {className}"
  role={error ? "alert" : undefined}
  title={error ?? note}
>
  {error ?? note ?? ""}
</p>
