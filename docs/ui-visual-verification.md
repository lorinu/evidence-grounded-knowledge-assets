# UI Visual Verification

## Status

The route-based product experience is implemented and browser-verified at 375px, 768px and 1440px. This report covers deterministic demo content, not the still-unverified success rate of live Xiaohongshu extraction.

## Verified scope

- Deep-linkable Dashboard, Collect, Review, Library, Card Detail and Search routes.
- Desktop side navigation and mobile bottom navigation.
- Evidence-first review: coordinated point/evidence panes on desktop and evidence following each point on narrower screens.
- Exactly 10 deterministic cards spanning confirmed, draft and failed states, long titles, multiple categories, tags, evidence, AI suggestions, user notes and revisions.
- Representative populated, empty and error states.
- Search query persistence, ranked hierarchy, match reason, expandable source evidence and source links.
- No horizontal overflow at the three required viewport widths.
- No critical or serious Axe findings for the populated route matrix using WCAG 2 A/AA, 2.1 AA and 2.2 AA tags.
- SPA focus moves to the main content after route changes; mobile Collect then reaches the URL and submit controls in DOM order.

## Browser matrix

| Viewport | Populated routes | State checks | Result |
|---|---:|---:|---|
| 375 x 812 | 6 | dashboard/review/library/search empty, dashboard error | PASS |
| 768 x 1024 | 6 | dashboard/review/library/search empty, dashboard error | PASS |
| 1440 x 1000 | 6 | dashboard/review/library/search empty, dashboard error | PASS |

The automated run contains 22 Playwright tests. The final regression command also includes 20 Vitest unit/integration/end-to-end tests after adding the deep-link route check.

## Visual review findings and fixes

1. Secondary text initially measured 4.32–4.43:1 on canvas, amber and mint surfaces. The muted and amber tokens were darkened so the tested content passes the AA threshold.
2. Library filters exceeded the 768px viewport by 33px. The intermediate breakpoint now wraps search and filter controls without page-level horizontal scrolling.
3. The mobile quick-collect action initially constrained text inside a circular control. It is now a labelled pill with a stable 40px target.
4. The mobile review uses inline evidence directly after each knowledge point; the desktop-only evidence rail is removed below 1100px.

## Screenshot evidence

Review images are stored under:

- `artifacts/ui-qa/mobile-375/`
- `artifacts/ui-qa/tablet-768/`
- `artifacts/ui-qa/desktop-1440/`

Each viewport contains populated captures for all six routes and representative empty/error captures. Screenshots are JPEG files generated from deterministic fixtures so they can be compared across future changes.

## Reproduce

```powershell
npm install
npx playwright install chromium
npm run test:ui
```

## Remaining external verification

OpenSpec task 2.7 remains pending. It requires a small set of user-authorized, text-dominant Xiaohongshu share links to verify live extraction and document current host-pattern behavior. Fixture-backed extraction and the UI demo must not be described as real-source success evidence.
