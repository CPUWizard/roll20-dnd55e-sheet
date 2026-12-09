# GM Guide: Setting Up Your Roll20 Game for D&D 5.5e (2024)

Follow these steps to configure your Roll20 campaign with the custom D&D 5.5e character sheet and the D&D Beyond Mod (API) importer script.

> **Prerequisites:** A Roll20 **Pro** subscription is required on the campaign creator's account to install and run Mod (API) Scripts.

---

## Part 1: Install the Custom Character Sheet (`HTML` & `CSS`)

1. **Download or Open the Sheet Files**
   * Obtain the latest `dnd55e_sheet.html` and `dnd55e_sheet.css` files from your repository (`roll20-dnd55e-sheet`).
2. **Open Campaign Settings in Roll20**
   * Go to your campaign's main launch page on Roll20.
   * Click **Settings** in the navigation bar and select **Game Settings**.
3. **Select the Custom Sheet Template**
   * Scroll down to the **Character Sheet Template** section.
   * Open the dropdown menu, scroll to the bottom, and choose **Custom**.
4. **Paste the HTML Layout**
   * Click the **HTML Layout** tab.
   * Select any existing text, delete it, and paste the full contents of `dnd55e_sheet.html`.
5. **Paste the CSS Styling**
   * Click the **CSS Styling** tab.
   * Select any existing text, delete it, and paste the full contents of `dnd55e_sheet.css`.
6. **Verify Sanitization & Optional Tabs**
   * **Legacy Sanitization:** Leave this checkbox **unchecked** so modern CSS variables, grid layouts, and theme toggles render properly.
   * **Translation / `sheet.json`:** Leave the Translation tab empty (do not paste `sheet.json` into Roll20).
7. **Save Your Changes**
   * Scroll to the bottom of the **Game Settings** page and click **Save Changes**.

---

## Part 2: Install the D&D Beyond Mod (API) Importer Script

1. **Open Mod (API) Scripts**
   * From your campaign's launch page, click **Settings** and select **Mod (API) Scripts**.
2. **Create a New Script Tab**
   * Click **New Script**.
   * Set the script **Name** to `ddb_55e_importer.js`.
3. **Paste the Importer Code**
   * Open `ddb_55e_importer.js` (`v1.2.2` or newer) from your repository.
   * Copy the entire file and paste it into the Roll20 script editor window.
4. **Save & Verify the API Sandbox**
   * Click **Save Script** below the editor.
   * Wait a few seconds for the Roll20 API sandbox to restart and check the **API Output Console** at the bottom of the page.
   * Confirm you see the ready message:
     ```text
     "DDB 5.5e Importer v1.2.2 ready."
     ```

---

## Part 3: Create the Default Import Handout & Verify In-Game

1. **Launch Your Campaign**
   * Click **Launch Game** to enter the Roll20 Virtual Tabletop (VTT).
2. **Create the `DDB Import` Handout**
   * Open the **Journal** tab in the right-hand sidebar (`📰`).
   * Click **+ Add** → **Handout**.
   * Name the handout **`DDB Import`** (exact spelling, case-insensitive).
   * Leave **In Player's Journals** blank (GM-only) so players cannot accidentally overwrite one another's JSON payloads, or create individual per-player handouts (e.g., `DDB Import - Sir Testor`).
   * Click **Save Changes**.
3. **Verify the Character Sheet UI**
   * In the **Journal** tab, click **+ Add** → **Character**, name it `Test Character`, and click **Save Changes**.
   * Open the **Character Sheet** tab and verify:
     * The campaign crest and gold serif banner appear at the top.
     * The four navigation tabs (**Core & Combat**, **Features, Feats & Traits**, **Spellcasting**, and **Inventory & Overrides**) switch cleanly.
     * The **Theme** selector toggles between **Dark (Blood Moon)** and **Light (Parchment)** modes.
   * Delete `Test Character` once verified.