<script lang="ts">
  import Button from "$lib/components/ui/Button.svelte";
  import PixelIcon from "$lib/components/ui/PixelIcon.svelte";
  import {
    pause,
    play,
    reset,
    seek,
    setSpeed,
    SPEEDS,
    stepBack,
    stepForward,
    type Playback,
  } from "$lib/engine";

  interface Props {
    timeline: boolean;
    playback: Playback;
    length: number;
    onchange: (next: Playback) => void;
  }

  let { timeline = $bindable(), playback, length, onchange }: Props = $props();
  const id = $props.id();
  const atStart = $derived(playback.position === 0 && playback.progress === 0);
</script>

<div
  class="flex w-full flex-wrap items-center gap-x-2 gap-y-2"
  role="toolbar"
  aria-label="Playback"
>
  <Button
    onclick={() => onchange(reset(playback))}
    disabled={atStart}
    title="Reset (Home)"
    aria-label="Reset"
  >
    <PixelIcon name="reset" />
  </Button>
  <Button
    onclick={() => onchange(stepBack(playback))}
    disabled={atStart}
    title="Step back (Left arrow)"
    aria-label="Step back"
  >
    <PixelIcon name="back" />
  </Button>
  {#if playback.playing}
    <Button
      variant="primary"
      class="w-28"
      onclick={() => onchange(pause(playback))}
      title="Pause (Space)"
    >
      <PixelIcon name="pause" /><span>Pause</span>
    </Button>
  {:else}
    <Button
      variant="primary"
      class="w-28"
      onclick={() => onchange(play(playback, length))}
      disabled={length === 0}
      title="Play (Space)"
    >
      <PixelIcon name="play" /><span
        >{playback.position >= length && length > 0 ? "Replay" : "Play"}</span
      >
    </Button>
  {/if}
  <Button
    onclick={() => onchange(stepForward(playback, length))}
    disabled={playback.position >= length}
    title="Step forward (Right arrow)"
    aria-label="Step forward"
  >
    <PixelIcon name="forward" />
  </Button>

  <label class="ml-4 flex items-center gap-1 text-mute" for="{id}-speed"
    >Speed</label
  >
  <select
    id="{id}-speed"
    class="px-field"
    value={playback.speed}
    onchange={(event) =>
      onchange(setSpeed(playback, Number(event.currentTarget.value)))}
  >
    {#each SPEEDS as speed (speed)}
      <option value={speed}>{speed}×</option>
    {/each}
  </select>

  <label class="flex min-w-52 flex-1 items-center gap-2 text-mute sm:ml-2">
    <span class="whitespace-nowrap tabular-nums"
      >Event {playback.position} / {length}</span
    >
    <input
      type="range"
      class="min-w-0 flex-1 accent-cyan-sh"
      min="0"
      max={length}
      value={playback.position}
      aria-label="Playback position"
      oninput={(event) =>
        onchange(seek(playback, Number(event.currentTarget.value), length))}
    />
  </label>
  <div class="bench-switch inspection-switch" role="group" aria-label="Inspect">
    <Button aria-pressed={!timeline} onclick={() => (timeline = false)}
      >Bytes</Button
    >
    <Button aria-pressed={timeline} onclick={() => (timeline = true)}
      >Timeline</Button
    >
  </div>
</div>
