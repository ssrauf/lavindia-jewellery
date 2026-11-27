# UI repository analysis — ssrauf/spike-admin-ui-system

**Credit:** the admin UI patterns are adapted from [ssrauf/spike-admin-ui-system](https://github.com/ssrauf/spike-admin-ui-system).

## What was adopted
- **Layout shell** (`docs/LAYOUT_SHELL.md`): the floating sidebar and top header. Simplified into a compact desktop sidebar plus a **bottom navigation bar on mobile**, so the owner can manage the shop from her phone.
- **Card hierarchy** (`PageContainer` / `DashboardCard` in `docs/COMPONENTS.md`): implemented as the local `Surface` and `PageHeader` primitives.
- **Form conventions:** labels above fields, 44 px touch targets, helper text under each field, status chips, responsive data tables and soft cards.
- **Dashboard chart cards** (ApexCharts pattern), with the Lavindia pink/gold palette replacing Spike's blue.

## Re-theme
The MUI theme is defined in `apps/admin/src/theme.tsx`:

| Element | Value |
|---|---|
| Primary | rose `#B0126F` (dark `#850B52`) |
| Secondary | pink `#FF4BC1` |
| Background | `#FFF8FC` |
| Text | ink `#3A0F2E` |
| Typography | Jost |

## Not copied
Vendor bundles, reference screenshots, the customizer, i18n/RTL, the icon subset, and unrelated demo modules. They were left out to keep the bundle lean and the code ownable.
