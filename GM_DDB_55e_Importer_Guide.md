# GM Guide: Roll20 Unified D&D 5.5e Importer (`ddb_55e_importer.js`)

**Version:** `v1.3.0`  
**Target Sheet:** D&D 5.5e (2024 Rules) Custom Character Sheet (`dnd55e_sheet.html`)  
**Supported Inputs:**
- **D&D Beyond Character JSON** (`!ddb-import`)
- **5.5e Monster JSON** (`schema_version: "5.5e-2024-roll20-v1"`, `!monster-import`)

---

## Step 1: Install the Script in Roll20

1. Open your campaign's **Settings** dropdown on the Roll20 launch page and select **Mod (API) Scripts** *(requires a Roll20 Pro subscription)*.
2. Click **New Script**, name the tab `ddb_55e_importer.js`, paste the contents of `ddb_55e_importer.js`, and click **Save Script**.
3. Wait for the API Output Console at the bottom of the page to log:
   ```text
   DDB 5.5e Unified Importer v1.3.0 ready.
   ```

---

## Step 2: Prepare the Import Handout

1. In your Roll20 **Journal** tab, create (or open) the default Handout for what you're importing:
   - **Characters (PCs):** **`DDB Import`**
   - **Monsters (NPCs):** **`Monster Import`**
   *(You can also use any custom handout name by passing `--handout "Handout Name"`.)*
2. Click **Edit**, clear any previous text in **GM Notes**, and paste the entire JSON into **GM Notes** *(recommended so players cannot view it)* or **Description & Notes**.
   - *(Note: Roll20's rich-text editor may wrap pasted lines in HTML tags or URL-encode `gmnotes`; the importer handles raw JSON, percent-encoded JSON, and HTML-wrapped JSON automatically.)*
3. Click **Save Changes**.

---

## Step 3: Run the Import Command in Roll20 Chat

### A. Importing D&D Beyond Characters (`!ddb-import`)

| Workflow | Chat Command | What It Does |
| :--- | :--- | :--- |
| **Auto-create a new PC sheet** | `!ddb-import --create` | Creates a new Character named from `name` in the D&D Beyond JSON and populates all stats, features, feats, attacks, spells, slots, and inventory. |
| **Import into a selected token's sheet** | Select a linked token, then run:<br>`!ddb-import` | Updates the Character linked to the selected token. |
| **Import into a specific existing sheet** | `!ddb-import --char "Sir Testor"` | Populates the named Character sheet (add `--create` to create it if it doesn't exist). |
| **Use a custom Handout name** | `!ddb-import --handout "DDB Import - Sir Testor" --create` | Reads the JSON from a Handout other than `DDB Import`. |

*(Remember: for a new PC created with `--create`, assign **In Player's Journals** and **Controlled By** to the player in the Character's Edit dialog.)*

---

### B. Importing 5.5e Monsters (`!monster-import`)

| Workflow | Chat Command | What It Does |
| :--- | :--- | :--- |
| **Auto-create a new monster sheet** | `!monster-import --create` | Creates a new Character named from `attributes.character_name` in the JSON and populates all stats, defenses, traits, attacks, and spells. |
| **Create + configure a token on the map** | Select an unlinked token on the map, then run:<br>`!monster-import --create` | Creates the Character sheet, links the selected token to it, sets **Bar 1** to unlinked HP/Max HP, links **Bar 2** to AC, sets Darkvision/Blindsight/Truesight/Tremorsense, and saves it as the Character's Default Token. |
| **Import into a specific existing sheet** | `!monster-import --char "Hound of Kyuss"` | Populates the named Character sheet and configures any selected tokens. |
| **Use a custom Handout name** | `!monster-import --handout "Dracolich JSON" --create` | Reads the JSON from a Handout other than `Monster Import`. |
| **Update sheet without touching tokens** | `!monster-import --char "Hound of Kyuss" --no-token` | Updates the Character sheet attributes while leaving selected tokens unchanged. |

---

## Token Setup Details (Monsters Only)

When tokens are selected on the tabletop during `!monster-import` (unless `--no-token` is passed), the script configures each selected token:

- **Character Link & Nameplate:** Sets `represents` to the target Character sheet, updates `name`, and enables `showname`.
- **Bar 1 (Unlinked HP):** Sets `bar1_value` and `bar1_max` to `hp` / `hp_max` with `bar1_link` cleared so multiple copies of the same monster track HP independently.
- **Bar 2 (Linked AC):** Links `bar2_link` directly to the sheet's `ac` attribute (hidden from players).
- **Senses & Dynamic Lighting:** Parses `darkvision`, `blindsight`, `truesight`, or `tremorsense` distances from `senses` and configures Updated Dynamic Lighting night vision.
- **Default Token:** Saves the primary selected token as the Character's default token via `setDefaultTokenForCharacter`.

---

## Re-Importing & Safety Protections

- **GM-Only Authorization:** Only a GM (`playerIsGM`) can run `!ddb-import`, `!ddb-confirm`, `!monster-import`, and `!monster-confirm`.
- **Two-Phase Validation:** Parses and validates the JSON structure, numeric attributes, and Roll20 inline roll syntax (`[[...]]` and `{{...}}`) in memory before modifying any sheet data.
- **Overwrite Confirmation Prompt:** If the target Character has previously been imported (`ddb_last_import` exists), the script whispers a **Confirm Overwrite Import** button (`!ddb-confirm <token>` or `!monster-confirm <token>`) that expires after 10 minutes.
- **Non-Destructive Preservation:** Re-importing preserves:
  - Current **Hit Points (`hp`)** and **Hit Dice (`hit_dice`)** *(while updating `hp.max` / `hit_dice.max`)*
  - **Character Notes (`character_notes`)**
  - Active **`OVR` (Override)** toggles (`pb_override`, `ac_override`, `init_override`, `speed_override`, `skills_override`, `spell_dc_override`, `spell_atk_override`)
  - Active **Roll Mode** (`d20_expr`, `roll_mode_label`) and **Exhaustion** (`exhaustion_penalty`, `exhaustion_speed_penalty`) states
  - Any repeating row (Attack, Feat, Trait, Spell, or Inventory item) with **`LOCK` (`manual_lock`)** checked, with `ddb_source_id` / name deduplication so locked rows are not duplicated.

---

## Post-Import Verification

Check the whispered summary card in chat for expected row counts, then spot-check the sheet:
- **Core & Combat:** Ability scores/modifiers, Proficiency Bonus, AC, Speed, Initiative, Saving Throws, Skills, HP & Max HP, Hit Dice, and Attacks (including 2024 Weapon Masteries on PCs).
- **Features, Feats & Traits:** Species/Monster traits, Background, Class/Subclass features, and categorized Feats.
- **Spellcasting:** Spellcasting ability, Save DC, Attack Bonus, Spell Slots / Pact Magic, and Spells.
- **Inventory & Overrides:** Carried weight, Currency (`CP`–`PP`), and **D&D Beyond Sync Metadata** (`Last DDB Import`, `DDB Character ID`, `Source Handout`).

---

## Optional Roll20 Collection Macros

Create Collection Macros on your Macro Bar for one-click imports:

- **PC Import (`DDB-Import`):**
  ```text
  !ddb-import --handout "?{Handout Name|DDB Import}" --create
  ```
- **Monster Import (`Monster-Import`):**
  ```text
  !monster-import --handout "?{Handout Name|Monster Import}" --create
  ```
