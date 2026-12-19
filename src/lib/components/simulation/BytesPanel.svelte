<script lang="ts">
  import type { XdrField } from "$lib/protocols/xdr";
  import { Tabs } from "bits-ui";
  import Panel from "$lib/components/ui/Panel.svelte";
  import PacketInspector, {
    type InspectedBytes,
  } from "./PacketInspector.svelte";

  export interface BytesView {
    readonly id: string;
    /** Tab label, when there is more than one view. */
    readonly label: string;
    readonly message?: InspectedBytes;
    readonly caption?: string;
    readonly empty: string;
  }

  interface Props {
    views: readonly BytesView[];
    meta?: string;
    /** Bytes per hex line; see PacketInspector. */
    bytesPerRow?: number;
    onfieldselect?: (message: InspectedBytes, field: XdrField) => void;
    /** Classes for the outermost element, such as its place in the bench grid. */
    class?: string;
  }

  let {
    views,
    meta,
    bytesPerRow,
    onfieldselect,
    class: className = "",
  }: Props = $props();
  const BODY = "flex flex-1 flex-col p-4";
  // svelte-ignore state_referenced_locally
  let open = $state(views[0]?.id ?? "");
  // A chapter step can swap the views; fall back to the first when the open one goes.
  const current = $derived(
    views.some((view) => view.id === open) ? open : (views[0]?.id ?? ""),
  );
</script>

<!-- The bytes region of every chapter: one inspector, with tabs in the title
     bar when there is more than one message, so it never stacks. The inspector grows with the selected message up to its scroll limits. -->
{#if views.length > 1}
  <!-- The tabs' root is the grid item, so it passes its height on to the
       window inside. -->
  <Tabs.Root
    value={current}
    onValueChange={(value) => (open = value)}
    class="bytes-panel flex flex-col {className}"
  >
    <Panel title="Bytes" {meta} class="flex-1" bodyClass={BODY}>
      {#snippet actions()}
        <Tabs.List class="flex gap-2">
          {#each views as view (view.id)}
            <Tabs.Trigger value={view.id} class="px-btn small"
              >{view.label}</Tabs.Trigger
            >
          {/each}
        </Tabs.List>
      {/snippet}
      {#each views as view (view.id)}
        <Tabs.Content value={view.id} class="flex flex-1 flex-col">
          <PacketInspector
            message={view.message}
            caption={view.caption}
            empty={view.empty}
            {bytesPerRow}
            {onfieldselect}
          />
        </Tabs.Content>
      {/each}
    </Panel>
  </Tabs.Root>
{:else if views[0]}
  <Panel title="Bytes" {meta} class="bytes-panel {className}" bodyClass={BODY}>
    <PacketInspector
      message={views[0].message}
      caption={views[0].caption}
      empty={views[0].empty}
      {bytesPerRow}
      {onfieldselect}
    />
  </Panel>
{/if}
