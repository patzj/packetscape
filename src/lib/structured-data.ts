// schema.org descriptions of the pages, embedded as JSON-LD for search engines.
import type { ChapterInfo, SeriesInfo } from "./chapters";
import { canonicalUrl } from "./site";

export type JsonLd = Readonly<Record<string, unknown>>;

const SITE = {
  "@type": "WebSite",
  "@id": canonicalUrl("/#website"),
  name: "PacketScape",
  url: canonicalUrl("/"),
} as const;

const seriesUrl = (series: SeriesInfo) => canonicalUrl(`/${series.slug}`);
const chapterUrl = (chapter: ChapterInfo) =>
  canonicalUrl(`/${chapter.series}/${chapter.slug}`);

const lesson = {
  inLanguage: "en",
  isAccessibleForFree: true,
  learningResourceType: "Interactive lesson",
};

function breadcrumbs(
  items: readonly { readonly name: string; readonly url: string }[],
): JsonLd {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map(({ name, url }, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      item: url,
    })),
  };
}

export function homeData(description: string): JsonLd {
  return {
    "@context": "https://schema.org",
    ...SITE,
    description,
    inLanguage: "en",
  };
}

export function seriesData(series: SeriesInfo): JsonLd {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "LearningResource",
        "@id": seriesUrl(series),
        url: seriesUrl(series),
        name: series.pageTitle,
        description: series.description,
        ...lesson,
        isPartOf: SITE,
        hasPart: series.chapters.map((chapter) => ({
          "@type": "LearningResource",
          "@id": chapterUrl(chapter),
          url: chapterUrl(chapter),
          name: chapter.pageTitle,
        })),
      },
      breadcrumbs([
        { name: "PacketScape", url: canonicalUrl("/") },
        { name: series.title, url: seriesUrl(series) },
      ]),
    ],
  };
}

export function chapterData(series: SeriesInfo, chapter: ChapterInfo): JsonLd {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "LearningResource",
        "@id": chapterUrl(chapter),
        url: chapterUrl(chapter),
        name: chapter.pageTitle,
        description: chapter.description,
        ...lesson,
        position: chapter.number,
        isPartOf: { "@type": "LearningResource", "@id": seriesUrl(series) },
      },
      breadcrumbs([
        { name: "PacketScape", url: canonicalUrl("/") },
        { name: series.title, url: seriesUrl(series) },
        { name: chapter.title, url: chapterUrl(chapter) },
      ]),
    ],
  };
}

/** JSON-LD as a script element. `<` is escaped so no value can close it. */
export function jsonLdScript(data: JsonLd): string {
  const json = JSON.stringify(data).replaceAll("<", "\\u003c");
  return `<script type="application/ld+json">${json}</` + "script>";
}
