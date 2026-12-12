> [!WARNING]
> **Deprecated:** This guide has been superseded by [GM_DDB_55e_Importer_Guide.md](./GM_DDB_55e_Importer_Guide.md) for the unified **v1.3.0+** importer (`ddb_55e_importer.js`), which covers both `!ddb-import` (including `--create`) and `!monster-import`.

# GM Guide: Importing D&D Beyond Characters Into Roll20 (Deprecated)

Use this workflow whenever a player sends you their exported D&D Beyond character JSON file (or updates their character on D&D Beyond).

---

## Step 1: Prepare the Character & Token in Roll20

1. **Create or Locate the Character Entry**
   * Open the **Journal** tab in the right-hand sidebar (`📰`).
   * For a new PC, click **+ Add** → **Character**, enter the character's name (or a placeholder name—the importer will update it automatically), assign **In Player's Journals** and **Controlled By** to the player, and click **Save Changes**.
2. **Link a Token on the Tabletop**
   * Drag a token onto the active map layer (or select the character's existing token).
   * Double-click the token to open **Token Settings**, set **Represents Character** to that PC's character sheet, and click **Save Settings**.

---

## Step 2: Load the Player's JSON Into the Import Handout

1. **Open Your Import Handout**
   * In the **Journal** tab, open your **`DDB Import`** handout (or a dedicated handout created for that player) and click **Edit**.
2. **Paste the Raw JSON**
   * Open the `.json` or `.txt` file sent by your player and copy the entire contents (`Ctrl + A` / `Cmd + A`, then `Ctrl + C` / `Cmd + C`).
   * Click into the **GM Notes** field of the handout, select and delete any previous JSON (`Ctrl + A` / `Cmd + A`, then `Backspace`), and paste the new JSON (`Ctrl + V` / `Cmd + V`).
   * *(Note: Roll20's rich-text editor may wrap pasted lines in formatting tags; the importer automatically strips HTML formatting before parsing.)*
3. **Save the Handout**
   * Click **Save Changes** at the bottom of the handout window.

---

## Step 3: Run the Import Command in Roll20 Chat

1. **Select the Character's Token**
   * Click the character's linked token on the tabletop so it is highlighted.
2. **Execute the Import Command**
   * In the Roll20 chat box, enter:
     ```text
     !ddb-import
     ```
   * **Optional Flags:**
     * Import without selecting a token by specifying the character name:
       ```text
       !ddb-import --char "Sir Testor"
       ```
     * Import from a player-specific handout instead of `DDB Import`:
       ```text
       !ddb-import --char "Sir Testor" --handout "DDB Import - Sir Testor"
       ```
3. **Confirm Overwrite (Re-Imports Only)**
   * If the character has been imported previously, the script whispers an **Existing Import Detected** warning in chat to prevent accidental overwrites.
   * Click the **`Confirm Overwrite Import`** button in the whispered message to complete the update.

---

## Step 4: Post-Import Verification

1. **Check the Whispered Summary**
   * Verify the whispered confirmation card reports expected counts for **Attacks**, **Feats**, **Traits**, **Spells**, and **Items**, along with any preserved `manual_lock` rows.
2. **Spot-Check the Character Sheet**
   * Open the character sheet and verify:
     * **Core & Combat:** Ability scores (including 2024 Background ASIs), Proficiency Bonus, AC, Speed, Initiative, Saving Throws, Skills, and equipped Weapon Mastery attacks (`Cleave`, `Graze`, `Nick`, `Push`, `Sap`, `Slow`, `Topple`, `Vex`).
     * **Features, Feats & Traits:** Species traits, Background feature, Class/Subclass features, and categorized feats (`Origin Feat`, `General Feat`, `Fighting Style`, `Epic Boon`).
     * **Spellcasting:** Spellcasting ability, Save DC, Attack Bonus, spell slots, and prepared spells (if applicable).
     * **Inventory & Overrides:** Carried weight, currency (`CP`–`PP`), and **D&D Beyond Sync Metadata** (`Character ID` and `Last DDB Import Timestamp`).

---

## Preserved Data on Re-Imports

When re-importing an updated JSON over an existing character sheet, the importer **preserves**:
* Current **Hit Points (`hp`)** and **Hit Dice (`hit_dice`)**
* **Character Notes (`character_notes`)**
* Any stat block with its **`OVR` (Override)** toggle enabled (`pb_override`, `ac_override`, `init_override`, `speed_override`, `skills_override`, `spell_dc_override`, `spell_atk_override`)
* Any custom or edited repeating row (Attack, Feat, Trait, Spell, or Inventory item) with its **`LOCK` (`manual_lock`)** checkbox checked