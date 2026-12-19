<script lang="ts">
  import Button from "$lib/components/ui/Button.svelte";
  import StatusLine from "$lib/components/ui/StatusLine.svelte";
  import NodeIcon from "$lib/components/ui/NodeIcon.svelte";
  import {
    FsError,
    joinPath,
    listChildren,
    pathOf,
    resolvePath,
    root,
    type FsNode,
  } from "$lib/engine/server/filesystem";
  import {
    applyServerEdit,
    MAX_READ_LIMIT,
    validateSettings,
    type ServerEdit,
    type ServerState,
  } from "$lib/engine/server/state";
  import { formatMode } from "$lib/protocols/nfs3";

  interface Props {
    /** The server as it is before the scenario runs. */
    server: ServerState;
    onchange: (server: ServerState) => void;
  }

  let { server, onchange }: Props = $props();
  const id = $props.id();

  let selectedPath = $state("/export/docs/readme.txt");
  let error = $state<string>();

  const selected = $derived.by((): FsNode => {
    try {
      return resolvePath(server.fs, selectedPath);
    } catch (problem) {
      if (!(problem instanceof FsError)) throw problem;
      return root(server.fs);
    }
  });
  const selectedFullPath = $derived(pathOf(server.fs, selected));

  // Drafts start from the selected object and reset when the selection or the server changes.
  let draftName = $derived(selected.name);
  let draftMode = $derived(formatMode(selected.mode).slice(1));
  let draftUid = $derived(String(selected.uid));
  let draftGid = $derived(String(selected.gid));
  let draftContents = $derived(
    selected.type === "file" ? new TextDecoder().decode(selected.data) : "",
  );
  let newName = $state("new.txt");
  let newType = $state<"file" | "dir">("file");
  let exportsText = $derived(server.settings.exports.join("\n"));
  let maxReadText = $derived(String(server.settings.maxRead));

  function apply(edit: ServerEdit, nextSelection?: string) {
    const next = structuredClone(server);
    try {
      applyServerEdit(next, edit);
    } catch (problem) {
      if (!(problem instanceof FsError)) throw problem;
      error = problem.message;
      return;
    }
    error = undefined;
    if (nextSelection) selectedPath = nextSelection;
    onchange(next);
  }

  function parentPath(node: FsNode): string {
    const path = pathOf(server.fs, node);
    return path.slice(0, path.lastIndexOf("/")) || "/";
  }

  function saveAttributes() {
    if (!/^[0-7]{3,4}$/.test(draftMode))
      return void (error = "Mode must be 3 or 4 octal digits, such as 644");
    const uid = Number(draftUid);
    const gid = Number(draftGid);
    if (
      ![uid, gid].every(
        (n) => Number.isInteger(n) && n >= 0 && n <= 0xffff_ffff,
      )
    ) {
      return void (error =
        "uid and gid must be whole numbers from 0 to 4294967295");
    }
    apply({
      kind: "chmod",
      path: selectedFullPath,
      mode: Number.parseInt(draftMode, 8),
      uid,
      gid,
    });
  }

  function rename() {
    const to = joinPath(parentPath(selected), draftName);
    apply({ kind: "rename", from: selectedFullPath, to }, to);
  }

  function saveSettings() {
    const exports = exportsText
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    const settings = { exports, maxRead: Number(maxReadText) };
    const problem = validateSettings(settings);
    if (problem) return void (error = problem);
    error = undefined;
    onchange({ ...structuredClone(server), settings });
  }

  const input = "px-field";
  const label = "px-label";
</script>

{#snippet tree(node: FsNode, depth: number)}
  {@const path = pathOf(server.fs, node)}
  <li>
    <button
      type="button"
      class="flex h-6 w-full items-center gap-2 pr-2 text-left whitespace-nowrap hover:bg-gold-tint
        {path === selectedFullPath
        ? 'bg-gold text-ink hover:bg-gold [&_span]:text-ink'
        : ''}"
      style:padding-left="{8 + depth * 16}px"
      aria-pressed={path === selectedFullPath}
      onclick={() => (selectedPath = path)}
    >
      <NodeIcon name={node.type === "dir" ? "folder" : "file"} />
      <span class={node.type === "dir" ? "text-blue-ink" : ""}
        >{node.parent === null ? "/" : node.name}</span
      >
      <span class="ml-auto text-mute"
        >{formatMode(node.mode)} {node.uid}:{node.gid}</span
      >
    </button>
    {#if node.type === "dir"}
      <ul>
        {#each listChildren(server.fs, node) as child (child.fileid)}
          {@render tree(child, depth + 1)}
        {/each}
      </ul>
    {/if}
  </li>
{/snippet}

<!-- A size container: the tree and the editor sit side by side only when
     both fit, whatever the window's width. -->
<div class="@container flex flex-col gap-4">
  <p class="text-mute">
    Changes here set the server's starting state and run the scenario again from
    the start. To change files partway through a scenario, add a server-side
    change step instead.
  </p>

  <h3 class="px-heading -mb-2">Starting files</h3>
  <div class="grid items-start gap-4 @min-[46rem]:grid-cols-2">
    <ul class="px-inset bg-slot py-1" aria-label="Starting file system">
      {@render tree(root(server.fs), 0)}
    </ul>

    <div class="flex flex-col gap-4" aria-labelledby="{id}-selected">
      <h3 id="{id}-selected" class="truncate">
        {selectedFullPath} · fileid {selected.fileid}, generation {selected.generation}
      </h3>
      {#if selected.parent !== null}
        <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
          <label class={label}
            >Name <input class="{input} w-44" bind:value={draftName} /></label
          >
          <Button
            size="sm"
            onclick={rename}
            disabled={draftName === selected.name}>Rename</Button
          >
          <Button
            size="sm"
            variant="danger"
            onclick={() =>
              apply(
                { kind: "delete", path: selectedFullPath },
                parentPath(selected),
              )}>Delete</Button
          >
        </div>
      {/if}
      <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
        <label class={label}
          >Mode <input class="{input} w-20" bind:value={draftMode} /></label
        >
        <label class={label}
          >uid <input
            class="{input} w-20"
            inputmode="numeric"
            bind:value={draftUid}
          /></label
        >
        <label class={label}
          >gid <input
            class="{input} w-20"
            inputmode="numeric"
            bind:value={draftGid}
          /></label
        >
        <Button size="sm" onclick={saveAttributes}>Set</Button>
      </div>
      {#if selected.type === "file"}
        <label class={label}>
          Contents ({new TextEncoder().encode(draftContents).length} bytes)
          <textarea class="{input} w-full" rows="3" bind:value={draftContents}
          ></textarea>
        </label>
        <div>
          <Button
            size="sm"
            onclick={() =>
              apply({
                kind: "write",
                path: selectedFullPath,
                contents: draftContents,
              })}>Save contents</Button
          >
        </div>
      {:else}
        <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
          <label class={label}
            >New entry <input
              class="{input} w-36"
              bind:value={newName}
            /></label
          >
          <label class={label}>
            Type
            <select class={input} bind:value={newType}>
              <option value="file">File</option>
              <option value="dir">Directory</option>
            </select>
          </label>
          <Button
            size="sm"
            onclick={() => {
              const path = joinPath(selectedFullPath, newName);
              apply(
                { kind: "create", path, type: newType, contents: "" },
                path,
              );
            }}>Add</Button
          >
        </div>
      {/if}
    </div>
  </div>

  <h3 class="px-heading -mb-2">Settings</h3>
  <form
    class="flex flex-col gap-4"
    onsubmit={(event) => {
      event.preventDefault();
      saveSettings();
    }}
  >
    <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
      <label class={label}>
        Exports (one path per line)
        <textarea class="{input} w-56" rows="2" bind:value={exportsText}
        ></textarea>
      </label>
      <label class={label}>
        Maximum read size (bytes, 1–{MAX_READ_LIMIT})
        <input
          class="{input} w-32"
          inputmode="numeric"
          bind:value={maxReadText}
        />
      </label>
    </div>
    <!-- One status line for every change on this tab. -->
    <div class="flex items-center gap-4">
      <Button type="submit" variant="primary">Apply settings</Button>
      <StatusLine {error} />
    </div>
  </form>
</div>
