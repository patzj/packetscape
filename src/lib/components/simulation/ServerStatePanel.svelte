<script lang="ts">
  import type { ProcessEvent } from "$lib/engine";
  import {
    FsError,
    getNode,
    listChildren,
    resolvePath,
    root,
    type FsNode,
  } from "$lib/engine/server/filesystem";
  import type { Touch, TouchRole } from "$lib/engine/server/services";
  import type { ServerState } from "$lib/engine/server/state";
  import { formatMode } from "$lib/protocols/nfs3";
  import { hex32 } from "$lib/protocols/xdr";
  import NodeIcon from "$lib/components/ui/NodeIcon.svelte";

  interface Props {
    server: ServerState;
    /** The most recent request the server handled, if any. */
    lastProcess?: ProcessEvent;
    /** Objects to highlight when there is no request, such as a bench's selection. */
    highlight?: readonly Touch[];
  }

  let { server, lastProcess, highlight = [] }: Props = $props();

  const exportIds = $derived(
    new Set(
      server.settings.exports.flatMap((path) => {
        try {
          return [resolvePath(server.fs, path).fileid];
        } catch (error) {
          // An export that does not exist yet simply has nothing to mark.
          if (!(error instanceof FsError)) throw error;
          return [];
        }
      }),
    ),
  );
  const touched = $derived(
    new Map<number, TouchRole>(
      [...(lastProcess?.touched ?? []), ...highlight].map((t) => [
        t.fileid,
        t.role,
      ]),
    ),
  );

  /** A handle is still good while its fileid exists with the same generation. */
  const handleStatus = (fileid: number, generation: number) => {
    const node = getNode(server.fs, fileid);
    if (!node) return "stale: deleted";
    return node.generation === generation
      ? "valid"
      : `stale: generation ${node.generation}`;
  };
  const size = (node: FsNode) =>
    node.type === "file" ? `${node.data.length} B` : "";
</script>

{#snippet tree(node: FsNode, depth: number)}
  {@const role = touched.get(node.fileid)}
  <li>
    <!-- One fixed-height row per node: a 16 px icon, never a sprite, so rows
         cannot overlap (docs/design.md, rule 3). -->
    <div
      class="flex h-6 items-center gap-2 pr-2 whitespace-nowrap {role
        ? 'bg-gold-tint'
        : ''}"
      style:padding-left="{8 + depth * 16}px"
    >
      <NodeIcon
        name={node.type === "dir" ? "folder" : "file"}
        selected={!!role}
      />
      <span class={node.type === "dir" ? "text-blue-ink" : ""}>
        {node.parent === null ? "/" : node.name}{node.type === "dir" &&
        node.parent !== null
          ? "/"
          : ""}
      </span>
      {#if exportIds.has(node.fileid)}<span class="badge ok">export</span>{/if}
      {#if role}<span class="badge gold">{role}</span>{/if}
      <span class="ml-auto min-w-0 truncate pl-2 text-mute tabular-nums">
        id {node.fileid}.{node.generation} · {formatMode(node.mode)} · {node.uid}:{node.gid}
        {size(node)}
      </span>
    </div>
    {#if node.type === "dir"}
      <ul>
        {#each listChildren(server.fs, node) as child (child.fileid)}
          {@render tree(child, depth + 1)}
        {/each}
      </ul>
    {/if}
  </li>
{/snippet}

<!-- A size container: in a wide panel the file system and the handles sit
     side by side, otherwise one above the other. -->
<div class="@container">
  <div
    class="grid grid-cols-1 items-start gap-4 overflow-x-auto @4xl:grid-cols-2"
  >
    <section>
      <h3 class="px-heading">File system</h3>
      <p class="mb-2 text-mute">
        fsid {server.fs.fsid} · ids shown as fileid.generation · max read {server
          .settings.maxRead} B
        {#if lastProcess}
          · highlighted: touched by {lastProcess.procedure}{lastProcess.xid !==
          undefined
            ? ` ${hex32(lastProcess.xid)}`
            : ""}
        {/if}
      </p>
      <ul class="px-inset bg-slot py-1" aria-label="Server file system">
        {@render tree(root(server.fs), 0)}
      </ul>
    </section>
    <section>
      <h3 class="px-heading mb-2">Handles issued ({server.issued.length})</h3>
      {#if server.issued.length === 0}
        <p class="text-mute">
          None yet. The server issues one for each path it resolves.
        </p>
      {:else}
        <ul class="flex flex-col gap-2">
          {#each server.issued as handle (handle.hex)}
            {@const status = handleStatus(handle.fileid, handle.generation)}
            <li class="px-inset flex gap-2 bg-slot px-2 py-1">
              <NodeIcon name="handle" class="mt-1" />
              <div class="min-w-0 flex-1">
                <div class="flex gap-2">
                  <span class="truncate">{handle.path}</span>
                  <span
                    class="badge ml-auto {status === 'valid' ? 'ok' : 'bad'}"
                    >{status}</span
                  >
                </div>
                <div class="truncate text-mute" title={handle.hex}>
                  {handle.hex}
                </div>
                <div class="text-mute">
                  fileid {handle.fileid} gen {handle.generation} · {handle.procedure}{handle.xid
                    ? ` ${hex32(handle.xid)}`
                    : ""}
                </div>
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  </div>
</div>
