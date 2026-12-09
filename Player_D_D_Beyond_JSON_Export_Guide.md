# How to Export Your D&D Beyond Character JSON for Roll20

Follow these steps to export your D&D 5.5e (2024) character data from D&D Beyond and send it to the GM for import into Roll20.

## 1. Set Your Character to Public on D&D Beyond
1. Open your character sheet on **D&D Beyond**.
2. Click the **gear/settings icon** (or **Character Settings**) next to your character's name.
3. Under **Character Privacy**, select **Public**. *(You can switch it back to Private right after copying your JSON.)*

## 2. Find Your Character ID
1. Look at the URL in your browser's address bar while viewing your character sheet:
   ```text
   https://www.dndbeyond.com/characters/<ID>
   ```
2. Copy the numeric ID at the very end of that URL — that is your `<ID>`.

## 3. Open the Raw Character JSON Page
1. Open a new browser tab and paste the following link, replacing `<ID>` with your character's numeric ID:
   ```text
   https://character-service.dndbeyond.com/character/v5/character/<ID>?includeCustomItems=true
   ```
2. Press **Enter**. You should see a page of raw text starting with:
   ```json
   {"id":...,"success":true,"message":"Character successfully received.",...}
   ```
3. *(Troubleshooting: If you see an error or access-denied message, double-check that your character's privacy is set to **Public** and that there are no extra spaces or brackets around the URL.)*

## 4. Copy and Send the JSON to the GM
1. Click anywhere on the JSON page, select all text (**`Ctrl + A`** on Windows or **`Cmd + A`** on Mac), and copy it (**`Ctrl + C`** on Windows or **`Cmd + C`** on Mac).
2. Paste the copied text into a **`.txt` or `.json` file** (for example, `CharacterName.json` using Notepad or TextEdit) and send that file to the GM via Discord or email — **or** paste it directly into your assigned Roll20 handout if the GM has provided one.
   * **Important:** Do **not** paste the raw JSON directly into a standard Discord chat message, as Discord will truncate long messages and corrupt the data.

## 5. Switch Privacy Back (Optional)
Once you have sent your file to the GM, you can return to **Character Settings** on D&D Beyond and switch **Character Privacy** back to **Private** or **Campaign Only**.