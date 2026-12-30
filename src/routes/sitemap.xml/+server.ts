import { SERIES } from "$lib/chapters";
import { canonicalUrl } from "$lib/site";
import type { RequestHandler } from "./$types";

export const prerender = true;

export const GET: RequestHandler = () => {
  const urls = [
    canonicalUrl("/"),
    ...SERIES.flatMap((series) => [
      canonicalUrl(`/${series.slug}`),
      ...series.chapters.map((chapter) =>
        canonicalUrl(`/${series.slug}/${chapter.slug}`),
      ),
    ]),
  ];
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `  <url><loc>${url}</loc></url>`).join("\n")}
</urlset>
`;
  return new Response(body, { headers: { "Content-Type": "application/xml" } });
};
