import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canonicalUrl } from "$lib/site";

const read = (path: string) =>
  readFileSync(new URL(`../static/${path}`, import.meta.url), "utf8");

/** The field lines of a security.txt or robots.txt, comments left out. */
const fields = (text: string) =>
  text
    .split("\n")
    .filter((line) => line.trim() && !line.startsWith("#"))
    .map((line) => {
      const colon = line.indexOf(":");
      return [line.slice(0, colon), line.slice(colon + 1).trim()] as const;
    });

describe("security.txt", () => {
  const entries = fields(read(".well-known/security.txt"));
  const values = (name: string) =>
    entries.filter(([field]) => field === name).map(([, value]) => value);

  // RFC 9116, section 2.5: Contact is required and must be a URI;
  // Expires is required exactly once and is an RFC 3339 date-time.
  it("has a contact URI", () => {
    const contacts = values("Contact");
    expect(contacts.length).toBeGreaterThan(0);
    for (const contact of contacts) expect(URL.canParse(contact)).toBe(true);
  });

  it("has exactly one valid Expires date", () => {
    const expires = values("Expires");
    expect(expires).toHaveLength(1);
    expect(expires[0]).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/,
    );
    expect(Number.isNaN(Date.parse(expires[0]!))).toBe(false);
  });
});

describe("robots.txt", () => {
  it("lets every crawler index the site and names the sitemap", () => {
    expect(fields(read("robots.txt"))).toEqual([
      ["User-agent", "*"],
      ["Allow", "/"],
      ["Sitemap", canonicalUrl("/sitemap.xml")],
    ]);
  });
});
