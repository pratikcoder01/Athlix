# ATHLIX global branding integration

## Audit and scope

The source audit on 2026-11-29 covered all 30 page routes, shared layouts,
authentication screens, error boundaries, public assets, browser metadata and
server/CV sources. Public and authenticated pages already share `Navbar` and
`Footer`, directly or through `WorkspaceShell` and `PolicyDocument`. Those
shared components now use the official logo instead of the text/slash mark.
The mobile drawer uses the same component instead of its generic heading.

Login, signup and forgot-password replaced Sparkles/name brand placeholders.
Phone login and reset-password gained one 64px brand link above their existing
functional controls. The mutually exclusive mobile/desktop auth identities
remain mutually exclusive. Pre-render auth hooks and handlers were compared
with the original TypeScript AST and remained unchanged in all five pages.

The old, unreferenced first-party `public/logo.png` and default app favicon
were removed/replaced. Academy fixture logos, avatars, sports icons, phone,
security, error and loading icons remain their existing identities/functions.
There is no separate sidebar, collapsed sidebar, recruiter route, email
verification page, onboarding page, splash or maintenance screen to update.
Inline role selection and existing success/error states inherit their parent
page identity without adding repeated logos.

No first-party email, PDF, receipt, invoice, certificate or export templates
exist in this repository. Firebase recovery emails are provider managed. No
provider email/SMS was sent and no email asset URL was claimed verified.
No organization structured data, business claims, social profiles or PWA
features were invented. Existing pilot title, description and limitations
remain in place.

## Component contract

`client/src/components/shared/BrandLogo.tsx` is the single implementation.
It is presentational and does not require a client directive. Client parents
can use it without a separate logo implementation.

| Property | Values / behavior |
| --- | --- |
| `size` | `xs` 24px, `sm` 32px, `md` 40px (default), `lg` 64px, `xl` 88px |
| `variant` | `icon`, `wordmark`, `full` (default) |
| `theme` | `auto` uses existing theme text tokens; `light`/`dark` change wordmark text only |
| `showName` | Optional visibility override; hiding the name always leaves the icon |
| `homeLink` | Optional Next link to `/`, with an accessible home label and visible focus ring |
| `className` | Existing `cn` helper; responsive `--brand-icon-size` and `--brand-name-size` overrides |
| `alt` | Accessible group/link name, defaults to `ATHLIX`; empty makes an unlinked logo decorative |
| `priority` | Eager/high-priority SVG for above-fold branding; otherwise normal lazy loading |

The native SVG image has explicit square dimensions, `object-contain`, no
filter or transform and no raster optimizer. One wrapper owns the accessible
name; its duplicate image/text contents are hidden from assistive technology.
There are no added logo animations, containers, shadows or glow effects.
Navbar symbols are 32px below 1024px and 40px at desktop widths; auth symbols
are 64px and footer/drawer symbols are 40px.

## Route coverage

| Existing wrapper | Routes |
| --- | --- |
| Navbar + Footer | `/`, `/about`, `/blog`, `/bookings`, `/coach-settings`, `/coaches`, `/contact`, `/features`, `/kata`, `/organizer`, `/pricing`, `/tournaments` |
| WorkspaceShell | `/academies`, `/academies/[id]/manage`, `/clients`, `/dashboard`, `/feed`, `/moderation`, `/notifications`, `/profile`, `/settings`, `/training` |
| PolicyDocument | `/privacy`, `/terms` |
| Standalone auth | `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/login/phone` |
| Legacy redirect | `/gyms` redirects to `/academies` |
| System chrome | `error.tsx` and `not-found.tsx` inherit the shared identity |

Dashboard browser fixtures cover athlete, coach, academy owner, tournament
organizer and administrator roles. They are isolated synthetic sessions and
read-only API transport fixtures, not live customer account checks.

## Assets and metadata

See [asset provenance](../client/public/branding/README.md) for unchanged source
hashes and derived image dimensions. The official SVG is the primary UI asset;
the ICO supplies the requested 16/32/48 sizes. Apple touch branding uses a
180px whole-canvas derivative. A static 1200 x 630 social image is used by both
Open Graph and Twitter cards. Metadata uses the existing production origin,
application name ATHLIX and existing truthful pilot copy. Public production
asset availability must be verified after an approved release.

## Changed files

New files:

- `client/public/branding/brand-logo.svg`
- `client/public/branding/brand-logo-4k.png`
- `client/public/branding/brand-logo-512.png`
- `client/public/branding/favicon.ico`
- `client/public/branding/apple-touch-icon.png`
- `client/public/branding/og-image.png`
- `client/public/branding/README.md`
- `client/src/components/shared/BrandLogo.tsx`
- `client/test/brand-logo.test.cjs`
- `client/test/branding-e2e.cjs`
- `docs/BRANDING_INTEGRATION.md`

Modified files:

- `.github/workflows/main.yml`
- `client/src/app/favicon.ico`
- `client/src/app/layout.tsx`
- `client/src/components/shared/Navbar.tsx`
- `client/src/components/shared/Footer.tsx`
- `client/src/app/(auth)/login/page.tsx`
- `client/src/app/(auth)/signup/page.tsx`
- `client/src/app/(auth)/forgot-password/page.tsx`
- `client/src/app/(auth)/reset-password/page.tsx`
- `client/src/app/(auth)/login/phone/page.tsx`
- `client/test/auth-exchange.test.cjs` (presentation mock only)
- `client/test/phone-auth.test.cjs` (presentation mock only)
- `client/test/hydration-production-e2e.cjs` (legacy image fallback only)

Deleted file: `client/public/logo.png` (unused outdated first-party asset).
No dependency, lockfile, API, auth/session implementation, database, secret,
infrastructure or payment configuration changes are included.

## Verification and reproduction

The implementation was locally checked with full ESLint, client/server
TypeScript checks, 72 client unit tests and the client/server production
build. The build retained the network guard against Google Fonts, preserving
the previous local-font fix. Seven unit tests exercise the actual component's
variants, dimensions, theme classes, accessible names, home link and overrides.

The production browser suite is `node client/test/branding-e2e.cjs`, with a
built isolated Next server at `ATHLIX_E2E_BASE_URL` (loopback only). It uses
widths 320, 375, 390, 768, 1024, 1440, 1920 and 3840 in light and dark themes.
It checks actual images, dimensions, overflow, theme text, home keyboard
navigation, native drawer focus behavior, metadata assets and source hashes.
It rejects failed assets, hydration/page errors, unexpected API mutations,
external requests, legacy-logo requests and 4K UI-image requests. Axe checks
cover representative logo regions; existing full-page accessibility and
auth/booking/academy/training/moderation suites remain in CI.

The full server-backed branding matrix is 70 page/theme cases and 560 viewport
checks, including the dynamic academy operations route, all five dashboard
roles and 404. Listener-free local compiled-file testing explicitly skips the
dynamic SSR route and the HTTP redirect in both themes: 66 page/theme cases,
528 viewport checks and four skips. It cannot prove real HTTP rewrites/server routing.
Successful assertions and skips are recorded separately in `results.json`.
CI uploads 60 selected screenshots in `branding-review-screenshots` with a
seven-day retention window. This is targeted regression coverage, not WCAG
certification or a claim of comprehensive live-provider verification.

Twenty-two before screenshots of major surfaces were captured from the
unchanged compiled application before rebuilding. The old dashboard baseline
had an incomplete profile fixture and displayed an unavailable-record state;
that pair compares shared chrome only and is not functional acceptance.
Before images and local after images are private task artifacts, not production
assets or checked-in screenshots.

For the unique layout/homepage JavaScript files, the same gzip estimate before
and after changed from 260617 to 260912 bytes: +295 bytes (+0.113%). This
excludes images, fonts and server latency and is not a measured Core Web Vitals
score. The 449-byte SVG is shared across placements and has reserved dimensions;
the archived 4K raster is not requested by interface components.

## Release boundary

Work is on `feat/athlix-global-branding` for review against `main`. CI run
results, commit IDs, PR URL and final screenshots are recorded in the delivery
report/PR after execution. Feature-branch preview builds may be generated by
the existing Vercel integration. Production merge/deployment requires a new
owner approval; the earlier font-fix approval does not authorize this release.
