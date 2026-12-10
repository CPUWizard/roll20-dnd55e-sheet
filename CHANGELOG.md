# Changelog

All notable changes to this project are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.5] - 2026-12-10
### Fixed
- `ddb_55e_importer.js`: Added automatic extraction of spell damage (`type: "damage"`), healing (`subType: "hit-points"`), temporary HP (`subType: "temporary-hit-points"`), 2024 character-level cantrip scaling (`higherLevelDefinitions`), primary spellcasting ability bonuses (`usePrimaryStat` / `statId`), critical hit dice (`spell_crit_damage`), and chat roll output tokens (`{{damage}}`, `{{damage_type}}`, `{{crit_damage}}`) from `sp.definition.modifiers` during `!ddb-import` (leaving `dnd55e_sheet.html` `v1.2.1` and `dnd55e_sheet.css` `v1.2.4` untouched).
- `README.md`: Updated `ddb_55e_importer.js` documentation to `v1.2.5`.

## [1.2.4] - 2026-12-10
### Fixed
- `dnd55e_sheet.css`: CSS-only roll template update (preserving `dnd55e_sheet.html` `v1.2.1` and `ddb_55e_importer.js` `v1.2.3` untouched). Styled `.sheet-rolltemplate-dnd55e .inlinerollresult` (including `.sheet-rolltemplate-darkmode`) in the Blood Moon & Antique Gold theme (`#0e1116` background, `#c8a254` antique gold border, `#f3efe6` parchment text) with `.fullcrit`, `.fullfail`, and `.importantroll` states; replaced `inset: 0` in `.sheet-rt-banner-label` with explicit `top/right/bottom/left` for Roll20 chat sanitizer compatibility; brightened `.sheet-rt-label` (`#d6cbb8`) and `.sheet-rt-meta` (`#cbd5e1`).
- `sheet.json` & `README.md`: Updated CSS/release version metadata to `v1.2.4`.

## [1.2.3] - 2026-12-09
### Fixed
- `ddb_55e_importer.js`: Added `cls.definition.spellRules.levelSpellSlots` fallback calculation for standard single-class and multiclass spellcasters (using `multiClassSpellSlotDivisor` and `multiClassSpellSlotRounding`) as well as Warlock Pact Magic progression (`pact_slot_level`, `pact_slots_total`) when D&D Beyond's top-level `spellSlots` or `pactMagic` tracker reports `"available": 0`, while preserving `used` counts for expended slots.

## [1.2.2] - 2026-12-09
### Fixed
- `ddb_55e_importer.js`: Removed the `m.isGranted !== false` filter in `collectAllModifiers` so player-chosen 2024 D&D Beyond builder modifiers (Background ASIs, chosen skills, tools, and languages) are imported; added `m.fixedValue` fallback alongside `m.value` for `bonus` and `set` ability score modifiers in `computeAbilityScores`.
- `README.md`: Documented the active D&D Beyond v5 character-service JSON endpoint (`https://character-service.dndbeyond.com/character/v5/character/<CHARACTER_ID>?includeCustomItems=true`) and Public character privacy requirement.

## [1.2.1] - 2026-12-09
### Fixed
- `dnd55e_sheet.css`: Performed a full contrast & readability audit across Dark (Blood Moon) and Light (Parchment) themes while preserving the `v1.2.0` layout:
  - Brightened `--text-primary` (`#f3efe6` Dark / `#1f1b18` Light) and `--text-muted` (`#d6cbb8` Dark / `#4a4035` Light).
  - Added `.sheet-wrapper label` override so Roll20's built-in `.charsheet label` defaults never bleed dark-on-dark colors into unclassed `<label>` elements.
  - Enforced full-opacity high-contrast styling (`opacity: 1`, `-webkit-text-fill-color: var(--text-primary)`) on `.sheet-wrapper input[readonly]`, `.sheet-ability-mod`, and `.sheet-readonly-inline`.
  - Explicitly styled Spellcasting Metrics labels (`.sheet-spell-stats .sheet-metric-box label`), Spell Slots grid (`.sheet-slot-cell`, `.sheet-slot-cell span`), Currency/Weight bar (`.sheet-weight-bar`), Combat vital headers (`.sheet-vital-top`, `button.sheet-roll-title`), `::placeholder`, `<select option>`, and secondary control labels (`+PB`, `Hit Dice`, `Exhaustion`, `Uses`, `Qty`/`Wt`, `Override` items, DDB metadata).
- `dnd55e_sheet.html`, `sheet.json`, `README.md`: Bumped sheet version metadata to `v1.2.1` (`attr_sheet_version="1.2.1"`).

## [1.2.0] - 2026-12-08
### Added
- `dnd55e_sheet.html`: Added `attr_sheet_version="1.2.0"` and restructured `.sheet-header-top` to place the tall portrait crest (`assets/campaign_logo.png`) to the left of the stacked campaign title, character identity fields, and global controls.
- `dnd55e_sheet.css`: Added pure-CSS double-line antique gold borders (`3px double var(--gold-trim)`) and corner bracket accents (`::before`) on `.sheet-card` and `.sheet-vital-box`; styled `.sheet-tab-btn` as dark slate tabs with antique gold trim and active crimson-to-garnet ribbon tabs (`#a6262c` to `#6d161b`); hid Roll20's default injected red `d20` icon on roll buttons (`button[type="roll"]::before`).

### Changed
- `dnd55e_sheet.css`: Upgraded the campaign crest frame to `90px × 120px` (`flex-shrink: 0`) with `3px double #d4af37` border and `object-fit: cover` beside the uppercase `Georgia` serif campaign title (**EMPIRE OF THE MOON II: NECROMANTIC BOOGALOO**).
- `dnd55e_sheet.css`: Locked the header banner to the dark slate, deep crimson, and antique gold palette across themes while updating Light Mode body cards to warm parchment (`#faf6ee` / `#efe9dc`) with antique bronze borders (`#9a742c`) and deep crimson accents (`#8b1e24`).
- `dnd55e_sheet.css`: Fixed Abilities column right-edge clipping in Roll20 by replacing rigid tracks with `minmax(0, 1fr)` and `box-sizing: border-box`; added responsive wrapping below `900px` (2-column) and `620px` (1-column); brightened Dark Mode helper labels (`+PB`, `Exhaustion (0-6)`, `OVR`/`LOCK`, skill tags) to `#cbd5e1` / `#d6cbb8`.
- `sheet.json` & `README.md`: Updated version metadata and documentation to `v1.2.0`.

## [1.1.0] - 2026-12-08
### Added
- `assets/campaign_logo.png`: Added campaign crest for **Empire of the Moon II: Necromantic Boogaloo**, hosted via GitHub raw URL (`https://raw.githubusercontent.com/CPUWizard/roll20-dnd55e-sheet/main/assets/campaign_logo.png`).
- `dnd55e_sheet.html`: Added the framed campaign banner header and cropped `&{template:dnd55e}` roll-template banner; added collapsible `Details` checkboxes (`attr_show_desc`) on repeating Feats, Class Traits, and Spells; added `attr_base_speed` and `attr_speed_override` (`OVR` badge) alongside `LOCK` pill badges.
- `dnd55e_sheet.css`: Added styling for `.sheet-campaign-banner`, `.sheet-campaign-crest-frame`, `.sheet-ovr-badge`, `.sheet-lock-badge`, `.sheet-desc-drawer`, and `.sheet-rt-banner`.

### Changed
- `dnd55e_sheet.html` & `dnd55e_sheet.css`: Set Dark (Blood Moon) mode (`#13161c` base, `#1c212b` cards, `#c8a254` gold trim, `#a6262c` crimson accents) as the default theme (`attr_theme_mode="dark"`), scoping Light (Parchment) mode to `.sheet-theme-state[value="light"] ~ .sheet-shell`. Wired 2024 Exhaustion (`0–6`) to reduce `attr_speed` by `5 ft.` per level from `attr_base_speed` unless `attr_speed_override` is checked.
- `ddb_55e_importer.js`: Updated `base_speed` alongside `speed` during import (when `speed_override !== '1'`), initialized `show_desc` (`"0"`) on imported repeating Feats, Traits, and Spells rows, and bumped version metadata to `1.1.0`.
- `sheet.json` & `README.md`: Updated version references to `v1.1.0`, set `"preview": "assets/campaign_logo.png"`, and documented GitHub public-repository hosting requirements for the raw logo URL.

## [1.0.0] - 2026-12-08
### Added
- `dnd55e_sheet.html`: Initial v1.0.0 4-tab D&D 5.5e (2024) Roll20 character sheet with Light/Dark theme switcher, Roll Mode selector (`Normal`/`Advantage`/`Disadvantage`), Heroic Inspiration, Death Saves, Exhaustion (0–6), sheetworker calculations, explicit manual overrides (`pb_override`, `ac_override`, `init_override`, `skills_override`, `spell_dc_override`, `spell_atk_override`), repeating sections with `manual_lock`, 2024 Weapon Mastery descriptions, and `&{template:dnd55e}` roll template.
- `dnd55e_sheet.css`: Initial v1.0.0 responsive Light/Dark CSS architecture and `&{template:dnd55e}` roll template styling.
- `ddb_55e_importer.js`: Initial v1.0.0 Roll20 Pro Mod (API) Sandbox v1.5+ importer supporting `!ddb-import`, `--char`, `--handout`, HTML stripping, JSON validation, `!ddb-confirm <token>` overwrite confirmation, 2024 Species/Background/Feat/Class/Weapon Mastery/Spell/Inventory mapping, and preservation of `hp`, `character_notes`, and `manual_lock == '1'` rows.
- `sheet.json`, `README.md`, `.gitignore`: Repository configuration, documentation, and local-first privacy ignores (`test_characters/`, `*.ddb.json`).
