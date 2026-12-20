<script lang="ts">
  import { REPOSITORY_URL, VERSION, releaseUrl } from "$lib/site";
</script>

<!-- The header's right end: the released version and the source. The
     brackets mark the source link as a terminal-style link. On narrow
     screens the version link is removed rather than hidden, so focus never
     lands on something unseen. Both leave the site, so resolve() does not
     apply. -->
<!-- eslint-disable svelte/no-navigation-without-resolve -->
<div class="flex flex-none items-center gap-4">
  <a
    class="text-line no-underline hover:text-cyan-hi max-sm:hidden"
    href={releaseUrl(VERSION)}
    >v{VERSION}<span class="sr-only"> release notes</span></a
  >
  <a
    class="text-line no-underline hover:text-cyan-hi"
    href={REPOSITORY_URL}
    aria-label="PacketScape source on GitHub">[GitHub]</a
  >
</div>
<!-- eslint-enable svelte/no-navigation-without-resolve -->
