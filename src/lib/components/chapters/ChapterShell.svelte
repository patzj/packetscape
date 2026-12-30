<script lang="ts">
  import type { Snippet } from "svelte";
  import Button from "$lib/components/ui/Button.svelte";
  import PixelIcon from "$lib/components/ui/PixelIcon.svelte";
  import Prose from "$lib/components/ui/Prose.svelte";
  import type { ChapterInfo } from "$lib/chapters";
  import {
    citationLabel,
    rfcUrl,
    type Citation,
    type TaskResult,
  } from "$lib/chapters/types";
  import {
    completed,
    loadProgress,
    markCompleted,
    progressKey,
  } from "./progress.svelte";

  interface StepSummary {
    readonly id: string;
    readonly title: string;
    readonly text: readonly string[];
    readonly cite: readonly Citation[];
    readonly task?: { readonly goal: string };
  }

  interface Props {
    chapter: ChapterInfo;
    steps: readonly StepSummary[];
    /** The open step. */
    index: number;
    onstep: (index: number) => void;
    /** The open step's task check on the bench's current output. */
    result?: TaskResult;
    /** Arrow keys move between steps; off where the bench uses them. */
    arrowKeys?: boolean;
    timeline?: boolean;
    /** The workbench: stage, controls, bytes and state, in that order. */
    bench: Snippet;
  }

  let {
    chapter,
    steps,
    index,
    onstep,
    result,
    arrowKeys = true,
    timeline = false,
    bench,
  }: Props = $props();

  let view = $state("Controls");
  const step = $derived(steps[index]!);
  const scope = $derived(`${chapter.series}/${chapter.slug}`);

  $effect(() => loadProgress());
  $effect(() => {
    if (result?.done) markCompleted(progressKey(scope, step.id));
  });

  const isDone = (id: string) => completed.has(progressKey(scope, id));

  function onKeydown(event: KeyboardEvent) {
    if (
      !arrowKeys ||
      event.defaultPrevented ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      target.closest("input, textarea, select, [contenteditable], [role=tab]")
    )
      return;
    if (event.key === "ArrowRight" && index < steps.length - 1) {
      event.preventDefault();
      onstep(index + 1);
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      onstep(index - 1);
    }
  }
</script>

<svelte:window onkeydown={onKeydown} />

<div class="chapter-layout page-width">
  <article class="lesson window" aria-labelledby="chapter-title">
    <div class="window-bar">
      <span class="window-title">Lesson</span>
      {#if steps.length > 1}
        <span class="window-meta flex items-center gap-2">
          {#if isDone(step.id)}<span
              class="flex items-center gap-1 text-green-ink"
              ><PixelIcon name="check" />Done</span
            >{/if}
          Step {index + 1} of {steps.length}
        </span>
      {/if}
    </div>
    <div class="lesson-content flex flex-col gap-4 p-4">
      <header class="flex items-center gap-4">
        <span class="tile pixel">{chapter.number}</span>
        <h1 id="chapter-title" class="font-pixel text-[16px] leading-6">
          {chapter.title}
        </h1>
      </header>
      {#if timeline}
        <a class="min-[1160px]:hidden underline text-cyan-ink" href="#simulator"
          >Jump to simulator</a
        >
      {/if}
      {#if steps.length > 1}
        <div class="flex flex-col gap-2">
          <div class="step-track" aria-hidden="true">
            {#each steps as entry, i (entry.id)}
              <span class:current={i === index} class:done={isDone(entry.id)}
              ></span>
            {/each}
          </div>
          <div class="step-picker">
            <h2>{step.title}</h2>
            <select
              aria-label="Choose a step"
              value={index}
              onchange={(event) => onstep(Number(event.currentTarget.value))}
            >
              {#each steps as entry, i (entry.id)}
                <option value={i}
                  >{i + 1}. {entry.title}{isDone(entry.id) ? " ✓" : ""}</option
                >
              {/each}
            </select>
          </div>
        </div>
      {:else}<h2 class="text-[24px]">{step.title}</h2>{/if}
      <Prose class="reading" paragraphs={step.text} />
      {#if step.task}
        <section
          aria-label="Task"
          class="border-l-4 px-4 py-2 {result?.done
            ? 'border-green-ink bg-green-tint'
            : 'border-cyan-ink bg-cyan-tint'}"
        >
          <h3 class="px-heading flex items-center gap-2">
            <PixelIcon name={result?.done ? "check" : "play"} />
            {result?.done ? "Task complete" : "Your task"}
          </h3>
          <p class="reading">{step.task.goal}</p>
          <p class="text-soft wrap-anywhere not-empty:mt-2" aria-live="polite">
            {result?.detail ?? ""}
          </p>
        </section>
      {/if}
      {#key step.id}
        <details>
          <summary class="cursor-pointer text-cyan-ink hover:underline"
            >RFC references ({step.cite.length})</summary
          >
          <ul class="mt-2">
            {#each step.cite as citation (citation.rfc + citation.section)}
              <li>
                <!-- eslint-disable svelte/no-navigation-without-resolve -->
                <a href={rfcUrl(citation)} target="_blank" rel="noreferrer"
                  >{citationLabel(citation)}</a
                >
                <!-- eslint-enable svelte/no-navigation-without-resolve -->
                <span class="text-mute">{citation.title}</span>
              </li>
            {/each}
          </ul>
        </details>
      {/key}
      {#if steps.length > 1}
        <nav
          class="flex flex-wrap justify-between gap-2 border-t-2 border-line pt-4"
          aria-label="Step navigation"
        >
          <Button disabled={index === 0} onclick={() => onstep(index - 1)}
            ><PixelIcon name="back" />Back</Button
          >
          <Button
            variant={result?.done ? "primary" : "secondary"}
            disabled={index === steps.length - 1}
            onclick={() => onstep(index + 1)}
            >Next<PixelIcon name="forward" /></Button
          >
        </nav>
        <!-- Every step's text, to read or search in one go. It also puts
             the whole lesson in the prerendered page, where search engines
             would otherwise find only the first step. -->
        <details>
          <summary class="cursor-pointer text-cyan-ink hover:underline"
            >Read all {steps.length} steps</summary
          >
          <ol class="mt-4 flex flex-col gap-6">
            {#each steps as entry, i (entry.id)}
              <li>
                <h3 class="text-[22px] leading-8">{i + 1}. {entry.title}</h3>
                <Prose class="reading" paragraphs={entry.text} />
              </li>
            {/each}
          </ol>
        </details>
      {/if}
    </div>
  </article>
  <div
    id={timeline ? "simulator" : undefined}
    tabindex="-1"
    class="@container min-w-0"
  >
    <div class="bench" data-view={view}>
      <div
        class="bench-switch compact-switch"
        role="group"
        aria-label="Workbench view"
      >
        {#each timeline ? ["Controls", "Timeline", "Bytes"] : ["Controls", "Bytes"] as label (label)}
          <Button aria-pressed={view === label} onclick={() => (view = label)}
            >{label}</Button
          >
        {/each}
      </div>
      {@render bench()}
    </div>
  </div>
</div>
