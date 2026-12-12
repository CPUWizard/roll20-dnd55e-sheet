/*
  File:          ddb_55e_importer.js
  Version:       v1.3.0
  Created:       2026-12-08
  Last Modified: 2026-12-12
  Description:   Roll20 Pro Mod (API) Sandbox v1.5+ Unified D&D Beyond Character &
                 5.5e Monster JSON Importer for the D&D 5.5e (2024 Rules) Custom
                 Character Sheet (dnd55e_sheet.html).

  COMMANDS:
  - !ddb-import [--char "Character Name"] [--handout "DDB Import"] [--create]
  - !ddb-confirm <token>
  - !monster-import [--char "Monster Name"] [--handout "Monster Import"] [--create] [--no-token]
  - !monster-confirm <token>

  CHANGELOG:
  - v1.3.0 (2026-12-12): Merged 5.5e Monster Importer (v1.1.0) into ddb_55e_importer.js as
    a single unified Roll20 Mod script (!ddb-import + !monster-import); added --create support
    to !ddb-import (auto-creating a Character named from --char or DDB character name when
    missing); added !monster-import / !monster-confirm with automatic selected token setup
    (linked character, nameplate, unlinked Bar 1 HP, linked Bar 2 AC, Dynamic Lighting vision,
    and default token, with --no-token opt-out); bumped VERSION to 1.3.0.
  - v1.2.7 (2026-12-11): Added conditional seeding of sheet roll-state attributes (d20_expr,
    roll_mode_label, exhaustion_penalty, exhaustion_speed_penalty) in buildImportPlan() when
    missing from attrMap, while preserving active Roll Mode and Exhaustion states across
    !ddb-import re-imports; bumped VERSION to 1.2.7.
  - v1.2.6 (2026-12-10): Enforced GM-only authorization (playerIsGM) on both !ddb-import and
    !ddb-confirm handlers; added escapeHtml() sanitization across all dynamic chat whisper
    interpolations; refactored runImport() into a transactional two-phase build-and-validate
    pipeline before clearUnlockedRepeatingRows() mutates the sheet; added raw/URL-decoded JSON
    fast-path in extractJsonFromText(); added ddb_source_id stamping and locked-row
    deduplication (by ddb_source_id and normalized name) across all 5 repeating sections;
    computed passive_perception deterministically from local perception math; verified and
    hardened D&D Beyond v5 Max HP (baseHitPoints + CON*level + m.value/m.fixedValue bonuses
    with class-level scoping and overrideHitPoints) and spell slot capacity/expended mapping.
  - v1.2.5 (2026-12-10): Added automatic extraction of spell damage, healing, temporary HP,
    2024 cantrip character-level scaling, primary spellcasting ability bonuses (usePrimaryStat /
    statId), critical dice, and chat roll damage tokens ({{damage}}, {{damage_type}},
    {{crit_damage}}) from sp.definition.modifiers during !ddb-import.
  - v1.2.3 (2026-12-09): Added class spellRules.levelSpellSlots fallback for standard
    single-class and multiclass spellcasters as well as Warlock Pact Magic progression
    when D&D Beyond's top-level spellSlots or pactMagic tracker reports available: 0,
    while preserving expended (used) slot counts.
  - v1.2.2 (2026-12-09): Removed m.isGranted !== false filter in collectAllModifiers so
    player-chosen 2024 D&D Beyond builder modifiers (Background ASIs, chosen skills, tools,
    languages) are included; added m.fixedValue fallback alongside m.value for bonus and set
    ability score modifiers in computeAbilityScores.
  - v1.2.1 (2026-12-09): Fixed ReferenceError on speed_override (defined isOverrideActive
    helper), added allMods armor-class and armored-armor-class (e.g. Defense Fighting Style)
    bonuses to AC calculation, and divided item weight by definition.bundleSize so bundled
    ammunition (e.g. 20 Bolts = 1.5 lb) calculates accurate carried weight.
  - v1.1.0 (2026-12-08): Updated base_speed alongside speed during import (respecting
    speed_override !== '1' and 2024 exhaustion -5 ft/level math), initialized show_desc: '0'
    on imported repeating_traits, repeating_feats, and repeating_spells rows, and bumped
    version metadata to 1.1.0.
  - v1.0.0 (2026-12-08): Initial production release. Added !ddb-import (--char, --handout),
    Roll20 rich-text HTML stripping from Handout gmnotes/notes, D&D Beyond JSON validation
    (stats and classes arrays), whispered interactive !ddb-confirm <token> overwrite guard when
    ddb_last_import exists, 2024 Species/Background/Feat/Class/Weapon Mastery/Spell/Inventory/
    Currency mapping, and non-destructive preservation of hp, character_notes, active manual
    overrides, and repeating rows with manual_lock == '1'.
*/

const DDB55eImporter = (() => {
  "use strict";

  const VERSION = "1.3.0";
  const DEFAULT_HANDOUT = "DDB Import";
  const DEFAULT_MONSTER_HANDOUT = "Monster Import";
  const CONFIRM_TTL_MS = 10 * 60 * 1000;

  const REQUIRED_MONSTER_NUMERIC_ATTRS = [
    "ac",
    "hp_max",
    "base_speed",
    "strength",
    "dexterity",
    "constitution",
    "intelligence",
    "wisdom",
    "charisma",
    "strength_mod",
    "dexterity_mod",
    "constitution_mod",
    "intelligence_mod",
    "wisdom_mod",
    "charisma_mod",
    "pb"
  ];

  const STAT_MAP = {
    1: "strength",
    2: "dexterity",
    3: "constitution",
    4: "intelligence",
    5: "wisdom",
    6: "charisma"
  };

  const SKILL_MAP = {
    acrobatics: "dexterity",
    animal_handling: "wisdom",
    arcana: "intelligence",
    athletics: "strength",
    deception: "charisma",
    history: "intelligence",
    insight: "wisdom",
    intimidation: "charisma",
    investigation: "intelligence",
    medicine: "wisdom",
    nature: "intelligence",
    perception: "wisdom",
    performance: "charisma",
    persuasion: "charisma",
    religion: "intelligence",
    sleight_of_hand: "dexterity",
    stealth: "dexterity",
    survival: "wisdom"
  };

  const DDB_SKILL_SUBTYPE_TO_ATTR = {
    acrobatics: "acrobatics",
    "animal-handling": "animal_handling",
    arcana: "arcana",
    athletics: "athletics",
    deception: "deception",
    history: "history",
    insight: "insight",
    intimidation: "intimidation",
    investigation: "investigation",
    medicine: "medicine",
    nature: "nature",
    perception: "perception",
    performance: "performance",
    persuasion: "persuasion",
    religion: "religion",
    "sleight-of-hand": "sleight_of_hand",
    stealth: "stealth",
    survival: "survival"
  };

  const WEAPON_MASTERY_TEXT = {
    None: "",
    Cleave:
      "If you hit a creature with a melee attack roll using this weapon, you can make a melee attack roll with the weapon against a second creature within 5 feet of the first that is also within your reach. On a hit, the second creature takes the weapon's damage, but don't add your ability modifier to that damage unless that modifier is negative. You can make this extra attack only once per turn.",
    Graze:
      "If your attack roll with this weapon misses a creature, you can deal damage to that creature equal to the ability modifier you used to make the attack roll. This damage is the same type dealt by the weapon, and the damage can be increased only by increasing the ability modifier.",
    Nick:
      "When you make the extra attack of the Light property, you can make it as part of the Attack action instead of as a Bonus Action. You can make this extra attack only once per turn.",
    Push:
      "If you hit a creature with this weapon, you can push the creature up to 10 feet straight away from yourself if it is Large or smaller.",
    Sap:
      "If you hit a creature with this weapon, that creature has Disadvantage on its next attack roll before the start of your next turn.",
    Slow:
      "If you hit a creature with this weapon and deal damage to it, you can reduce its Speed by 10 feet until the start of your next turn. If the creature is hit more than once by weapons that have this property, the Speed reduction doesn't exceed 10 feet.",
    Topple:
      "If you hit a creature with this weapon, you can force the creature to make a Constitution saving throw (DC 8 + the ability modifier used to make the attack roll + your Proficiency Bonus). On a failed save, the creature has the Prone condition.",
    Vex:
      "If you hit a creature with this weapon and deal damage to it, you have Advantage on your next attack roll against that creature before the end of your next turn."
  };

  // Standard 2024 PHB Weapon Mastery lookup by weapon base name
  const STANDARD_2024_WEAPON_MASTERY = {
    club: "Slow",
    dagger: "Nick",
    greatclub: "Push",
    handaxe: "Vex",
    javelin: "Slow",
    "light hammer": "Nick",
    mace: "Sap",
    quarterstaff: "Topple",
    sickle: "Nick",
    spear: "Sap",
    dart: "Vex",
    "light crossbow": "Slow",
    shortbow: "Vex",
    sling: "Slow",
    battleaxe: "Topple",
    flail: "Sap",
    glaive: "Graze",
    greataxe: "Cleave",
    greatsword: "Graze",
    halberd: "Cleave",
    lance: "Topple",
    longsword: "Sap",
    maul: "Topple",
    morningstar: "Sap",
    pike: "Push",
    rapier: "Vex",
    scimitar: "Nick",
    shortsword: "Vex",
    trident: "Topple",
    "war pick": "Sap",
    warhammer: "Push",
    whip: "Slow",
    blowgun: "Vex",
    "hand crossbow": "Vex",
    "heavy crossbow": "Push",
    longbow: "Slow",
    musket: "Slow",
    pistol: "Vex"
  };

  const MANAGED_REPEATING_SECTIONS = [
    "repeating_attacks",
    "repeating_feats",
    "repeating_traits",
    "repeating_spells",
    "repeating_inventory"
  ];

  const NAME_FIELD_BY_SECTION = {
    repeating_attacks: "atk_name",
    repeating_feats: "feat_name",
    repeating_traits: "trait_name",
    repeating_spells: "spell_name",
    repeating_inventory: "item_name"
  };

  // ==================== UTILITIES ====================

  const escapeHtml = (val) =>
    String(val === undefined || val === null ? "" : val)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const normalizeIdentityText = (val) =>
    String(val === undefined || val === null ? "" : val)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();

  const ensureState = () => {
    if (!state.DDB55eImporter) {
      state.DDB55eImporter = { pending: {} };
    }
    if (!state.DDB55eImporter.pending) {
      state.DDB55eImporter.pending = {};
    }
    const now = Date.now();
    Object.keys(state.DDB55eImporter.pending).forEach((tok) => {
      if (now - state.DDB55eImporter.pending[tok].createdAt > CONFIRM_TTL_MS) {
        delete state.DDB55eImporter.pending[tok];
      }
    });
  };

  const whisper = (who, htmlMsg) => {
    const target = (who || "gm").replace(/\s*\(GM\)\s*$/i, "").trim() || "gm";
    sendChat("DDB 5.5e Importer", `/w "${target}" ${htmlMsg}`);
  };

  const generateRowID = () => {
    const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
    let id = "-";
    for (let i = 0; i < 19; i++) {
      id += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return id;
  };

  const stripHtml = (raw) => {
    if (!raw || typeof raw !== "string") return "";
    let text = raw;
    if (/%[0-9A-Fa-f]{2}/.test(text)) {
      try {
        text = decodeURIComponent(text);
      } catch (e) {
        // Keep original text if partial/invalid percent encoding
      }
    }
    text = text
      .replace(/<\s*br\s*\/?>/gi, "\n")
      .replace(/<\/\s*(p|div|li|tr|h[1-6])\s*>/gi, "\n")
      .replace(/<[^>]+>/g, "");

    const entityMap = {
      "&quot;": '"',
      "&apos;": "'",
      "&#39;": "'",
      "&amp;": "&",
      "&lt;": "<",
      "&gt;": ">",
      "&nbsp;": " ",
      "&ndash;": "-",
      "&mdash;": "--",
      "&rsquo;": "'",
      "&lsquo;": "'",
      "&rdquo;": '"',
      "&ldquo;": '"'
    };
    text = text.replace(/&[a-zA-Z0-9#]+;/g, (ent) => {
      if (entityMap[ent]) return entityMap[ent];
      const decMatch = ent.match(/^&#(\d+);$/);
      if (decMatch) return String.fromCharCode(parseInt(decMatch[1], 10));
      const hexMatch = ent.match(/^&#x([0-9a-fA-F]+);$/);
      if (hexMatch) return String.fromCharCode(parseInt(hexMatch[1], 16));
      return ent;
    });

    return text.replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  };

  const unwrapParsedDdb = (parsed) =>
    parsed && parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;

  const sliceOuterJsonObject = (str) => {
    const firstBrace = str.indexOf("{");
    const lastBrace = str.lastIndexOf("}");
    return firstBrace !== -1 && lastBrace > firstBrace
      ? str.slice(firstBrace, lastBrace + 1)
      : str;
  };

  const extractJsonFromText = (rawText) => {
    if (!rawText || typeof rawText !== "string") return null;
    const trimmedRaw = rawText.trim();
    if (!trimmedRaw) return null;

    // 1. Try direct raw JSON first (prevents stripHtml from mangling HTML inside JSON string literals)
    try {
      return unwrapParsedDdb(JSON.parse(sliceOuterJsonObject(trimmedRaw)));
    } catch (e) {
      // Continue to URL-decoded / Roll20 HTML-stripped extraction
    }

    // 2. Try percent-decoded JSON (Roll20 sometimes URL-encodes gmnotes)
    if (/%[0-9A-Fa-f]{2}/.test(trimmedRaw)) {
      try {
        const decoded = decodeURIComponent(trimmedRaw);
        return unwrapParsedDdb(JSON.parse(sliceOuterJsonObject(decoded)));
      } catch (e) {
        // Fall through to HTML-stripped extraction
      }
    }

    // 3. Unwrap Roll20 CKEditor/Summernote HTML tags & entities around pasted JSON
    const cleaned = stripHtml(trimmedRaw);
    if (!cleaned) return null;

    const candidate = sliceOuterJsonObject(cleaned);
    const parsed = JSON.parse(candidate);
    return unwrapParsedDdb(parsed);
  };

  const validateDdbJson = (ddb) => {
    if (!ddb || typeof ddb !== "object") {
      return "Parsed JSON is not an object.";
    }
    if (!Array.isArray(ddb.stats) || ddb.stats.length < 6) {
      return "Invalid D&D Beyond JSON: missing or incomplete `stats` array.";
    }
    if (!Array.isArray(ddb.classes) || ddb.classes.length === 0) {
      return "Invalid D&D Beyond JSON: missing or empty `classes` array.";
    }
    return null;
  };

  const validateMonsterJson = (data) => {
    if (!data || typeof data !== "object") {
      return "Parsed JSON is not an object.";
    }
    if (!data.attributes || typeof data.attributes !== "object") {
      return "Invalid Monster JSON: missing `attributes` object.";
    }
    if (!data.attributes.character_name || !String(data.attributes.character_name).trim()) {
      return "Invalid Monster JSON: missing `attributes.character_name`.";
    }
    for (let i = 0; i < REQUIRED_MONSTER_NUMERIC_ATTRS.length; i++) {
      const key = REQUIRED_MONSTER_NUMERIC_ATTRS[i];
      const val = Number(data.attributes[key]);
      if (!Number.isFinite(val)) {
        return `Invalid Monster JSON: \`attributes.${key}\` must be a finite number.`;
      }
    }
    return null;
  };

  const parseCommandArgs = (content, defaultHandout = DEFAULT_HANDOUT) => {
    const normalized = content.replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'");
    const tokens = [];
    const regex = /"([^"]*)"|'([^']*)'|(\S+)/g;
    let match;
    while ((match = regex.exec(normalized)) !== null) {
      tokens.push(match[1] !== undefined ? match[1] : match[2] !== undefined ? match[2] : match[3]);
    }

    const args = {
      command: tokens[0] || "",
      charName: null,
      handoutName: defaultHandout,
      createIfMissing: false,
      skipTokenSetup: false
    };

    for (let i = 1; i < tokens.length; i++) {
      const t = tokens[i];
      if (t === "--char" && i + 1 < tokens.length) {
        args.charName = tokens[++i];
      } else if (t === "--handout" && i + 1 < tokens.length) {
        args.handoutName = tokens[++i];
      } else if (t === "--create") {
        args.createIfMissing = true;
      } else if (t === "--no-token") {
        args.skipTokenSetup = true;
      }
    }
    return args;
  };

  // ==================== ATTRIBUTE HELPERS ====================

  const loadCharacterAttrMap = (charId) => {
    const allAttrs = findObjs({ _type: "attribute", _characterid: charId });
    const byName = {};
    const repeatingRows = {};

    MANAGED_REPEATING_SECTIONS.forEach((sec) => {
      repeatingRows[sec] = {};
    });

    allAttrs.forEach((attr) => {
      const name = attr.get("name");
      byName[name] = attr;
      const repMatch = name.match(/^(repeating_[a-z]+)_(-[A-Za-z0-9_-]{19}|-[^_]+)_(.+)$/);
      if (repMatch) {
        const [, section, rowId, field] = repMatch;
        if (repeatingRows[section]) {
          if (!repeatingRows[section][rowId]) {
            repeatingRows[section][rowId] = { locked: false, attrs: [], fields: {} };
          }
          const curVal = String(attr.get("current") || "");
          repeatingRows[section][rowId].attrs.push(attr);
          repeatingRows[section][rowId].fields[field] = curVal;
          if (field === "manual_lock" && curVal === "1") {
            repeatingRows[section][rowId].locked = true;
          }
        }
      }
    });

    return { byName, repeatingRows };
  };

  const ROLL20_MAX_BOUND_ATTRS = {
    hp_max: "hp",
    hit_dice_max: "hit_dice"
  };

  const setAttr = (charId, attrMap, name, value) => {
    const strVal = value === undefined || value === null ? "" : String(value);
    if (attrMap[name]) {
      attrMap[name].set("current", strVal);
    } else {
      attrMap[name] = createObj("attribute", {
        _characterid: charId,
        name,
        current: strVal
      });
    }

    // Roll20 sheet inputs named attr_<base>_max bind to the base attribute's `.max` property
    const baseName = ROLL20_MAX_BOUND_ATTRS[name];
    if (baseName) {
      if (attrMap[baseName]) {
        attrMap[baseName].set("max", strVal);
      } else {
        attrMap[baseName] = createObj("attribute", {
          _characterid: charId,
          name: baseName,
          current: strVal,
          max: strVal
        });
      }
    }
  };

  const clearUnlockedRepeatingRows = (repeatingRows) => {
    const lockedCounts = {};
    MANAGED_REPEATING_SECTIONS.forEach((sec) => {
      lockedCounts[sec] = 0;
      const rows = repeatingRows[sec] || {};
      Object.keys(rows).forEach((rowId) => {
        if (rows[rowId].locked) {
          lockedCounts[sec] += 1;
        } else {
          rows[rowId].attrs.forEach((attr) => attr.remove());
        }
      });
    });
    return lockedCounts;
  };

  const addRepeatingRow = (charId, attrMap, section, fields) => {
    const rowId = generateRowID();
    Object.keys(fields).forEach((fieldName) => {
      const fullName = `${section}_${rowId}_${fieldName}`;
      setAttr(charId, attrMap, fullName, fields[fieldName]);
    });
    return rowId;
  };

  const collectLockedRowRegistry = (repeatingRows) => {
    const registry = {};
    MANAGED_REPEATING_SECTIONS.forEach((sec) => {
      const nameField = NAME_FIELD_BY_SECTION[sec];
      const entries = [];
      const rows = (repeatingRows && repeatingRows[sec]) || {};
      Object.keys(rows).forEach((rowId) => {
        const row = rows[rowId];
        if (!row || !row.locked) return;
        const fields = row.fields || {};
        const sourceId = String(fields.ddb_source_id || "").trim();
        const rawName = (nameField && fields[nameField]) || "";
        const normName = normalizeIdentityText(rawName);
        const altNormName =
          sec === "repeating_traits" && /^background\s+/i.test(normName)
            ? normName.replace(/^background\s+/i, "").trim()
            : "";
        entries.push({
          rowId,
          sourceId,
          normName,
          altNormName,
          fields,
          matched: false
        });
      });
      registry[sec] = entries;
    });
    return registry;
  };

  const matchesExistingLockedRow = (lockedRegistry, section, incomingSourceId, incomingName) => {
    const entries = (lockedRegistry && lockedRegistry[section]) || [];
    if (entries.length === 0) return false;
    const src = String(incomingSourceId || "").trim();
    const normIncoming = normalizeIdentityText(incomingName);

    if (src) {
      const byId = entries.find((e) => !e.matched && e.sourceId && e.sourceId === src);
      if (byId) {
        byId.matched = true;
        return true;
      }
      if (entries.some((e) => e.sourceId && e.sourceId === src)) {
        return true;
      }
    }

    if (normIncoming) {
      const byName = entries.find(
        (e) =>
          !e.matched &&
          ((e.normName && e.normName === normIncoming) ||
            (e.altNormName && e.altNormName === normIncoming))
      );
      if (byName) {
        byName.matched = true;
        return true;
      }
    }

    return false;
  };

  const buildTraitSourceId = (sourceType, entityId, name) => {
    const normType = normalizeIdentityText(sourceType || "other") || "other";
    const idStr = entityId !== undefined && entityId !== null && String(entityId).trim() !== "" ? String(entityId).trim() : "";
    return idStr
      ? `trait:${normType}:${idStr}`
      : `trait:${normType}:${normalizeIdentityText(name || "trait") || "trait"}`;
  };

  const buildFeatSourceId = (feat, def, category) => {
    const rawId = (def && def.id) || (feat && (feat.id || feat.componentId)) || "";
    const idStr = String(rawId).trim();
    return idStr
      ? `feat:${idStr}`
      : `feat:${normalizeIdentityText(category || "feat") || "feat"}:${normalizeIdentityText((def && def.name) || "feat") || "feat"}`;
  };

  const buildInventorySourceId = (item, def) => {
    if (item && item.id !== undefined && item.id !== null && String(item.id).trim() !== "") {
      return `inv:${String(item.id).trim()}`;
    }
    if (def && def.id !== undefined && def.id !== null && String(def.id).trim() !== "") {
      return `inv:def:${String(def.id).trim()}`;
    }
    const itemType = normalizeIdentityText((def && (def.filterType || def.type)) || "gear") || "gear";
    const itemName = normalizeIdentityText((def && def.name) || "item") || "item";
    return `inv:${itemType}:${itemName}`;
  };

  const buildAttackSourceId = (item, def) => {
    if (item && item.id !== undefined && item.id !== null && String(item.id).trim() !== "") {
      return `atk:${String(item.id).trim()}`;
    }
    if (def && def.id !== undefined && def.id !== null && String(def.id).trim() !== "") {
      return `atk:def:${String(def.id).trim()}`;
    }
    return `atk:weapon:${normalizeIdentityText((def && def.name) || "weapon") || "weapon"}`;
  };

  const buildSpellSourceId = (sp, def) => {
    const rawId = (def && def.id) || (sp && sp.id) || "";
    const idStr = String(rawId).trim();
    if (idStr) {
      return `spell:${idStr}`;
    }
    const lvl = Number((def && def.level) || 0);
    return `spell:${lvl}:${normalizeIdentityText((def && def.name) || "spell") || "spell"}`;
  };

  // ==================== D&D BEYOND DATA EXTRACTORS ====================

  const collectAllModifiers = (ddb) => {
    const mods = [];
    const buckets = ddb.modifiers && typeof ddb.modifiers === "object" ? ddb.modifiers : {};
    Object.keys(buckets).forEach((bucket) => {
      if (Array.isArray(buckets[bucket])) {
        buckets[bucket].forEach((m) => {
          if (m) {
            mods.push(m);
          }
        });
      }
    });
    return mods;
  };

  const computeAbilityScores = (ddb, allMods) => {
    const scores = {};
    const mods = {};

    Object.keys(STAT_MAP).forEach((idStr) => {
      const id = parseInt(idStr, 10);
      const abName = STAT_MAP[id];
      const baseObj = ddb.stats.find((s) => s.id === id) || {};
      const bonusObj = Array.isArray(ddb.bonusStats) ? ddb.bonusStats.find((s) => s.id === id) : null;
      const overrideObj = Array.isArray(ddb.overrideStats)
        ? ddb.overrideStats.find((s) => s.id === id)
        : null;

      let total = Number(baseObj.value || 10) + Number((bonusObj && bonusObj.value) || 0);

      allMods.forEach((m) => {
        if (m.type === "bonus" && m.subType === `${abName}-score`) {
          const bonusVal = typeof m.value === "number" ? m.value : (typeof m.fixedValue === "number" ? m.fixedValue : null);
          if (bonusVal !== null) {
            total += bonusVal;
          }
        }
      });

      allMods.forEach((m) => {
        if (m.type === "set" && m.subType === `${abName}-score`) {
          const setVal = typeof m.value === "number" ? m.value : (typeof m.fixedValue === "number" ? m.fixedValue : null);
          if (setVal !== null) {
            total = Math.max(total, setVal);
          }
        }
      });

      if (overrideObj && overrideObj.value !== null && overrideObj.value !== undefined) {
        total = Number(overrideObj.value);
      }

      scores[abName] = total;
      mods[abName] = Math.floor((total - 10) / 2);
    });

    return { scores, mods };
  };

  const detectWeaponMasteriesFromCharacter = (ddb, allMods) => {
    const knownMasteries = new Set();
    const masteryWeapons = {};

    allMods.forEach((m) => {
      const sub = String(m.subType || "").toLowerCase();
      const friendly = String(m.friendlySubtypeName || "").toLowerCase();
      if (sub.includes("weapon-mastery") || friendly.includes("weapon mastery")) {
        Object.keys(WEAPON_MASTERY_TEXT).forEach((key) => {
          if (key !== "None" && (sub.includes(key.toLowerCase()) || friendly.includes(key.toLowerCase()))) {
            knownMasteries.add(key);
          }
        });
      }
    });

    // Scan DDB choices/options for 2024 Weapon Mastery selections (e.g., "Longsword (Sap)")
    const choiceBuckets = []
      .concat(Array.isArray(ddb.choices && ddb.choices.class) ? ddb.choices.class : [])
      .concat(Array.isArray(ddb.choices && ddb.choices.feat) ? ddb.choices.feat : [])
      .concat(Array.isArray(ddb.options && ddb.options.class) ? ddb.options.class : [])
      .concat(Array.isArray(ddb.options && ddb.options.feat) ? ddb.options.feat : []);

    choiceBuckets.forEach((ch) => {
      const label = String(
        (ch && (ch.label || (ch.definition && ch.definition.name))) || ""
      ).toLowerCase();
      Object.keys(WEAPON_MASTERY_TEXT).forEach((mKey) => {
        if (mKey !== "None" && label.includes(mKey.toLowerCase())) {
          Object.keys(STANDARD_2024_WEAPON_MASTERY).forEach((wName) => {
            if (label.includes(wName)) {
              masteryWeapons[wName] = mKey;
            }
          });
        }
      });
    });

    const hasWeaponMasteryFeature = ddb.classes.some((cls) =>
      Array.isArray(cls.classFeatures) &&
      cls.classFeatures.some((cf) =>
        String((cf.definition && cf.definition.name) || "")
          .toLowerCase()
          .includes("weapon mastery")
      )
    );

    return { hasWeaponMasteryFeature, masteryWeapons, knownMasteries };
  };

  const detectItemMastery = (itemDef, masteryContext) => {
    const props = Array.isArray(itemDef.properties) ? itemDef.properties : [];
    for (let i = 0; i < props.length; i++) {
      const propName = String(props[i].name || "");
      const propNotes = String(props[i].notes || "");
      for (const mKey of Object.keys(WEAPON_MASTERY_TEXT)) {
        if (mKey !== "None" && (propName.toLowerCase().includes(mKey.toLowerCase()) || propNotes.toLowerCase().includes(mKey.toLowerCase()))) {
          return mKey;
        }
      }
    }

    const baseType = String(itemDef.baseItemName || itemDef.type || itemDef.name || "").toLowerCase();
    for (const [wName, mKey] of Object.entries(masteryContext.masteryWeapons)) {
      if (baseType.includes(wName)) return mKey;
    }

    if (masteryContext.hasWeaponMasteryFeature) {
      for (const [wName, mKey] of Object.entries(STANDARD_2024_WEAPON_MASTERY)) {
        if (baseType === wName || baseType.includes(wName)) {
          return mKey;
        }
      }
    }

    return "None";
  };

  const classifyFeatCategory = (feat) => {
    const def = (feat && feat.definition) || {};
    const cats = Array.isArray(def.categories) ? def.categories.map((c) => String(c.tagName || c.name || "").toLowerCase()) : [];
    const prereq = String(def.prerequisite || "").toLowerCase();
    const name = String(def.name || "").toLowerCase();

    if (cats.some((c) => c.includes("origin")) || name.includes("origin")) return "Origin Feat";
    if (cats.some((c) => c.includes("fighting style")) || name.includes("fighting style")) return "Fighting Style";
    if (cats.some((c) => c.includes("epic boon")) || name.includes("boon of")) return "Epic Boon";
    if (cats.some((c) => c.includes("general")) || prereq.includes("level 4")) return "General Feat";
    return "General Feat";
  };

  const extractDiceOnly = (expr) => {
    if (!expr) return "";
    const matches = String(expr).match(/\d*d\d+/gi);
    return matches && matches.length > 0 ? matches.join(" + ") : "";
  };

  const FULL_CASTER_SPELL_SLOTS = [
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [2, 0, 0, 0, 0, 0, 0, 0, 0],
    [3, 0, 0, 0, 0, 0, 0, 0, 0],
    [4, 2, 0, 0, 0, 0, 0, 0, 0],
    [4, 3, 0, 0, 0, 0, 0, 0, 0],
    [4, 3, 2, 0, 0, 0, 0, 0, 0],
    [4, 3, 3, 0, 0, 0, 0, 0, 0],
    [4, 3, 3, 1, 0, 0, 0, 0, 0],
    [4, 3, 3, 2, 0, 0, 0, 0, 0],
    [4, 3, 3, 3, 1, 0, 0, 0, 0],
    [4, 3, 3, 3, 2, 0, 0, 0, 0],
    [4, 3, 3, 3, 2, 1, 0, 0, 0],
    [4, 3, 3, 3, 2, 1, 0, 0, 0],
    [4, 3, 3, 3, 2, 1, 1, 0, 0],
    [4, 3, 3, 3, 2, 1, 1, 0, 0],
    [4, 3, 3, 3, 2, 1, 1, 1, 0],
    [4, 3, 3, 3, 2, 1, 1, 1, 0],
    [4, 3, 3, 3, 2, 1, 1, 1, 1],
    [4, 3, 3, 3, 3, 1, 1, 1, 1],
    [4, 3, 3, 3, 3, 2, 1, 1, 1],
    [4, 3, 3, 3, 3, 2, 2, 1, 1]
  ];

  const isWarlockClass = (cls) => {
    const def = cls && cls.definition;
    if (!def) return false;
    const rules = def.spellRules;
    return def.name === "Warlock" || (def.canCastSpells === true && Boolean(rules) && rules.multiClassSpellSlotDivisor === 0);
  };

  const computeStandardSpellSlots = (classes) => {
    const empty = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    if (!Array.isArray(classes)) return empty;

    const standardCasters = classes.filter((cls) => {
      const def = cls && cls.definition;
      if (!def || !def.canCastSpells || !def.spellRules || !Array.isArray(def.spellRules.levelSpellSlots)) {
        return false;
      }
      return !isWarlockClass(cls);
    });

    if (standardCasters.length === 0) return empty;

    if (standardCasters.length === 1) {
      const cls = standardCasters[0];
      const clsLvl = Math.min(20, Math.max(1, Number(cls.level || 1)));
      const row = cls.definition.spellRules.levelSpellSlots[clsLvl];
      return Array.isArray(row) ? row : empty;
    }

    let effectiveLevel = 0;
    standardCasters.forEach((cls) => {
      const clsLvl = Math.min(20, Math.max(1, Number(cls.level || 1)));
      const rules = cls.definition.spellRules;
      const divisor = Number(rules.multiClassSpellSlotDivisor || 1);
      if (divisor <= 0) return;
      const raw = clsLvl / divisor;
      effectiveLevel += Number(rules.multiClassSpellSlotRounding) === 2 ? Math.ceil(raw) : Math.floor(raw);
    });

    const clampedLevel = Math.min(20, Math.max(0, effectiveLevel));
    const fullCaster = standardCasters.find(
      (cls) => Number(cls.definition.spellRules.multiClassSpellSlotDivisor) === 1
    );
    const table = fullCaster ? fullCaster.definition.spellRules.levelSpellSlots : FULL_CASTER_SPELL_SLOTS;
    const row = table && table[clampedLevel];
    return Array.isArray(row) ? row : empty;
  };

  const computePactMagicSlots = (ddb) => {
    const pactEntries = Array.isArray(ddb.pactMagic) ? ddb.pactMagic : [];
    const activePact = pactEntries.find((p) => p && Number(p.available || 0) > 0);
    if (activePact) {
      return {
        level: Number(activePact.level || 1),
        total: Number(activePact.available || 0),
        expended: Math.max(0, Number(activePact.used || 0))
      };
    }

    const warlockCls = Array.isArray(ddb.classes) ? ddb.classes.find(isWarlockClass) : null;
    if (!warlockCls) return null;

    const warlockLevel = Math.min(20, Math.max(1, Number(warlockCls.level || 1)));
    const rules = warlockCls.definition && warlockCls.definition.spellRules;
    const slotRow =
      rules && Array.isArray(rules.levelSpellSlots) ? rules.levelSpellSlots[warlockLevel] : null;

    let pactLevel = 0;
    let pactTotal = 0;
    if (Array.isArray(slotRow)) {
      for (let i = 0; i < slotRow.length; i++) {
        if (Number(slotRow[i] || 0) > 0) {
          pactLevel = i + 1;
          pactTotal = Number(slotRow[i]);
          break;
        }
      }
    }

    if (pactTotal <= 0) {
      pactTotal = warlockLevel >= 17 ? 4 : warlockLevel >= 11 ? 3 : warlockLevel >= 2 ? 2 : 1;
      pactLevel = Math.min(5, Math.ceil(warlockLevel / 2));
    }

    const matchedPact =
      pactEntries.find((p) => p && Number(p.level) === pactLevel) ||
      pactEntries.find((p) => p && Number(p.used || 0) > 0);

    return {
      level: pactLevel,
      total: pactTotal,
      expended: Math.max(0, Number((matchedPact && matchedPact.used) || 0))
    };
  };

  // ==================== TRANSACTIONAL PLAN BUILDER & VALIDATION ====================

  const isOverrideActive = (attrMap, name) =>
    Boolean(attrMap[name] && String(attrMap[name].get("current")) === "1");

  const DICE_OR_MATH_EXPR_RE = /^\d*(?:d\d+)?(?:\s*[+-]\s*\d*(?:d\d+)?)*$/i;
  const CRIT_DICE_EXPR_RE = /^(?:0|\d*d\d+(?:\s*\+\s*\d*d\d+)*)$/i;

  const isValidDiceOrMathExpr = (expr) => {
    const trimmed = String(expr || "").trim();
    if (!trimmed) return false;
    if (!/\d/.test(trimmed)) return false;
    return DICE_OR_MATH_EXPR_RE.test(trimmed);
  };

  const hasBalancedRollSyntax = (rollStr) => {
    const text = String(rollStr || "");
    if (/\b(?:NaN|undefined)\b/.test(text)) return false;
    if (text.includes("[[]]")) return false;
    const openInline = (text.match(/\[\[/g) || []).length;
    const closeInline = (text.match(/\]\]/g) || []).length;
    if (openInline !== closeInline) return false;
    const openTpl = (text.match(/\{\{/g) || []).length;
    const closeTpl = (text.match(/\}\}/g) || []).length;
    if (openTpl !== closeTpl) return false;
    return true;
  };

  const validateImportPlan = (plan) => {
    if (!plan || typeof plan !== "object") {
      return "Internal error: empty import plan.";
    }

    const requiredNumericAttrs = [
      "level",
      "hp_max",
      "base_speed",
      "total_weight",
      "strength",
      "dexterity",
      "constitution",
      "intelligence",
      "wisdom",
      "charisma",
      "strength_mod",
      "dexterity_mod",
      "constitution_mod",
      "intelligence_mod",
      "wisdom_mod",
      "charisma_mod"
    ];

    for (let i = 0; i < requiredNumericAttrs.length; i++) {
      const key = requiredNumericAttrs[i];
      const val = Number(plan.proposedAttrs[key]);
      if (!Number.isFinite(val)) {
        return `Validation failed: computed attribute "${key}" is not a finite number.`;
      }
    }

    const attrKeys = Object.keys(plan.proposedAttrs);
    for (let i = 0; i < attrKeys.length; i++) {
      const k = attrKeys[i];
      const v = plan.proposedAttrs[k];
      if (typeof v === "number" && !Number.isFinite(v)) {
        return `Validation failed: computed attribute "${k}" evaluated to NaN/Infinity.`;
      }
    }

    const attacks = plan.proposedRepeating.repeating_attacks || [];
    for (let i = 0; i < attacks.length; i++) {
      const row = attacks[i];
      const label = row.atk_name || `Attack #${i + 1}`;
      if (!Number.isFinite(Number(row.atk_tohit))) {
        return `Validation failed on attack "${label}": invalid to-hit bonus.`;
      }
      if (!isValidDiceOrMathExpr(row.atk_dmg_formula)) {
        return `Validation failed on attack "${label}": invalid damage formula "${row.atk_dmg_formula}".`;
      }
      if (!CRIT_DICE_EXPR_RE.test(String(row.atk_crit_dmg || "").trim())) {
        return `Validation failed on attack "${label}": invalid critical damage dice "${row.atk_crit_dmg}".`;
      }
      if (!hasBalancedRollSyntax(row.atk_roll_output)) {
        return `Validation failed on attack "${label}": malformed roll template output.`;
      }
    }

    const spells = plan.proposedRepeating.repeating_spells || [];
    for (let i = 0; i < spells.length; i++) {
      const row = spells[i];
      const label = row.spell_name || `Spell #${i + 1}`;
      if (row.spell_damage && !isValidDiceOrMathExpr(row.spell_damage)) {
        return `Validation failed on spell "${label}": invalid spell damage/healing formula "${row.spell_damage}".`;
      }
      if (row.spell_crit_damage && !CRIT_DICE_EXPR_RE.test(String(row.spell_crit_damage).trim())) {
        return `Validation failed on spell "${label}": invalid critical damage dice "${row.spell_crit_damage}".`;
      }
      if (!hasBalancedRollSyntax(row.spell_roll_output)) {
        return `Validation failed on spell "${label}": malformed roll template output.`;
      }
    }

    return null;
  };

  const buildImportPlan = (handoutObj, ddb, attrMap, repeatingRows) => {
    const proposedAttrs = {};
    const proposedRepeating = {
      repeating_attacks: [],
      repeating_feats: [],
      repeating_traits: [],
      repeating_spells: [],
      repeating_inventory: []
    };

    const lockedRegistry = collectLockedRowRegistry(repeatingRows);
    let skippedLockedDuplicates = 0;

    const allMods = collectAllModifiers(ddb);
    const { scores, mods } = computeAbilityScores(ddb, allMods);

    // Flags / Overrides
    const pbOverride = isOverrideActive(attrMap, "pb_override");
    const acOverride = isOverrideActive(attrMap, "ac_override");
    const initOverride = isOverrideActive(attrMap, "init_override");
    const speedOverride = isOverrideActive(attrMap, "speed_override");
    const skillsOverride = isOverrideActive(attrMap, "skills_override");
    const spellDcOverride = isOverrideActive(attrMap, "spell_dc_override");
    const spellAtkOverride = isOverrideActive(attrMap, "spell_atk_override");

    // Level, Classes, Hit Dice & Class Feature Level Map
    let totalLevel = 0;
    const classLabels = [];
    const subclasses = [];
    const hitDiceParts = [];
    let primarySpellAbilityId = null;
    const classSpellAbilityById = {};
    const classLevelByFeatureId = {};

    ddb.classes.forEach((cls) => {
      const lvl = Number(cls.level || 1);
      totalLevel += lvl;
      const clsName = (cls.definition && cls.definition.name) || "Class";
      classLabels.push(`${clsName} ${lvl}`);
      if (cls.subclassDefinition && cls.subclassDefinition.name) {
        subclasses.push(cls.subclassDefinition.name);
      }
      if (cls.definition && cls.definition.hitDice) {
        hitDiceParts.push(`${lvl}d${cls.definition.hitDice}`);
      }
      if (cls.definition && cls.definition.id) {
        classLevelByFeatureId[cls.definition.id] = lvl;
      }
      if (cls.subclassDefinition && cls.subclassDefinition.id) {
        classLevelByFeatureId[cls.subclassDefinition.id] = lvl;
      }
      if (Array.isArray(cls.classFeatures)) {
        cls.classFeatures.forEach((cf) => {
          if (cf && cf.definition && cf.definition.id) {
            classLevelByFeatureId[cf.definition.id] = lvl;
          }
        });
      }
      const clsSpellAbId =
        (cls.definition && cls.definition.spellCastingAbilityId) ||
        (cls.subclassDefinition && cls.subclassDefinition.spellCastingAbilityId) ||
        null;
      if (cls.id && clsSpellAbId) {
        classSpellAbilityById[cls.id] = clsSpellAbId;
      }
      if (!primarySpellAbilityId && clsSpellAbId) {
        primarySpellAbilityId = clsSpellAbId;
      }
    });

    totalLevel = Math.max(1, Math.min(20, totalLevel));
    const computedPb = Math.ceil(totalLevel / 4) + 1;
    const pb = pbOverride && attrMap.pb ? parseInt(attrMap.pb.get("current"), 10) || computedPb : computedPb;

    // Basic Identity
    const characterName = ddb.name ? String(ddb.name) : null;
    if (characterName) {
      proposedAttrs.character_name = characterName;
    }
    proposedAttrs.level = totalLevel;
    proposedAttrs.xp = Number(ddb.currentXp || 0);
    proposedAttrs.class_display = classLabels.join(" / ");
    proposedAttrs.subclass = subclasses.join(" / ");
    if (!pbOverride) proposedAttrs.pb = pb;

    const speciesName =
      (ddb.race && (ddb.race.fullName || ddb.race.baseName || ddb.race.baseRaceName)) || "";
    proposedAttrs.species = speciesName;

    const bgDef = ddb.background && (ddb.background.definition || ddb.background.customBackground);
    const bgName = (bgDef && bgDef.name) || "";
    proposedAttrs.background = bgName;

    // Abilities
    Object.keys(scores).forEach((ab) => {
      proposedAttrs[ab] = scores[ab];
      proposedAttrs[`${ab}_mod`] = mods[ab];
    });

    // Saving Throws
    Object.keys(scores).forEach((ab) => {
      const isProf = allMods.some(
        (m) => m.type === "proficiency" && m.subType === `${ab}-saving-throws`
      );
      proposedAttrs[`${ab}_save_prof`] = isProf ? "1" : "0";
      const misc = attrMap[`${ab}_save_misc`] ? parseInt(attrMap[`${ab}_save_misc`].get("current"), 10) || 0 : 0;
      proposedAttrs[`${ab}_save`] = mods[ab] + (isProf ? pb : 0) + misc;
    });

    // Skills & Deterministic Passive Perception
    const skillProfs = {};
    Object.keys(SKILL_MAP).forEach((s) => (skillProfs[s] = 0));

    allMods.forEach((m) => {
      const attrSkill = DDB_SKILL_SUBTYPE_TO_ATTR[m.subType];
      if (!attrSkill) return;
      if (m.type === "expertise") {
        skillProfs[attrSkill] = 2;
      } else if (m.type === "proficiency" && skillProfs[attrSkill] < 1) {
        skillProfs[attrSkill] = 1;
      }
    });

    let perceptionValue = attrMap.perception ? parseInt(attrMap.perception.get("current"), 10) || 0 : mods.wisdom;
    Object.keys(SKILL_MAP).forEach((skill) => {
      proposedAttrs[`${skill}_prof`] = String(skillProfs[skill]);
      if (!skillsOverride) {
        const ab = SKILL_MAP[skill];
        const misc = attrMap[`${skill}_misc`] ? parseInt(attrMap[`${skill}_misc`].get("current"), 10) || 0 : 0;
        const computedSkill = mods[ab] + skillProfs[skill] * pb + misc;
        proposedAttrs[skill] = computedSkill;
        if (skill === "perception") {
          perceptionValue = computedSkill;
        }
      }
    });

    if (!skillsOverride) {
      const ppMisc = attrMap.passive_perception_misc ? parseInt(attrMap.passive_perception_misc.get("current"), 10) || 0 : 0;
      proposedAttrs.passive_perception = 10 + perceptionValue + ppMisc;
    }

    // Hit Points (verified: ddb.baseHitPoints excludes CON*level; ALWAYS preserve existing `hp`)
    let hpMax = Number(ddb.baseHitPoints || 0) + Number(ddb.bonusHitPoints || 0) + mods.constitution * totalLevel;
    const classModSet = new Set(
      ddb.modifiers && Array.isArray(ddb.modifiers.class) ? ddb.modifiers.class : []
    );
    allMods.forEach((m) => {
      if (m.type !== "bonus") return;
      const modVal =
        typeof m.value === "number" ? m.value : (typeof m.fixedValue === "number" ? m.fixedValue : null);
      if (modVal === null) return;

      if (m.subType === "hit-points-per-level") {
        const scopedLevel =
          classModSet.has(m) && m.componentId && classLevelByFeatureId[m.componentId]
            ? classLevelByFeatureId[m.componentId]
            : totalLevel;
        hpMax += modVal * scopedLevel;
      } else if (m.subType === "hit-points") {
        hpMax += modVal;
      }
    });
    if (ddb.overrideHitPoints !== null && ddb.overrideHitPoints !== undefined && Number(ddb.overrideHitPoints) > 0) {
      hpMax = Number(ddb.overrideHitPoints);
    }
    hpMax = Math.max(1, hpMax);
    proposedAttrs.hp_max = hpMax;

    if (!attrMap.hp) {
      proposedAttrs.hp = hpMax;
    }
    proposedAttrs.hp_temp = Number(ddb.temporaryHitPoints || 0);
    const hdStr = hitDiceParts.join(" + ");
    proposedAttrs.hit_dice_max = hdStr;
    if (!attrMap.hit_dice || !attrMap.hit_dice.get("current")) {
      proposedAttrs.hit_dice = hdStr;
    }

    // Speed & Senses
    let walkSpeed =
      (ddb.race && ddb.race.weightSpeeds && ddb.race.weightSpeeds.normal && ddb.race.weightSpeeds.normal.walk) || 30;
    allMods.forEach((m) => {
      if (m.type === "bonus" && m.subType === "speed") {
        const spdBonus =
          typeof m.value === "number" ? m.value : (typeof m.fixedValue === "number" ? m.fixedValue : null);
        if (spdBonus !== null) walkSpeed += spdBonus;
      }
    });
    proposedAttrs.base_speed = walkSpeed;
    const exLevel = attrMap.exhaustion ? parseInt(attrMap.exhaustion.get("current"), 10) || 0 : 0;
    if (!speedOverride) {
      proposedAttrs.speed = Math.max(0, walkSpeed - 5 * exLevel);
    }

    const sensesList = [];
    allMods.forEach((m) => {
      if (m.type === "sense" && m.friendlySubtypeName) {
        sensesList.push(m.value ? `${m.friendlySubtypeName} ${m.value} ft.` : m.friendlySubtypeName);
      }
    });
    proposedAttrs.senses = sensesList.join(", ");

    // Armor Class (from equipped armor/shield + allMods bonuses, respecting ac_override)
    const inv = Array.isArray(ddb.inventory) ? ddb.inventory : [];
    let armorBase = 10;
    let acDexCap = "full";
    let shieldBonus = 0;
    let acMiscBonus = 0;
    let wearingArmor = false;

    inv.forEach((item) => {
      if (!item || !item.equipped || !item.definition) return;
      const def = item.definition;
      if (def.filterType === "Armor") {
        const armorClass = Number(def.armorClass || 0);
        if (def.armorTypeId === 4) {
          shieldBonus += armorClass;
        } else if (armorClass > 0) {
          wearingArmor = true;
          armorBase = armorClass;
          if (def.armorTypeId === 1) acDexCap = "full";
          else if (def.armorTypeId === 2) acDexCap = "max2";
          else if (def.armorTypeId === 3) acDexCap = "none";
        }
      }
      if (Array.isArray(def.grantedModifiers)) {
        def.grantedModifiers.forEach((gm) => {
          if (gm.type === "bonus" && gm.subType === "armor-class" && typeof gm.value === "number") {
            acMiscBonus += gm.value;
          }
        });
      }
    });

    allMods.forEach((m) => {
      if (m.type === "bonus") {
        const acVal =
          typeof m.value === "number" ? m.value : (typeof m.fixedValue === "number" ? m.fixedValue : null);
        if (acVal !== null) {
          if (m.subType === "armor-class") {
            acMiscBonus += acVal;
          } else if (m.subType === "armored-armor-class" && wearingArmor) {
            acMiscBonus += acVal;
          }
        }
      }
    });

    if (!acOverride) {
      let dexContrib = mods.dexterity;
      if (acDexCap === "max2") dexContrib = Math.min(2, mods.dexterity);
      else if (acDexCap === "none") dexContrib = 0;
      proposedAttrs.ac_base = armorBase;
      proposedAttrs.ac_dex_cap = acDexCap;
      proposedAttrs.ac_shield = shieldBonus;
      proposedAttrs.ac_misc = acMiscBonus;
      proposedAttrs.ac = armorBase + dexContrib + shieldBonus + acMiscBonus;
    }

    // Initiative (detect 2024 Alert feat adding PB, respecting init_override)
    const hasAlert =
      Array.isArray(ddb.feats) &&
      ddb.feats.some((f) => String((f.definition && f.definition.name) || "").toLowerCase() === "alert");
    if (!initOverride) {
      const initMisc = attrMap.initiative_misc ? parseInt(attrMap.initiative_misc.get("current"), 10) || 0 : 0;
      proposedAttrs.initiative_pb_prof = hasAlert ? "1" : "0";
      proposedAttrs.initiative = mods.dexterity + (hasAlert ? pb : 0) + initMisc;
    }

    // Proficiencies & Languages summary
    const profTextParts = [];
    const armorProfs = [];
    const weaponProfs = [];
    const toolProfs = [];
    const languages = [];
    allMods.forEach((m) => {
      if (m.type === "language" && m.friendlySubtypeName) languages.push(m.friendlySubtypeName);
      else if (m.type === "proficiency" && m.friendlySubtypeName) {
        const sub = String(m.subType || "");
        if (sub.includes("armor") || sub === "shields") armorProfs.push(m.friendlySubtypeName);
        else if (sub.includes("weapon")) weaponProfs.push(m.friendlySubtypeName);
        else if (!DDB_SKILL_SUBTYPE_TO_ATTR[sub] && !sub.includes("saving-throws")) {
          toolProfs.push(m.friendlySubtypeName);
        }
      }
    });
    if (armorProfs.length) profTextParts.push(`Armor: ${[...new Set(armorProfs)].join(", ")}`);
    if (weaponProfs.length) profTextParts.push(`Weapons: ${[...new Set(weaponProfs)].join(", ")}`);
    if (toolProfs.length) profTextParts.push(`Tools: ${[...new Set(toolProfs)].join(", ")}`);
    if (languages.length) profTextParts.push(`Languages: ${[...new Set(languages)].join(", ")}`);
    proposedAttrs.proficiencies_notes = profTextParts.join("\n");

    // ==================== REPEATING TRAITS (SPECIES, BACKGROUND, CLASS) ====================

    // 2024 Species Traits
    const racialTraits = ddb.race && Array.isArray(ddb.race.racialTraits) ? ddb.race.racialTraits : [];
    racialTraits.forEach((rt) => {
      const def = rt && rt.definition;
      if (!def || def.hideInSheet) return;
      const traitName = def.name || "Species Trait";
      const sourceId = buildTraitSourceId("species", def.id || rt.id, traitName);
      if (matchesExistingLockedRow(lockedRegistry, "repeating_traits", sourceId, traitName)) {
        skippedLockedDuplicates++;
        return;
      }
      proposedRepeating.repeating_traits.push({
        ddb_source_id: sourceId,
        trait_name: traitName,
        trait_source: "Species",
        trait_description: stripHtml(def.description || def.snippet || ""),
        show_desc: "0",
        manual_lock: "0"
      });
    });

    // 2024 Background Narrative
    if (bgDef) {
      const bgPieces = [];
      if (bgDef.shortDescription) bgPieces.push(stripHtml(bgDef.shortDescription));
      if (bgDef.featureName) {
        bgPieces.push(`${bgDef.featureName}: ${stripHtml(bgDef.featureDescription || "")}`);
      }
      if (bgPieces.length > 0 || bgName) {
        const bgTraitName = bgName ? `Background: ${bgName}` : "Background Feature";
        const bgSourceId = buildTraitSourceId("background", bgDef.id, bgTraitName);
        if (matchesExistingLockedRow(lockedRegistry, "repeating_traits", bgSourceId, bgTraitName)) {
          skippedLockedDuplicates++;
        } else {
          proposedRepeating.repeating_traits.push({
            ddb_source_id: bgSourceId,
            trait_name: bgTraitName,
            trait_source: "Background",
            trait_description: bgPieces.join("\n\n"),
            show_desc: "0",
            manual_lock: "0"
          });
        }
      }
    }

    // Class & Subclass Features
    ddb.classes.forEach((cls) => {
      const clsLvl = Number(cls.level || 1);
      const classFeatures = Array.isArray(cls.classFeatures) ? cls.classFeatures : [];
      classFeatures.forEach((cf) => {
        const def = cf && cf.definition;
        if (!def || def.hideInSheet || (def.requiredLevel && def.requiredLevel > clsLvl)) return;
        const isSub = Boolean(cls.subclassDefinition && def.classId === cls.subclassDefinition.id);
        const traitSource = isSub ? "Subclass" : "Class";
        const traitName = def.name || "Class Feature";
        const sourceId = buildTraitSourceId(traitSource, def.id || cf.id, traitName);
        if (matchesExistingLockedRow(lockedRegistry, "repeating_traits", sourceId, traitName)) {
          skippedLockedDuplicates++;
          return;
        }
        proposedRepeating.repeating_traits.push({
          ddb_source_id: sourceId,
          trait_name: traitName,
          trait_source: traitSource,
          trait_description: stripHtml(def.description || def.snippet || ""),
          show_desc: "0",
          manual_lock: "0"
        });
      });
    });

    // ==================== REPEATING FEATS (2024 CATEGORIES) ====================
    const featsArr = Array.isArray(ddb.feats) ? ddb.feats : [];
    featsArr.forEach((feat) => {
      const def = feat && feat.definition;
      if (!def) return;
      const featName = def.name || "Feat";
      const featCategory = classifyFeatCategory(feat);
      const sourceId = buildFeatSourceId(feat, def, featCategory);
      if (matchesExistingLockedRow(lockedRegistry, "repeating_feats", sourceId, featName)) {
        skippedLockedDuplicates++;
        return;
      }
      proposedRepeating.repeating_feats.push({
        ddb_source_id: sourceId,
        feat_name: featName,
        feat_category: featCategory,
        feat_source: "D&D Beyond",
        feat_description: stripHtml(def.description || def.snippet || ""),
        show_desc: "0",
        manual_lock: "0"
      });
    });

    // ==================== INVENTORY, CURRENCY & EQUIPPED WEAPONS ====================
    let totalWeight = 0;
    (lockedRegistry.repeating_inventory || []).forEach((lockedInv) => {
      const lQty = Math.max(0, parseFloat(lockedInv.fields.item_qty));
      const lWt = Math.max(0, parseFloat(lockedInv.fields.item_weight));
      totalWeight += (Number.isNaN(lQty) ? 1 : lQty) * (Number.isNaN(lWt) ? 0 : lWt);
    });

    const masteryContext = detectWeaponMasteriesFromCharacter(ddb, allMods);

    inv.forEach((item) => {
      if (!item || !item.definition) return;
      const def = item.definition;
      const itemName = def.name || "Item";
      const qty = Number(item.quantity || 1);
      const bundleSize = Math.max(1, Number(def.bundleSize || 1));
      const wt = Number(def.weight || 0);
      const unitWt = bundleSize > 1 ? Math.round((wt / bundleSize) * 1000) / 1000 : wt;

      const invSourceId = buildInventorySourceId(item, def);
      if (matchesExistingLockedRow(lockedRegistry, "repeating_inventory", invSourceId, itemName)) {
        skippedLockedDuplicates++;
      } else {
        totalWeight += qty * unitWt;
        proposedRepeating.repeating_inventory.push({
          ddb_source_id: invSourceId,
          item_name: itemName,
          item_qty: qty,
          item_weight: unitWt,
          item_equipped: item.equipped ? "1" : "0",
          item_attuned: item.isAttuned ? "1" : "0",
          item_type: def.filterType || def.type || "Gear",
          item_description: stripHtml(def.description || def.snippet || ""),
          manual_lock: "0"
        });
      }

      // Map Equipped Weapons to repeating_attacks with 2024 Weapon Mastery
      if (item.equipped && def.filterType === "Weapon") {
        const atkName = def.name || "Weapon";
        const atkSourceId = buildAttackSourceId(item, def);
        if (matchesExistingLockedRow(lockedRegistry, "repeating_attacks", atkSourceId, atkName)) {
          skippedLockedDuplicates++;
          return;
        }

        const props = Array.isArray(def.properties) ? def.properties.map((p) => p.name) : [];
        const isFinesse = props.some((p) => String(p || "").toLowerCase() === "finesse");
        const isRanged = def.attackType === 2 || props.some((p) => String(p || "").toLowerCase() === "ammunition");

        const atkAbility = isFinesse ? "finesse" : isRanged ? "dexterity" : "strength";
        const abMod =
          atkAbility === "finesse"
            ? Math.max(mods.strength, mods.dexterity)
            : mods[atkAbility];

        let magicBonus = 0;
        if (Array.isArray(def.grantedModifiers)) {
          def.grantedModifiers.forEach((gm) => {
            if (gm.type === "bonus" && gm.subType === "magic" && typeof gm.value === "number") {
              magicBonus += gm.value;
            }
          });
        }

        const toHit = abMod + pb + magicBonus;
        const rawBaseDice = String((def.damage && def.damage.diceString) || "1d6").trim();
        const baseDice = isValidDiceOrMathExpr(rawBaseDice) ? rawBaseDice : "1d6";
        const dmgModTotal = abMod + magicBonus;
        const dmgFormula =
          dmgModTotal > 0
            ? `${baseDice} + ${dmgModTotal}`
            : dmgModTotal < 0
              ? `${baseDice} - ${Math.abs(dmgModTotal)}`
              : baseDice;
        const critDice = extractDiceOnly(baseDice) || "0";
        const rangeStr = def.range
          ? def.longRange && def.longRange !== def.range
            ? `${def.range}/${def.longRange} ft.`
            : `${def.range} ft.`
          : "5 ft.";

        const mastery = detectItemMastery(def, masteryContext);
        const masteryText = WEAPON_MASTERY_TEXT[mastery] || "";

        let rollOutput = "{{roll=[[@{d20_expr} + @{atk_tohit} + @{exhaustion_penalty}]]}}";
        rollOutput += " {{damage=[[@{atk_dmg_formula}]]}} {{crit_damage=[[@{atk_crit_dmg}]]}} {{damage_type=@{atk_dmg_type}}}";
        if (mastery !== "None") {
          rollOutput += " {{mastery=@{atk_mastery}}} {{mastery_desc=@{atk_mastery_text}}}";
        }

        proposedRepeating.repeating_attacks.push({
          ddb_source_id: atkSourceId,
          atk_name: atkName,
          atk_ability: atkAbility,
          atk_proficient: "1",
          atk_bonus: magicBonus,
          atk_tohit: toHit,
          atk_tohit_display: toHit >= 0 ? `+${toHit}` : String(toHit),
          atk_dmg: baseDice,
          atk_dmg_mod: "1",
          atk_dmg_bonus: magicBonus,
          atk_dmg_formula: dmgFormula,
          atk_dmg_display: dmgFormula,
          atk_crit_dmg: critDice,
          atk_dmg_type: def.damageType || "Slashing",
          atk_range: rangeStr,
          atk_mastery: mastery,
          atk_mastery_text: masteryText,
          atk_properties: props.join(", "),
          atk_roll_output: rollOutput,
          manual_lock: "0"
        });
      }
    });

    proposedAttrs.total_weight = Math.round(totalWeight * 100) / 100;

    // Currency
    const currencies = ddb.currencies || {};
    ["cp", "sp", "ep", "gp", "pp"].forEach((coin) => {
      proposedAttrs[coin] = Number(currencies[coin] || 0);
    });

    // ==================== SPELLCASTING & SPELLS ====================
    const spellAbName = primarySpellAbilityId && STAT_MAP[primarySpellAbilityId] ? STAT_MAP[primarySpellAbilityId] : "none";
    proposedAttrs.spellcasting_ability = spellAbName;
    const spellMod = spellAbName !== "none" ? mods[spellAbName] : 0;

    if (!spellDcOverride) {
      const dcMisc = attrMap.spell_dc_misc ? parseInt(attrMap.spell_dc_misc.get("current"), 10) || 0 : 0;
      proposedAttrs.spell_save_dc = 8 + pb + spellMod + dcMisc;
    }
    if (!spellAtkOverride) {
      const atkMisc = attrMap.spell_atk_misc ? parseInt(attrMap.spell_atk_misc.get("current"), 10) || 0 : 0;
      proposedAttrs.spell_attack_bonus = pb + spellMod + atkMisc;
    }

    // Verified DDB v5 spellSlots: slot.available is max capacity override when > 0 (0 = use class progression);
    // slot.used is expended slot count.
    const computedSlots = computeStandardSpellSlots(ddb.classes);
    const spellSlotMap = {};
    if (Array.isArray(ddb.spellSlots)) {
      ddb.spellSlots.forEach((slot) => {
        if (slot && slot.level >= 1 && slot.level <= 9) {
          spellSlotMap[slot.level] = slot;
        }
      });
    }
    for (let lvl = 1; lvl <= 9; lvl++) {
      const slot = spellSlotMap[lvl];
      const explicitMax = Number((slot && slot.available) || 0);
      const totalSlots = explicitMax > 0 ? explicitMax : Number(computedSlots[lvl - 1] || 0);
      const expendedSlots = Math.max(0, Number((slot && slot.used) || 0));
      proposedAttrs[`spell_slots_l${lvl}_total`] = totalSlots;
      proposedAttrs[`spell_slots_l${lvl}_expended`] = expendedSlots;
    }

    const pactSlots = computePactMagicSlots(ddb);
    if (pactSlots) {
      proposedAttrs.pact_slot_level = pactSlots.level;
      proposedAttrs.pact_slots_total = pactSlots.total;
      proposedAttrs.pact_slots_expended = pactSlots.expended;
    }

    const formatModifierDie = (m) => {
      if (!m) return "";
      const die = m.die;
      if (die) {
        if (typeof die.diceString === "string" && die.diceString.trim()) {
          return die.diceString.trim();
        }
        if (die.diceCount && die.diceValue) {
          let expr = `${die.diceCount}d${die.diceValue}`;
          if (typeof die.fixedValue === "number" && die.fixedValue !== 0) {
            expr += die.fixedValue > 0 ? ` + ${die.fixedValue}` : ` - ${Math.abs(die.fixedValue)}`;
          }
          return expr;
        }
        if (typeof die.fixedValue === "number") {
          return String(die.fixedValue);
        }
      }
      if (typeof m.value === "number") return String(m.value);
      if (typeof m.fixedValue === "number") return String(m.fixedValue);
      return "";
    };

    const extractSpellEffect = (def, charLevel, abilityMods, castingAbilityId) => {
      const defMods = Array.isArray(def.modifiers) ? def.modifiers : [];
      const damageMods = defMods.filter((m) => m && m.type === "damage" && formatModifierDie(m));
      const healMods = defMods.filter(
        (m) =>
          m &&
          m.type === "bonus" &&
          (m.subType === "hit-points" || m.subType === "temporary-hit-points") &&
          (formatModifierDie(m) || m.usePrimaryStat || m.statId)
      );

      const primaryMod = damageMods[0] || healMods[0] || null;
      if (!primaryMod) {
        if (typeof def.healing === "string" && isValidDiceOrMathExpr(def.healing.trim())) {
          return { damageFormula: def.healing.trim(), damageType: "Healing" };
        }
        if (Array.isArray(def.healingDice) && def.healingDice.length > 0) {
          const hd = def.healingDice[0];
          const hdStr = typeof hd === "string" ? hd.trim() : (hd && hd.diceString ? String(hd.diceString).trim() : "");
          if (hdStr && isValidDiceOrMathExpr(hdStr)) return { damageFormula: hdStr, damageType: "Healing" };
        }
        if (Array.isArray(def.tempHpDice) && def.tempHpDice.length > 0) {
          const td = def.tempHpDice[0];
          const tdStr = typeof td === "string" ? td.trim() : (td && td.diceString ? String(td.diceString).trim() : "");
          if (tdStr && isValidDiceOrMathExpr(tdStr)) return { damageFormula: tdStr, damageType: "Temp HP" };
        }
        return { damageFormula: "", damageType: "" };
      }

      const baseFormula = formatModifierDie(primaryMod);
      let damageFormula = baseFormula;

      // Apply character-level cantrip scaling (e.g. Level 5 / 11 / 17)
      if (Number(def.level || 0) === 0 || def.scaleType === "characterlevel") {
        const higherDefs =
          primaryMod.atHigherLevels && Array.isArray(primaryMod.atHigherLevels.higherLevelDefinitions)
            ? primaryMod.atHigherLevels.higherLevelDefinitions
            : [];
        let bestTierLevel = -1;
        higherDefs.forEach((h) => {
          if (!h) return;
          const reqLvl = Number(h.level || 0);
          const hDice = h.dice;
          const scaledExpr =
            (hDice && typeof hDice.diceString === "string" && hDice.diceString.trim()) ||
            (hDice && hDice.diceCount && hDice.diceValue ? `${hDice.diceCount}d${hDice.diceValue}` : "") ||
            (typeof h.value === "number" ? String(h.value) : "");
          if (scaledExpr && reqLvl <= charLevel && reqLvl > bestTierLevel) {
            bestTierLevel = reqLvl;
            damageFormula = scaledExpr;
          }
        });
      }

      // Append primary spellcasting stat or explicit statId modifier when flagged
      let bonusStatId = null;
      if (primaryMod.statId && STAT_MAP[primaryMod.statId]) {
        bonusStatId = primaryMod.statId;
      } else if (primaryMod.usePrimaryStat === true && castingAbilityId && STAT_MAP[castingAbilityId]) {
        bonusStatId = castingAbilityId;
      }

      if (bonusStatId) {
        const abKey = STAT_MAP[bonusStatId];
        const statBonus = typeof abilityMods[abKey] === "number" ? abilityMods[abKey] : 0;
        if (statBonus !== 0) {
          if (damageFormula) {
            damageFormula += statBonus > 0 ? ` + ${statBonus}` : ` - ${Math.abs(statBonus)}`;
          } else {
            damageFormula = String(statBonus);
          }
        }
      }

      let damageType = "";
      if (primaryMod.type === "damage") {
        const distinctTypes = [];
        damageMods.forEach((dm) => {
          if (formatModifierDie(dm) === baseFormula) {
            const label =
              dm.friendlySubtypeName ||
              (dm.subType ? dm.subType.charAt(0).toUpperCase() + dm.subType.slice(1) : "");
            if (label && !distinctTypes.includes(label)) {
              distinctTypes.push(label);
            }
          }
        });
        if (distinctTypes.length >= 3) {
          damageType = "Variable";
        } else if (distinctTypes.length === 2 && distinctTypes.join("/").length <= 16) {
          damageType = distinctTypes.join("/");
        } else {
          damageType = distinctTypes[0] || "";
        }
      } else {
        damageType = primaryMod.subType === "temporary-hit-points" ? "Temp HP" : "Healing";
      }

      return { damageFormula, damageType };
    };

    const rawSpells = [];
    if (Array.isArray(ddb.classSpells)) {
      ddb.classSpells.forEach((cs) => {
        if (cs && Array.isArray(cs.spells)) {
          const classCastAbId = (cs.characterClassId && classSpellAbilityById[cs.characterClassId]) || primarySpellAbilityId;
          cs.spells.forEach((sp) => {
            if (sp) {
              rawSpells.push({
                sp,
                castingAbilityId: sp.spellCastingAbilityId || classCastAbId || primarySpellAbilityId
              });
            }
          });
        }
      });
    }
    if (ddb.spells && typeof ddb.spells === "object") {
      Object.keys(ddb.spells).forEach((src) => {
        if (Array.isArray(ddb.spells[src])) {
          ddb.spells[src].forEach((sp) => {
            if (sp) {
              rawSpells.push({
                sp,
                castingAbilityId: sp.spellCastingAbilityId || primarySpellAbilityId
              });
            }
          });
        }
      });
    }

    const seenSpells = new Set();
    rawSpells.forEach((entry) => {
      const sp = entry.sp;
      const def = sp && sp.definition;
      if (!def || !def.name) return;
      const spellSourceId = buildSpellSourceId(sp, def);
      const dedupeKey = `${spellSourceId}|${def.name.toLowerCase()}|${def.level || 0}`;
      if (seenSpells.has(dedupeKey) || seenSpells.has(`${def.name.toLowerCase()}|${def.level || 0}`)) return;
      seenSpells.add(dedupeKey);
      seenSpells.add(`${def.name.toLowerCase()}|${def.level || 0}`);

      if (matchesExistingLockedRow(lockedRegistry, "repeating_spells", spellSourceId, def.name)) {
        skippedLockedDuplicates++;
        return;
      }

      const comps = [];
      if (Array.isArray(def.components)) {
        if (def.components.includes(1)) comps.push("V");
        if (def.components.includes(2)) comps.push("S");
        if (def.components.includes(3)) comps.push("M");
      }

      const rangeText =
        def.range && def.range.origin
          ? def.range.rangeValue
            ? `${def.range.rangeValue} ft.`
            : def.range.origin
          : "Self";

      const durationText =
        def.duration && def.duration.durationInterval
          ? `${def.duration.durationInterval} ${def.duration.durationUnit || ""}`.trim()
          : (def.duration && def.duration.durationType) || "Instantaneous";

      let atkType = "None";
      let saveAb = "";
      if (def.requiresAttackRoll) atkType = "Attack";
      else if (def.requiresSavingThrow) {
        atkType = "Save";
        if (def.saveDcAbilityId && STAT_MAP[def.saveDcAbilityId]) {
          saveAb = STAT_MAP[def.saveDcAbilityId].slice(0, 3).toUpperCase();
        }
      }

      const { damageFormula, damageType } = extractSpellEffect(
        def,
        totalLevel,
        mods,
        entry.castingAbilityId
      );
      const critDmg = atkType === "Attack" && damageFormula ? extractDiceOnly(damageFormula) : "";

      const rollParts = [];
      if (atkType === "Attack") {
        rollParts.push("{{roll=[[@{d20_expr} + @{spell_attack_bonus} + @{exhaustion_penalty}]]}}");
      } else if (atkType === "Save") {
        rollParts.push("{{save_dc=@{spell_save_dc}}} {{save_ability=@{spell_save_ability}}}");
      }

      if (damageFormula) {
        rollParts.push("{{damage=[[@{spell_damage}]]}} {{damage_type=@{spell_damage_type}}}");
        if (atkType === "Attack" && critDmg) {
          rollParts.push(`{{crit_damage=[[${critDmg}]]}}`);
        }
      }

      proposedRepeating.repeating_spells.push({
        ddb_source_id: spellSourceId,
        spell_name: def.name,
        spell_level: String(def.level || 0),
        spell_school: def.school || "",
        spell_prepared: sp.prepared || sp.alwaysPrepared ? "1" : "0",
        spell_casting_time:
          def.activation && def.activation.activationTime ? `${def.activation.activationTime} Action` : "1 Action",
        spell_range: rangeText,
        spell_components: comps.join(", "),
        spell_duration: durationText,
        spell_concentration: def.concentration ? "1" : "0",
        spell_ritual: def.ritual ? "1" : "0",
        spell_attack_type: atkType,
        spell_save_ability: saveAb,
        spell_damage: damageFormula,
        spell_damage_type: damageType,
        spell_crit_damage: critDmg,
        spell_roll_output: rollParts.join(" "),
        spell_description: stripHtml(def.description || ""),
        show_desc: "0",
        manual_lock: "0"
      });
    });

    // Derived Roll-State Defaults (seed only when missing so active Roll Mode / Exhaustion survive re-imports)
    const rollStateDefaults = {
      d20_expr: "1d20",
      roll_mode_label: "Normal",
      exhaustion_penalty: 0,
      exhaustion_speed_penalty: 0
    };
    Object.keys(rollStateDefaults).forEach((key) => {
      const existing = attrMap[key];
      const currentVal = existing ? existing.get("current") : undefined;
      if (currentVal === undefined || currentVal === "") {
        proposedAttrs[key] = rollStateDefaults[key];
      }
    });

    // Import Metadata
    const nowIso = new Date().toISOString();
    proposedAttrs.ddb_last_import = nowIso;
    proposedAttrs.ddb_character_id = ddb.id || "";
    proposedAttrs.ddb_import_source = handoutObj.get("name");

    return {
      characterName,
      proposedAttrs,
      proposedRepeating,
      nowIso,
      skippedLockedDuplicates
    };
  };

  // ==================== CORE IMPORT EXECUTION ====================

  const runImport = (charObj, handoutObj, ddb, who) => {
    const charId = charObj.id;
    const { byName: attrMap, repeatingRows } = loadCharacterAttrMap(charId);

    // Phase 1: Build and validate full import plan in memory before mutating the character sheet
    let plan;
    try {
      plan = buildImportPlan(handoutObj, ddb, attrMap, repeatingRows);
    } catch (err) {
      whisper(
        who,
        `Import aborted before modifying <b>${escapeHtml(charObj.get("name"))}</b>: <code>${escapeHtml(err && err.message ? err.message : String(err))}</code>`
      );
      return;
    }

    const planValidationError = validateImportPlan(plan);
    if (planValidationError) {
      whisper(
        who,
        `Import aborted before modifying <b>${escapeHtml(charObj.get("name"))}</b>: <code>${escapeHtml(planValidationError)}</code>`
      );
      return;
    }

    // Phase 2: Commit validated changes atomically
    const lockedCounts = clearUnlockedRepeatingRows(repeatingRows);

    if (plan.characterName) {
      charObj.set("name", plan.characterName);
    }

    Object.keys(plan.proposedAttrs).forEach((attrName) => {
      setAttr(charId, attrMap, attrName, plan.proposedAttrs[attrName]);
    });

    MANAGED_REPEATING_SECTIONS.forEach((sec) => {
      const rowsToInsert = plan.proposedRepeating[sec] || [];
      rowsToInsert.forEach((rowFields) => {
        addRepeatingRow(charId, attrMap, sec, rowFields);
      });
    });

    const attacksAdded = plan.proposedRepeating.repeating_attacks.length;
    const featsAdded = plan.proposedRepeating.repeating_feats.length;
    const traitsAdded = plan.proposedRepeating.repeating_traits.length;
    const spellsAdded = plan.proposedRepeating.repeating_spells.length;
    const itemsAdded = plan.proposedRepeating.repeating_inventory.length;
    const lockedTotal = Object.values(lockedCounts).reduce((a, b) => a + b, 0);

    const summary =
      `<div style="border:1px solid #1e293b;border-radius:6px;padding:8px;background:#f8fafc;color:#0f172a;">` +
      `<strong>D&amp;D 5.5e Import Complete: ${escapeHtml(charObj.get("name"))}</strong><br/>` +
      `<small>Source Handout: ${escapeHtml(handoutObj.get("name"))} | ${escapeHtml(plan.nowIso)}</small><hr style="margin:4px 0;"/>` +
      `Attacks: <b>${attacksAdded}</b> | Feats: <b>${featsAdded}</b> | Traits: <b>${traitsAdded}</b> | Spells: <b>${spellsAdded}</b> | Items: <b>${itemsAdded}</b><br/>` +
      `<small>Preserved: current <code>hp</code>, <code>character_notes</code>, active overrides, and <b>${lockedTotal}</b> <code>manual_lock</code> rows` +
      (plan.skippedLockedDuplicates > 0 ? ` (<b>${plan.skippedLockedDuplicates}</b> locked DDB matches skipped)` : "") +
      `.</small>` +
      `</div>`;
    whisper(who, summary);
  };

  // ==================== TOKEN BAR & VISION SETUP (MONSTERS) ====================

  const extractSelectedTokenIds = (msg) => {
    if (!Array.isArray(msg.selected)) return [];
    return msg.selected
      .filter((sel) => sel && sel._type === "graphic" && sel._id)
      .map((sel) => sel._id);
  };

  const parseMaxSightRange = (sensesStr) => {
    if (!sensesStr || typeof sensesStr !== "string") return 0;
    const matches = sensesStr.match(/(?:darkvision|blindsight|truesight|tremorsense)\s+(\d+)\s*ft/gi);
    if (!matches) return 0;
    let maxRange = 0;
    matches.forEach((m) => {
      const numMatch = m.match(/(\d+)/);
      if (numMatch) {
        const val = parseInt(numMatch[1], 10);
        if (val > maxRange) maxRange = val;
      }
    });
    return maxRange;
  };

  const configureSelectedTokens = (charObj, attrMap, tokenIds, skipTokenSetup) => {
    if (skipTokenSetup || !Array.isArray(tokenIds) || tokenIds.length === 0) {
      return 0;
    }

    const hpMaxAttr = attrMap.hp_max;
    const hpAttr = attrMap.hp;
    const acAttr = attrMap.ac;
    const sensesAttr = attrMap.senses;

    const hpMaxVal = hpMaxAttr ? Number(hpMaxAttr.get("current")) || 1 : 1;
    const hpCurVal = hpAttr ? Number(hpAttr.get("current")) || hpMaxVal : hpMaxVal;
    const acVal = acAttr ? Number(acAttr.get("current")) || 10 : 10;
    const sightRange = sensesAttr ? parseMaxSightRange(String(sensesAttr.get("current") || "")) : 0;
    const charName = charObj.get("name");

    let configuredCount = 0;
    tokenIds.forEach((tokId) => {
      const tok = getObj("graphic", tokId);
      if (!tok || tok.get("_subtype") !== "token") return;

      // Link token to the character sheet and show nameplate
      tok.set({
        represents: charObj.id,
        name: charName,
        showname: true
      });

      // Bar 1: Unlinked HP/HP_Max (best practice for NPCs/Monsters so multiple copies don't share HP)
      tok.set({
        bar1_link: "",
        bar1_value: hpCurVal,
        bar1_max: hpMaxVal,
        showplayers_bar1: false
      });

      // Bar 2: Linked to `ac` attribute (or static value if attribute missing)
      if (acAttr) {
        tok.set({
          bar2_link: acAttr.id,
          bar2_value: acVal,
          bar2_max: "",
          showplayers_bar2: false
        });
      } else {
        tok.set({
          bar2_link: "",
          bar2_value: acVal,
          bar2_max: ""
        });
      }

      // Configure Updated Dynamic Lighting night vision when monster has Darkvision/Blindsight/Truesight
      if (sightRange > 0) {
        tok.set({
          has_bright_light_vision: true,
          has_night_vision: true,
          night_vision_distance: sightRange,
          night_vision_effect: "none"
        });
      }

      configuredCount += 1;
    });

    // Save the first configured token as the character's default token
    if (configuredCount > 0) {
      const primaryTok = getObj("graphic", tokenIds[0]);
      if (primaryTok && typeof setDefaultTokenForCharacter === "function") {
        setDefaultTokenForCharacter(charObj, primaryTok);
      }
    }

    return configuredCount;
  };

  // ==================== MONSTER PLAN BUILDER & VALIDATION ====================

  const validateMonsterPlan = (plan) => {
    if (!plan || typeof plan !== "object") {
      return "Internal error: empty monster import plan.";
    }

    const attrKeys = Object.keys(plan.proposedAttrs);
    for (let i = 0; i < attrKeys.length; i++) {
      const k = attrKeys[i];
      const v = plan.proposedAttrs[k];
      if (typeof v === "number" && !Number.isFinite(v)) {
        return `Validation failed: attribute "${k}" evaluated to NaN/Infinity.`;
      }
    }

    const attacks = plan.proposedRepeating.repeating_attacks || [];
    for (let i = 0; i < attacks.length; i++) {
      const row = attacks[i];
      const label = row.atk_name || `Attack #${i + 1}`;
      if (!Number.isFinite(Number(row.atk_tohit))) {
        return `Validation failed on attack "${label}": invalid \`atk_tohit\`.`;
      }
      if (!hasBalancedRollSyntax(row.atk_roll_output)) {
        return `Validation failed on attack "${label}": malformed \`atk_roll_output\`.`;
      }
    }

    const spells = plan.proposedRepeating.repeating_spells || [];
    for (let i = 0; i < spells.length; i++) {
      const row = spells[i];
      const label = row.spell_name || `Spell #${i + 1}`;
      if (!hasBalancedRollSyntax(row.spell_roll_output)) {
        return `Validation failed on spell "${label}": malformed \`spell_roll_output\`.`;
      }
    }

    return null;
  };

  const buildMonsterImportPlan = (handoutObj, monsterData, attrMap, repeatingRows) => {
    const srcAttrs = monsterData.attributes || {};
    const proposedAttrs = {};
    const proposedRepeating = {
      repeating_attacks: [],
      repeating_feats: [],
      repeating_traits: [],
      repeating_spells: [],
      repeating_inventory: []
    };

    const lockedRegistry = collectLockedRowRegistry(repeatingRows);
    let skippedLockedDuplicates = 0;

    // Respect manual sheet overrides when re-importing over an existing sheet
    const pbOverride = isOverrideActive(attrMap, "pb_override");
    const acOverride = isOverrideActive(attrMap, "ac_override");
    const initOverride = isOverrideActive(attrMap, "init_override");
    const speedOverride = isOverrideActive(attrMap, "speed_override");
    const spellDcOverride = isOverrideActive(attrMap, "spell_dc_override");
    const spellAtkOverride = isOverrideActive(attrMap, "spell_atk_override");

    const monsterName = String(srcAttrs.character_name).trim();
    proposedAttrs.character_name = monsterName;
    proposedAttrs.is_npc = "1";

    // Map Monster Header Metadata onto dnd55e_sheet.html fields
    const sizeStr = String(srcAttrs.size || "Medium").trim();
    const typeStr = String(srcAttrs.type || "Monster").trim();
    const alignStr = String(srcAttrs.alignment || "Unaligned").trim();
    const crStr = String(srcAttrs.cr || "0").trim();
    const xpNum = Number(srcAttrs.xp || 0);

    proposedAttrs.size = sizeStr;
    proposedAttrs.type = typeStr;
    proposedAttrs.alignment = alignStr;
    proposedAttrs.species = `${sizeStr} ${typeStr}, ${alignStr}`;
    proposedAttrs.class_display = `CR ${crStr} (${xpNum.toLocaleString()} XP)`;
    proposedAttrs.level = Math.max(1, Math.min(20, Math.round(Number(crStr) || 1)));
    proposedAttrs.xp = xpNum;

    if (srcAttrs.habitat !== undefined) {
      proposedAttrs.habitat = String(srcAttrs.habitat || "");
    }
    if (srcAttrs.treasure !== undefined) {
      proposedAttrs.treasure = String(srcAttrs.treasure || "");
    }
    if (srcAttrs.habitat || srcAttrs.treasure) {
      const bgParts = [];
      if (srcAttrs.habitat) bgParts.push(`Habitat: ${srcAttrs.habitat}`);
      if (srcAttrs.treasure) bgParts.push(`Treasure: ${srcAttrs.treasure}`);
      proposedAttrs.background = bgParts.join(" | ");
    }

    if (!pbOverride) {
      proposedAttrs.pb = Number(srcAttrs.pb || 2);
    }

    // Core Combat Attributes
    if (!acOverride) {
      proposedAttrs.ac = Number(srcAttrs.ac || 10);
      proposedAttrs.ac_base = Number(srcAttrs.ac_base !== undefined ? srcAttrs.ac_base : srcAttrs.ac || 10);
      proposedAttrs.ac_dex_cap = String(srcAttrs.ac_dex_cap || "full");
      proposedAttrs.ac_shield = Number(srcAttrs.ac_shield || 0);
      proposedAttrs.ac_misc = Number(srcAttrs.ac_misc || 0);
    }

    if (!initOverride) {
      const initBonus = Number(srcAttrs.initiative || 0);
      proposedAttrs.initiative = initBonus;
      proposedAttrs.initiative_score = Number(
        srcAttrs.initiative_score !== undefined ? srcAttrs.initiative_score : 10 + initBonus
      );
    }

    const hpMax = Math.max(1, Number(srcAttrs.hp_max || 1));
    proposedAttrs.hp_max = hpMax;
    if (!attrMap.hp || !attrMap.hp.get("current")) {
      proposedAttrs.hp = hpMax;
    }
    proposedAttrs.hp_temp = Number(srcAttrs.hp_temp || 0);
    const hdFormula = String(srcAttrs.hit_dice_max || "1d8");
    proposedAttrs.hit_dice_max = hdFormula;
    if (!attrMap.hit_dice || !attrMap.hit_dice.get("current")) {
      proposedAttrs.hit_dice = hdFormula;
    }

    const baseSpd = Number(srcAttrs.base_speed || 30);
    proposedAttrs.base_speed = baseSpd;
    const exLevel = attrMap.exhaustion ? parseInt(attrMap.exhaustion.get("current"), 10) || 0 : 0;
    if (!speedOverride) {
      const rawSpeedText = String(srcAttrs.speed || `${baseSpd} ft.`);
      if (exLevel > 0) {
        proposedAttrs.speed = `${Math.max(0, baseSpd - 5 * exLevel)} ft.`;
      } else {
        proposedAttrs.speed = rawSpeedText;
      }
    }

    // Ability Scores, Modifiers & Saving Throws
    const abilities = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
    abilities.forEach((ab) => {
      const score = Number(srcAttrs[ab] !== undefined ? srcAttrs[ab] : 10);
      const mod = Number(srcAttrs[`${ab}_mod`] !== undefined ? srcAttrs[`${ab}_mod`] : Math.floor((score - 10) / 2));
      const save = Number(srcAttrs[`${ab}_save`] !== undefined ? srcAttrs[`${ab}_save`] : mod);
      proposedAttrs[ab] = score;
      proposedAttrs[`${ab}_mod`] = mod;
      proposedAttrs[`${ab}_save`] = save;
      proposedAttrs[`${ab}_save_prof`] = save > mod ? "1" : "0";
    });

    // Senses, Defenses, Gear & Proficiencies Notes
    proposedAttrs.passive_perception = Number(
      srcAttrs.passive_perception !== undefined
        ? srcAttrs.passive_perception
        : 10 + Number(proposedAttrs.wisdom_mod || 0)
    );
    proposedAttrs.senses = String(srcAttrs.senses || "");
    proposedAttrs.languages = String(srcAttrs.languages || "");
    proposedAttrs.vulnerabilities = String(srcAttrs.vulnerabilities || "");
    proposedAttrs.resistances = String(srcAttrs.resistances || "");
    proposedAttrs.immunities = String(srcAttrs.immunities || "");
    proposedAttrs.gear = String(srcAttrs.gear || "");

    const defenseSummary = [];
    if (proposedAttrs.vulnerabilities) defenseSummary.push(`Vulnerabilities: ${proposedAttrs.vulnerabilities}`);
    if (proposedAttrs.resistances) defenseSummary.push(`Resistances: ${proposedAttrs.resistances}`);
    if (proposedAttrs.immunities) defenseSummary.push(`Immunities: ${proposedAttrs.immunities}`);
    if (proposedAttrs.gear) defenseSummary.push(`Gear: ${proposedAttrs.gear}`);
    if (proposedAttrs.languages) defenseSummary.push(`Languages: ${proposedAttrs.languages}`);
    proposedAttrs.proficiencies_notes = defenseSummary.join("\n");

    // Spellcasting Attributes
    proposedAttrs.spellcasting_ability = String(srcAttrs.spellcasting_ability || "none");
    if (!spellDcOverride) {
      proposedAttrs.spell_save_dc = Number(srcAttrs.spell_save_dc || 10);
    }
    if (!spellAtkOverride) {
      proposedAttrs.spell_attack_bonus = Number(srcAttrs.spell_attack_bonus || 0);
    }

    // Seed Roll-State Defaults only when missing so active Roll Mode / Exhaustion persist across re-imports
    const rollStateDefaults = {
      d20_expr: srcAttrs.d20_expr || "1d20",
      roll_mode_label: srcAttrs.roll_mode_label || "Normal",
      exhaustion_penalty: srcAttrs.exhaustion_penalty !== undefined ? srcAttrs.exhaustion_penalty : 0,
      exhaustion_speed_penalty:
        srcAttrs.exhaustion_speed_penalty !== undefined ? srcAttrs.exhaustion_speed_penalty : 0
    };
    Object.keys(rollStateDefaults).forEach((key) => {
      const existing = attrMap[key];
      const currentVal = existing ? existing.get("current") : undefined;
      if (currentVal === undefined || currentVal === "") {
        proposedAttrs[key] = rollStateDefaults[key];
      }
    });

    // Repeating Sections
    const traitsList = Array.isArray(monsterData.repeating_traits) ? monsterData.repeating_traits : [];
    traitsList.forEach((tr, idx) => {
      if (!tr || typeof tr !== "object") return;
      const tName = String(tr.trait_name || `Trait ${idx + 1}`).trim();
      const sourceId = String(tr.ddb_source_id || `trait:monster:${normalizeIdentityText(tName) || idx}`);
      if (matchesExistingLockedRow(lockedRegistry, "repeating_traits", sourceId, tName)) {
        skippedLockedDuplicates++;
        return;
      }
      proposedRepeating.repeating_traits.push({
        ddb_source_id: sourceId,
        trait_name: tName,
        trait_source: String(tr.trait_source || "Trait"),
        trait_description: String(tr.trait_description || ""),
        show_desc: tr.show_desc !== undefined ? String(tr.show_desc) : "0",
        manual_lock: "0"
      });
    });

    const attacksList = Array.isArray(monsterData.repeating_attacks) ? monsterData.repeating_attacks : [];
    attacksList.forEach((atk, idx) => {
      if (!atk || typeof atk !== "object") return;
      const aName = String(atk.atk_name || `Attack ${idx + 1}`).trim();
      const sourceId = String(atk.ddb_source_id || `atk:monster:${normalizeIdentityText(aName) || idx}`);
      if (matchesExistingLockedRow(lockedRegistry, "repeating_attacks", sourceId, aName)) {
        skippedLockedDuplicates++;
        return;
      }
      const toHit = Number(atk.atk_tohit || 0);
      const dmgFormula = String(atk.atk_dmg_formula || atk.atk_dmg || "1d6");
      const critDmg = String(atk.atk_crit_dmg || "0");
      const dmgType = String(atk.atk_dmg_type || "Slashing");
      const defaultRollOut =
        "{{roll=[[@{d20_expr} + @{atk_tohit} + @{exhaustion_penalty}]]}} " +
        "{{damage=[[@{atk_dmg_formula}]]}} {{crit_damage=[[@{atk_crit_dmg}]]}} {{damage_type=@{atk_dmg_type}}}";

      proposedRepeating.repeating_attacks.push({
        ddb_source_id: sourceId,
        atk_name: aName,
        atk_ability: String(atk.atk_ability || "strength"),
        atk_proficient: atk.atk_proficient !== undefined ? String(atk.atk_proficient) : "1",
        atk_bonus: Number(atk.atk_bonus || 0),
        atk_tohit: toHit,
        atk_tohit_display: String(atk.atk_tohit_display || (toHit >= 0 ? `+${toHit}` : String(toHit))),
        atk_dmg: String(atk.atk_dmg || dmgFormula),
        atk_dmg_mod: atk.atk_dmg_mod !== undefined ? String(atk.atk_dmg_mod) : "1",
        atk_dmg_bonus: Number(atk.atk_dmg_bonus || 0),
        atk_dmg_formula: dmgFormula,
        atk_dmg_display: String(atk.atk_dmg_display || dmgFormula),
        atk_crit_dmg: critDmg,
        atk_dmg_type: dmgType,
        atk_range: String(atk.atk_range || "5 ft."),
        atk_mastery: String(atk.atk_mastery || "None"),
        atk_mastery_text: String(atk.atk_mastery_text || ""),
        atk_properties: String(atk.atk_properties || ""),
        atk_roll_output: String(atk.atk_roll_output || defaultRollOut),
        manual_lock: "0"
      });
    });

    const spellsList = Array.isArray(monsterData.repeating_spells) ? monsterData.repeating_spells : [];
    spellsList.forEach((sp, idx) => {
      if (!sp || typeof sp !== "object") return;
      const sName = String(sp.spell_name || `Spell ${idx + 1}`).trim();
      const sourceId = String(sp.ddb_source_id || `spell:monster:${normalizeIdentityText(sName) || idx}`);
      if (matchesExistingLockedRow(lockedRegistry, "repeating_spells", sourceId, sName)) {
        skippedLockedDuplicates++;
        return;
      }
      proposedRepeating.repeating_spells.push({
        ddb_source_id: sourceId,
        spell_name: sName,
        spell_level: String(sp.spell_level !== undefined ? sp.spell_level : "0"),
        spell_school: String(sp.spell_school || ""),
        spell_prepared: sp.spell_prepared !== undefined ? String(sp.spell_prepared) : "1",
        spell_casting_time: String(sp.spell_casting_time || "1 Action"),
        spell_range: String(sp.spell_range || "Self"),
        spell_components: String(sp.spell_components || ""),
        spell_duration: String(sp.spell_duration || "Instantaneous"),
        spell_concentration: sp.spell_concentration !== undefined ? String(sp.spell_concentration) : "0",
        spell_ritual: sp.spell_ritual !== undefined ? String(sp.spell_ritual) : "0",
        spell_attack_type: String(sp.spell_attack_type || "None"),
        spell_save_ability: String(sp.spell_save_ability || ""),
        spell_damage: String(sp.spell_damage || ""),
        spell_damage_type: String(sp.spell_damage_type || ""),
        spell_crit_damage: String(sp.spell_crit_damage || ""),
        spell_roll_output: String(sp.spell_roll_output || ""),
        spell_description: String(sp.spell_description || ""),
        show_desc: sp.show_desc !== undefined ? String(sp.show_desc) : "0",
        manual_lock: "0"
      });
    });

    const invList = Array.isArray(monsterData.repeating_inventory) ? monsterData.repeating_inventory : [];
    let totalWeight = 0;
    (lockedRegistry.repeating_inventory || []).forEach((lockedInv) => {
      const lQty = Math.max(0, parseFloat(lockedInv.fields.item_qty));
      const lWt = Math.max(0, parseFloat(lockedInv.fields.item_weight));
      totalWeight += (Number.isNaN(lQty) ? 1 : lQty) * (Number.isNaN(lWt) ? 0 : lWt);
    });

    invList.forEach((item, idx) => {
      if (!item || typeof item !== "object") return;
      const iName = String(item.item_name || `Item ${idx + 1}`).trim();
      const sourceId = String(item.ddb_source_id || `inv:monster:${normalizeIdentityText(iName) || idx}`);
      if (matchesExistingLockedRow(lockedRegistry, "repeating_inventory", sourceId, iName)) {
        skippedLockedDuplicates++;
        return;
      }
      const qty = Number(item.item_qty || 1);
      const wt = Number(item.item_weight || 0);
      totalWeight += qty * wt;

      proposedRepeating.repeating_inventory.push({
        ddb_source_id: sourceId,
        item_name: iName,
        item_qty: qty,
        item_weight: wt,
        item_equipped: item.item_equipped !== undefined ? String(item.item_equipped) : "1",
        item_attuned: item.item_attuned !== undefined ? String(item.item_attuned) : "0",
        item_type: String(item.item_type || "Gear"),
        item_description: String(item.item_description || ""),
        manual_lock: "0"
      });
    });

    proposedAttrs.total_weight = Math.round(totalWeight * 100) / 100;

    // Import Metadata
    const nowIso = new Date().toISOString();
    proposedAttrs.ddb_last_import = nowIso;
    proposedAttrs.ddb_import_source = handoutObj.get("name");
    proposedAttrs.monster_source_edition = String(monsterData.source_edition || "AD&D 2e");

    return {
      monsterName,
      proposedAttrs,
      proposedRepeating,
      nowIso,
      skippedLockedDuplicates
    };
  };

  const runMonsterImport = (charObj, handoutObj, monsterData, who, options = {}) => {
    const charId = charObj.id;
    const { byName: attrMap, repeatingRows } = loadCharacterAttrMap(charId);

    // Phase 1: Build and validate full import plan in memory before mutating the character sheet
    let plan;
    try {
      plan = buildMonsterImportPlan(handoutObj, monsterData, attrMap, repeatingRows);
    } catch (err) {
      whisper(
        who,
        `Monster import aborted before modifying <b>${escapeHtml(charObj.get("name"))}</b>: ` +
          `<code>${escapeHtml(err && err.message ? err.message : String(err))}</code>`
      );
      return;
    }

    const planValidationError = validateMonsterPlan(plan);
    if (planValidationError) {
      whisper(
        who,
        `Monster import aborted before modifying <b>${escapeHtml(charObj.get("name"))}</b>: ` +
          `<code>${escapeHtml(planValidationError)}</code>`
      );
      return;
    }

    // Phase 2: Commit validated changes atomically
    const lockedCounts = clearUnlockedRepeatingRows(repeatingRows);

    if (plan.monsterName) {
      charObj.set("name", plan.monsterName);
    }

    Object.keys(plan.proposedAttrs).forEach((attrName) => {
      setAttr(charId, attrMap, attrName, plan.proposedAttrs[attrName]);
    });

    MANAGED_REPEATING_SECTIONS.forEach((sec) => {
      const rowsToInsert = plan.proposedRepeating[sec] || [];
      rowsToInsert.forEach((rowFields) => {
        addRepeatingRow(charId, attrMap, sec, rowFields);
      });
    });

    const tokensConfigured = configureSelectedTokens(
      charObj,
      attrMap,
      options.tokenIds || [],
      Boolean(options.skipTokenSetup)
    );

    const traitsAdded = plan.proposedRepeating.repeating_traits.length;
    const attacksAdded = plan.proposedRepeating.repeating_attacks.length;
    const spellsAdded = plan.proposedRepeating.repeating_spells.length;
    const itemsAdded = plan.proposedRepeating.repeating_inventory.length;
    const lockedTotal = Object.values(lockedCounts).reduce((a, b) => a + b, 0);

    const tokenNote =
      tokensConfigured > 0
        ? ` | Tokens Configured: <b>${tokensConfigured}</b> (Bar 1: HP, Bar 2: AC)`
        : "";

    const summary =
      `<div style="border:1px solid #1e293b;border-radius:6px;padding:8px;background:#f8fafc;color:#0f172a;">` +
      `<strong>5.5e Monster Import Complete: ${escapeHtml(charObj.get("name"))}</strong><br/>` +
      `<small>Source: ${escapeHtml(handoutObj.get("name"))} (${escapeHtml(plan.proposedAttrs.monster_source_edition)}) | ${escapeHtml(plan.nowIso)}</small><hr style="margin:4px 0;"/>` +
      `Traits/Actions: <b>${traitsAdded}</b> | Attacks: <b>${attacksAdded}</b> | Spells: <b>${spellsAdded}</b> | Gear: <b>${itemsAdded}</b>${tokenNote}<br/>` +
      `<small>Preserved: current <code>hp</code>, <code>character_notes</code>, active overrides, and <b>${lockedTotal}</b> <code>manual_lock</code> rows` +
      (plan.skippedLockedDuplicates > 0 ? ` (<b>${plan.skippedLockedDuplicates}</b> locked matches skipped)` : "") +
      `.</small>` +
      `</div>`;
    whisper(who, summary);
  };

  // ==================== COMMAND HANDLERS ====================

  const resolveTargetCharacter = (msg, args, fallbackName) => {
    const chars = findObjs({ _type: "character" });

    if (args.charName) {
      const exact = chars.find((c) => c.get("name").toLowerCase() === args.charName.toLowerCase());
      if (exact) return exact;
      if (args.createIfMissing) {
        return createObj("character", { name: args.charName });
      }
      return null;
    }

    if (Array.isArray(msg.selected) && msg.selected.length > 0) {
      const tok = getObj("graphic", msg.selected[0]._id);
      if (tok && tok.get("represents")) {
        const linked = getObj("character", tok.get("represents"));
        if (linked) return linked;
      }
    }

    if (args.createIfMissing && fallbackName) {
      const existingByJsonName = chars.find(
        (c) => c.get("name").toLowerCase() === String(fallbackName).trim().toLowerCase()
      );
      if (existingByJsonName) return existingByJsonName;
      return createObj("character", { name: String(fallbackName).trim() });
    }

    return null;
  };

  const MODE_CONFIG = {
    character: {
      command: "!ddb-import",
      confirmCommand: "!ddb-confirm",
      defaultHandout: DEFAULT_HANDOUT,
      label: "D&D Beyond",
      validateJson: validateDdbJson,
      buildPlan: buildImportPlan,
      validatePlan: validateImportPlan,
      run: (charObj, handoutObj, data, who) => runImport(charObj, handoutObj, data, who),
      getFallbackName: (data) => data && data.name
    },
    monster: {
      command: "!monster-import",
      confirmCommand: "!monster-confirm",
      defaultHandout: DEFAULT_MONSTER_HANDOUT,
      label: "5.5e Monster",
      validateJson: validateMonsterJson,
      buildPlan: buildMonsterImportPlan,
      validatePlan: validateMonsterPlan,
      run: (charObj, handoutObj, data, who, opts) => runMonsterImport(charObj, handoutObj, data, who, opts),
      getFallbackName: (data) => data && data.attributes && data.attributes.character_name
    }
  };

  const handleUnifiedImportCommand = (msg, mode) => {
    const cfg = MODE_CONFIG[mode];
    if (!playerIsGM(msg.playerid)) {
      whisper(msg.who, `Permission denied: Only a GM can run <code>${cfg.command}</code>.`);
      return;
    }

    const args = parseCommandArgs(msg.content, cfg.defaultHandout);
    const tokenIds = extractSelectedTokenIds(msg);
    const handouts = findObjs({ _type: "handout" });
    const handoutObj = handouts.find(
      (h) => h.get("name").toLowerCase() === args.handoutName.toLowerCase()
    );
    if (!handoutObj) {
      whisper(
        msg.who,
        `Handout <b>"${escapeHtml(args.handoutName)}"</b> not found. Create it or pass <code>--handout "Handout Name"</code>.`
      );
      return;
    }

    handoutObj.get("gmnotes", (gmNotes) => {
      handoutObj.get("notes", (publicNotes) => {
        const rawSource = stripHtml(gmNotes) ? gmNotes : publicNotes;
        if (!stripHtml(rawSource)) {
          whisper(
            msg.who,
            `Handout <b>"${escapeHtml(handoutObj.get("name"))}"</b> has empty GM Notes and Notes. Paste your ${cfg.label} JSON first.`
          );
          return;
        }

        let parsedData;
        try {
          parsedData = extractJsonFromText(rawSource);
        } catch (err) {
          whisper(
            msg.who,
            `Failed to parse JSON from handout <b>"${escapeHtml(handoutObj.get("name"))}"</b>: <code>${escapeHtml(err && err.message ? err.message : String(err))}</code>`
          );
          return;
        }

        const validationError = cfg.validateJson(parsedData);
        if (validationError) {
          whisper(msg.who, escapeHtml(validationError));
          return;
        }

        const fallbackName = cfg.getFallbackName(parsedData);
        const charObj = resolveTargetCharacter(msg, args, fallbackName);
        if (!charObj) {
          whisper(
            msg.who,
            `Could not find target character. Select a linked token, pass <code>--char "Character Name"</code>, or pass <code>--create</code> to auto-create <b>${escapeHtml(fallbackName || "New Character")}</b>.`
          );
          return;
        }

        const existingLastImport = getAttrByName(charObj.id, "ddb_last_import");
        if (existingLastImport) {
          const { byName: previewAttrMap, repeatingRows: previewRepRows } = loadCharacterAttrMap(charObj.id);
          let previewPlan;
          try {
            previewPlan = cfg.buildPlan(handoutObj, parsedData, previewAttrMap, previewRepRows);
          } catch (err) {
            whisper(
              msg.who,
              `Import aborted before modifying <b>${escapeHtml(charObj.get("name"))}</b>: <code>${escapeHtml(err && err.message ? err.message : String(err))}</code>`
            );
            return;
          }
          const previewPlanError = cfg.validatePlan(previewPlan);
          if (previewPlanError) {
            whisper(
              msg.who,
              `Import aborted before modifying <b>${escapeHtml(charObj.get("name"))}</b>: <code>${escapeHtml(previewPlanError)}</code>`
            );
            return;
          }

          ensureState();
          const token = Math.random().toString(36).slice(2, 10);
          state.DDB55eImporter.pending[token] = {
            mode,
            charId: charObj.id,
            handoutId: handoutObj.id,
            playerId: msg.playerid,
            who: msg.who,
            tokenIds,
            skipTokenSetup: args.skipTokenSetup,
            createdAt: Date.now()
          };

          whisper(
            msg.who,
            `<div style="border:1px solid #d97706;border-radius:6px;padding:8px;background:#fef3c7;color:#78350f;">` +
              `<strong>Existing Import Detected for ${escapeHtml(charObj.get("name"))}</strong><br/>` +
              `Last imported: <code>${escapeHtml(existingLastImport)}</code><br/>` +
              `<small>Current <code>hp</code>, <code>character_notes</code>, active overrides, and <code>manual_lock</code> rows will be preserved.</small><br/><br/>` +
              `[Confirm Overwrite Import](${cfg.confirmCommand} ${escapeHtml(token)})` +
              `</div>`
          );
          return;
        }

        cfg.run(charObj, handoutObj, parsedData, msg.who, {
          tokenIds,
          skipTokenSetup: args.skipTokenSetup
        });
      });
    });
  };

  const handleConfirmCommand = (msg, expectedMode) => {
    const cfg = MODE_CONFIG[expectedMode];
    if (!playerIsGM(msg.playerid)) {
      whisper(msg.who, `Permission denied: Only a GM can confirm <code>${cfg.confirmCommand}</code> overwrite imports.`);
      return;
    }

    ensureState();
    const parts = msg.content.trim().split(/\s+/);
    const token = parts[1];
    const req = token ? state.DDB55eImporter.pending[token] : null;
    if (!req || (req.mode && req.mode !== expectedMode)) {
      whisper(msg.who, `Confirmation token is invalid or expired. Please run <code>${cfg.command}</code> again.`);
      return;
    }
    delete state.DDB55eImporter.pending[token];

    const charObj = getObj("character", req.charId);
    const handoutObj = getObj("handout", req.handoutId);
    if (!charObj || !handoutObj) {
      whisper(msg.who, "Target character or handout no longer exists.");
      return;
    }

    handoutObj.get("gmnotes", (gmNotes) => {
      handoutObj.get("notes", (publicNotes) => {
        const rawSource = stripHtml(gmNotes) ? gmNotes : publicNotes;
        try {
          const parsedData = extractJsonFromText(rawSource);
          const validationError = cfg.validateJson(parsedData);
          if (validationError) {
            whisper(msg.who, escapeHtml(validationError));
            return;
          }
          cfg.run(charObj, handoutObj, parsedData, msg.who, {
            tokenIds: req.tokenIds || [],
            skipTokenSetup: Boolean(req.skipTokenSetup)
          });
        } catch (err) {
          whisper(
            msg.who,
            `Import failed while re-reading handout JSON: <code>${escapeHtml(err && err.message ? err.message : String(err))}</code>`
          );
        }
      });
    });
  };

  const registerHandlers = () => {
    on("ready", () => {
      ensureState();
      log(`DDB 5.5e Unified Importer v${VERSION} ready.`);
    });

    on("chat:message", (msg) => {
      if (msg.type !== "api") return;
      const content = (msg.content || "").trim();
      if (content === "!ddb-import" || content.startsWith("!ddb-import ")) {
        handleUnifiedImportCommand(msg, "character");
      } else if (content.startsWith("!ddb-confirm ")) {
        handleConfirmCommand(msg, "character");
      } else if (content === "!monster-import" || content.startsWith("!monster-import ")) {
        handleUnifiedImportCommand(msg, "monster");
      } else if (content.startsWith("!monster-confirm ")) {
        handleConfirmCommand(msg, "monster");
      }
    });
  };

  return { registerHandlers };
})();

DDB55eImporter.registerHandlers();
