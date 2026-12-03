# Asset licences and rights register

## Scope and launch status

The image files under `public/img/` are presentation assets for the catalogue and brand shell. Product and brand imagery is **AI-generated project illustration**, post-processed into WebP by `scripts/build-static.mjs`, and is not evidence of a photographed or individually verified physical product. Product rows using these files are deliberately flagged `is_demo = 1` in `db/seed.sql`. Do not describe an illustrative image as a unique real product, a stock photograph, a founder's real identity, or proof of a material/stone claim. Replace the demo catalogue imagery and verify each product's specifications before launch.

The reproducible per-image register is [`docs/ASSET_MANIFEST.csv`](./ASSET_MANIFEST.csv). It records the public path, byte size, dimensions, responsive counterpart, source filename, conversion script, seed reference count, SHA-256, and the applicable rights caveat. The optional generator is `node scripts/asset-manifest.mjs`.

## Asset register

| Asset family | Source / transformation | Licence or permission basis | Required limitation / missing-rights note |
|---|---|---|---|
| `public/img/p/*.webp` product images | AI-generated project source images under `assets/raw/`, then original/mirror/crop variants and 480/1000px WebP conversion by `scripts/build-static.mjs` | Existing project notice states that the images are owned by Lavindia Jewellery and free to use commercially | Demo illustrations only. The repository does not archive provider generation terms, prompts, receipts, or a third-party rights clearance; obtain/retain those records before launch. |
| `public/img/brand/hero-*.webp`, `story*.webp` | AI-generated project source images under `assets/raw/`, then responsive WebP conversion by `scripts/build-static.mjs` | Existing project notice states commercial use for this project | Illustrative marketing art; it must not be used to imply a real person, customer, model, or product. Provider terms/receipts are not archived. |
| `public/img/brand/founder.webp` | AI-generated project source image under `assets/raw/founder.png`, resized by `scripts/build-static.mjs` | Existing project notice states commercial use for this project | Illustrative portrait only; it is not Bhavana's verified identity or a photograph of a real founder. Replace or relabel before launch. |
| `public/fonts/*.woff2` | Latin subsets copied from `@fontsource/cormorant-garamond@5.3.0` and `@fontsource/jost@5.3.0` by `scripts/build-static.mjs` | SIL Open Font License 1.1; the package copyright and notice are reproduced below | The legal notice is maintained in this file because the current asset allow-list has no separate `docs/licenses/` or `public/fonts/licenses/` file. Keep this notice with redistributed font files. |
| Inline SVG icons | Custom inline SVG; MUI Icons in the admin application | MIT (as applicable to the referenced library) | Preserve upstream notices when redistributing library code. |
| Libraries | Hono, zod, React, MUI, Vite, esbuild, Tiptap, ApexCharts | Project dependency metadata lists MIT / Apache-2.0 as applicable | Verify the lockfile/package notice set during release packaging. |
| Admin UI patterns | `ssrauf/spike-admin-ui-system` | Used with the repository owner's permission, as recorded in the existing project note | Retain permission evidence with release records; no third-party person's identity is asserted by these patterns. |

## Font legal notices (SIL Open Font License 1.1)

The self-hosted font files are redistributed under the OFL. The two package notices identify these copyright holders:

- **Cormorant Garamond:** Copyright 2015 The Cormorant Project Authors (github.com/CatharsisFonts/Cormorant); `CormorantGaramond-Italic[wght].ttf` is also credited in the package notice.
- **Jost:** Copyright 2020 The Jost Project Authors (https://github.com/indestructible-type/Jost); `Jost-Italic[wght].ttf` is also credited in the package notice.

The package license is the following SIL Open Font License 1.1 notice:

```text
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free
and open framework in which fonts may be shared and improved in partnership
with others.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font Software,
subject to the following conditions:

1) Neither the Font Software nor any of its individual components, in
Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be included
as stand-alone text files, human-readable headers or in the appropriate
machine-readable metadata fields within text or binary files as long as
they can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder(s).

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any Modified
Version, except to acknowledge the contribution(s) or with their explicit
written permission.

5) The Font Software, modified or unmodified, in part or in whole, must be
distributed entirely under this license, and must not be distributed under
any other license. The requirement for fonts to remain under this license
does not apply to any document created using the fonts or their derivatives.

THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF COPYRIGHT, PATENT,
TRADEMARK OR OTHER RIGHT. IN NO EVENT SHALL THE COPYRIGHT HOLDER BE LIABLE
FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY.
```

The complete upstream texts remain available in the installed package files `node_modules/@fontsource/cormorant-garamond/LICENSE` and `node_modules/@fontsource/jost/LICENSE` during development. If the fonts are redistributed outside this repository, include the complete notice and both copyright attributions with the font files.

## Rights and provenance limitations

- No stock-photo source, model release, property release, trademark clearance, or real-person identity is asserted by this register.
- The optimized WebPs are tracked, but the raw PNG inputs under `assets/raw/` are ignored and are not tracked by Git. A clean checkout cannot independently regenerate the exact source pixels without the separately retained raw-image archive.
- The manifest records the repository's existing project notice, not an external legal opinion. Confirm provider terms and retain generation receipts before commercial launch.
- The seed audit intentionally uses a disposable in-memory SQLite database and does not reseed an existing local or production database. See `tests/seed.test.mjs` and `docs/LOCAL_DATABASE.md` for the operational boundary.
