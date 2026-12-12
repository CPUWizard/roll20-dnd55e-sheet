# Changelog

All notable changes to this project are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.3.0] - 2026-12-12
### Added
- `ddb_55e_importer.js`: Merged the 5.5e Monster Importer (`!monster-import` / `!monster-confirm`, `schema_version: "5.5e-2024-roll20-v1"`) into `ddb_55e_importer.js` as a unified Roll20 Mod script (`DDB 5.5e Unified Importer v1.3.0`).
- `ddb_55e_importer.js`: Added `--create` support to `!ddb-import` to auto-create a Character from `--char` or the D&D Beyond `name`.
- `ddb_55e_importer.js`: Added automatic selected-token setup for `!monster-import` / `!monster-confirm` (links `represents`, sets nameplate, configures unlinked Bar 1 HP, links Bar 2 AC, sets Updated Dynamic Lighting night vision from `senses`, and saves default token; opt out with `--no-token`).
- `GM_DDB_55e_Importer_Guide.md`: Added unified GM setup and usage guide covering both `!ddb-import` and `!monster-import`.

### Fixed
- `ddb_55e_importer.js`: Updated `setAttr()` to sync Roll20's `.max` property on `hp` and `hit_dice` whenever `hp_max` or `hit_dice_max` is written, resolving Max HP defaulting to `10` on imported sheets while preserving existing `hp` current values on re-imports.

### Deprecated
- `GM_Character_Import_Guide.md`: Marked as deprecated in favor of `GM_DDB_55e_Importer_Guide.md`.

## [1.2.7] - 2026-12-11
### Changed
- `ddb_55e_importer.js`: Added conditional seeding of sheet roll-state attributes (`d20_expr`, `roll_mode_label`, `exhaustion_penalty`, `exhaustion_speed_penalty`) in `buildImportPlan()` only when missing from `attrMap`, preserving active Roll Mode and Exhaustion states across `!ddb-import` re-imports; bumped `VERSION` to `"1.2.7"`.
- `dnd55e_sheet.html`: Gated `recalcAllAttacks()` inside `recalcCoreStats(forceAttackSync)` so repeating attacks only recalculate on `sheet:opened`, direct `pb` edits, or when `pb` or any ability modifier (`*_mod`) changes; added dedicated listener wrappers for `coreChangeEvents` and `sheet:opened`; added `spellcheck="false"` to all 34 `<input type="text">` and 8 `<textarea>` elements; bumped `attr_sheet_version` to `"1.2.7"`.
- `dnd55e_sheet.css`: Synced version metadata to `v1.2.7`.

## [1.2.6] - 2026-12-10
### Changed
- `dnd55e_sheet.html`: Replaced HTML5 container tags (`header`, `nav`, `main`, `section`) with `div` containers; removed `id`/`for` attributes on the Roll Mode pill; consolidated repeating `Details` drawer controls into a single preceding `.sheet-desc-state` checkbox (`attr_show_desc`) per row in `repeating_feats`, `repeating_traits`, and `repeating_spells`; converted Tab 4's duplicate override checkboxes and theme dropdown into a read-only inline override reference summary; added hidden `attr_ddb_source_id` inputs across all 5 repeating fieldsets; added `constitution_mod` to `getCoreCombatMods()`; bumped `attr_sheet_version` to `"1.2.6"`.
- `dnd55e_sheet.css`: Updated repeating `Details` drawer selectors to `.sheet-desc-state:checked` / `:not(:checked) ~ .sheet-desc-drawer` with inline pill badge overlay; fixed Roll20 default `label`, `button[type="roll"]`, and `input[type="number"]` overrides across Light and Dark modes; refactored `.sheet-core-layout`, vitals/AC breakdown, attack detail rows, spell grids, and two-column panels into fluid `flex-wrap` layouts without `@media` query dependency; replaced remaining `inset: 2px` shorthand with explicit `top/right/bottom/left` offsets.
- `ddb_55e_importer.js`: Enforced GM-only authorization (`playerIsGM`) on `!ddb-import` and `!ddb-confirm`; added `escapeHtml()` sanitization to all dynamic whisper output; refactored `runImport()` into a transactional build-and-validate pipeline before `clearUnlockedRepeatingRows()`; added raw/URL-decoded JSON fast-path in `extractJsonFromText()`; added `ddb_source_id` stamping and locked-row deduplication across all 5 repeating sections; computed `passive_perception` deterministically; verified and hardened D&D Beyond v5 Max HP and spell slot capacity/expended math.
- `sheet.json` & `README.md`: Unified release version metadata and documentation across all components at `v1.2.6`.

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
