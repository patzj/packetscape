<script lang="ts">
  import { programName, type ClientState } from "$lib/engine";
  import NodeIcon from "$lib/components/ui/NodeIcon.svelte";
  import { hex32 } from "$lib/protocols/xdr";

  interface Props {
    client: ClientState;
  }

  let { client }: Props = $props();

  const decoder = new TextDecoder();
</script>

<div class="flex flex-col gap-4">
  <dl class="grid grid-cols-[auto_1fr] gap-x-4">
    <dt class="text-mute">Next xid</dt>
    <dd>{hex32(client.nextXid)}</dd>
    <dt class="text-mute">Waiting for</dt>
    <dd>
      {client.awaiting
        ? `${client.awaiting.procedure} ${hex32(client.awaiting.xid)}`
        : "nothing"}
    </dd>
    <dt class="text-mute">Ports known</dt>
    <dd>
      {client.ports.length === 0
        ? "none"
        : client.ports
            .map(
              (entry) =>
                `${programName(entry.program)} v${entry.version} → ${entry.port}`,
            )
            .join(", ")}
    </dd>
  </dl>
  <div>
    <h3 class="px-heading">Handle cache</h3>
    <p class="mb-2 text-mute">Client policy: keyed by path.</p>
    {#if client.handles.length === 0}
      <p class="text-mute">Empty.</p>
    {:else}
      <ul class="flex flex-col gap-1">
        {#each client.handles as handle (handle.key)}
          <li class="flex h-6 gap-2 bg-slot px-2 whitespace-nowrap">
            <NodeIcon name="handle" class="self-center" />
            <span>{handle.key}</span>
            <span class="truncate text-mute" title={handle.hex}
              >{handle.hex}</span
            >
          </li>
        {/each}
      </ul>
    {/if}
  </div>
  {#each client.reads as read (read.key)}
    <div>
      <h3 class="px-heading mb-2">
        Read {read.key}: {read.data.length} B{read.eof ? ", eof" : ""}
      </h3>
      <pre
        class="px-inset h-40 overflow-auto bg-term p-2 font-text whitespace-pre-wrap text-term-ink">{decoder.decode(
          read.data,
        )}</pre>
    </div>
  {/each}
</div>
