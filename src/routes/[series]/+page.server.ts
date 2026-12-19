import { error } from "@sveltejs/kit";
import { SERIES, seriesBySlug } from "$lib/chapters";
import { XDR_STEPS } from "$lib/chapters/xdr";
import { RPC_STEPS } from "$lib/chapters/rpc";
import { RECORD_STEPS } from "$lib/chapters/record-marking";
import { FS_STEPS } from "$lib/chapters/filesystem";
import {
  PORTMAP_MOUNT_STEPS,
  NFS_STEPS,
  TOGETHER_STEPS,
} from "$lib/chapters/sessions";
import type { EntryGenerator, PageServerLoad } from "./$types";

export const entries: EntryGenerator = () =>
  SERIES.map((series) => ({ series: series.slug }));

// Only send task IDs to the index. The full lesson definitions include
// executable checks and are needed here only during prerendering.
const chapters = {
  xdr: XDR_STEPS,
  rpc: RPC_STEPS,
  "record-marking": RECORD_STEPS,
  filesystem: FS_STEPS,
  "portmap-mount": PORTMAP_MOUNT_STEPS,
  nfs: NFS_STEPS,
  together: TOGETHER_STEPS,
};
export const load: PageServerLoad = ({ params }) => {
  const series = seriesBySlug(params.series);
  if (!series) error(404, `No series "${params.series}"`);
  const taskIds = Object.fromEntries(
    Object.entries(chapters).map(([slug, steps]) => [
      slug,
      steps.filter((step) => step.task).map((step) => step.id),
    ]),
  );
  return { series, taskIds };
};
