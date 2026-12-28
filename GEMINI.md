# Project Conventions — Lords of Ilduria

## Architecture & Offline-First Rule
- **Single-file game**: The entire game lives in `index.html` (HTML, CSS, JS, procedural pixel art, inline SVGs, and Web Audio synthesis). Do not introduce a build step or external runtime dependencies (no CDN fonts, images, or audio files).
- **100% offline**: Everything must work both from `file://` and via the opt-in Service Worker offline cache (`sw.js`, `manifest.json`).
- **Key files**:
  - `index.html` — Main game, `PixelArt` sprite renderer, `UI_ICONS`, `MusicEngine`, `SfxEngine`, `TurnPhaseMachine`, and embedded `TestRunner`.
  - `DESIGN.md` — Game mechanics and architecture reference; update when rules or systems change.
  - `BALANCE.md` — Balance experiments and notes.
  - `scripts/run-tests.mjs` — Headless Chrome test runner used locally and in GitHub Actions CI.
  - `music_lab.html` — Procedural music/audio experimentation tool.

## Git & Pull Request Workflow
- **Never push directly to `main`**. Always work on a feature branch and open a PR (GitHub Pages deploys PR previews automatically).
- **Separate commits for independent changes**: Keep logically distinct changes (e.g., pixel-art sprites vs. monochrome UI icons, or feature code vs. unrelated unit tests) in separate commits.
- **No follow-up fixup commits**: When iterating on code introduced in the current PR, squash/amend those tweaks into the originating commit (`git commit --fixup` + `git rebase -i --autosquash`) so the PR history stays clean.

## Testing
- Always run `node scripts/run-tests.mjs` before pushing and ensure all tests pass.
- Add unit tests to `TestRunner` in `index.html` for new behavioral/state logic (turn transitions, AI rules, camera clamping, HUD/modal state, etc.). Pure CSS styling, SVG paths, and pixel-art palette tweaks do not require unit tests.

## Visual Modes & UI
- **Dual visual modes**: Support both **Pixel Art** and **Emoji** modes. In Pixel Art mode, replace UI emojis with pixel-art sprites (`PixelArt.getUnitDataUrl` / `getTownDataUrl`) or monochrome filled SVGs (`UI_ICONS`); always preserve clean Emoji fallback when toggled back.
- **Palette & framing**: Warm charcoal-slate, aged iron, and muted vellum/parchment skeuomorphic framing with subtle bevels. Reserve gold/amber for active turn indicators and primary CTAs (avoid two competing solid-gold primary buttons in the same view).
- **Sprite contrast**: Dark-outlined pixel-art sprites placed on dark UI cards or drawers should sit inside a lighter warm-vellum inset well (`.unit-portrait-well` / `.unit-avatar.pixel-well`) so dark units don't meld into the background.
- **Mobile-first layout**: Design for narrow portrait phone viewports — keep HUD bars compact and ensure unit stats/labels don't truncate.

## Pixel Art Sprites
- Sprites are 24×24 procedural grids in `PixelArt` (`index.html`).
- When adopting a user-supplied 24×24 sprite grid, copy the pixels verbatim — do not add extra outline pixels or alter the grid unless requested.
