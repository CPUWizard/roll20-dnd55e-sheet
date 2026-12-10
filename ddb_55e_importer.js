/*
  File:          ddb_55e_importer.js
  Version:       v1.2.5
  Created:       2026-12-08
  Last Modified: 2026-12-10
  Description:   Roll20 Pro Mod (API) Sandbox v1.5+ D&D Beyond Character JSON Importer
                 for the D&D 5.5e (2024 Rules) Custom Character Sheet (dnd55e_sheet.html).

  CHANGELOG:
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

  const VERSION = "1.2.5";
  const DEFAULT_HANDOUT = "DDB Import";
  const CONFIRM_TTL_MS = 10 * 60 * 1000;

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

  // ==================== UTILITIES ====================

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

  const extractJsonFromText = (rawText) => {
    const cleaned = stripHtml(rawText);
    if (!cleaned) return null;

    // Trim any leading/trailing prose surrounding the outer JSON object
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    const candidate =
      firstBrace !== -1 && lastBrace > firstBrace
        ? cleaned.slice(firstBrace, lastBrace + 1)
        : cleaned;

    const parsed = JSON.parse(candidate);
    const data = parsed && parsed.data && typeof parsed.data === "object" ? parsed.data : parsed;
    return data;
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

  const parseCommandArgs = (content) => {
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
      handoutName: DEFAULT_HANDOUT
    };

    for (let i = 1; i < tokens.length; i++) {
      const t = tokens[i];
      if (t === "--char" && i + 1 < tokens.length) {
        args.charName = tokens[++i];
      } else if (t === "--handout" && i + 1 < tokens.length) {
        args.handoutName = tokens[++i];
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
      const repMatch = name.match(/^(repeating_[a-z]+)_(-[A-Za-z0-9_-]+?)_(.+)$/);
      if (repMatch) {
        const [, section, rowId, field] = repMatch;
        if (repeatingRows[section]) {
          if (!repeatingRows[section][rowId]) {
            repeatingRows[section][rowId] = { locked: false, attrs: [] };
          }
          repeatingRows[section][rowId].attrs.push(attr);
          if (field === "manual_lock" && String(attr.get("current")) === "1") {
            repeatingRows[section][rowId].locked = true;
          }
        }
      }
    });

    return { byName, repeatingRows };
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
        expended: Number(activePact.used || 0)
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
      expended: Number((matchedPact && matchedPact.used) || 0)
    };
  };

  // ==================== CORE IMPORT EXECUTION ====================

  const isOverrideActive = (attrMap, name) =>
    Boolean(attrMap[name] && String(attrMap[name].get("current")) === "1");

  const runImport = (charObj, handoutObj, ddb, who) => {
    const charId = charObj.id;
    const { byName: attrMap, repeatingRows } = loadCharacterAttrMap(charId);

    const lockedCounts = clearUnlockedRepeatingRows(repeatingRows);
    const allMods = collectAllModifiers(ddb);
    const { scores, mods } = computeAbilityScores(ddb, allMods);

    // Flags / Overrides
    const pbOverride = attrMap.pb_override && String(attrMap.pb_override.get("current")) === "1";
    const acOverride = attrMap.ac_override && String(attrMap.ac_override.get("current")) === "1";
    const initOverride = attrMap.init_override && String(attrMap.init_override.get("current")) === "1";
    const skillsOverride = attrMap.skills_override && String(attrMap.skills_override.get("current")) === "1";
    const spellDcOverride = attrMap.spell_dc_override && String(attrMap.spell_dc_override.get("current")) === "1";
    const spellAtkOverride = attrMap.spell_atk_override && String(attrMap.spell_atk_override.get("current")) === "1";

    // Level, Classes & Hit Dice
    let totalLevel = 0;
    const classLabels = [];
    const subclasses = [];
    const hitDiceParts = [];
    let primarySpellAbilityId = null;

    const classSpellAbilityById = {};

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
    if (ddb.name) {
      charObj.set("name", ddb.name);
      setAttr(charId, attrMap, "character_name", ddb.name);
    }
    setAttr(charId, attrMap, "level", totalLevel);
    setAttr(charId, attrMap, "xp", ddb.currentXp || 0);
    setAttr(charId, attrMap, "class_display", classLabels.join(" / "));
    setAttr(charId, attrMap, "subclass", subclasses.join(" / "));
    if (!pbOverride) setAttr(charId, attrMap, "pb", pb);

    const speciesName =
      (ddb.race && (ddb.race.fullName || ddb.race.baseName || ddb.race.baseRaceName)) || "";
    setAttr(charId, attrMap, "species", speciesName);

    const bgDef = ddb.background && (ddb.background.definition || ddb.background.customBackground);
    const bgName = (bgDef && bgDef.name) || "";
    setAttr(charId, attrMap, "background", bgName);

    // Abilities
    Object.keys(scores).forEach((ab) => {
      setAttr(charId, attrMap, ab, scores[ab]);
      setAttr(charId, attrMap, `${ab}_mod`, mods[ab]);
    });

    // Saving Throws
    Object.keys(scores).forEach((ab) => {
      const isProf = allMods.some(
        (m) => m.type === "proficiency" && m.subType === `${ab}-saving-throws`
      );
      setAttr(charId, attrMap, `${ab}_save_prof`, isProf ? "1" : "0");
      const misc = attrMap[`${ab}_save_misc`] ? parseInt(attrMap[`${ab}_save_misc`].get("current"), 10) || 0 : 0;
      setAttr(charId, attrMap, `${ab}_save`, mods[ab] + (isProf ? pb : 0) + misc);
    });

    // Skills & Passive Perception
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

    Object.keys(SKILL_MAP).forEach((skill) => {
      setAttr(charId, attrMap, `${skill}_prof`, String(skillProfs[skill]));
      if (!skillsOverride) {
        const ab = SKILL_MAP[skill];
        const misc = attrMap[`${skill}_misc`] ? parseInt(attrMap[`${skill}_misc`].get("current"), 10) || 0 : 0;
        setAttr(charId, attrMap, skill, mods[ab] + skillProfs[skill] * pb + misc);
      }
    });

    if (!skillsOverride) {
      const percVal = attrMap.perception ? parseInt(attrMap.perception.get("current"), 10) || 0 : 0;
      const ppMisc = attrMap.passive_perception_misc ? parseInt(attrMap.passive_perception_misc.get("current"), 10) || 0 : 0;
      setAttr(charId, attrMap, "passive_perception", 10 + percVal + ppMisc);
    }

    // Hit Points (ALWAYS preserve existing `hp` attribute!)
    let hpMax = Number(ddb.baseHitPoints || 0) + Number(ddb.bonusHitPoints || 0) + mods.constitution * totalLevel;
    allMods.forEach((m) => {
      if (m.type === "bonus" && m.subType === "hit-points-per-level" && typeof m.value === "number") {
        hpMax += m.value * totalLevel;
      } else if (m.type === "bonus" && m.subType === "hit-points" && typeof m.value === "number") {
        hpMax += m.value;
      }
    });
    if (ddb.overrideHitPoints !== null && ddb.overrideHitPoints !== undefined) {
      hpMax = Number(ddb.overrideHitPoints);
    }
    hpMax = Math.max(1, hpMax);
    setAttr(charId, attrMap, "hp_max", hpMax);

    // Only initialize `hp` if the attribute does not exist yet on a brand-new sheet
    if (!attrMap.hp) {
      setAttr(charId, attrMap, "hp", hpMax);
    }
    setAttr(charId, attrMap, "hp_temp", ddb.temporaryHitPoints || 0);
    const hdStr = hitDiceParts.join(" + ");
    setAttr(charId, attrMap, "hit_dice_max", hdStr);
    if (!attrMap.hit_dice || !attrMap.hit_dice.get("current")) {
      setAttr(charId, attrMap, "hit_dice", hdStr);
    }

    // Speed & Senses
    let walkSpeed =
      (ddb.race && ddb.race.weightSpeeds && ddb.race.weightSpeeds.normal && ddb.race.weightSpeeds.normal.walk) || 30;
    allMods.forEach((m) => {
      if (m.type === "bonus" && m.subType === "speed" && typeof m.value === "number") {
        walkSpeed += m.value;
      }
    });
    setAttr(charId, attrMap, "base_speed", walkSpeed);
    const exLevel = attrMap.exhaustion ? parseInt(attrMap.exhaustion.get("current"), 10) || 0 : 0;
    if (!isOverrideActive(attrMap, "speed_override")) {
      setAttr(charId, attrMap, "speed", Math.max(0, walkSpeed - 5 * exLevel));
    }

    const sensesList = [];
    allMods.forEach((m) => {
      if (m.type === "sense" && m.friendlySubtypeName) {
        sensesList.push(m.value ? `${m.friendlySubtypeName} ${m.value} ft.` : m.friendlySubtypeName);
      }
    });
    setAttr(charId, attrMap, "senses", sensesList.join(", "));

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
          // Shield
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
      if (m.type === "bonus" && typeof m.value === "number") {
        if (m.subType === "armor-class") {
          acMiscBonus += m.value;
        } else if (m.subType === "armored-armor-class" && wearingArmor) {
          acMiscBonus += m.value;
        }
      }
    });

    if (!acOverride) {
      let dexContrib = mods.dexterity;
      if (acDexCap === "max2") dexContrib = Math.min(2, mods.dexterity);
      else if (acDexCap === "none") dexContrib = 0;
      setAttr(charId, attrMap, "ac_base", armorBase);
      setAttr(charId, attrMap, "ac_dex_cap", acDexCap);
      setAttr(charId, attrMap, "ac_shield", shieldBonus);
      setAttr(charId, attrMap, "ac_misc", acMiscBonus);
      setAttr(charId, attrMap, "ac", armorBase + dexContrib + shieldBonus + acMiscBonus);
    }

    // Initiative (detect 2024 Alert feat adding PB, respecting init_override)
    const hasAlert = Array.isArray(ddb.feats) &&
      ddb.feats.some((f) => String((f.definition && f.definition.name) || "").toLowerCase() === "alert");
    if (!initOverride) {
      const initMisc = attrMap.initiative_misc ? parseInt(attrMap.initiative_misc.get("current"), 10) || 0 : 0;
      setAttr(charId, attrMap, "initiative_pb_prof", hasAlert ? "1" : "0");
      setAttr(charId, attrMap, "initiative", mods.dexterity + (hasAlert ? pb : 0) + initMisc);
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
    setAttr(charId, attrMap, "proficiencies_notes", profTextParts.join("\n"));

    // ==================== REPEATING TRAITS (SPECIES, BACKGROUND, CLASS) ====================
    let traitsAdded = 0;

    // 2024 Species Traits
    const racialTraits = (ddb.race && Array.isArray(ddb.race.racialTraits)) ? ddb.race.racialTraits : [];
    racialTraits.forEach((rt) => {
      const def = rt && rt.definition;
      if (!def || def.hideInSheet) return;
      const desc = stripHtml(def.description || def.snippet || "");
      addRepeatingRow(charId, attrMap, "repeating_traits", {
        trait_name: def.name || "Species Trait",
        trait_source: "Species",
        trait_description: desc,
        show_desc: "0",
        manual_lock: "0"
      });
      traitsAdded++;
    });

    // 2024 Background Narrative
    if (bgDef) {
      const bgPieces = [];
      if (bgDef.shortDescription) bgPieces.push(stripHtml(bgDef.shortDescription));
      if (bgDef.featureName) {
        bgPieces.push(`${bgDef.featureName}: ${stripHtml(bgDef.featureDescription || "")}`);
      }
      if (bgPieces.length > 0 || bgName) {
        addRepeatingRow(charId, attrMap, "repeating_traits", {
          trait_name: bgName ? `Background: ${bgName}` : "Background Feature",
          trait_source: "Background",
          trait_description: bgPieces.join("\n\n"),
          show_desc: "0",
          manual_lock: "0"
        });
        traitsAdded++;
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
        addRepeatingRow(charId, attrMap, "repeating_traits", {
          trait_name: def.name || "Class Feature",
          trait_source: isSub ? "Subclass" : "Class",
          trait_description: stripHtml(def.description || def.snippet || ""),
          show_desc: "0",
          manual_lock: "0"
        });
        traitsAdded++;
      });
    });

    // ==================== REPEATING FEATS (2024 CATEGORIES) ====================
    let featsAdded = 0;
    const featsArr = Array.isArray(ddb.feats) ? ddb.feats : [];
    featsArr.forEach((feat) => {
      const def = feat && feat.definition;
      if (!def) return;
      addRepeatingRow(charId, attrMap, "repeating_feats", {
        feat_name: def.name || "Feat",
        feat_category: classifyFeatCategory(feat),
        feat_source: "D&D Beyond",
        feat_description: stripHtml(def.description || def.snippet || ""),
        show_desc: "0",
        manual_lock: "0"
      });
      featsAdded++;
    });

    // ==================== INVENTORY, CURRENCY & EQUIPPED WEAPONS ====================
    let itemsAdded = 0;
    let attacksAdded = 0;
    let totalWeight = 0;
    const masteryContext = detectWeaponMasteriesFromCharacter(ddb, allMods);

    inv.forEach((item) => {
      if (!item || !item.definition) return;
      const def = item.definition;
      const qty = Number(item.quantity || 1);
      const bundleSize = Math.max(1, Number(def.bundleSize || 1));
      const wt = Number(def.weight || 0);
      const unitWt = bundleSize > 1 ? Math.round((wt / bundleSize) * 1000) / 1000 : wt;
      totalWeight += qty * unitWt;

      addRepeatingRow(charId, attrMap, "repeating_inventory", {
        item_name: def.name || "Item",
        item_qty: qty,
        item_weight: unitWt,
        item_equipped: item.equipped ? "1" : "0",
        item_attuned: item.isAttuned ? "1" : "0",
        item_type: def.filterType || def.type || "Gear",
        item_description: stripHtml(def.description || def.snippet || ""),
        manual_lock: "0"
      });
      itemsAdded++;

      // Map Equipped Weapons to repeating_attacks with 2024 Weapon Mastery
      if (item.equipped && def.filterType === "Weapon") {
        const props = Array.isArray(def.properties) ? def.properties.map((p) => p.name) : [];
        const isFinesse = props.some((p) => p.toLowerCase() === "finesse");
        const isRanged = def.attackType === 2 || props.some((p) => p.toLowerCase() === "ammunition");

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
        const baseDice = (def.damage && def.damage.diceString) || "1d6";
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

        addRepeatingRow(charId, attrMap, "repeating_attacks", {
          atk_name: def.name || "Weapon",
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
        attacksAdded++;
      }
    });

    setAttr(charId, attrMap, "total_weight", Math.round(totalWeight * 100) / 100);

    // Currency
    const currencies = ddb.currencies || {};
    ["cp", "sp", "ep", "gp", "pp"].forEach((coin) => {
      setAttr(charId, attrMap, coin, Number(currencies[coin] || 0));
    });

    // ==================== SPELLCASTING & SPELLS ====================
    const spellAbName = primarySpellAbilityId && STAT_MAP[primarySpellAbilityId] ? STAT_MAP[primarySpellAbilityId] : "none";
    setAttr(charId, attrMap, "spellcasting_ability", spellAbName);
    const spellMod = spellAbName !== "none" ? mods[spellAbName] : 0;

    if (!spellDcOverride) {
      const dcMisc = attrMap.spell_dc_misc ? parseInt(attrMap.spell_dc_misc.get("current"), 10) || 0 : 0;
      setAttr(charId, attrMap, "spell_save_dc", 8 + pb + spellMod + dcMisc);
    }
    if (!spellAtkOverride) {
      const atkMisc = attrMap.spell_atk_misc ? parseInt(attrMap.spell_atk_misc.get("current"), 10) || 0 : 0;
      setAttr(charId, attrMap, "spell_attack_bonus", pb + spellMod + atkMisc);
    }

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
      const totalSlots = Math.max(Number((slot && slot.available) || 0), Number(computedSlots[lvl - 1] || 0));
      setAttr(charId, attrMap, `spell_slots_l${lvl}_total`, totalSlots);
      setAttr(charId, attrMap, `spell_slots_l${lvl}_expended`, Number((slot && slot.used) || 0));
    }

    const pactSlots = computePactMagicSlots(ddb);
    if (pactSlots) {
      setAttr(charId, attrMap, "pact_slot_level", pactSlots.level);
      setAttr(charId, attrMap, "pact_slots_total", pactSlots.total);
      setAttr(charId, attrMap, "pact_slots_expended", pactSlots.expended);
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
        if (typeof def.healing === "string" && def.healing.trim()) {
          return { damageFormula: def.healing.trim(), damageType: "Healing" };
        }
        if (Array.isArray(def.healingDice) && def.healingDice.length > 0) {
          const hd = def.healingDice[0];
          const hdStr = typeof hd === "string" ? hd.trim() : (hd && hd.diceString ? String(hd.diceString).trim() : "");
          if (hdStr) return { damageFormula: hdStr, damageType: "Healing" };
        }
        if (Array.isArray(def.tempHpDice) && def.tempHpDice.length > 0) {
          const td = def.tempHpDice[0];
          const tdStr = typeof td === "string" ? td.trim() : (td && td.diceString ? String(td.diceString).trim() : "");
          if (tdStr) return { damageFormula: tdStr, damageType: "Temp HP" };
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

    let spellsAdded = 0;
    const seenSpells = new Set();
    rawSpells.forEach((entry) => {
      const sp = entry.sp;
      const def = sp && sp.definition;
      if (!def || !def.name) return;
      const dedupeKey = `${def.name.toLowerCase()}|${def.level || 0}`;
      if (seenSpells.has(dedupeKey)) return;
      seenSpells.add(dedupeKey);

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

      addRepeatingRow(charId, attrMap, "repeating_spells", {
        spell_name: def.name,
        spell_level: String(def.level || 0),
        spell_school: def.school || "",
        spell_prepared: sp.prepared || sp.alwaysPrepared ? "1" : "0",
        spell_casting_time: (def.activation && def.activation.activationTime) ? `${def.activation.activationTime} Action` : "1 Action",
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
      spellsAdded++;
    });

    // Import Metadata
    const nowIso = new Date().toISOString();
    setAttr(charId, attrMap, "ddb_last_import", nowIso);
    setAttr(charId, attrMap, "ddb_character_id", ddb.id || "");
    setAttr(charId, attrMap, "ddb_import_source", handoutObj.get("name"));

    const lockedTotal = Object.values(lockedCounts).reduce((a, b) => a + b, 0);
    const summary =
      `<div style="border:1px solid #1e293b;border-radius:6px;padding:8px;background:#f8fafc;color:#0f172a;">` +
      `<strong>D&amp;D 5.5e Import Complete: ${charObj.get("name")}</strong><br/>` +
      `<small>Source Handout: ${handoutObj.get("name")} | ${nowIso}</small><hr style="margin:4px 0;"/>` +
      `Attacks: <b>${attacksAdded}</b> | Feats: <b>${featsAdded}</b> | Traits: <b>${traitsAdded}</b> | Spells: <b>${spellsAdded}</b> | Items: <b>${itemsAdded}</b><br/>` +
      `<small>Preserved: current <code>hp</code>, <code>character_notes</code>, active overrides, and <b>${lockedTotal}</b> <code>manual_lock</code> rows.</small>` +
      `</div>`;
    whisper(who, summary);
  };

  // ==================== COMMAND HANDLERS ====================

  const resolveTargetCharacter = (msg, charNameArg) => {
    if (charNameArg) {
      const chars = findObjs({ _type: "character" });
      const exact = chars.find((c) => c.get("name").toLowerCase() === charNameArg.toLowerCase());
      return exact || null;
    }

    if (Array.isArray(msg.selected) && msg.selected.length > 0) {
      const tok = getObj("graphic", msg.selected[0]._id);
      if (tok && tok.get("represents")) {
        return getObj("character", tok.get("represents")) || null;
      }
    }
    return null;
  };

  const handleImportCommand = (msg) => {
    const args = parseCommandArgs(msg.content);
    const charObj = resolveTargetCharacter(msg, args.charName);
    if (!charObj) {
      whisper(
        msg.who,
        `Could not find target character. Select a linked token or pass <code>--char "Character Name"</code>.`
      );
      return;
    }

    const handouts = findObjs({ _type: "handout" });
    const handoutObj = handouts.find(
      (h) => h.get("name").toLowerCase() === args.handoutName.toLowerCase()
    );
    if (!handoutObj) {
      whisper(
        msg.who,
        `Handout <b>"${args.handoutName}"</b> not found. Create it or pass <code>--handout "Handout Name"</code>.`
      );
      return;
    }

    handoutObj.get("gmnotes", (gmNotes) => {
      handoutObj.get("notes", (publicNotes) => {
        const rawSource = stripHtml(gmNotes) ? gmNotes : publicNotes;
        if (!stripHtml(rawSource)) {
          whisper(
            msg.who,
            `Handout <b>"${handoutObj.get("name")}"</b> has empty GM Notes and Notes. Paste your D&amp;D Beyond JSON first.`
          );
          return;
        }

        let ddb;
        try {
          ddb = extractJsonFromText(rawSource);
        } catch (err) {
          whisper(
            msg.who,
            `Failed to parse JSON from handout <b>"${handoutObj.get("name")}"</b>: <code>${err.message}</code>`
          );
          return;
        }

        const validationError = validateDdbJson(ddb);
        if (validationError) {
          whisper(msg.who, validationError);
          return;
        }

        const existingLastImport = getAttrByName(charObj.id, "ddb_last_import");
        if (existingLastImport) {
          ensureState();
          const token = Math.random().toString(36).slice(2, 10);
          state.DDB55eImporter.pending[token] = {
            charId: charObj.id,
            handoutId: handoutObj.id,
            playerId: msg.playerid,
            who: msg.who,
            createdAt: Date.now()
          };

          whisper(
            msg.who,
            `<div style="border:1px solid #d97706;border-radius:6px;padding:8px;background:#fef3c7;color:#78350f;">` +
              `<strong>Existing Import Detected for ${charObj.get("name")}</strong><br/>` +
              `Last imported: <code>${existingLastImport}</code><br/>` +
              `<small>Current <code>hp</code>, <code>character_notes</code>, active overrides, and <code>manual_lock</code> rows will be preserved.</small><br/><br/>` +
              `[Confirm Overwrite Import](!ddb-confirm ${token})` +
              `</div>`
          );
          return;
        }

        runImport(charObj, handoutObj, ddb, msg.who);
      });
    });
  };

  const handleConfirmCommand = (msg) => {
    ensureState();
    const parts = msg.content.trim().split(/\s+/);
    const token = parts[1];
    if (!token || !state.DDB55eImporter.pending[token]) {
      whisper(msg.who, "Confirmation token is invalid or expired. Please run <code>!ddb-import</code> again.");
      return;
    }

    const req = state.DDB55eImporter.pending[token];
    if (req.playerId !== msg.playerid && !playerIsGM(msg.playerid)) {
      whisper(msg.who, "Only the requesting player or GM can confirm this import.");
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
          const ddb = extractJsonFromText(rawSource);
          const validationError = validateDdbJson(ddb);
          if (validationError) {
            whisper(msg.who, validationError);
            return;
          }
          runImport(charObj, handoutObj, ddb, msg.who);
        } catch (err) {
          whisper(msg.who, `Import failed while re-reading handout JSON: <code>${err.message}</code>`);
        }
      });
    });
  };

  const registerHandlers = () => {
    on("ready", () => {
      ensureState();
      log(`DDB 5.5e Importer v${VERSION} ready.`);
    });

    on("chat:message", (msg) => {
      if (msg.type !== "api") return;
      const content = (msg.content || "").trim();
      if (content === "!ddb-import" || content.startsWith("!ddb-import ")) {
        handleImportCommand(msg);
      } else if (content.startsWith("!ddb-confirm ")) {
        handleConfirmCommand(msg);
      }
    });
  };

  return { registerHandlers };
})();

DDB55eImporter.registerHandlers();
