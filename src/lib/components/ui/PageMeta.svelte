<script lang="ts">
  import { canonicalUrl } from "$lib/site";
  import { jsonLdScript, type JsonLd } from "$lib/structured-data";

  interface Props {
    /** The whole page title, with the site's name. */
    title: string;
    description: string;
    /** Root-relative path of the page's one public URL. */
    path: `/${string}`;
    data: JsonLd;
  }

  let { title, description, path, data }: Props = $props();
  const url = $derived(canonicalUrl(path));
  const image = canonicalUrl("/social-card.png");
</script>

<!-- What search engines and link previews read about a page. -->
<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
  <link rel="canonical" href={url} />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="PacketScape" />
  <meta property="og:title" content={title} />
  <meta property="og:description" content={description} />
  <meta property="og:url" content={url} />
  <meta property="og:image" content={image} />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta
    property="og:image:alt"
    content="PacketScape: bytes on the wire between a pixel-art client and server"
  />
  <meta name="twitter:card" content="summary_large_image" />
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- jsonLdScript escapes it, and the data is our own. -->
  {@html jsonLdScript(data)}
</svelte:head>
