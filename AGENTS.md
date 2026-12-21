# GitHub personal profile

`README.md` renders Andrew's profile at `github.com/ADWilkinson`. There is no application runtime; one generator redraws parts of the profile.

- `scripts/voyage.ts` (Bun) reads public records only: the `#voyage-log` and `#voyage-activity` JSON embedded in the andrewwilkinson.io home page, `andrewwilkinson.io/metrics.json` and public GitHub repository data. It redraws the words, the latest ship and the four floats in `assets/voyage-{wide,narrow}-{dark,light}.svg` and rewrites every `<!-- v:NAME -->...<!-- /v:NAME -->` block in the README. `scripts/voyage.config.json` holds this profile's name, lines and lanes. A failed source exits non-zero without writing.
- The sea and the galleon in those drawings are andrewwilkinson.io's own scene. `scripts/scene.ts` renders them from the `personal-website/agent-site/site/iso.ts` checkout beside this repo into each drawing's `<g id="scene">`, which `voyage.ts` keeps. When the ship or sea changes on the site, or `scripts/layout.ts` changes here, run `bun scripts/scene.ts && bun scripts/voyage.ts`.
- `.github/workflows/refresh-profile.yml` runs it daily and commits only when the output changed. Run `bun scripts/voyage.ts` after editing marker blocks; edit copy outside the markers by hand.
- `galleonlabs/.github` still draws the earlier engraved ship with its own older `voyage.ts`. Moving it to this drawing means copying `voyage.ts`, `layout.ts` and `scene.ts` together. Figures come from the published metrics record already rounded; never type a figure into the README by hand.

- Edit public profile copy in `README.md`; product setup and operational instructions belong in their own repos.
- `.github/workflows/link-check.yml` owns the link validator, host exclusions and weekly schedule. Run it with `gh workflow run link-check.yml` for an explicit live check, then inspect that run's result.
- Check current product descriptions against their source repositories. In the personal workspace, website source is `personal-website/agent-site/`, with current and past projects in `agent-site/src/projects.ts` and context in `agent-site/bio/02-projects.md`. galleonlabs.io now redirects to andrewwilkinson.io, so `galleonlabs.io/lib/work.ts` is no longer the current catalog. The public profile is a summary of those sources.

## Code Review Rules

Automatic pull-request reviewers (Codex code review, Bugbot or similar) follow these rules.

- Report as P1 any personal data that shouldn't be public, a funds, volume or user figure that its source repository doesn't support, and a link to a retired or wrong domain. Leave dead-link detection to `link-check.yml`.
