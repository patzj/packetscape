<script lang="ts">
  import Button from "$lib/components/ui/Button.svelte";
  import StatusLine from "$lib/components/ui/StatusLine.svelte";
  import {
    MAX_READ_COUNT,
    type ClientSettings,
    type CredentialFlavor,
  } from "$lib/engine";

  interface Props {
    settings: ClientSettings;
    onchange: (settings: ClientSettings) => void;
  }

  let { settings, onchange }: Props = $props();

  let uid = $derived(String(settings.uid));
  let gid = $derived(String(settings.gid));
  let flavor = $derived<CredentialFlavor>(settings.flavor);
  let readCount = $derived(String(settings.readCount));
  let error = $state<string>();

  function save(event: SubmitEvent) {
    event.preventDefault();
    const next = {
      uid: Number(uid),
      gid: Number(gid),
      flavor,
      readCount: Number(readCount),
    };
    if (
      ![next.uid, next.gid].every(
        (n) => Number.isInteger(n) && n >= 0 && n <= 0xffff_ffff,
      )
    ) {
      error = "uid and gid must be whole numbers from 0 to 4294967295";
      return;
    }
    if (
      !Number.isInteger(next.readCount) ||
      next.readCount < 1 ||
      next.readCount > MAX_READ_COUNT
    ) {
      error = `READ count must be a whole number from 1 to ${MAX_READ_COUNT}`;
      return;
    }
    error = undefined;
    onchange(next);
  }

  const input = "px-field";
  const label = "px-label";
</script>

<form class="flex flex-col gap-4" onsubmit={save}>
  <p class="text-mute">
    These are client policy: the RFCs leave them to the client. They apply to
    MOUNT and NFS calls; the client always queries the port mapper with
    AUTH_NONE.
  </p>
  <div class="flex flex-wrap items-end gap-x-4 gap-y-2">
    <label class={label}
      >AUTH_SYS uid <input
        class="{input} w-24"
        inputmode="numeric"
        bind:value={uid}
      /></label
    >
    <label class={label}
      >AUTH_SYS gid <input
        class="{input} w-24"
        inputmode="numeric"
        bind:value={gid}
      /></label
    >
    <label class={label}>
      Credential flavor
      <select class={input} bind:value={flavor}>
        <option value="AUTH_SYS">AUTH_SYS</option>
        <option value="AUTH_NONE">AUTH_NONE</option>
      </select>
    </label>
    <label class={label}
      >READ count (until eof) <input
        class="{input} w-28"
        inputmode="numeric"
        bind:value={readCount}
      /></label
    >
  </div>
  <div class="flex items-center gap-4">
    <Button type="submit" variant="primary">Apply settings</Button>
    <StatusLine {error} />
  </div>
</form>
