<script lang="ts">
  import type { ChapterInfo } from "$lib/chapters";
  import {
    describeAction,
    FS_STEPS,
    runFs,
    type FsAction,
    type FsInput,
  } from "$lib/chapters/filesystem";
  import BytesPanel from "$lib/components/simulation/BytesPanel.svelte";
  import Figure from "$lib/components/simulation/Figure.svelte";
  import Stage from "$lib/components/simulation/Stage.svelte";
  import ServerStatePanel from "$lib/components/simulation/ServerStatePanel.svelte";
  import Button from "$lib/components/ui/Button.svelte";
  import Panel from "$lib/components/ui/Panel.svelte";
  import {
    FsError,
    listChildren,
    pathOf,
    resolvePath,
    root,
    type FsNode,
  } from "$lib/engine/server/filesystem";
  import AnimatedSprite from "$lib/renderer/AnimatedSprite.svelte";
  import Sprite from "$lib/renderer/Sprite.svelte";
  import ChapterShell from "./ChapterShell.svelte";

  let { chapter }: { chapter: ChapterInfo } = $props();
  const id = $props.id();

  type ActionKind = "handle" | "write" | "delete" | "create";

  let index = $state(0);
  let input = $state.raw<FsInput>(FS_STEPS[0]!.start);
  let kind = $state<ActionKind>("handle");
  let path = $state("/export/docs/notes.txt");
  let contents = $state("Changed by the administrator.\n");

  const step = $derived(FS_STEPS[index]!);
  const run = $derived(runFs(input));
  const result = $derived(step.task?.check(run));

  const paths = $derived.by(() => {
    const out: string[] = [];
    const walk = (node: FsNode) => {
      out.push(pathOf(run.server.fs, node));
      if (node.type === "dir")
        for (const child of listChildren(run.server.fs, node)) walk(child);
    };
    walk(root(run.server.fs));
    return out;
  });
  const inspected = $derived.by(() => {
    try {
      const node = resolvePath(run.server.fs, input.inspect);
      return [{ fileid: node.fileid, role: "object" as const }];
    } catch (error) {
      if (!(error instanceof FsError)) throw error;
      return [];
    }
  });

  const HANDLE_TEXT = {
    valid: "The handle is valid: it names a live object.",
    stale: "The handle is stale: NFS requests with it would get NFS3ERR_STALE.",
    unknown: "This is not one of this server's handles.",
  } as const;
  const handleBad = $derived(
    run.handle?.status !== undefined && run.handle.status !== "valid",
  );

  function goTo(next: number) {
    index = next;
    input = FS_STEPS[next]!.start;
  }

  function add(event: SubmitEvent) {
    event.preventDefault();
    const action: FsAction =
      kind === "handle"
        ? { kind: "handle", path }
        : kind === "write"
          ? { kind: "edit", edit: { kind: "write", path, contents } }
          : kind === "delete"
            ? { kind: "edit", edit: { kind: "delete", path } }
            : {
                kind: "edit",
                edit: { kind: "create", path, type: "file", contents },
              };
    input = { ...input, actions: [...input.actions, action], handle: "" };
  }

  function remove(at: number) {
    input = {
      ...input,
      actions: input.actions.filter((_, i) => i !== at),
    };
  }
</script>

<ChapterShell {chapter} steps={FS_STEPS} {index} onstep={goTo} {result}>
  {#snippet bench()}
    <Stage
      meta="{input.actions.length} action{input.actions.length === 1
        ? ''
        : 's'} applied"
    >
      {#snippet actors()}
        <Figure label="Server">
          <AnimatedSprite
            name="Server"
            clip={{ animation: "exchange", phases: ["process"] }}
            trigger={input.actions.length}
            label="Server"
          />
        </Figure>
        <Figure role="object" label="File system">
          <Sprite name="Storage" label="File system" />
        </Figure>
        <Figure role="object" label="Handle">
          {#if run.handle}
            <AnimatedSprite
              name="File handle"
              clip={{ animation: "focus", phases: ["selected"] }}
              trigger={run.handle ? input.handle + input.actions.length : ""}
              label="Handle"
            />
          {/if}
        </Figure>
        <Figure role="object" label="Attributes">
          {#if run.attributes}
            <AnimatedSprite
              name="Metadata"
              clip={{ animation: "focus", phases: ["selected"] }}
              trigger={input.inspect}
              label="Attributes"
            />
          {/if}
        </Figure>
      {/snippet}
      {#snippet signal()}
        {#if handleBad || run.attributesError}
          <AnimatedSprite
            name="Error"
            clip={{ animation: "alert", phases: ["failure"] }}
            trigger={(run.handle?.status ?? "") + (run.attributesError ?? "")}
            label="Error"
          />
        {/if}
      {/snippet}
      {#snippet status()}
        {#if run.handle?.status}
          <p>{HANDLE_TEXT[run.handle.status]}</p>
        {:else}
          <p class="text-mute">No handle yet. Get one by path.</p>
        {/if}
        {#if run.attributesError}
          <p>{run.attributesError}</p>
        {/if}
      {/snippet}
    </Stage>

    <Panel
      title="Controls"
      meta="Applied in order to a fresh server"
      class="@6xl:col-span-6"
    >
      <div class="flex flex-col gap-4">
        <h3 class="px-heading -mb-2">Actions</h3>
        <!-- Room for four actions before the list grows. -->
        <ol class="px-inset min-h-[132px] bg-slot" aria-label="Actions">
          {#each run.results as entry, i (i)}
            <li
              class="flex h-8 items-center gap-2 border-b-2 border-card-2 pr-1 pl-2"
            >
              <span class="w-6 flex-none text-right text-mute">{i + 1}</span>
              <span
                class="min-w-0 flex-1 truncate"
                title="{describeAction(entry.action)} · {entry.text}"
              >
                {describeAction(entry.action)}
                <span class={entry.ok ? "text-mute" : "text-red-ink"}
                  >· {entry.text}</span
                >
              </span>
              <Button
                size="sm"
                aria-label="Remove action {i + 1}"
                onclick={() => remove(i)}>Remove</Button
              >
            </li>
          {:else}
            <li class="p-2 text-mute">No actions yet. Add one below.</li>
          {/each}
        </ol>

        <form class="flex flex-col gap-4" onsubmit={add}>
          <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
            <label class="px-label">
              Action
              <select class="px-field" bind:value={kind}>
                <option value="handle">Get a handle by path</option>
                <option value="write">Write file contents</option>
                <option value="create">Create a file</option>
                <option value="delete">Delete</option>
              </select>
            </label>
            <label class="px-label">
              Path
              <input
                class="px-field w-56"
                list="{id}-paths"
                spellcheck="false"
                bind:value={path}
              />
            </label>
            <datalist id="{id}-paths">
              {#each paths as entry (entry)}<option value={entry}
                ></option>{/each}
            </datalist>
            <!-- Only writes and creates take contents; the field stays in place. -->
            <label class="px-label min-w-40 flex-1">
              Contents
              <input
                class="px-field w-full"
                disabled={kind !== "write" && kind !== "create"}
                bind:value={contents}
              />
            </label>
          </div>
          <div>
            <Button type="submit" variant="primary">Add action</Button>
          </div>
        </form>

        <h3 class="px-heading -mb-2">Inspect</h3>
        <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
          <label class="px-label">
            Show the attributes of
            <select
              class="px-field w-56"
              value={input.inspect}
              onchange={(event) =>
                (input = { ...input, inspect: event.currentTarget.value })}
            >
              {#each paths as entry (entry)}
                <option value={entry}>{entry}</option>
              {/each}
              {#if !paths.includes(input.inspect)}
                <option value={input.inspect}>{input.inspect} (gone)</option>
              {/if}
            </select>
          </label>
          <label class="px-label min-w-48 flex-1">
            Handle to take apart (hex, blank for the newest)
            <input
              class="px-field w-full"
              spellcheck="false"
              autocomplete="off"
              value={input.handle}
              oninput={(event) =>
                (input = { ...input, handle: event.currentTarget.value })}
            />
          </label>
        </div>
      </div>
    </Panel>

    <BytesPanel
      class="@6xl:col-span-6"
      views={[
        {
          id: "handle",
          label: "Handle",
          message: run.handle,
          caption: "Inside the handle: this server's layout (server policy)",
          empty: "No handle yet. Get one by path.",
        },
        {
          id: "attributes",
          label: "Attributes",
          message: run.attributes,
          caption: `fattr3 of ${input.inspect}`,
          empty: run.attributesError ?? "No attributes. Choose a path below.",
        },
      ]}
    />

    <!-- The last region: it grows only when the learner adds actions, and
         nothing sits below it to move. -->
    <Panel title="Server" meta="After the actions above">
      <ServerStatePanel server={run.server} highlight={inspected} />
    </Panel>
  {/snippet}
</ChapterShell>
