import { render } from "svelte/server";
import { expect, it } from "vitest";
import LandingPage from "../src/routes/+page.svelte";

it("introduces Wirecraft and lists the planned protocol topics", async () => {
  const { body, head } = await render(LandingPage);

  expect(head).toContain("<title>Wirecraft</title>");
  expect(body).toContain("Network protocols, one byte at a time.");
  for (const topic of ["XDR", "RPC", "Portmapper", "NFS"]) {
    expect(body).toContain(`<li>${topic}</li>`);
  }
});
