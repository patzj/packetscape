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
    bench,
  }: Props = $props();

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
      target.closest("input, textarea, select, [contenteditable]")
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

<!-- The chapter template (docs/design.md, rule 4). The lesson column holds
     the chapter's title, its steps as a list with the open one expanded, and
     Back and Next pinned at its foot. Steps stay inside their chapter:
     moving to another chapter is the header's job. The page scrolls as one;
     on wide screens the lesson column stays beside the workbench as a side
     pane, which scrolls on its own only when the open step is too long to
     fit. Narrower screens stack the two. -->
<div
  class="flex flex-col xl:grid xl:grid-cols-[26rem_minmax(0,1fr)] 2xl:grid-cols-[28rem_minmax(0,1fr)]"
>
  <aside
    class="flex flex-col border-ink bg-card max-xl:border-b-4 xl:sticky xl:top-12 xl:h-[calc(100dvh-48px)] xl:border-r-4"
    aria-labelledby="chapter-title"
  >
    <!-- Relative, so the steps' screen-reader-only labels are clipped by
         this scroll box instead of lengthening the page. -->
    <div
      class="relative flex min-h-0 flex-1 flex-col gap-4 p-4 xl:overflow-y-auto"
    >
      <!-- The breadcrumb already names the series, so the header is the
           chapter's number and title only. -->
      <header class="flex items-center gap-4">
        <span class="tile pixel gold">{chapter.number}</span>
        <h1
          id="chapter-title"
          class="min-w-0 font-pixel text-[16px] leading-6 text-ink"
        >
          {chapter.title}
        </h1>
      </header>
      <p class="text-soft">{chapter.summary}</p>

      <ol class="flex flex-col gap-1" aria-label="Steps">
        {#each steps as entry, i (entry.id)}
          {@const done = isDone(entry.id)}
          {@const open = i === index}
          <li class={open ? "px-inset my-1 bg-slot" : ""}>
            <button
              type="button"
              class="flex w-full items-center gap-4 p-1 text-left {open
                ? 'bg-gold-tint'
                : 'hover:bg-hi'}"
              aria-current={open ? "step" : undefined}
              aria-expanded={open}
              onclick={() => onstep(i)}
            >
              <span class="tile {done ? 'done' : open ? 'gold' : ''}">
                {#if done}<PixelIcon name="check" />{:else}{i + 1}{/if}
              </span>
              <span class="min-w-0 flex-1 {open ? 'text-ink' : 'text-soft'}"
                >{entry.title}</span
              >
              <span class="sr-only">{done ? "done" : ""}</span>
            </button>

            {#if open}
              <div class="flex flex-col gap-4 p-4">
                <Prose paragraphs={entry.text} />

                <section>
                  <h3 class="px-heading">From the RFCs</h3>
                  <ul class="mt-2 flex flex-col">
                    {#each entry.cite as citation (citation.rfc + citation.section)}
                      <li>
                        <!-- eslint-disable svelte/no-navigation-without-resolve -- an external RFC page, not a route -->
                        <a
                          href={rfcUrl(citation)}
                          target="_blank"
                          rel="noreferrer">{citationLabel(citation)}</a
                        >
                        <!-- eslint-enable svelte/no-navigation-without-resolve -->
                        <span class="text-mute">{citation.title}</span>
                      </li>
                    {/each}
                  </ul>
                </section>
                {#if entry.task}
                  <!-- The task comes after the lesson, as an assessment
                       follows its material. Its result has three fixed
                       lines, so the box keeps its size as the result
                       changes. -->
                  <section
                    class="px-inset {result?.done
                      ? 'bg-green-tint'
                      : 'bg-card-2'}"
                    aria-label="Task"
                  >
                    <div class="flex h-8 items-center justify-between px-4">
                      <span class="px-heading">Task</span>
                      <span
                        class="flex items-center gap-2 text-green-ink {result?.done
                          ? ''
                          : 'invisible'}"><PixelIcon name="check" /> Done</span
                      >
                    </div>
                    <p class="px-4">{entry.task.goal}</p>
                    <p
                      class="h-[80px] overflow-hidden px-4 pt-2 text-soft"
                      aria-live="polite"
                      title={result?.detail}
                    >
                      {result?.detail ?? ""}
                    </p>
                  </section>
                {/if}
              </div>
            {/if}
          </li>
        {/each}
      </ol>
    </div>

    <nav
      class="flex h-12 flex-none items-center gap-4 border-t-2 border-line bg-card-2 px-4"
      aria-label="Step navigation"
    >
      <Button
        class="w-28"
        disabled={index === 0}
        onclick={() => onstep(index - 1)}
        title={arrowKeys ? "Previous step (Left arrow)" : "Previous step"}
      >
        <PixelIcon name="back" /><span>Back</span>
      </Button>
      <span class="flex-1 text-center text-mute"
        >Step {index + 1} of {steps.length}</span
      >
      <Button
        variant="primary"
        class="w-28"
        disabled={index === steps.length - 1}
        onclick={() => onstep(index + 1)}
        title={arrowKeys ? "Next step (Right arrow)" : "Next step"}
      >
        <span>Next</span><PixelIcon name="forward" />
      </Button>
    </nav>
  </aside>

  <!-- The bench is a size container, so its grid follows the room the
       lesson column leaves rather than the window's width. -->
  <div class="@container min-w-0 p-4">
    <div class="bench">
      {@render bench()}
    </div>
  </div>
</div>
