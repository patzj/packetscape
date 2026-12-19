<script lang="ts">
  import type { ChapterInfo } from "$lib/chapters";
  import {
    buildCall,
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
      return { bytes: buildCall(input) };
    } catch (error) {
      return { error: (error as Error).message };
    }
  });
  const run = $derived(sent ? runRpc(sent) : undefined);
  const result = $derived(
    run && step.task
      ? step.task.check(run)
      : step.task
        ? { done: false, detail: "Press Send to deliver the call." }
        : undefined,
  );
  const changed = $derived(sent !== undefined && sent !== input);
  const replied = $derived(run?.reply !== undefined);
  const failed = $derived(
    run !== undefined &&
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
    sends++;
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
)}
  {@const props = field(name)}
  <div>
    <label class="px-label" for={props.id}>{label}</label>
    <input
      class="px-field mt-1 {width}"
      id={props.id}
      value={props.value}
      oninput={props.oninput}
      {disabled}
      spellcheck="false"
      autocomplete="off"
    />
  </div>
{/snippet}

<ChapterShell {chapter} steps={RPC_STEPS} {index} onstep={goTo} {result}>
  {#snippet bench()}
    <Stage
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
          trips={run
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
            <p class="text-soft">Server: {note}</p>
          {/each}
        {:else if run}
          <p>The server could not read an XID, so it dropped the call.</p>
        {:else}
          <p class="text-mute">Build a call below and press Send.</p>
        {/if}
      {/snippet}
    </Stage>

    <Panel title="Controls" meta="Every field is real XDR">
      <form
        class="flex flex-col gap-4"
        onsubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <!-- The header and the credential share a row when both fit, so Send
             stays closer to the stage on wide screens. -->
        <div class="flex flex-wrap gap-x-8 gap-y-4">
          <fieldset class="flex flex-wrap items-end gap-x-4 gap-y-2">
            <legend class="px-heading mb-2"
              >Header: rpc_msg and call_body</legend
            >
            {@render text("XID (hex)", "xid", "w-32")}
            <div>
              <label class="px-label" for="{id}-port">Send to port</label>
              <select
                id="{id}-port"
                class="px-field mt-1"
                value={input.port}
                onchange={(event) =>
                  update({ port: Number(event.currentTarget.value) })}
              >
                {#each RPC_PORTS as entry (entry.port)}
                  <option value={entry.port}>{entry.label}</option>
                {/each}
              </select>
            </div>
            {@render text("Program", "program")}
            {@render text("Version", "version", "w-20")}
            {@render text("Procedure", "procedure", "w-20")}
          </fieldset>

          <fieldset class="flex flex-wrap items-end gap-x-4 gap-y-2">
            <legend class="px-heading mb-2">Credential</legend>
            <div>
              <label class="px-label" for="{id}-flavor">Flavor</label>
              <select
                id="{id}-flavor"
                class="px-field mt-1"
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
            </div>
            <!-- AUTH_NONE has no body: its fields stay in place, disabled. -->
            {@render text("uid", "uid", "w-24", input.flavor !== "sys")}
            {@render text("gid", "gid", "w-24", input.flavor !== "sys")}
            {@render text(
              "More gids (commas)",
              "gids",
              "w-40",
              input.flavor !== "sys",
            )}
          </fieldset>
        </div>

        <fieldset class="flex flex-wrap items-end gap-x-4 gap-y-2">
          <legend class="px-heading mb-2">Arguments</legend>
          {@render text("Argument bytes (hex)", "args", "w-[32rem] max-w-full")}
          <Button onclick={() => update({ args: rootHandleArgs() })}
            >Use the /export root handle</Button
          >
          <Button onclick={() => update({ args: "" })}>None</Button>
        </fieldset>

        <HexField
          label="The call's bytes (hex)"
          produced={built.bytes ? toHex(built.bytes) : ""}
          value={input.hex}
          onchange={(hex) => (input = { ...input, hex })}
        />

        <div class="flex h-8 items-center gap-4">
          <Button type="submit" variant="primary" class="w-28">
            <PixelIcon name="play" /><span>Send</span>
          </Button>
          <p
            class="min-w-0 truncate {built.error
              ? 'bg-red-tint px-2'
              : 'text-mute'}"
            role={built.error ? "alert" : undefined}
            title={built.error}
          >
            {#if built.error}{built.error}{:else if changed}Changed since the
              last send. Send again to see the reply.{/if}
          </p>
        </div>
      </form>
    </Panel>

    <BytesPanel
      views={[
        {
          id: "call",
          label: "Call",
          message: run?.call,
          caption: "The call, as the server decoded it",
          empty: "Press Send to see the call the server received.",
        },
        {
          id: "reply",
          label: "Reply",
          message: run?.reply,
          caption: "The reply, as the client decoded it",
          empty: run
            ? "The server dropped the call without replying: there was no XID to answer."
            : "No reply yet.",
        },
      ]}
    />
  {/snippet}
</ChapterShell>
