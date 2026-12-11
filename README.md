# Roll20 D&D 5.5e (2024) Custom Character Sheet & D&D Beyond Importer

A local-first, production-ready **Roll20 Custom Character Sheet** (`dnd55e_sheet.html`, `dnd55e_sheet.css`, `sheet.json`) built for the **D&D 5.5e (2024 Core Rules)**, paired with a **Roll20 Pro Mod (API) Sandbox v1.5+** D&D Beyond JSON importer (`ddb_55e_importer.js`).

## Features

### Custom Character Sheet (`dnd55e_sheet.html` `v1.2.6` / `dnd55e_sheet.css` `v1.2.6`)
- **Campaign Branding (*Empire of the Moon II: Necromantic Boogaloo*):** Tall `90px × 120px` double-gold portrait crest (`assets/campaign_logo.png`) beside the stacked gold serif campaign title, character identity fields, and global controls, plus a cropped banner in `&{template:dnd55e}` roll cards.
- **Gothic Blood-Moon & Parchment Themes:** Persistent per-character `theme_mode` (`dark` default / `light`). Dark (Blood Moon) mode features double-line antique gold borders, pure-CSS corner bracket accents, crimson-to-garnet ribbon tabs, and high-contrast warm silver/parchment helper labels; Light mode keeps the dark gothic header fixed while switching body cards to warm parchment (`#faf6ee` / `#efe9dc`) with antique bronze borders (`#9a742c`) and deep crimson accents (`#8b1e24`).
- **4-Tab Layout:**
  1. **Core & Combat** — Ability scores & 2024 modifiers, Proficiency Bonus, Saving Throws, all 18 Skills (None / Proficient / Expertise), Passive Perception, Initiative, Armor Class, Speed (`attr_base_speed` with `attr_speed_override` and automatic `-5 ft` per Exhaustion level), HP / Temp HP / Hit Dice, Death Saves, Heroic Inspiration, Exhaustion (0–6 with automatic `-2` per level D20 Test & `-5 ft` Speed penalties), and Repeating Attacks with **2024 Weapon Mastery** (`Cleave`, `Graze`, `Nick`, `Push`, `Sap`, `Slow`, `Topple`, `Vex`).
  2. **Features, Feats & Traits** — Repeating sections for Feats (`Origin Feat`, `General Feat`, `Fighting Style`, `Epic Boon`) and Class/Species/Background Traits with collapsible `Details` drawers (`attr_show_desc`), plus Roleplay & Session Notes (`character_notes`).
  3. **Spellcasting** — Spellcasting Ability, Spell Save DC, Spell Attack Bonus, Spell Slots (Levels 1–9 + Pact Magic), and Repeating Spells with collapsible `Details` drawers (`attr_show_desc`), Concentration/Ritual badges, and attack/save/utility chat rolls.
  4. **Inventory & Overrides** — Currency (`CP`, `SP`, `EP`, `GP`, `PP`), Repeating Inventory with weight calculation, Explicit Manual Override switches (`pb_override`, `ac_override`, `init_override`, `speed_override`, `skills_override`, `spell_dc_override`, `spell_atk_override`), and DDB import status metadata.
- **Dark (Blood Moon) Default & Light (Parchment) Switcher:** Persistent per-character `theme_mode` (`dark` default / `light`) powered by CSS custom properties.
- **Roll Mode Selector:** `Normal` (`1d20`), `Advantage` (`2d20kh1`), and `Disadvantage` (`2d20kl1`) wired directly into `&{template:dnd55e}`.
- **Visual `OVR` & `LOCK` Badges:** Distinct pill badges for manual stat overrides (`OVR`) and per-row import protection (`LOCK` via `manual_lock`) so future imports never overwrite your custom edits.

### Roll20 Pro Mod (API) Importer (`ddb_55e_importer.js` `v1.2.6`)
- **GM-Only Handout-Driven Import:** Paste your D&D Beyond character JSON into a Roll20 Handout (default: `DDB Import`)—no external cloud uploads required. Both `!ddb-import` and `!ddb-confirm` enforce GM-only authorization (`playerIsGM`) and HTML-escaped whisper output.
- **Command Syntax:**
  - `!ddb-import` — Imports from handout `"DDB Import"` onto the selected token's character.
  - `!ddb-import --char "Character Name" --handout "Handout Name"` — Targets a specific character and/or handout.
- **HTML Stripping & Validation:** Strips Roll20 rich-text HTML/entities from Handout `gmnotes`/`notes` and validates D&D Beyond JSON (`stats` and `classes` arrays).
- **Overwrite Confirmation Guard:** If `ddb_last_import` is already present, whispers an interactive `!ddb-confirm <token>` chat button before modifying the character.
- **Spell Slot, Pact Magic & Spell Damage/Healing Extraction:** Automatically derives standard single-class/multiclass spell slot maximums and Warlock Pact Magic progression from `cls.definition.spellRules.levelSpellSlots`, and populates `spell_damage`, `spell_damage_type`, `spell_crit_damage`, character-level cantrip scaling, `+ spellcasting ability` healing bonuses, and `spell_roll_output` from `sp.definition.modifiers`.
- **Transactional Updates & Locked-Row Deduplication:** Builds and validates all core attributes and roll formulas in memory before clearing unlocked repeating rows, preserves current `hp`, `character_notes`, active Manual Overrides (`*_override`), and any repeating row where `manual_lock == '1'`, and deduplicates locked rows via `ddb_source_id` and normalized names on level-up re-imports.

## Installation in Roll20

1. **Character Sheet (Roll20 Pro Game Settings → Custom Sheet):**
   - Paste `dnd55e_sheet.html` into the **HTML Layout** tab.
   - Paste `dnd55e_sheet.css` into the **CSS Styling** tab.
   - Ensure **Legacy Sanitization** is unchecked (matching `"legacy": false` in `sheet.json`).
   - Save Changes.
2. **Mod (API) Script (Roll20 Pro Game Settings → Mod (API) Scripts):**
   - Select **Sandbox v1.5+** (or Default Node sandbox).
   - Create a new script named `ddb_55e_importer.js` and paste its contents.
   - Save Script and restart the API sandbox.
3. **Importing a Character:**
   - Set your character's **Character Privacy** to **Public** in D&D Beyond and fetch your character JSON from the v5 character-service endpoint (`https://character-service.dndbeyond.com/character/v5/character/<CHARACTER_ID>?includeCustomItems=true`). Keep exported JSON files local (never commit real player JSON exports to Git).
   - Create a Handout in Roll20 named `DDB Import` and paste the JSON into its **GM Notes** (or **Description & Notes**).
   - Select the character's token on the tabletop and run `!ddb-import` (or specify `--char "Name"`).

## Campaign Crest Hosting (GitHub Raw URL)
- `dnd55e_sheet.html` loads the campaign crest from `https://raw.githubusercontent.com/CPUWizard/roll20-dnd55e-sheet/main/assets/campaign_logo.png`.
- The `CPUWizard/roll20-dnd55e-sheet` GitHub repository must remain **public** (and `assets/campaign_logo.png` must be pushed to `main`) so Roll20 players and `&{template:dnd55e}` chat cards can fetch the image without authentication.

## Privacy & Repository Rules
- Real player D&D Beyond JSON exports (`test_characters/` and `*.ddb.json`) are excluded via `.gitignore`.
- Every code file carries an inline header with semantic version, timestamps, and changelog.
