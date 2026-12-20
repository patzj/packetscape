// A named import from package.json bundles only that field, so the release
// bump in package.json stays the one place the version is set.
import { version } from "../../package.json";

/** The site's version, as released: the `v*` release tag without its `v`. */
export const VERSION: string = version;

/** The public source repository. */
export const REPOSITORY_URL = "https://github.com/patzj/packetscape";

/** The release page for a version, where its notes are. */
export function releaseUrl(version: string): string {
  return `${REPOSITORY_URL}/releases/tag/v${version}`;
}
