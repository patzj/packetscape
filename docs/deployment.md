# CI, deployment and repository setup

PacketScape builds to static files and is served by a Cloudflare Worker that has no script, only static assets. Two GitHub Actions workflows run it:

- `.github/workflows/ci.yml` runs on pull requests to `main`. Its `verify` job runs `pnpm check`, `pnpm lint`, `pnpm format:check`, `pnpm test` and `pnpm build`, then validates the Worker deploy with `wrangler deploy --dry-run`. It has no secrets and a read-only token.
- `.github/workflows/deploy.yml` runs when a GitHub release is published (prereleases are skipped), or by hand with a tag. It checks out the release tag, tests, builds, and runs `wrangler deploy` in the `production` environment.

`wrangler.jsonc` configures the Worker: `build/` is the assets directory, `/nfs` is served from `nfs.html`, and unknown paths get `404.html` (the adapter's fallback page) with a 404 status. `static/_headers` sets response headers: a year of immutable caching for `/_app/immutable/*`, and basic security headers everywhere. Wrangler is a pinned dev dependency, so local runs and CI use the same version.

Follow the steps below once, in order.

## 1. Cloudflare

1. Sign in to the Cloudflare dashboard. Copy your **Account ID** from **Workers & Pages** (right-hand sidebar) or from any zone's overview page.
2. Create an API token: **My Profile → API Tokens → Create Token → Create Custom Token**.
   - Permissions: **Account → Workers Scripts → Edit**. If you will attach a custom domain from the deploy (not needed by default), also add **Zone → Workers Routes → Edit** for that zone.
   - Account resources: **Include → your account** only.
   - Zone resources: only the zone you use, or none.
   - Optionally restrict **Client IP Address Filtering** (GitHub-hosted runner IPs change often, so this is usually impractical) and set a **TTL** so the token expires and is rotated, for example yearly.
   - Copy the token once; Cloudflare will not show it again.
3. Make sure a `workers.dev` subdomain exists: **Workers & Pages → your subdomain** (Cloudflare asks for one on first use).
4. Do the first deploy (from CI after step 3 below, or locally with `pnpm build && pnpm exec wrangler login && pnpm exec wrangler deploy`). It creates the `packetscape` Worker.
5. Custom domain (optional): **Workers & Pages → packetscape → Settings → Domains & Routes → Add → Custom domain**, and enter a hostname in a zone on your account. Cloudflare creates the DNS record and certificate. Once it works, you can turn off the `workers.dev` route and preview URLs on the same page so the site has one public address.
6. Optional hardening on the zone: **SSL/TLS → Edge Certificates →** turn on **Always Use HTTPS**, set a **Minimum TLS Version** of 1.2, and enable **HSTS** once the domain is final.

## 2. GitHub repository security and protection

Under **Settings** in `patzj/packetscape`:

1. **General**
   - Pull Requests: allow squash merging (and/or rebase merging) only, turn on **Always suggest updating pull request branches** and **Automatically delete head branches**.
2. **Rules → Rulesets → New branch ruleset** named `main`:
   - Enforcement: **Active**. Target: **Include default branch**.
   - **Restrict deletions** and **Block force pushes**.
   - **Require linear history**.
   - **Require a pull request before merging**: 1 approval if others review, 0 if you work alone (the PR still forces CI to run). Turn on **Dismiss stale approvals when new commits are pushed** and **Require conversation resolution before merging**.
   - **Require status checks to pass**: add `verify` (it appears after CI has run once on a PR) and turn on **Require branches to be up to date before merging**.
   - Leave the bypass list empty, or add only yourself as **Repository admin** for emergencies.
3. **Rules → Rulesets → New tag ruleset** named `releases`:
   - Target: **Include by pattern** `v*`.
   - **Restrict creations**, **Restrict updates** and **Restrict deletions**, with yourself (Repository admin) on the bypass list, so only you can create or move release tags.
4. **Actions → General**
   - Actions permissions: **Allow patzj, and select non-patzj, actions and reusable workflows** is the strictest choice: allow actions created by GitHub, and add `pnpm/action-setup@*`. Also turn on **Require actions to be pinned to a full-length commit SHA** if offered (the workflows already pin by SHA).
   - Fork pull request workflows: **Require approval for all external contributors**.
   - Workflow permissions: **Read repository contents and packages permissions**, and leave **Allow GitHub Actions to create and approve pull requests** off.
5. **Environments → New environment** `production` (see section 3).
6. **Advanced Security** (named **Code security** on some accounts)
   - **Dependency graph**, **Dependabot alerts** and **Dependabot security updates**: on.
   - **Secret scanning** and **Push protection**: on.
   - **CodeQL analysis → Set up → Default**: covers JavaScript/TypeScript and GitHub Actions.
   - **Private vulnerability reporting**: on.
7. Optional: add `.github/dependabot.yml` for version updates of `npm` and `github-actions` (ask and it can be added in a follow-up change), and require signed commits in the `main` ruleset if you sign yours.

## 3. CI/CD secrets

Secrets live in the `production` environment, not at repository level, so only the deploy job can read them and pull-request runs never see them.

1. **Settings → Environments → production**:
   - **Deployment branches and tags → Selected branches and tags → Add rule**: tag pattern `v*`. The deploy job then runs only on release tags. (A manual run must be started on a `v*` tag.)
   - **Required reviewers** (optional): add yourself to approve each deploy before it starts.
   - **Environment secrets**:
     - `CLOUDFLARE_API_TOKEN`: the token from Cloudflare step 2.
     - `CLOUDFLARE_ACCOUNT_ID`: the Account ID from Cloudflare step 1.
   - **Environment variables** (optional): `PRODUCTION_URL`, such as `https://packetscape.example.com`, shown as the deployment link on each run.
2. CI needs no secrets.
3. When you rotate the Cloudflare token, update `CLOUDFLARE_API_TOKEN` here and revoke the old token in Cloudflare.

## 4. Releasing

1. Merge the changes into `main` through pull requests.
2. Create a release: **Releases → Draft a new release**, create a tag such as `v0.1.0` on `main`, write notes (or **Generate release notes**), and **Publish release**. From the CLI: `gh release create v0.1.0 --target main --generate-notes`.
3. Watch **Actions → Deploy**. With required reviewers, approve the run first. The run's message in Cloudflare is the tag name.
4. Marking a release as a prerelease skips the deploy.

## 5. Redeploying and rolling back

- Redeploy or roll back from GitHub: **Actions → Deploy → Run workflow**, pick the release tag under **Use workflow from**, and enter the same tag as `ref`.
- Roll back from Cloudflare: **Workers & Pages → packetscape → Deployments**, pick an earlier version and **Rollback**, or run `pnpm exec wrangler rollback` locally. The next release deploy replaces it.

## 6. Running the checks locally

```sh
pnpm install --frozen-lockfile
pnpm check && pnpm lint && pnpm format:check && pnpm test && pnpm build
pnpm exec wrangler deploy --dry-run   # validate the Worker config against build/
pnpm exec wrangler dev                # serve build/ as Cloudflare will
```
