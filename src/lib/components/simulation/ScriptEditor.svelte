<script lang="ts">
  import Button from "$lib/components/ui/Button.svelte";
  import StatusLine from "$lib/components/ui/StatusLine.svelte";
  import {
    describeStep,
    PRESETS,
    type HandleRef,
    type ScriptStep,
  } from "$lib/engine";
  import { MOUNT_PROGRAM } from "$lib/protocols/mount";
  import { NFS_PROGRAM } from "$lib/protocols/nfs3";
  import { IPPROTO_TCP, IPPROTO_UDP } from "$lib/protocols/portmap";
  import { fromHex } from "$lib/protocols/xdr";

  interface Props {
    script: readonly ScriptStep[];
    /** Handle cache keys the client held at any point in the current run. */
    handleKeys: readonly string[];
    /** Replaces the scenario; playback restarts. */
    onreplace: (script: ScriptStep[]) => void;
    /** Adds one step at the end and plays it. */
    onappend: (step: ScriptStep) => void;
    /** Operations offered in the form; all of them when omitted. */
    ops?: readonly ScriptStep["op"][];
    /** Offer the preset scenarios. */
    showPresets?: boolean;
  }

  let {
    script,
    handleKeys,
    onreplace,
    onappend,
    ops,
    showPresets = true,
  }: Props = $props();
  const id = $props.id();

  type Op = ScriptStep["op"];
  const OPS: { value: Op; label: string }[] = [
    { value: "getport", label: "Portmapper GETPORT" },
    { value: "mount", label: "MOUNT MNT" },
    { value: "lookup", label: "NFS LOOKUP" },
    { value: "getattr", label: "NFS GETATTR" },
    { value: "read", label: "NFS READ (one call)" },
    { value: "read-to-eof", label: "NFS READ until eof" },
    { value: "server", label: "Server-side change" },
  ];
  const HEX = "(hex)";

  const offered = $derived(
    ops ? OPS.filter((option) => ops.includes(option.value)) : OPS,
  );
  // The form starts on the first offered operation; the learner changes it.
  // svelte-ignore state_referenced_locally
  let op = $state<Op>(ops?.[0] ?? "lookup");
  let program = $state(String(NFS_PROGRAM));
  let version = $state("3");
  let protocol = $state(String(IPPROTO_TCP));
  let path = $state("/export");
  let handleKey = $state("/export");
  let handleHex = $state("");
  let name = $state("docs");
  let offset = $state("0");
  let count = $state("1024");
  let editKind = $state<
    "create-file" | "create-dir" | "write" | "rename" | "delete" | "chmod"
  >("write");
  let editPath = $state("/export/docs/readme.txt");
  let editTo = $state("/export/docs/renamed.txt");
  let contents = $state("New contents");
  let mode = $state("644");
  let uid = $state("1000");
  let gid = $state("1000");
  let error = $state<string>();

  const needsHandle = $derived(
    op === "getattr" ||
      op === "lookup" ||
      op === "read" ||
      op === "read-to-eof",
  );
  const handleLabel = $derived(
    op === "lookup"
      ? "Directory handle"
      : op === "getattr"
        ? "Object handle"
        : "File handle",
  );

  function integer(text: string, label: string, max = 0xffff_ffff): number {
    const value = Number(text);
    if (
      text.trim() === "" ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > max
    ) {
      throw new Error(`${label} must be a whole number from 0 to ${max}`);
    }
    return value;
  }

  function absolute(text: string, label: string): string {
    if (!text.startsWith("/"))
      throw new Error(`${label} must be an absolute path`);
    return text;
  }

  function handleRef(): HandleRef {
    if (handleKey !== HEX) return { kind: "cached", key: handleKey };
    fromHex(handleHex);
    return { kind: "hex", hex: handleHex.replace(/\s+/g, "").toLowerCase() };
  }

  function buildStep(): ScriptStep {
    switch (op) {
      case "getport":
        return {
          op,
          program: integer(program, "Program"),
          version: integer(version, "Version"),
          protocol: integer(protocol, "Protocol"),
        };
      case "mount":
        return { op, path };
      case "getattr":
        return { op, object: handleRef() };
      case "lookup":
        return { op, dir: handleRef(), name };
      case "read":
        return {
          op,
          file: handleRef(),
          offset: integer(offset, "Offset", Number.MAX_SAFE_INTEGER),
          count: integer(count, "Count"),
        };
      case "read-to-eof":
        return { op, file: handleRef() };
      case "server": {
        const target = absolute(editPath, "Path");
        switch (editKind) {
          case "create-file":
            return {
              op,
              edit: { kind: "create", path: target, type: "file", contents },
            };
          case "create-dir":
            return { op, edit: { kind: "create", path: target, type: "dir" } };
          case "write":
            return { op, edit: { kind: "write", path: target, contents } };
          case "rename":
            return {
              op,
              edit: {
                kind: "rename",
                from: target,
                to: absolute(editTo, "New path"),
              },
            };
          case "delete":
            return { op, edit: { kind: "delete", path: target } };
          case "chmod": {
            const parsedMode = Number.parseInt(mode, 8);
            if (!/^[0-7]{3,4}$/.test(mode))
              throw new Error("Mode must be 3 or 4 octal digits, such as 644");
            return {
              op,
              edit: {
                kind: "chmod",
                path: target,
                mode: parsedMode,
                uid: integer(uid, "uid"),
                gid: integer(gid, "gid"),
              },
            };
          }
        }
      }
    }
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    try {
      const step = buildStep();
      error = undefined;
      onappend(step);
    } catch (problem) {
      error = (problem as Error).message;
    }
  }

  function move(index: number, delta: number) {
    const next = [...script];
    const [step] = next.splice(index, 1);
    next.splice(index + delta, 0, step!);
    onreplace(next);
  }

  const input = "px-field";
  const label = "px-label";
</script>

<!-- The step list and the form each have a fixed height, so adding steps or
     changing the operation never moves what is below (docs/design.md, rule 5). -->
<div class="flex flex-col gap-4">
  <div class="flex h-8 flex-wrap items-center gap-2 overflow-hidden">
    {#if showPresets}<span class="text-mute">Load a scenario:</span>
      {#each PRESETS as preset (preset.id)}
        <Button
          size="sm"
          title={preset.description}
          onclick={() => onreplace([...preset.script])}>{preset.title}</Button
        >
      {/each}{/if}
    <Button
      size="sm"
      onclick={() => onreplace([])}
      disabled={script.length === 0}>Clear</Button
    >
  </div>

  <!-- Room for five steps before the list grows. -->
  <ol class="px-inset min-h-[164px] bg-slot" aria-label="Scenario steps">
    {#each script as step, index (index)}
      <li
        class="flex h-8 items-center gap-2 border-b-2 border-card-2 pr-1 pl-2"
      >
        <span class="w-6 text-right text-mute tabular-nums">{index + 1}</span>
        <span
          class="min-w-0 flex-1 truncate {step.op === 'server'
            ? 'text-cyan-ink'
            : ''}"
        >
          {describeStep(step)}
        </span>
        <Button
          size="sm"
          aria-label="Move step {index + 1} up"
          disabled={index === 0}
          onclick={() => move(index, -1)}>Up</Button
        >
        <Button
          size="sm"
          aria-label="Move step {index + 1} down"
          disabled={index === script.length - 1}
          onclick={() => move(index, 1)}>Down</Button
        >
        <Button
          size="sm"
          aria-label="Remove step {index + 1}"
          onclick={() => onreplace(script.filter((_, i) => i !== index))}
        >
          Remove
        </Button>
      </li>
    {:else}
      <li class="p-2 text-mute">
        No steps. Load a scenario or add an operation below.
      </li>
    {/each}
  </ol>

  <!-- Tall enough for two rows of fields, the most any operation wraps to
       (measured at 1280 to 1920 px), so the button stays put when the
       operation changes. -->
  <form
    class="flex min-h-[226px] flex-col gap-2 border-t-2 border-line pt-4"
    onsubmit={submit}
    aria-labelledby="{id}-title"
  >
    <h3 id="{id}-title" class="px-heading">Add an operation</h3>
    <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
      <label class={label}>
        Operation
        <select class={input} bind:value={op}>
          {#each offered as option (option.value)}
            <option value={option.value}>{option.label}</option>
          {/each}
        </select>
      </label>

      {#if op === "getport"}
        <label class={label}>
          Program
          <select class={input} bind:value={program}>
            <option value={String(MOUNT_PROGRAM)}
              >MOUNT ({MOUNT_PROGRAM})</option
            >
            <option value={String(NFS_PROGRAM)}>NFS ({NFS_PROGRAM})</option>
            <option value="100099">Unregistered (100099)</option>
          </select>
        </label>
        <label class={label}
          >Version <input
            class="{input} w-16"
            inputmode="numeric"
            bind:value={version}
          /></label
        >
        <label class={label}>
          Protocol
          <select class={input} bind:value={protocol}>
            <option value={String(IPPROTO_TCP)}>TCP (6)</option>
            <option value={String(IPPROTO_UDP)}>UDP (17)</option>
          </select>
        </label>
      {:else if op === "mount"}
        <label class={label}
          >Export path <input class="{input} w-48" bind:value={path} /></label
        >
      {:else if op === "server"}
        <label class={label}>
          Change
          <select class={input} bind:value={editKind}>
            <option value="write">Write file contents</option>
            <option value="create-file">Create file</option>
            <option value="create-dir">Create directory</option>
            <option value="rename">Rename or move</option>
            <option value="delete">Delete</option>
            <option value="chmod">Set mode and owner</option>
          </select>
        </label>
        <label class={label}
          >Path <input class="{input} w-60" bind:value={editPath} /></label
        >
        {#if editKind === "rename"}
          <label class={label}
            >New path <input class="{input} w-60" bind:value={editTo} /></label
          >
        {:else if editKind === "chmod"}
          <label class={label}
            >Mode (octal) <input
              class="{input} w-20"
              bind:value={mode}
            /></label
          >
          <label class={label}
            >uid <input
              class="{input} w-20"
              inputmode="numeric"
              bind:value={uid}
            /></label
          >
          <label class={label}
            >gid <input
              class="{input} w-20"
              inputmode="numeric"
              bind:value={gid}
            /></label
          >
        {/if}
      {/if}

      {#if needsHandle}
        <label class={label}>
          {handleLabel}
          <select class={input} bind:value={handleKey}>
            {#each handleKeys as key (key)}
              <option value={key}>{key}</option>
            {/each}
            <option value={HEX}>Literal bytes (hex)…</option>
          </select>
        </label>
        {#if handleKey === HEX}
          <label class={label}
            >Handle hex <input
              class="{input} w-72"
              bind:value={handleHex}
              placeholder="00000001…"
            /></label
          >
        {/if}
      {/if}
      {#if op === "lookup"}
        <label class={label}
          >Name <input class="{input} w-40" bind:value={name} /></label
        >
      {:else if op === "read"}
        <label class={label}
          >Offset <input
            class="{input} w-24"
            inputmode="numeric"
            bind:value={offset}
          /></label
        >
        <label class={label}
          >Count <input
            class="{input} w-24"
            inputmode="numeric"
            bind:value={count}
          /></label
        >
      {/if}
      {#if op === "server" && (editKind === "write" || editKind === "create-file")}
        <label class={label}
          >Contents <input class="{input} w-72" bind:value={contents} /></label
        >
      {/if}
    </div>
    <div class="mt-auto flex flex-none items-center gap-4 pt-2">
      <Button type="submit" variant="primary" class="w-36">Add and play</Button>
      <StatusLine {error} />
    </div>
  </form>
</div>
