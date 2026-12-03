# Spike Admin UI System — repository analysis

**Checked:** 2026-12-03
**Local clone:** `/tmp/spike-admin-ui-system`
**Public repository:** `https://github.com/ssrauf/spike-admin-ui-system`

## Verification snapshot

The public repository is reachable and public on GitHub. Its default branch is `main`; the public tree contains `docs/`, `icons/`, `public/`, `reference/`, `scripts/`, `src/`, and `vendor/` alongside the React/Vite manifests. The public README describes a screenshot-driven React + TypeScript + MUI reference system with a live theme customizer. [1]

The local worktree was clean and was not edited. The checked-out local `HEAD` is `2e14161f1d9fa372947e50a0a50ca2287047f033` (`Add Lina Radix and Base UI scroll-area variants`, 2026-11-27). A read-only remote-tip check and fetch show that public `main` is now `c0acf41023723832085b9904457d2e0fb1d32ee5` (`Add Astro Starter source reference`, 2026-11-28), so the clone is four commits behind public `main`; the difference is in the local clone’s remote-tracking state, not the owner’s repository. [2] [3]

There are no GitHub releases and no tags shown for the repository. GitHub Security reports no detected `SECURITY.md` policy and no published repository advisories. [4] [5] The public tip adds a large Astro Starter source-reference group, but it does not add a root project license. [3]

## What is useful in the system

This is more than a page-template collection. It has a coherent, token-first design system around a MUI theme factory:

- **Framework:** React 19, TypeScript, Vite, React Router, MUI 7, Emotion, and MUI X. The manifest also includes ApexCharts, TanStack Table, dnd-kit, Tiptap, Formik/Yup, Day.js, React Big Calendar, i18next, SimpleBar, and RTL support. [6]
- **Coverage:** the README claims 158 reference screenshots, 108 routes, 214 Spike/Materialm UI component files, 178 documented icons, and 139 image slots. The local clone contains 158 reference screenshot files and a large, separately catalogued `vendor/` tree. [1]
- **Theme layer:** `src/theme/tokens/palette.ts`, `presets.ts`, and `typography.ts` feed `createAppTheme(state)`. MUI component overrides centralise card radius, shadows/borders, button shape, input borders, tables, menus, tabs, tooltips, progress bars, and dark-mode surfaces. [7] [8]
- **Customizer state:** `CustomizerContext` persists mode, direction, preset, layout, sidebar type, card style, radius, font, font scale, language, and image-spec visibility to local storage. It also keeps the document `dir` and `lang` attributes in sync. [9]
- **Reusable shell:** the full layout provides a floating sidebar, header, dropdowns, optional horizontal navigation, settings drawer, responsive mobile drawer, and welcome toast. The shell is explicitly admin-oriented. [10]
- **Shared blocks:** `PageContainer`, `Breadcrumb`, `DashboardCard`, `ParentCard`, `ChildCard`, `BlankCard`, form theme elements, `ImageSlot`, and `Scrollbar` are the most transferable patterns. Their public component guide documents props and recurring recipes such as tinted icon boxes, status chips, avatar stacks, data tables, and progress rows. [11]
- **Reference discipline:** image slots are declared in module registries, routes and screenshot coverage are generated from source, and the repository documents measured dimensions and token ownership. This is valuable process guidance even when its source code cannot be copied.

## Quality and maintenance findings

The repository is well documented for a personal reference codebase: it has architecture, token, layout, component, route, screenshot, image, and attribution documentation. Its conventions insist on theme keys rather than hard-coded colours, shared blocks rather than one-off styling, logical spacing for RTL, and an explicit attribution record for pulled source. [1] [12]

The local clone was not dependency-installed. The requested non-mutating checks therefore do not establish a passing build in this environment:

- `npm run typecheck` could not complete because the available TypeScript compiler reports the deprecated `baseUrl` option and the clone lacks the `node` type definitions.
- `npm run lint` could not run because `eslint` is not installed in the clone.
- `npm run build` stopped in the prebuild step because `@iconify/utils` is not installed.

These are environment/install blockers, not proof that the source fails after a clean `npm install` under the documented Node requirement. They should nevertheless be resolved before adopting the system as a production base. The package uses broad caret ranges, so a future clean install should be lockfile-pinned and tested in CI.

The full `npm audit` against the lockfile reports **one critical transitive `cross-spawn` issue** in the affected range `>=7.0.0 <7.1.0` / `<6.0.7`; the patched versions are 7.1.0 and 6.0.7. The published advisory describes Windows command injection when untrusted arguments reach batch files. The production-only audit was clean, so the finding appears outside the production-only dependency set, but the development/tooling tree still needs an update and re-audit before use. [13]

## Licensing and provenance guardrails

There is **no root `LICENSE`, `COPYING`, or `NOTICE` file** in the public project. The README says the main Spike rebuild was written from screenshots and describes it as a guide/codebase to copy from, but that statement is not a substitute for an explicit repository license. Treat the root repository’s own code, screenshot-derived content, sample assets, and documentation as **not cleared for copying or redistribution** unless the repository owner grants written permission.

The `vendor/` folder is mixed and must not be treated as one licensed bundle. Some entries preserve full license text and attribution, while others record only an upstream README claim or explicitly state that rights are unverified. For example, CommerCN’s README says MIT, but its pinned tree has no license file or package `license` field; its attribution note says to keep attribution and confirm terms before broader redistribution. Materialm is similarly advertised as MIT by its vendor page while its GitHub source has no license file. [14] [15]

**Reuse decision:** use the repository as visual and architectural research only. Do not copy source, screenshot crops, logos, sample people/product imagery, or vendor snapshots into Lavindia while rights are unclear. For every unclear item, implement an independent MUI/React alternative from the same functional requirement, use original Lavindia assets and data, and preserve only separately verified third-party notices in the final project.

## Deep plum/pink adaptation plan

Use the token architecture, not the existing colour values. A suitable Lavindia starting direction is:

- **Primary/deep plum:** a dark plum for admin navigation, headings, primary buttons, and selected states; candidate starting value `#5A1749` with a darker hover value and a very pale light tint.
- **Secondary/pink:** a vivid pink for storefront calls to action, promotional emphasis, badges, and selected admin highlights; candidate starting value `#D83B83` with a pale pink tint.
- **Light surfaces:** warm near-white page background and white cards, rather than the reference system’s blue-grey page background.
- **Dark surfaces:** near-black plum page background and slightly lighter plum paper surfaces; derive dark tints specifically for contrast rather than reusing light-mode pastels.
- **Status colours:** keep success, info, warning, and error semantically distinct. Do not use pink as a substitute for error.
- **Accessibility:** validate text, icon, button, chart, and focus-state contrast after selecting final values. Candidate colours above are design starting points, not a contrast certification.

For the **admin**, retain the information architecture of the full shell: sidebar, header utilities, route breadcrumbs, KPI cards, charts, tables, forms, filters, and responsive mini-sidebar. Apply plum to navigation and primary actions; reserve pink for active emphasis, promotions, and a small number of high-salience actions so the data surface remains calm.

For the **storefront**, do not carry over the admin sidebar, settings drawer, welcome toast, or screenshot demo content. Use the token layer, responsive container discipline, card/input/table primitives where appropriate, and the routing/i18n ideas, but build a dedicated commerce header, search, category navigation, product grid, product detail, cart, checkout, account, and footer. Pink can own purchase actions and promotional accents; plum should anchor brand, typography, and navigation.

## Component → decision → adaptation

| Component or source area | Decision for Lavindia | Storefront adaptation | Admin adaptation |
|---|---|---|---|
| `src/theme/tokens/*` + `createAppTheme` | **Reuse the architecture concept; implement independently.** It is the strongest system seam, but the root repo has no explicit license. | Create a Lavindia theme factory with fixed storefront defaults, warm surfaces, plum typography, pink CTA tokens, focus tokens, and product/price/status roles. | Use the same factory with an admin preset, density/radius controls, dark mode, and semantic chart/status tokens. |
| Theme presets and custom colour derivation | **Adapt, do not copy.** The repo already separates light and dark preset values. [8] | Ship a small curated plum/pink storefront theme rather than exposing a design-system customizer to shoppers. | Add a `LAVINDIA_THEME`-equivalent preset and optionally keep a restricted admin customizer for previewing modes, density, radius, and card style. |
| `CustomizerContext` | **Admin-only pattern.** Persisted settings are useful, but the shopper-facing surface should be stable. [9] | Keep only user preferences that have product value, such as theme mode or reduced motion, and store them under Lavindia-owned keys. | Retain mode, density, sidebar type, and language preferences; remove demo-only image-spec controls. |
| `FullLayout`, sidebar, header, dropdowns | **Admin only.** The source explicitly describes this as the admin shell. [10] | Build an original commerce header with logo, search, categories, account, wishlist, cart, and mobile navigation; use a separate footer. | Keep the shell pattern for operations, with plum navigation, pink active/attention states, filters, alerts, and role-aware menus. |
| `BlankLayout` / no-chrome route idea | **Reuse as a boundary, independently.** | Make it the base for landing, product, cart, checkout, auth, and legal pages before adding Lavindia’s own storefront chrome. | Use for login, error, maintenance, and focused task flows where the admin shell would distract. |
| `DashboardCard`, `ParentCard`, `ChildCard`, `BlankCard` | **Reuse as functional patterns, not source files.** [11] | Implement original product cards, promo panels, review summaries, cart line items, and checkout sections with less padding and stronger media hierarchy than admin cards. | Use KPI cards, filter panels, table containers, chart sections, and nested settings cards; keep consistent radii and semantic statuses. |
| Form theme elements and validation stack | **Good cross-surface pattern; independently implement.** | Apply to search, address, delivery, payment, coupon, and account forms with clear error/focus states. | Apply to filters, CRUD forms, bulk actions, date ranges, and validation-heavy workflows. |
| Tables, TanStack Table, charts, date pickers | **Admin-first.** | Avoid exposing operational tables in the public shopping path; use responsive order summaries and compact comparison rows instead. | Use for orders, inventory, customers, finance, fulfilment, analytics, and date-filtered reports; update chart palettes to plum/pink plus distinct statuses. |
| `ImageSlot` and image-spec registry | **Reuse the discipline, replace every asset.** [11] | Define original product, editorial, avatar, logo, and campaign slots; never ship screenshot crops or reference people/products. | Define original staff, product, campaign, and empty-state assets; keep explicit sizes and alt text. |
| Solar/Tabler/icon catalogs | **Verify each license or use a separately cleared set.** | Use an original or cleared icon set with consistent stroke/weight; map common actions rather than copying SVG files. | Keep a compact operational icon vocabulary for navigation, status, tables, and filters; avoid mixing visual families without a reason. |
| `vendor/commercn`, Materialm, Kumo, SmoothUI, and other snapshots | **Do not copy by default.** Rights and framework compatibility vary; CommerCN and Materialm have documented license uncertainty. [14] [15] | Build original commerce blocks for cards, cart, checkout, reviews, and banners from Lavindia requirements. | Build original admin primitives on the chosen MUI stack; use third-party packages only after license and dependency review. |
| Reference screenshots and measured dimensions | **Research/audit only.** | Use them to reason about hierarchy and responsive states, not as assets or pixel-copy targets. | Use the documented audit approach with Lavindia-owned screenshots and acceptance criteria. |
| i18next, RTL, logical spacing | **Reuse the capability.** [6] | Support locale, currency, direction, and long-label layout from the start. | Support locale, RTL, and role-specific labels; keep sidebar/header geometry logical rather than left/right hard-coded. |

## Independent implementation fallback

If permission for the root repository or a vendor snapshot cannot be obtained, the safe alternative is a clean Lavindia implementation: React + TypeScript + MUI, a new token schema, original deep-plum/pink palette, original logos and imagery, Lavindia-owned route/data names, and independently written components. Recreate only generic behaviour—cards, tabs, tables, filters, responsive navigation, cart flows—not distinctive source code, screenshot content, branded artwork, or copied layout prose. Keep a dependency and attribution ledger, pin versions, run typecheck/lint/build in CI, and re-run the full audit after any dependency upgrade.

## References

[1]: https://github.com/ssrauf/spike-admin-ui-system "Public repository and README"
[2]: https://github.com/ssrauf/spike-admin-ui-system/commits/main "Public commit history"
[3]: https://github.com/ssrauf/spike-admin-ui-system/commit/c0acf41023723832085b9904457d2e0fb1d32ee5 "Latest public commit inspected"
[4]: https://github.com/ssrauf/spike-admin-ui-system/releases "Repository releases"
[5]: https://github.com/ssrauf/spike-admin-ui-system/security "Repository security page"
[6]: https://github.com/ssrauf/spike-admin-ui-system/blob/main/package.json "Framework and dependency manifest"
[7]: https://github.com/ssrauf/spike-admin-ui-system/blob/main/docs/ARCHITECTURE.md "Repository architecture"
[8]: https://github.com/ssrauf/spike-admin-ui-system/blob/main/docs/THEME_TOKENS.md "Theme tokens and layout constants"
[9]: https://github.com/ssrauf/spike-admin-ui-system/blob/main/docs/CUSTOMIZER.md "Customizer state and settings"
[10]: https://github.com/ssrauf/spike-admin-ui-system/blob/main/docs/LAYOUT_SHELL.md "Admin layout shell"
[11]: https://github.com/ssrauf/spike-admin-ui-system/blob/main/docs/COMPONENTS.md "Shared components and recurring patterns"
[12]: https://github.com/ssrauf/spike-admin-ui-system/blob/main/AGENT_GUIDE.md "Repository usage and contribution rules"
[13]: https://github.com/advisories/GHSA-ghv9-86vm-4v8m "cross-spawn command injection advisory"
[14]: https://github.com/ssrauf/spike-admin-ui-system/blob/main/vendor/commercn/ATTRIBUTION.md "CommerCN provenance and license caveat"
[15]: https://github.com/ssrauf/spike-admin-ui-system/blob/main/vendor/materialm-nuxtjs-free/ATTRIBUTION.md "Materialm provenance and license caveat"
