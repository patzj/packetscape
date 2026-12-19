import { error } from "@sveltejs/kit";
import { SERIES, seriesBySlug } from "$lib/chapters";
import type { EntryGenerator, PageLoad } from "./$types";

export const entries: EntryGenerator = () =>
  SERIES.map((series) => ({ series: series.slug }));

export const load: PageLoad = ({ params }) => {
  const series = seriesBySlug(params.series);
  if (!series) error(404, `No series "${params.series}"`);
  return { series };
};
