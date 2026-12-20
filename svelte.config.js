import adapter from "@sveltejs/adapter-static";
import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** @type {import('@sveltejs/kit').Config} */
const config = {
  preprocess: vitePreprocess(),
  kit: {
    // The fallback page lets the Cloudflare Worker answer unknown paths with a 404 page (see wrangler.jsonc).
    adapter: adapter({ fallback: "404.html" }),
  },
};

export default config;
