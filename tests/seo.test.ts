import { readFileSync } from "node:fs";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import ChapterPage from "../src/routes/[series]/[chapter]/+page.svelte";
import SeriesPage from "../src/routes/[series]/+page.svelte";
import HomePage from "../src/routes/+page.svelte";
import { GET } from "../src/routes/sitemap.xml/+server";
import { SERIES } from "$lib/chapters";
import { XDR_STEPS } from "$lib/chapters/xdr";
import { canonicalUrl } from "$lib/site";
import { jsonLdScript } from "$lib/structured-data";

const pages = [
  { path: "/", rendered: render(HomePage) },
  ...SERIES.flatMap((series) => [
    {
      path: `/${series.slug}`,
      rendered: render(SeriesPage, {
        props: {
          form: null,
          data: { series, taskIds: {} },
          params: { series: series.slug },
        },
      }),
    },
    ...series.chapters.map((chapter) => ({
      path: `/${series.slug}/${chapter.slug}`,
      rendered: render(ChapterPage, {
        props: {
          data: { series, chapter },
          params: { series: series.slug, chapter: chapter.slug },
        },
      }),
    })),
  ]),
].map(({ path, rendered: { head, body } }) => ({
  path,
  head,
  body,
  url: canonicalUrl(path as `/${string}`),
  title: /<title>(.*?)<\/title>/.exec(head)?.[1] ?? "",
  description: /<meta name="description" content="(.*?)"/.exec(head)?.[1] ?? "",
}));

describe("page metadata", () => {
  it.each(pages)(
    "describes $path for search and previews",
    ({ head, url, title, description }) => {
      // Longer text is cut off in search results.
      expect(title).toContain("PacketScape");
      expect(title.length).toBeLessThanOrEqual(60);
      expect(description.length).toBeGreaterThanOrEqual(110);
      expect(description.length).toBeLessThanOrEqual(160);
      expect(head).toContain(`<link rel="canonical" href="${url}"`);
      expect(head).toContain(`<meta property="og:url" content="${url}"`);
      expect(head).toContain(canonicalUrl("/social-card.png"));
    },
  );

  it.each(pages)("gives $path structured data that parses", ({ head, url }) => {
    const json = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(
      head,
    )?.[1];
    expect(JSON.parse(json!)).toMatchObject({
      "@context": "https://schema.org",
    });
    expect(json).toContain(`"url":"${url}"`);
  });

  it("gives every page its own title and description", () => {
    expect(new Set(pages.map((page) => page.title)).size).toBe(pages.length);
    expect(new Set(pages.map((page) => page.description)).size).toBe(
      pages.length,
    );
  });

  it("keeps values from closing the structured data's script element", () => {
    const script = jsonLdScript({ name: "</script><b>" });
    expect(script.match(/<\/script>/g)).toHaveLength(1);
    expect(script).not.toContain("<b>");
  });
});

it("has a 1200 by 630 social card", () => {
  const png = readFileSync(
    new URL("../static/social-card.png", import.meta.url),
  );
  // PNG's IHDR chunk holds the width and height at bytes 16 and 20.
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
});

it("prerenders the text of every step, not only the first", () => {
  const { body } = pages.find((page) => page.path === "/nfs/xdr")!;
  for (const step of XDR_STEPS)
    expect(body).toContain(step.text[0]!.split("`")[0]);
});

it("lists every page in the sitemap", async () => {
  const response = await GET({} as Parameters<typeof GET>[0]);
  const xml = await response.text();
  const listed = [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(([, loc]) => loc);
  expect(listed).toEqual(pages.map((page) => page.url));
});
