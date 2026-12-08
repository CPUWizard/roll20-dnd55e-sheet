# Changelog

All notable changes to this project are documented in this file.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-08
### Added
- `dnd55e_sheet.html`: Initial v1.0.0 4-tab D&D 5.5e (2024) Roll20 character sheet with Light/Dark theme switcher, Roll Mode selector (`Normal`/`Advantage`/`Disadvantage`), Heroic Inspiration, Death Saves, Exhaustion (0–6), sheetworker calculations, explicit manual overrides (`pb_override`, `ac_override`, `init_override`, `skills_override`, `spell_dc_override`, `spell_atk_override`), repeating sections with `manual_lock`, 2024 Weapon Mastery descriptions, and `&{template:dnd55e}` roll template.
- `dnd55e_sheet.css`: Initial v1.0.0 responsive Light/Dark CSS architecture and `&{template:dnd55e}` roll template styling.
- `ddb_55e_importer.js`: Initial v1.0.0 Roll20 Pro Mod (API) Sandbox v1.5+ importer supporting `!ddb-import`, `--char`, `--handout`, HTML stripping, JSON validation, `!ddb-confirm <token>` overwrite confirmation, 2024 Species/Background/Feat/Class/Weapon Mastery/Spell/Inventory mapping, and preservation of `hp`, `character_notes`, and `manual_lock == '1'` rows.
- `sheet.json`, `README.md`, `.gitignore`: Repository configuration, documentation, and local-first privacy ignores (`test_characters/`, `*.ddb.json`).
