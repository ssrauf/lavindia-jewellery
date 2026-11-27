# assets/

`assets/raw/` holds the original, full-resolution AI-generated source PNGs (~315 MB). They are **not**
committed to Git. The optimised responsive WebP versions generated from them by
`scripts/build-static.mjs` are committed in `public/img/`, so builds on Cloudflare work without the raw files.
To regenerate, drop new PNGs in `assets/raw/` (names like `rings-1.png`, `hero-1-desktop.png`) and run
`npm run build:static`.
