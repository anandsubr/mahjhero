# Party guides

`_template/` is the starting point for a new guide (Galentine's, the new-card party and so on). Copy it, don't edit it.

1. Copy `guides/_template/` to `guides/<slug>/` (kebab-case).
2. In the copy's `index.html`, replace every token:
   - `{{SLUG}}`: the folder name
   - `{{SRC}}`: the source tag, lowercase letters, digits and underscores (for example `galentines_guide`). The header, top and bottom CTAs become `{{SRC}}_header`, `_top` and `_bottom`.
   - `{{TITLE}}`, `{{DESCRIPTION}}`, `{{H1}}`, `{{INTRO}}`
   - `{{OG}}`: the file name of the OG card (step 3)
   - `{{ART}}` and `{{ART_ALT}}`: a file in `sparrows/img/` and its alt text
3. Add a 1200x630 OG card to `assets/og/`.
4. Replace each `<!-- EDIT: ... -->` comment with the section it describes, and remove the comment.
5. Add the page to `PAGES` in `site.test.ts`. If `{{SRC}}` is not the folder path with `_` for `-` and `/`, add it to `SRC_PREFIX` too. Add the page to `sitemap.xml`.
6. Run `npx vitest run marketing/`.
7. Have the copy reviewed before it ships.

There is no printable block in the template. Add one to a guide only once a printable file exists to link to.

Keep the header and footer identical to `_chrome.html`, and keep to the wording rules in the root `CLAUDE.md`.

`_template/` and this README are listed in `.vercelignore`, so neither is deployed.
