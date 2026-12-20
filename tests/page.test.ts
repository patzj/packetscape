import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import ChapterPage from "../src/routes/[series]/[chapter]/+page.svelte";
import SeriesPage from "../src/routes/[series]/+page.svelte";
import HomePage from "../src/routes/+page.svelte";
import packageJson from "../package.json";
import { SERIES } from "$lib/chapters";
import SiteLinks from "$lib/components/ui/SiteLinks.svelte";
import { VERSION } from "$lib/site";

const nfs = SERIES.find((series) => series.slug === "nfs")!;
const chapterProps = (slug: string) => {
  const chapter = nfs.chapters.find((entry) => entry.slug === slug)!;
  return {
    data: { series: nfs, chapter },
    params: { series: nfs.slug, chapter: slug },
  };
};

describe("pages", () => {
  it("lists every series on the home page", () => {
    const { body } = render(HomePage);
    for (const series of SERIES) expect(body).toContain(series.title);
    expect(body).toContain("Open the NFS series");
  });

  it("lists a series' chapters on its page", () => {
    const { body } = render(SeriesPage, {
      props: {
        form: null,
        data: { series: nfs, taskIds: { xdr: ["first", "second"] } },
        params: { series: nfs.slug },
      },
    });
    for (const chapter of nfs.chapters) expect(body).toContain(chapter.title);
    expect(body).toContain("Start with chapter 1");
    expect(body).toContain("0 / 2 tasks");
    expect(body).toContain("Free practice");
  });

  it.each(nfs.chapters.map((chapter) => chapter.slug))(
    "renders the %s chapter with its first step",
    (slug) => {
      const { body } = render(ChapterPage, { props: chapterProps(slug) });
      expect(body).toContain(nfs.chapters.find((c) => c.slug === slug)!.title);
      if (slug === "together") {
        expect(body).not.toContain("Step 1 of");
        expect(body).not.toContain('aria-label="Choose a step"');
      } else {
        expect(body).toContain("Step 1 of");
        expect(body).toContain('aria-label="Choose a step"');
      }
    },
  );
});

it("prerenders the full simulator's default scenario in chapter 7", () => {
  const { body } = render(ChapterPage, { props: chapterProps("together") });
  expect(body).toContain("Message timeline");
  // The scenario runs during prerendering, so its events are in the page.
  expect(body).toContain("TCP connect to port 111 (Portmapper)");
  expect(body).toContain("MNT reply · MNT3_OK");
  expect(body).toContain("READ reply · NFS3_OK");
});

describe("site links", () => {
  it("takes the version from package.json", () => {
    expect(VERSION).toBe(packageJson.version);
  });

  it("links the source and the version's release notes", () => {
    const { body } = render(SiteLinks);
    expect(body).toContain('href="https://github.com/patzj/packetscape"');
    expect(body).toContain(
      `href="https://github.com/patzj/packetscape/releases/tag/v${VERSION}"`,
    );
    expect(body).toContain(`v${VERSION}`);
    expect(body).toContain('aria-label="PacketScape source on GitHub"');
  });
});
