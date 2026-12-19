<script lang="ts">
  import type { ChapterInfo } from "$lib/chapters";
  import {
    previewCall,
    rootHandleArgs,
    RPC_PORTS,
    RPC_STEPS,
    runRpc,
    type RpcInput,
  } from "$lib/chapters/rpc";
  import BytesPanel from "$lib/components/simulation/BytesPanel.svelte";
  import Figure from "$lib/components/simulation/Figure.svelte";
  import Stage from "$lib/components/simulation/Stage.svelte";
  import PacketLegend from "$lib/components/simulation/PacketLegend.svelte";
  import Wire from "$lib/components/simulation/Wire.svelte";
  import { packetLayers } from "$lib/renderer/packet";
  import Button from "$lib/components/ui/Button.svelte";
  import Panel from "$lib/components/ui/Panel.svelte";
  import PixelIcon from "$lib/components/ui/PixelIcon.svelte";
  import StatusLine from "$lib/components/ui/StatusLine.svelte";
  import { hex32, toHex } from "$lib/protocols/xdr";
  import AnimatedSprite from "$lib/renderer/AnimatedSprite.svelte";
  import ChapterShell from "./ChapterShell.svelte";
  import HexField from "./HexField.svelte";

  let { chapter }: { chapter: ChapterInfo } = $props();
  const id = $props.id();

  let index = $state(0);
  let input = $state.raw<RpcInput>(RPC_STEPS[0]!.start);
  /** The input as it was when last sent; the reply comes from this. */
  let sent = $state.raw<RpcInput>();
  let sends = $state(0);

  const step = $derived(RPC_STEPS[index]!);
  const built = $derived.by(() => {
    try {
      return previewCall(input);
    } catch (error) {
      return {
        bytes: undefined,
        error: error instanceof Error ? error.message : "Cannot encode call",
      };
    }
  });
  const run = $derived(sent ? runRpc(sent) : undefined);
  const result = $derived(
    run?.call && step.task ? step.task.check(run) : undefined,
  );
  const changed = $derived(sent !== undefined && sent !== input);
  const replied = $derived(run?.reply !== undefined);
  const failed = $derived(
    run?.call !== undefined &&
      (run.dispatch?.ok === false || run.reply === undefined),
  );

  function goTo(next: number) {
    index = next;
    input = RPC_STEPS[next]!.start;
    sent = undefined;
  }

  function update(change: Partial<RpcInput>) {
    // A form change rebuilds the call, so any byte edit is dropped.
    input = { ...input, ...change, hex: undefined };
  }

  function send() {
    sent = input;
    if (run?.call) sends++;
  }

  const field = (name: keyof RpcInput) => ({
    id: `${id}-${name}`,
    value: String(input[name] ?? ""),
    oninput: (event: Event & { currentTarget: HTMLInputElement }) =>
      update({ [name]: event.currentTarget.value }),
  });
</script>

{#snippet text(
  label: string,
  name: keyof RpcInput,
  width = "w-28",
  disabled = false,
  wrap = "",
)}
  {@const props = field(name)}
  <label class="px-label {wrap}">
    {label}
    <input
      class="px-field {width}"
      id={props.id}
      value={props.value}
      oninput={props.oninput}
      {disabled}
      spellcheck="false"
      autocomplete="off"
    />
  </label>
{/snippet}

<ChapterShell {chapter} steps={RPC_STEPS} {index} onstep={goTo} {result}>
  {#snippet bench()}
    <Stage
      title="RPC exchange"
      meta={run?.dispatch
        ? `${run.dispatch.service} on port ${run.input.port}`
        : "Nothing sent yet"}
    >
      {#snippet legend()}
        <PacketLegend layers={["header", "auth", "payload"]} />
      {/snippet}
      {#snippet actors()}
        <Figure label="Client">
          <AnimatedSprite
            name="Client"
            clip={{
              animation: "exchange",
              phases: replied ? ["request", "wait", "reply"] : ["request"],
            }}
            trigger={sends}
            label="Client"
          />
        </Figure>
        <Wire
          trigger={sends}
          trips={run?.call
            ? [
                {
                  key: `call-${sends}`,
                  bytes: run.call?.bytes.length ?? 0,
                  layers: run.call
                    ? packetLayers(run.call.fields, run.call.bytes.length)
                    : [],
                  direction: "right",
                  label: `call ${run.dispatch?.xid !== undefined ? hex32(run.dispatch.xid) : ""}`,
                },
                ...(run.reply
                  ? [
                      {
                        key: `reply-${sends}`,
                        bytes: run.reply.bytes.length,
                        layers: packetLayers(
                          run.reply.fields,
                          run.reply.bytes.length,
                        ),
                        direction: "left" as const,
                        label: `reply ${run.replyHeader ? hex32(run.replyHeader.xid) : ""}`,
                      },
                    ]
                  : []),
              ]
            : []}
        />
      {/snippet}
      {#snippet host()}
        <Figure role="object" label="RPC layer">
          <AnimatedSprite
            name="RPC processor"
            clip={{ animation: "exchange" }}
            trigger={sends}
            label="RPC processor"
          />
        </Figure>
        <Figure label="Server">
          <AnimatedSprite
            name="Server"
            clip={{
              animation: "exchange",
              phases: failed
                ? ["receive"]
                : ["receive", "dispatch", "process", "reply"],
            }}
            trigger={sends}
            label="Server"
          />
        </Figure>
      {/snippet}
      {#snippet signal()}
        {#if failed}
          <AnimatedSprite
            name="Error"
            clip={{ animation: "alert", phases: ["failure"] }}
            trigger={sends}
            label="Server refused"
          />
        {/if}
      {/snippet}
      {#snippet status()}
        {#if step.id === "credentials"}<p>
            AUTH_SYS reports the client’s identity. This server requires it but
            cannot verify the claim.
          </p>{/if}
        {#if run?.dispatch}
          <p class="flex flex-wrap items-center gap-2">
            {#if run.replyStatus}
              <span class="badge {failed ? 'bad' : 'ok'}"
                >{run.replyStatus}</span
              >
            {/if}
            <span class="badge {run.dispatch.ok ? 'ok' : 'bad'}"
              >{run.dispatch.procedure}: {run.dispatch.status}</span
            >
          </p>
          {#each run.dispatch.notes as note, i (i)}
            <p><span class="px-heading">Server:</span> {note}</p>
          {/each}
        {:else if run?.call}
          <p>The server could not read an XID, so it dropped the call.</p>
        {:else}
          <p class="text-mute">
            The client sends a call. The server decodes it before dispatch.
          </p>
        {/if}
      {/snippet}
    </Stage>

    <Panel title="Build a call" class="controls-panel @4xl:col-span-6">
      <form
        class="rpc-form flex flex-col gap-2"
        onsubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        {#key step.id}
          <details
            class="editor-group"
            open={["call", "xid", "version", "procedure", "arguments"].includes(
              step.id,
            )}
          >
            <summary
              >Header <span
                >Program {input.program} · v{input.version} · Procedure {input.procedure}</span
              ></summary
            >
            <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
              {@render text("XID (hex)", "xid", "w-32")}
              <label class="px-label">
                Send to port
                <select
                  class="px-field"
                  value={input.port}
                  onchange={(event) =>
                    update({ port: Number(event.currentTarget.value) })}
                >
                  {#each RPC_PORTS as entry (entry.port)}
                    <option value={entry.port}>{entry.label}</option>
                  {/each}
                </select>
              </label>
              {@render text("Program", "program")}
              {@render text("Version", "version", "w-20")}
              {@render text("Procedure", "procedure", "w-20")}
            </div>
          </details>
          <details class="editor-group" open={step.id === "credentials"}>
            <summary
              >Credentials <span
                >{input.flavor === "sys"
                  ? "AUTH_SYS · uid " + input.uid
                  : "AUTH_NONE"}</span
              ></summary
            >
            <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
              <label class="px-label">
                Flavor
                <select
                  class="px-field"
                  value={input.flavor}
                  onchange={(event) =>
                    update({
                      flavor:
                        event.currentTarget.value === "none" ? "none" : "sys",
                    })}
                >
                  <option value="sys">AUTH_SYS (1)</option>
                  <option value="none">AUTH_NONE (0)</option>
                </select>
              </label>
              <!-- AUTH_NONE has no body: its fields stay in place, disabled. -->
              {@render text("uid", "uid", "w-24", input.flavor !== "sys")}
              {@render text("gid", "gid", "w-24", input.flavor !== "sys")}
              {@render text(
                "More gids (commas)",
                "gids",
                "w-40",
                input.flavor !== "sys",
              )}
            </div>
          </details>
          <details
            class="editor-group"
            open={["arguments", "garbage"].includes(step.id)}
          >
            <summary
              >Arguments <span>{input.args.trim() ? "Hex data" : "None"}</span
              ></summary
            >
            <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
              {@render text(
                "Argument bytes (hex)",
                "args",
                "w-full",
                false,
                "min-w-48 flex-1",
              )}
              <Button onclick={() => update({ args: rootHandleArgs() })}
                >Use the /export root handle</Button
              >
              <Button onclick={() => update({ args: "" })}>None</Button>
            </div>
          </details>
          <details class="editor-group" open={step.id === "rpc-mismatch"}>
            <summary
              >Raw call bytes <span
                >{input.hex === undefined ? "Generated" : "Edited"}</span
              ></summary
            >

            <HexField
              label="The call's bytes (hex)"
              produced={built.bytes ? toHex(built.bytes) : ""}
              value={input.hex}
              onchange={(hex) => (input = { ...input, hex })}
            />
          </details>{/key}
        <div class="flex items-center gap-4">
          <Button type="submit" variant="primary" class="w-28">
            <PixelIcon name="play" /><span>Send</span>
          </Button>
          <StatusLine
            error={run?.inputError && !run.call && !changed
              ? run.inputError
              : input.hex === undefined
                ? built.error
                : undefined}
            note={changed
              ? "Unsent changes · results refer to the last submission"
              : built.bytes && input.hex === undefined
                ? built.bytes.length + " bytes"
                : undefined}
          />
        </div>
      </form>
    </Panel>

    <BytesPanel
      class="@4xl:col-span-6"
      views={[
        {
          id: "call",
          label: run?.call ? "Call" : "Draft",
          message:
            run?.call ??
            (input.hex === undefined && built.bytes ? built : undefined),
          caption: run?.call ? "Received call" : "Unsent preview",
          empty: "No call received yet.",
        },
        {
          id: "reply",
          label: "Reply",
          message: run?.reply,
          caption: "The reply, as the client decoded it",
          empty: run?.call
            ? "The server dropped the call without replying: there was no XID to answer."
            : "No reply received yet.",
        },
      ]}
    />
  {/snippet}
</ChapterShell>
