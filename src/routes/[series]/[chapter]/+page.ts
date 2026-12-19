import { error } from "@sveltejs/kit";
import { chapterBySlug, SERIES, seriesBySlug } from "$lib/chapters";
import type { EntryGenerator, PageLoad } from "./$types";

export const entries: EntryGenerator = () =>
  SERIES.flatMap((series) =>
    series.chapters.map((chapter) => ({
      series: series.slug,
      chapter: chapter.slug,
    })),
  );

export const load: PageLoad = ({ params }) => {
  const series = seriesBySlug(params.series);
  if (!series) error(404, `No series "${params.series}"`);
  const chapter = chapterBySlug(series, params.chapter);
  if (!chapter) error(404, `No chapter "${params.chapter}" in ${series.title}`);
  return { series, chapter };
};
