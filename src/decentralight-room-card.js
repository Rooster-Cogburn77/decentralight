const DECENTRALIGHT_ROOM_CARD_VERSION = "2.0.0";
const DECENTRALIGHT_DIMMABLE_MODES = new Set(["brightness", "color_temp", "hs", "xy", "rgb", "rgbw", "rgbww", "white"]);

const DECENTRALIGHT_BRIGHTNESS_COMMIT_MS = 90;
const DECENTRALIGHT_ZONE_BRIGHTNESS_COMMIT_MS = 260;
const DECENTRALIGHT_LOCAL_ECHO_HOLD_MS = 6000;
const DECENTRALIGHT_GESTURE_MAX_MS = 6000;
const DECENTRALIGHT_ECHO_MATCH_TOLERANCE = 6;
const DECENTRALIGHT_COMMAND_CONFIRM_TOLERANCE = 1;
const DECENTRALIGHT_EXTERNAL_DEBOUNCE_MS = 160;
const DECENTRALIGHT_MEMBER_STABLE_MS = 1200;
const DECENTRALIGHT_MEMBER_COMMAND_TTL_MS = DECENTRALIGHT_LOCAL_ECHO_HOLD_MS;
const DECENTRALIGHT_COLOR_TEMP_MATCH_TOLERANCE = 150;
const DECENTRALIGHT_RGB_MATCH_TOLERANCE = 32;
const DECENTRALIGHT_SCENE_LOOP_MS = 4200;
const DECENTRALIGHT_SCENE_LOOP_TRANSITION = 3;
const DECENTRALIGHT_EFFECT_LOOP_TRANSITION = 3;

function dlPlaybackScope(configOrEntity, store = null) {
  if (!configOrEntity) {
    return null;
  }
  if (typeof configOrEntity === "object") {
    const explicit = String(configOrEntity.playback_scope || "").trim();
    if (explicit) {
      return explicit;
    }
    return dlPlaybackScope(configOrEntity.entity, store);
  }
  const entity = String(configOrEntity).trim();
  const activeStore = store || (typeof window !== "undefined" ? window.__decentralightPresentationStoreV2 : null);
  const registered = activeStore && activeStore.scopes ? activeStore.scopes.get(entity) : null;
  if (registered && registered.playbackScope) {
    return registered.playbackScope;
  }
  const compositeMatch = /^light\.decentralight_([a-z0-9_]+)_composite$/.exec(entity);
  return compositeMatch ? compositeMatch[1] : null;
}

function dlSmoothRoomScene(scopeId, key) {
  return !!dlPlaybackScope(scopeId)
    && (key === "galaxy" || key === "tropical twilight" || key === "savanna sunset");
}

const DECENTRALIGHT_SERVER_LOOP_FRAME_COUNT = 12;
const DECENTRALIGHT_SERVER_LOOP_STAGGER_MIN_COMMANDS = 6;
const DECENTRALIGHT_SERVER_LOOP_COMMAND_DELAY_MS = 75;
const DECENTRALIGHT_HELPER_PENDING_MS = 5000;
const DECENTRALIGHT_EMPTY_LIST_VALUE = "!";
const DECENTRALIGHT_INPUT_TEXT_MAX_LENGTH = 255;
const DECENTRALIGHT_DASHBOARD_PATH = "decentralight-lights";
const DECENTRALIGHT_HOME_NAVIGATION_PATH = `/${DECENTRALIGHT_DASHBOARD_PATH}/home`;
const DECENTRALIGHT_ROTATION_VALUE_FLOOR = 0.72;
const DECENTRALIGHT_MAP_REAPPLY_MS = 450;
const DECENTRALIGHT_ROOM_MAP_MAX_MEMBERS = 16;
const DECENTRALIGHT_MAP_CENTER_RADIUS = 0.08;

const DECENTRALIGHT_BLOCKED_EFFECT_VALUES = new Set([
  "blink",
  "breathe",
  "colorloop",
  "okay",
  "channel change",
  "finish effect",
  "no effect",
  "stop effect",
  "init",
  "none",
  "off",
]);

const DECENTRALIGHT_NATIVE_ONLY_EFFECTS = new Set(["candle", "fireplace", "sunrise", "sunset", "enchant"]);
const DECENTRALIGHT_NATIVE_FIRST_EFFECTS = new Set([
  ...DECENTRALIGHT_NATIVE_ONLY_EFFECTS, "glisten", "sparkle", "underwater", "sunbeam", "opal", "colorloop",
]);

function dlIsGradientStrip(entityId, config = null, hass = null) {
  if (!entityId || typeof entityId !== "string") {
    return false;
  }
  if (config && dlNormalizeEntityList(config.gradient_strips).includes(entityId)) {
    return true;
  }
  const attrs = hass?.states?.[entityId]?.attributes;
  if (attrs && attrs.gradient !== undefined) {
    return true;
  }
  if (entityId.startsWith("light.") && hass?.states?.[`select.${entityId.slice(6)}_gradient_scene`]) {
    return true;
  }
  return false;
}

function dlEncodeGradientPoint(x, y) {
  const bx = dlClamp(Math.floor((Number(x) * 4095) / 0.7347), 0, 4095);
  const by = dlClamp(Math.floor((Number(y) * 4095) / 0.8264), 0, 4095);
  return [bx & 0xff, ((by & 0x0f) << 4) | ((bx >> 8) & 0x0f), (by >> 4) & 0xff];
}

function dlEncodeGradient(p0, p1, p2) {
  return [...dlEncodeGradientPoint(p0[0], p0[1]), ...dlEncodeGradientPoint(p1[0], p1[1]), ...dlEncodeGradientPoint(p2[0], p2[1])];
}

const DECENTRALIGHT_SCENE_RECIPES = {
  relax: {
    name: "Relax",
    brightnessPct: 64,
    colorTempKelvin: 2700,
    colors: ["#ffd17a", "#ffb36d", "#d88942", "#8f5a2a"],
  },
  energize: {
    name: "Energize",
    brightnessPct: 100,
    colorTempKelvin: 5000,
    colors: ["#f6ffff", "#d9f6ff", "#a7e5ff", "#6cc7ff"],
  },
  chill: {
    name: "Chill",
    brightnessPct: 62,
    colorTempKelvin: 3600,
    spread: "wheel",
    colors: ["#ff8a8a", "#ffd36a", "#b8f071", "#66e6c8", "#7fb4ff", "#b58cff"],
  },
  "savanna sunset": {
    name: "Savanna sunset",
    brightnessPct: 78,
    colorTempKelvin: 2400,
    colors: ["#ffb15f", "#f27a3f", "#cf4f38", "#7f2f36", "#35182d"],
  },
  "tropical twilight": {
    name: "Tropical twilight",
    brightnessPct: 72,
    colorTempKelvin: 3200,
    colors: ["#7d55ff", "#cc5cff", "#f062b3", "#2f80ff", "#10245e"],
  },
  galaxy: {
    name: "Galaxy",
    brightnessPct: 58,
    colorTempKelvin: 3600,
    colors: ["#f7f2ff", "#987dff", "#5649d8", "#24317a", "#111524"],
  },
};

const DECENTRALIGHT_EFFECT_GROUPS = [
  {
    label: "SUNLIGHT",
    tiles: [
      { value: "sunrise", name: "Sunrise", colors: ["#ef9162", "#fff1b8"] },
      { value: "sunset", name: "Sunset", colors: ["#ffc288", "#8d4054"] },
    ],
  },
  {
    label: "FLAMES",
    tiles: [
      { value: "candle", name: "Candle", colors: ["#ffd18e", "#f6bf7a"] },
      { value: "fireplace", name: "Fireplace", colors: ["#ff8a3d", "#f06d2d"] },
    ],
  },
  {
    label: "SPARKLY",
    tiles: [
      { value: "glisten", name: "Glisten", colors: ["#fff4b8", "#7a5a17"] },
      { value: "sparkle", name: "Sparkle", colors: ["#fff29d", "#5e4410"] },
    ],
  },
  {
    label: "WAVY",
    tiles: [
      { value: "underwater", name: "Underwater", colors: ["#6ddcff", "#043657"] },
      { value: "cosmos", name: "Cosmos", colors: ["#1a1f8a", "#52128a"] },
    ],
  },
  {
    label: "DROPS",
    tiles: [
      { value: "sunbeam", name: "Sunbeam", colors: ["#fff7c6", "#ac8030"] },
      { value: "enchant", name: "Enchant", colors: ["#ffc4d8", "#615dff"] },
    ],
  },
  {
    label: "LOOPS",
    tiles: [
      { value: "prism", name: "Prism", colors: ["#fff35e", "#ed3d5d"] },
      { value: "colorloop", name: "Colorloop", colors: ["#ff6633", "#816cff", "#20d9a1"] },
      { value: "opal", name: "Opal", colors: ["#edf7ff", "#78dcff"] },
    ],
  },
];

const DECENTRALIGHT_EFFECT_FALLBACK_COLORS = [
  ["#ff9d5c", "#55210c"],
  ["#7bdcff", "#083451"],
  ["#ffd76d", "#604713"],
  ["#84f2cf", "#073f33"],
  ["#ff91c6", "#4f1b3d"],
  ["#b9a3ff", "#241750"],
  ["#f3efbd", "#56522a"],
  ["#81d0ff", "#16345d"],
];

function dlClamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function dlPercentToBrightness(percent) {
  return dlClamp(Math.round((dlClamp(percent, 1, 100) / 100) * 255), 1, 255);
}

function dlBrightnessToPercent(value, fallback = 100) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) {
    return fallback;
  }
  return dlClamp(Math.round((number / 255) * 100), 1, 100);
}

function dlNormalizeEntityList(value) {
  if (!value) {
    return [];
  }
  return (Array.isArray(value) ? value : [value])
    .map((entry) => (typeof entry === "string" ? entry : entry && entry.entity))
    .filter(Boolean);
}

function dlNormalizeEffectPresets(value) {
  if (!value) {
    return [];
  }
  return (Array.isArray(value) ? value : [value])
    .map((entry) => {
      if (typeof entry === "string") {
        return { value: entry, name: dlTitle(entry) };
      }
      if (!entry || !entry.value) {
        return null;
      }
      return {
        value: String(entry.value),
        name: entry.name || dlTitle(entry.value),
        colors: Array.isArray(entry.colors) ? entry.colors : null,
      };
    })
    .filter(Boolean);
}

function dlEffectValue(value) {
  return String(value || "").trim().toLowerCase();
}

// The room favorite helper and HA playback key both carry the complete recipe.
// Lowercase hex keeps names intact across the case-folding used for effect keys.
function dlFlameKey(effect, color, name) {
  const bytes = new TextEncoder().encode(name.trim());
  return `fl.${effect === "candle" ? "c" : "f"}.${color.slice(1).toLowerCase()}.${Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("")}`;
}

function dlFlameVariation(key) {
  const fields = /^fl\.([cf])\.([0-9a-f]{6})\.((?:[0-9a-f]{2})+)$/.exec(key);
  if (!fields) return null;
  try {
    const name = decodeURIComponent(fields[3].replace(/../g, "%$&"));
    return { value: key, base: fields[1] === "c" ? "candle" : "fireplace", name,
      colors: ["#" + fields[2], "#" + fields[2]] };
  } catch {
    return null;
  }
}

function dlFlameSettings(config, effect, color) {
  // Wide-gamut RGB to CIE xy. Normalize luminance separately from the lamp dimmer.
  const [r, g, b] = dlHexToRgb(color).map(n => {
    const v = n / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const x = .664511*r + .154324*g + .162028*b;
  const y = .283881*r + .668433*g + .047685*b;
  const total = x + y + .000088*r + .07231*g + .986039*b;
  if (!total) throw new Error("Choose a color brighter than black.");
  const settings = config.native_effect_parameters?.[effect] || {};
  return { speed: 128 / 255, ...settings, color: { xy: { x: x / total, y: y / total } } };
}

function dlNativeEffectSettings(config, effect) {
  const key = dlEffectValue(effect);
  if (!DECENTRALIGHT_NATIVE_FIRST_EFFECTS.has(key)) return {};
  const parameters = config?.native_effect_parameters?.[key];
  return parameters === undefined ? {} : { native_effect_parameters: parameters };
}

function dlMaySupportEffect(lamp, value, config = null) {
  const firmware = value === "enchant" && config?.enchant_firmware ? dlEffectValue(config.enchant_firmware) : value;
  // Enchant's room worker rechecks support when the lamp reports its effect list.
  return !lamp || ["unknown", "unavailable"].includes(lamp.state) ||
    (value === "enchant" && lamp.attributes.effect_list == null) ||
    (lamp.attributes.effect_list || []).some(option => dlEffectValue(option) === firmware);
}

function dlEffectAllowed(value) {
  const normalized = dlEffectValue(value);
  const blockedKey = normalized.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized || DECENTRALIGHT_BLOCKED_EFFECT_VALUES.has(blockedKey)) {
    return false;
  }
  if (blockedKey.includes("channel change")) {
    return false;
  }
  if ((blockedKey.includes("stop") || blockedKey.includes("finish")) && blockedKey.includes("effect")) {
    return false;
  }
  return true;
}

function dlNormalizeBasePreset(value) {
  if (value === false) {
    return null;
  }
  const preset = value && typeof value === "object" ? value : {};
  const brightnessPct = dlClamp(Math.round(Number(preset.brightness_pct ?? preset.brightness ?? 100) || 100), 1, 100);
  const colorTempKelvin = dlClamp(Math.round(Number(preset.color_temp_kelvin ?? 4000) || 4000), 2000, 6500);
  return {
    name: preset.name || "Base",
    brightnessPct,
    colorTempKelvin,
    colors: Array.isArray(preset.colors) ? preset.colors : ["#fff4d0", "#9f7534"],
  };
}

function dlSceneKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ");
}

function dlSelectionKey(type, key) {
  return `${type}:${dlSceneKey(key) || key || "unknown"}`;
}

function dlNormalizeSceneRecipe(value) {
  const scene = typeof value === "string" ? { scene_id: value } : (value && typeof value === "object" ? value : {});
  const key = dlSceneKey(scene.scene_id || scene.key || scene.name);
  const recipe = DECENTRALIGHT_SCENE_RECIPES[key] || {};
  const colors = Array.isArray(scene.colors)
    ? scene.colors
    : (Array.isArray(scene.palette) ? scene.palette : recipe.colors);
  const brightnessPct = dlClamp(Math.round(Number(scene.brightness_pct ?? scene.brightness ?? recipe.brightnessPct ?? 100) || 100), 1, 100);
  const colorTempKelvin = dlClamp(Math.round(Number(scene.color_temp_kelvin ?? recipe.colorTempKelvin ?? 3500) || 3500), 2000, 6500);
  return {
    key,
    name: scene.name || recipe.name || dlTitle(key || "Scene"),
    brightnessPct,
    colorTempKelvin,
    transition: dlClamp(Math.round(Number(scene.transition ?? 1) || 1), 0, 60),
    spread: scene.spread || recipe.spread || "palette",
    xy: Array.isArray(scene.xy) ? scene.xy : (Array.isArray(recipe.xy) ? recipe.xy : null),
    colors: (colors && colors.length ? colors : ["#5d6372", "#252830"]).slice(0, 8),
  };
}

function dlUnique(values) {
  return Array.from(new Set(values.filter(Boolean)));
}

function dlAverage(values) {
  if (!values.length) {
    return null;
  }
  return Math.round(values.reduce((total, value) => total + value, 0) / values.length);
}

function dlAverageRgb(states, fallback = [103, 124, 255]) {
  const rgbStates = states.filter((state) => Array.isArray(state.rgb));
  if (!rgbStates.length) {
    return fallback.slice();
  }
  return [
    dlAverage(rgbStates.map((state) => state.rgb[0])),
    dlAverage(rgbStates.map((state) => state.rgb[1])),
    dlAverage(rgbStates.map((state) => state.rgb[2])),
  ];
}

function dlStateSnapshot(state) {
  if (!state) {
    return null;
  }
  const snapshot = {
    on: !!state.on,
    brightness: dlClamp(Math.round(state.brightness || 100), 1, 100),
    rgb: dlSafeRgb(state.rgb),
  };
  if (Number.isFinite(Number(state.colorTempKelvin))) {
    snapshot.colorTempKelvin = dlClamp(Math.round(Number(state.colorTempKelvin)), 2000, 6500);
  }
  if (Number.isFinite(Number(state.reportedColorTempKelvin))) {
    snapshot.reportedColorTempKelvin = dlClamp(Math.round(Number(state.reportedColorTempKelvin)), 2000, 6500);
  }
  if (Array.isArray(state.reportedRgb)) {
    snapshot.reportedRgb = dlSafeRgb(state.reportedRgb);
  }
  return snapshot;
}

function dlSafeRgb(value, fallback = [103, 124, 255]) {
  if (!Array.isArray(value)) {
    return fallback.slice();
  }
  return [
    dlClamp(Math.round(Number(value[0]) || 0), 0, 255),
    dlClamp(Math.round(Number(value[1]) || 0), 0, 255),
    dlClamp(Math.round(Number(value[2]) || 0), 0, 255),
  ];
}

function dlHexToRgb(value, fallback = [103, 124, 255]) {
  if (Array.isArray(value)) {
    return dlSafeRgb(value, fallback);
  }
  let hex = String(value || "").trim();
  if (hex.startsWith("#")) {
    hex = hex.slice(1);
  }
  if (hex.length === 3) {
    hex = hex.split("").map((character) => `${character}${character}`).join("");
  }
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
    return fallback.slice();
  }
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

function dlRgbToHex(rgb) {
  return dlSafeRgb(rgb)
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
}

function dlKelvinToRgb(kelvin) {
  const temp = dlClamp(Math.round(Number(kelvin) || 4000), 1000, 40000) / 100;
  const red = temp <= 66 ? 255 : 329.698727446 * Math.pow(temp - 60, -0.1332047592);
  const green = temp <= 66
    ? 99.4708025861 * Math.log(temp) - 161.1195681661
    : 288.1221695283 * Math.pow(temp - 60, -0.0755148492);
  const blue = temp >= 66 ? 255 : (temp <= 19 ? 0 : 138.5177312231 * Math.log(temp - 10) - 305.0447927307);
  return dlSafeRgb([red, green, blue]);
}

function dlHsvToRgb(angle, saturation = 1, value = 1) {
  const h = (((Number(angle) || 0) % 360) + 360) % 360;
  const s = dlClamp(Number(saturation) || 0, 0, 1);
  const v = dlClamp(Number(value) || 0, 0, 1);
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let rgb = [0, 0, 0];
  if (h < 60) {
    rgb = [c, x, 0];
  } else if (h < 120) {
    rgb = [x, c, 0];
  } else if (h < 180) {
    rgb = [0, c, x];
  } else if (h < 240) {
    rgb = [0, x, c];
  } else if (h < 300) {
    rgb = [x, 0, c];
  } else {
    rgb = [c, 0, x];
  }
  return dlSafeRgb(rgb.map((channel) => (channel + m) * 255));
}

function dlLiftRgb(rgb, valueFloor = DECENTRALIGHT_ROTATION_VALUE_FLOOR) {
  const safe = dlSafeRgb(rgb);
  const max = Math.max(safe[0], safe[1], safe[2], 1);
  const floor = dlClamp(Number(valueFloor) || DECENTRALIGHT_ROTATION_VALUE_FLOOR, 0, 1) * 255;
  if (max >= floor) {
    return safe;
  }
  const ratio = floor / max;
  return safe.map((channel) => Math.min(255, Math.round(channel * ratio)));
}

function dlRgbToCss(rgb) {
  return `${rgb[0]}, ${rgb[1]}, ${rgb[2]}`;
}

function dlRelativeLuminance(rgb) {
  const channel = (value) => {
    const normalized = dlClamp(Number(value) || 0, 0, 255) / 255;
    return normalized <= 0.03928 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4);
  };
  return (0.2126 * channel(rgb[0])) + (0.7152 * channel(rgb[1])) + (0.0722 * channel(rgb[2]));
}

function dlTextThemeForRgb(rgb) {
  const light = dlRelativeLuminance(rgb) > 0.56;
  return {
    ink: light ? "#15171c" : "#ffffff",
    muted: light ? "rgba(21, 23, 28, 0.68)" : "rgba(255, 255, 255, 0.72)",
    shadow: light ? "none" : "0 1px 3px rgba(0, 0, 0, 0.45)",
  };
}

function dlEscape(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function dlTitle(value) {
  return String(value || "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function dlHash(value) {
  return String(value || "").split("").reduce((hash, character) => {
    return ((hash << 5) - hash + character.charCodeAt(0)) | 0;
  }, 0);
}

function dlEffectFallbackColors(value) {
  const index = Math.abs(dlHash(value)) % DECENTRALIGHT_EFFECT_FALLBACK_COLORS.length;
  return DECENTRALIGHT_EFFECT_FALLBACK_COLORS[index];
}

function dlEffectCatalogTile(value) {
  const wanted = dlEffectValue(value);
  for (const group of DECENTRALIGHT_EFFECT_GROUPS) {
    const tile = group.tiles.find((candidate) => candidate.value === wanted);
    if (tile) {
      return tile;
    }
  }
  return null;
}

function dlEffectRgbColors(value, memberCount, phase = 0) {
  const tile = dlEffectCatalogTile(value);
  const palette = ((tile && tile.colors) || dlEffectFallbackColors(value))
    .map((color) => dlLiftRgb(dlHexToRgb(color)));
  const count = Math.max(1, memberCount || palette.length || 1);
  return Array.from({ length: count }, (_, index) => {
    return palette[(index + phase) % palette.length].slice();
  });
}

function dlLightOrderToken(entityId) {
  return (dlHash(entityId) >>> 0).toString(36);
}

function dlEncodeMapCoord(value) {
  return dlClamp(Math.round(Number(value) || 0), 0, 99).toString(36).padStart(2, "0");
}

function dlDecodeMapCoord(value) {
  const parsed = parseInt(String(value || ""), 36);
  return dlClamp(Number.isFinite(parsed) ? parsed : 50, 0, 99);
}

function dlMapValue(position, key, fallback = 50) {
  if (!position || position[key] == null || position[key] === "") {
    return fallback;
  }
  const value = Number(position[key]);
  return Number.isFinite(value) ? value : fallback;
}

function dlDefaultMapPosition(index, total) {
  if (total <= 1) {
    return { x: 50, y: 54, z: 58 };
  }
  const angle = (-90 + ((index / total) * 360)) * Math.PI / 180;
  return {
    x: dlClamp(Math.round(50 + (Math.cos(angle) * 38)), 8, 92),
    y: dlClamp(Math.round(52 + (Math.sin(angle) * 34)), 10, 90),
    z: 58,
  };
}

function dlNormalizeMapPosition(position, index = 0, total = 1) {
  const fallback = dlDefaultMapPosition(index, total);
  return {
    x: dlClamp(Math.round(dlMapValue(position, "x", fallback.x)), 0, 99),
    y: dlClamp(Math.round(dlMapValue(position, "y", fallback.y)), 0, 99),
    z: dlClamp(Math.round(dlMapValue(position, "z", fallback.z)), 0, 99),
  };
}

function dlDefaultMapPositions(lights) {
  const positions = new Map();
  (lights || []).forEach((entityId, index) => {
    positions.set(entityId, dlDefaultMapPosition(index, lights.length));
  });
  return positions;
}

function dlDecodeMapPositions(raw, lights) {
  const text = String(raw || "").trim();
  if (!text.startsWith("p:") || !lights.length) {
    return null;
  }
  const tokenMap = new Map();
  lights.forEach((entityId) => {
    const token = dlLightOrderToken(entityId);
    if (!tokenMap.has(token)) {
      tokenMap.set(token, entityId);
    }
  });
  const positions = new Map();
  text.slice(2).split(",").forEach((entry) => {
    const [token, packed] = entry.split(".");
    const entityId = tokenMap.get(token);
    if (!entityId || !packed || packed.length < 6) {
      return;
    }
    positions.set(entityId, {
      x: dlDecodeMapCoord(packed.slice(0, 2)),
      y: dlDecodeMapCoord(packed.slice(2, 4)),
      z: dlDecodeMapCoord(packed.slice(4, 6)),
    });
  });
  return positions.size ? positions : null;
}

function dlMapPositions(lights, raw) {
  const positions = dlDefaultMapPositions(lights);
  const stored = dlDecodeMapPositions(raw, lights);
  if (stored) {
    stored.forEach((position, entityId) => {
      positions.set(entityId, dlNormalizeMapPosition(position, 0, lights.length));
    });
  }
  return positions;
}

function dlMapOrder(lights, positions) {
  return (lights || []).slice().sort((a, b) => {
    const pa = positions.get(a) || { x: 50, y: 50, z: 50 };
    const pb = positions.get(b) || { x: 50, y: 50, z: 50 };
    const angleA = (Math.atan2(pa.x - 50, 50 - pa.y) + (Math.PI * 2)) % (Math.PI * 2);
    const angleB = (Math.atan2(pb.x - 50, 50 - pb.y) + (Math.PI * 2)) % (Math.PI * 2);
    if (Math.abs(angleA - angleB) > 0.0001) {
      return angleA - angleB;
    }
    return (pa.z || 0) - (pb.z || 0);
  });
}

function dlMapDistance(a, b) {
  const dx = dlMapValue(a, "x") - dlMapValue(b, "x");
  const dy = dlMapValue(a, "y") - dlMapValue(b, "y");
  const dz = (dlMapValue(a, "z") - dlMapValue(b, "z")) * 0.58;
  return Math.sqrt((dx * dx) + (dy * dy) + (dz * dz)) / 140;
}

function dlMapAngle(position) {
  return (Math.atan2(dlMapValue(position, "x") - 50, 50 - dlMapValue(position, "y")) + (Math.PI * 2)) % (Math.PI * 2);
}

function dlMapRadius(position) {
  const dx = dlMapValue(position, "x") - 50;
  const dy = dlMapValue(position, "y") - 50;
  return dlClamp(Math.sqrt((dx * dx) + (dy * dy)) / 70, 0, 1);
}

function dlColorIndexDistance(a, b, count) {
  if (count <= 1) {
    return 0;
  }
  const diff = Math.abs((a - b + count) % count);
  return Math.min(diff, count - diff) / Math.max(1, count / 2);
}

function dlSpatialAssignmentOrder(lights, positions) {
  const remaining = new Set(lights || []);
  const ordered = [];
  if (!remaining.size) {
    return ordered;
  }
  let first = Array.from(remaining).sort((a, b) => {
    const pa = positions.get(a) || { x: 50, y: 50, z: 50 };
    const pb = positions.get(b) || { x: 50, y: 50, z: 50 };
    return (pa.y - pb.y) || (pa.x - pb.x) || (pb.z - pa.z) || a.localeCompare(b);
  })[0];
  ordered.push(first);
  remaining.delete(first);
  while (remaining.size) {
    let best = null;
    let bestScore = -Infinity;
    remaining.forEach((entityId) => {
      const position = positions.get(entityId) || { x: 50, y: 50, z: 50 };
      const minDistance = Math.min(...ordered.map((otherId) => dlMapDistance(position, positions.get(otherId))));
      const radial = dlMapRadius(position) * 0.08;
      const height = ((dlMapValue(position, "z") / 99) * 0.04);
      const score = minDistance + radial + height;
      if (score > bestScore || (score === bestScore && String(entityId).localeCompare(String(best)) < 0)) {
        best = entityId;
        bestScore = score;
      }
    });
    ordered.push(best);
    remaining.delete(best);
  }
  return ordered;
}

function dlSpatialPaletteIndexes(lights, positions, colorCount, phase = 0) {
  const count = Math.max(1, Math.round(Number(colorCount) || 1));
  const assigned = new Map();
  if (!lights || !lights.length) {
    return assigned;
  }
  if (count === 1) {
    lights.forEach((entityId) => assigned.set(entityId, 0));
    return assigned;
  }
  const order = dlSpatialAssignmentOrder(lights, positions);
  const usage = Array.from({ length: count }, () => 0);
  order.forEach((entityId, assignedIndex) => {
    const position = positions.get(entityId) || { x: 50, y: 50, z: 50 };
    const angleTarget = Math.round((dlMapAngle(position) / (Math.PI * 2)) * count) % count;
    let bestColor = 0;
    let bestScore = -Infinity;
    for (let color = 0; color < count; color += 1) {
      let score = -usage[color] * 0.22;
      score -= dlColorIndexDistance(color, angleTarget, count) * 0.08;
      assigned.forEach((otherColor, otherId) => {
        const distance = Math.max(0.04, dlMapDistance(position, positions.get(otherId)));
        const closeness = 1 / (0.14 + distance);
        score += dlColorIndexDistance(color, otherColor, count) * closeness;
      });
      if (assignedIndex === 0) {
        score += color === angleTarget ? 0.12 : 0;
      }
      if (score > bestScore) {
        bestColor = color;
        bestScore = score;
      }
    }
    usage[bestColor] += 1;
    assigned.set(entityId, (bestColor + phase) % count);
  });
  return assigned;
}

function dlWheelStart(scene, frame = 0) {
  const start = Math.abs(dlHash(scene.key || scene.name || "scene")) % 360;
  return start + frame * 360 / DECENTRALIGHT_SERVER_LOOP_FRAME_COUNT;
}

function dlWheelAnglesByEntity(lights, positions) {
  const angles = new Map();
  const centerLights = [];
  const perimeterAngles = [];
  (lights || []).forEach((entityId, index) => {
    const position = positions.get(entityId) || dlDefaultMapPosition(index, lights.length);
    if (dlMapRadius(position) < DECENTRALIGHT_MAP_CENTER_RADIUS) {
      centerLights.push(entityId);
      return;
    }
    const angle = (dlMapAngle(position) * 180 / Math.PI) % 360;
    angles.set(entityId, angle);
    perimeterAngles.push(angle);
  });
  if (!centerLights.length) {
    return angles;
  }
  centerLights.sort((a, b) => {
    const pa = positions.get(a) || { x: 50, y: 50, z: 50 };
    const pb = positions.get(b) || { x: 50, y: 50, z: 50 };
    return dlMapValue(pa, "z") - dlMapValue(pb, "z") || String(a).localeCompare(String(b));
  });
  if (!perimeterAngles.length) {
    centerLights.forEach((entityId, index) => {
      angles.set(entityId, (index * 360 / centerLights.length) % 360);
    });
    return angles;
  }
  const sorted = perimeterAngles.slice().sort((a, b) => a - b);
  let gapStart = sorted[sorted.length - 1];
  let gapSize = (sorted[0] + 360) - sorted[sorted.length - 1];
  for (let index = 0; index < sorted.length - 1; index += 1) {
    const gap = sorted[index + 1] - sorted[index];
    if (gap > gapSize) {
      gapStart = sorted[index];
      gapSize = gap;
    }
  }
  centerLights.forEach((entityId, index) => {
    angles.set(entityId, (gapStart + (gapSize * (index + 1) / (centerLights.length + 1))) % 360);
  });
  return angles;
}

function dlStoredLightOrderFromText(raw, lights) {
  const text = String(raw || "").trim();
  if (!text || !lights.length) {
    return null;
  }
  if (text.startsWith("p:")) {
    const positions = dlDecodeMapPositions(text, lights);
    return positions ? dlMapOrder(lights, dlMapPositions(lights, text)) : null;
  }
  if (text.startsWith("h:")) {
    const tokenMap = new Map();
    lights.forEach((lightEntityId) => {
      const token = dlLightOrderToken(lightEntityId);
      if (!tokenMap.has(token)) {
        tokenMap.set(token, lightEntityId);
      }
    });
    const seen = new Set();
    const ordered = text.slice(2).split(",")
      .map((token) => tokenMap.get(token))
      .filter((lightEntityId) => {
        if (!lightEntityId || seen.has(lightEntityId)) {
          return false;
        }
        seen.add(lightEntityId);
        return true;
      });
    if (!ordered.length) {
      return null;
    }
    lights.forEach((lightEntityId) => {
      if (!seen.has(lightEntityId)) {
        ordered.push(lightEntityId);
      }
    });
    return ordered;
  }
  if (!text.startsWith("i:")) {
    return null;
  }
  const indexes = text.slice(2).split(",")
    .map((value) => Number(value))
    .filter((value) => Number.isInteger(value) && value >= 0 && value < lights.length);
  if (!indexes.length) {
    return null;
  }
  const seen = new Set();
  const ordered = [];
  indexes.forEach((index) => {
    const entityIdAtIndex = lights[index];
    if (entityIdAtIndex && !seen.has(entityIdAtIndex)) {
      ordered.push(entityIdAtIndex);
      seen.add(entityIdAtIndex);
    }
  });
  lights.forEach((entityIdAtIndex) => {
    if (!seen.has(entityIdAtIndex)) {
      ordered.push(entityIdAtIndex);
    }
  });
  return ordered;
}

function dlEncodeMapPositions(lights, positions) {
  const entries = (lights || []).map((entityId, index) => {
    const position = dlNormalizeMapPosition(positions.get(entityId), index, lights.length);
    return `${dlLightOrderToken(entityId)}.${dlEncodeMapCoord(position.x)}${dlEncodeMapCoord(position.y)}${dlEncodeMapCoord(position.z)}`;
  });
  return `p:${entries.join(",")}`;
}

class DecentralightPresentationStore {
  constructor() {
    this.cards = new Set();
    this.scopes = new Map();
    this.memberState = new Map();
    this.displayStateByScope = new Map();
    this.localHoldByEntity = new Map();
    this.localHoldByScope = new Map();
    this.ignoreBeforeByEntity = new Map();
    this.memberCommandByEntity = new Map();
    this.selectedRecipeByScope = new Map();
    this.pendingPlayback = new Map();
    this._commandGeneration = 0;
    this.activeGesture = null;
    this.pendingSliderCalls = new Map();
    this.sendingSliderCall = false;
    this.hass = null;
    this._notifyFrame = 0;
    this._externalTimer = 0;
    // HA owns playback while the page is closed or detached.
  }

  register(card, config) {
    const scope = this._scopeFromConfig(config);
    this.cards.add(card);
    this.scopes.set(scope.id, scope);
    card._dlScopeId = scope.id;
    if (this.hass && !this.displayStateByScope.has(scope.id)) {
      this._seedScopeFromHass(scope);
    }
    this._scheduleNotify(false);
    return scope;
  }

  unregister(card) {
    const scopeId = card._dlScopeId;
    this.cards.delete(card);
    if (scopeId && !this._scopeStillUsed(scopeId)) {
      this.scopes.delete(scopeId);
      this.displayStateByScope.delete(scopeId);
      this.localHoldByScope.delete(scopeId);
    }
  }

  selection(scopeId) {
    const id = this._activePlayback(scopeId);
    if (id?.startsWith(`${scopeId}:scene:`)) {
      const scene = dlNormalizeSceneRecipe({ scene_id: id.slice(`${scopeId}:scene:`.length) });
      return { type: "scene", key: this._selectionKey("scene", scene.key), name: scene.name };
    }
    if (id?.startsWith(`${scopeId}:effect:`)) {
      const value = id.slice(`${scopeId}:effect:`.length);
      return { type: "effect", key: this._selectionKey("effect", value), value, name: dlTitle(value) };
    }
    return this.selectedRecipeByScope.get(scopeId) || null;
  }

  _selectionKey(type, key) {
    return dlSelectionKey(type, key);
  }

  _markSelection(scopeId, selection) {
    if (!scopeId || !selection) {
      return;
    }
    this.selectedRecipeByScope.set(scopeId, selection);
    this._scheduleNotify(false);
  }

  _sceneLoopId(scopeId, sceneKey) {
    return `${scopeId}:${this._selectionKey("scene", sceneKey)}`;
  }

  _effectLoopId(scopeId, value) {
    return `${scopeId}:${this._selectionKey("effect", value)}`;
  }

  _serverPlayback(scopeId) {
    const scope = dlPlaybackScope(scopeId);
    const states = this.hass?.states || {};
    if (scope) {
      return states[`script.decentralight_play_${scope}`]?.state === "on"
        ? states[`group.decentralight_${scope}_palette`]?.attributes?.friendly_name || null : null;
    }
    // Older custom card configurations can still use the unscoped scripts.
    for (const kind of ["scene", "effect"]) {
      const key = states[`group.decentralight_${kind}_palette`]?.attributes?.friendly_name;
      if (states[`script.decentralight_${kind}_loop_start`]?.state === "on" && key?.startsWith(`${scopeId}:${kind}:`)) return key;
    }
    return null;
  }

  _activePlayback(scopeId) {
    const server = this._serverPlayback(scopeId);
    const pending = this.pendingPlayback.get(scopeId);
    if (!pending) return server;
    if (pending.id === server || Date.now() >= pending.until) {
      this.pendingPlayback.delete(scopeId);
      return server;
    }
    return pending.id;
  }

  isSceneLoopActive(scopeId, sceneKey) {
    return this._activePlayback(scopeId) === this._sceneLoopId(scopeId, sceneKey);
  }

  isEffectLoopActive(scopeId, value) {
    return this._activePlayback(scopeId) === this._effectLoopId(scopeId, value);
  }

  _playbackCommand(scopeId, id, service, data) {
    const pending = { id, until: Date.now() + DECENTRALIGHT_HELPER_PENDING_MS };
    this.pendingPlayback.set(scopeId, pending);
    const clearPending = () => {
      if (this.pendingPlayback.get(scopeId) === pending) {
        this.pendingPlayback.delete(scopeId);
        this._scheduleNotify(false);
      }
    };
    const request = this._callService("script", service, data);
    request?.catch(clearPending);
    window.setTimeout(clearPending, DECENTRALIGHT_HELPER_PENDING_MS);
    this._scheduleNotify(false);
    return request;
  }

  stopScopeSceneLoops(scopeId) {
    const sceneKey = this._activePlayback(scopeId);
    const scope = dlPlaybackScope(scopeId);
    if (!sceneKey) return;
    if (scope) return this._playbackCommand(scopeId, null, "decentralight_playback_control", { scope, scene_key: sceneKey, pause: true });
    const kind = sceneKey.startsWith(`${scopeId}:effect:`) ? "effect" : "scene";
    return this._playbackCommand(scopeId, null, "turn_off", {entity_id: `script.decentralight_${kind}_loop_start`});
  }

  _nativeSceneEffectMembers(config, scene, members) {
    const configured = config?.scene_native_effects?.[scene.key] || null;
    if (configured) {
      const targets = new Set(dlNormalizeEntityList(configured.targets));
      return {
        config: configured,
        members: dlNormalizeEntityList(members).filter((entityId) => targets.has(entityId)),
      };
    }
    if (scene.key === "chill") {
      const stripTargets = dlNormalizeEntityList(members).filter((entityId) => {
        if (!dlIsGradientStrip(entityId, config, this.hass)) {
          return false;
        }
        const effects = this.hass?.states?.[entityId]?.attributes?.effect_list || [];
        return effects.some((option) => dlEffectValue(option) === "colorloop");
      });
      if (stripTargets.length) {
        return { config: { effect: "colorloop" }, members: stripTargets };
      }
    }
    return { config: null, members: [] };
  }

  _serverLoopCommandForEntity(entityId, data) {
    if (!entityId || !data) {
      return null;
    }
    const command = {
      entity_id: entityId,
      transition: data.transition,
    };
    if (Number.isFinite(data.brightness_pct)) command.brightness_pct = data.brightness_pct;
    if (Array.isArray(data.xy_color) && data.xy_color.length === 2) {
      command.mode = "xy";
      command.xy_color = data.xy_color;
      if (Array.isArray(data.strip_gradient) && data.strip_gradient.length === 9) command.strip_gradient = data.strip_gradient;
      if (Number.isFinite(Number(data.color_temp_kelvin))) command.color_temp_kelvin = data.color_temp_kelvin;
    } else if (Array.isArray(data.rgb_color)) {
      command.mode = "rgb";
      command.rgb_color = data.rgb_color;
    } else if (Number.isFinite(Number(data.color_temp_kelvin))) {
      command.mode = "ct";
      command.color_temp_kelvin = data.color_temp_kelvin;
    } else {
      command.mode = "brightness";
    }
    return command;
  }

  _sceneXyIndices(config, scene, orderedMembers, phase, options = {}) {
    const n = scene.xy.length, positions = this._mapPositionsForConfig(config, orderedMembers, options), out = new Map();
    if (positions) { const base = dlSpatialPaletteIndexes(orderedMembers, positions, n, 0); orderedMembers.forEach((id, i) => out.set(id, ((base.has(id) ? base.get(id) : i % n) + phase) % n)); return out; }
    const slots = n === 5 ? [0, 2, 4, 1, 3] : n === 4 ? [0, 2, 1, 3] : Array.from({ length: n }, (_, i) => i);
    let b = 0, s = 0;
    orderedMembers.forEach((id) => out.set(id, ((dlIsGradientStrip(id, config, this.hass) ? slots[(s++) % n] : slots[(b++) % n]) + phase) % n));
    return out;
  }

  _sceneLoopFrameCommands(config, scene, members, phase, options = {}) {
    const orderedMembers = this._orderedSceneMembers(config, members, options);
    if (Array.isArray(scene.xy) && scene.xy.length > 0 && !dlSmoothRoomScene(config.entity, scene.key)) {
      const idxBy = this._sceneXyIndices(config, scene, orderedMembers, phase, options), n = scene.xy.length;
      return orderedMembers.map((entityId) => {
        const supportsColor = this._lightSupportsColor(entityId), supportsCt = !supportsColor && this._lightSupportsColorTemp(entityId);
        const data = { transition: options.transition ?? DECENTRALIGHT_SCENE_LOOP_TRANSITION };
        if (supportsColor) {
          const idx = idxBy.get(entityId) || 0, p0 = scene.xy[idx];
          data.xy_color = p0; data.color_temp_kelvin = scene.colorTempKelvin;
          if (dlIsGradientStrip(entityId, config, this.hass) && n >= 2) {
            if (n === 2) { const p2 = scene.xy[(idx + 1) % 2]; data.strip_gradient = dlEncodeGradient(p0, [Number(((p0[0]+p2[0])/2).toFixed(4)), Number(((p0[1]+p2[1])/2).toFixed(4))], p2); }
            else { data.strip_gradient = dlEncodeGradient(p0, scene.xy[(idx + 1) % n], scene.xy[(idx + 2) % n]); }
          }
        } else if (supportsCt) { data.color_temp_kelvin = scene.colorTempKelvin; }
        return this._serverLoopCommandForEntity(entityId, data);
      }).filter(Boolean);
    }
    const colorByEntity = this._sceneRgbByEntity(config, scene, orderedMembers, { ...options, phase, keepLoop: true });
    return orderedMembers.map((entityId) => {
      const supportsColor = this._lightSupportsColor(entityId);
      const supportsColorTemp = !supportsColor && this._lightSupportsColorTemp(entityId);
      const rgb = supportsColor ? (colorByEntity.get(entityId) || dlKelvinToRgb(scene.colorTempKelvin)) : dlKelvinToRgb(scene.colorTempKelvin);
      const data = {
        transition: options.transition ?? DECENTRALIGHT_SCENE_LOOP_TRANSITION,
      };
      if (supportsColor) {
        data.rgb_color = rgb;
      } else if (supportsColorTemp) {
        data.color_temp_kelvin = scene.colorTempKelvin;
      }
      return this._serverLoopCommandForEntity(entityId, data);
    }).filter(Boolean);
  }

  _sceneLoopFrames(config, scene, members, options = {}) {
    const wheel = scene.spread === "wheel";
    const frameCount = dlSmoothRoomScene(config.entity, scene.key) ? scene.colors.length
      : (Array.isArray(scene.xy) && scene.xy.length > 0) ? Math.min(DECENTRALIGHT_SERVER_LOOP_FRAME_COUNT, scene.xy.length)
      : wheel ? DECENTRALIGHT_SERVER_LOOP_FRAME_COUNT
      : Math.max(1, Math.min(DECENTRALIGHT_SERVER_LOOP_FRAME_COUNT, members.length || DECENTRALIGHT_SERVER_LOOP_FRAME_COUNT));
    const timing = wheel ? { ...options, transition: DECENTRALIGHT_SCENE_LOOP_MS / 1000 } : options;
    return Array.from({ length: frameCount }, (_unused, index) => ({
      commands: this._sceneLoopFrameCommands(config, scene, members, index, timing),
    }));
  }

  _effectLoopFrameCommands(config, value, members, phase, options = {}) {
    const wanted = dlEffectValue(value);
    const orderedMembers = this._orderedSceneMembers(config, members, options);
    const colorByEntity = this._effectRgbByEntity(config, wanted, orderedMembers, { ...options, phase });
    return orderedMembers.map((entityId) => {
      const supportsColor = options.provisional?.has(entityId) || this._lightSupportsColor(entityId);
      const supportsColorTemp = !supportsColor && this._lightSupportsColorTemp(entityId);
      const rgb = supportsColor ? (colorByEntity.get(entityId) || dlKelvinToRgb(3600)) : dlKelvinToRgb(3600);
      const data = {
        transition: options.transition ?? DECENTRALIGHT_EFFECT_LOOP_TRANSITION,
      };
      if (supportsColor) {
        data.rgb_color = rgb;
      } else if (supportsColorTemp) {
        data.color_temp_kelvin = 3600;
      }
      return this._serverLoopCommandForEntity(entityId, data);
    }).filter(Boolean);
  }

  _effectLoopFrames(config, value, members, options = {}) {
    const frameCount = value === "colorloop" ? DECENTRALIGHT_SERVER_LOOP_FRAME_COUNT : value === "prism" ? dlEffectCatalogTile(value).colors.length
      : Math.max(1, Math.min(DECENTRALIGHT_SERVER_LOOP_FRAME_COUNT, members.length || DECENTRALIGHT_SERVER_LOOP_FRAME_COUNT));
    const playback = { ...options, keepLoop: true };
    return Array.from({ length: frameCount }, (_unused, index) => ({
      commands: this._effectLoopFrameCommands(config, value, members, index, playback),
    })).filter((frame) => frame.commands.length);
  }

  _serverLoopCommandDelayMs(frames) {
    const maxCommands = Math.max(0, ...frames.map((frame) => (frame && frame.commands ? frame.commands.length : 0)));
    return maxCommands > DECENTRALIGHT_SERVER_LOOP_STAGGER_MIN_COMMANDS ? DECENTRALIGHT_SERVER_LOOP_COMMAND_DELAY_MS : 0;
  }

  _startServerLoop(loopId, scopeId, frames, nativeMembers = [], keepManualColors = false, nativeEffect = null, config = null) {
    const scope = dlPlaybackScope(scopeId);
    if (!frames.length) return;
    const kind = loopId.startsWith(`${scopeId}:effect:`) ? "effect" : "scene";
    this._playbackCommand(scopeId, loopId, "turn_on", {
      entity_id: scope ? "script.decentralight_playback_control" : `script.decentralight_${kind}_loop_start`,
      variables: {
        scope,
        frames,
        ...(dlSmoothRoomScene(scopeId, loopId.split(":scene:")[1]) ? { palette_cycle_length: frames.length } : {}),
        scene_key: loopId,
        keep_manual_colors: keepManualColors,
        preserve_brightness: true,
        respect_power: true,
        colorloop_members: nativeMembers,
        ...(nativeEffect ? { native_effect_name: nativeEffect } : {}),
        ...dlNativeEffectSettings(config, nativeEffect),
        delay_ms: DECENTRALIGHT_SCENE_LOOP_MS,
        command_delay_ms: loopId === this._effectLoopId(scopeId, "prism") ? 0 : this._serverLoopCommandDelayMs(frames),
      },
    });
  }

  toggleSceneLoop(config, sceneConfig, options = {}) {
    if (!config || !sceneConfig || !this.hass) {
      return;
    }
    const scene = dlNormalizeSceneRecipe(sceneConfig);
    const scope = this.scopes.get(config.entity) || this._scopeFromConfig(config);
    const members = this._orderedSceneMembers(config, scope.members || [], options);
    if (!members.length) {
      return;
    }
    const nativeSceneEffect = this._nativeSceneEffectMembers(config, scene, members);
    const nativeEffectMemberSet = new Set(nativeSceneEffect.members);
    const loopMembers = members.filter((entityId) => !nativeEffectMemberSet.has(entityId));
    const loopId = this._sceneLoopId(scope.id, scene.key || scene.name);
    if (this._activePlayback(scope.id) === loopId) {
      this.stopScopeSceneLoops(scope.id);
      return;
    }
    const frames = this._sceneLoopFrames(config, scene, loopMembers, { ...options, transition: DECENTRALIGHT_SCENE_LOOP_TRANSITION });
    this._startServerLoop(loopId, scope.id, frames, nativeSceneEffect.members);
    this._markSelection(scope.id, {
      type: "scene", key: this._selectionKey("scene", scene.key || scene.name), name: scene.name,
    });
    this._scheduleNotify(false);
  }

  toggleEffectLoop(config, value, members = [], options = {}) {
    if (!config || !value || !this.hass) {
      return;
    }
    const wanted = dlEffectValue(value);
    if (!dlEffectAllowed(wanted)) {
      return;
    }
    const scope = this.scopes.get(config.entity) || this._scopeFromConfig(config);
    const rawMembers = dlUnique((members.length ? members : scope.members || [])
      .filter((entityId) => entityId && entityId.startsWith("light.")));
    const orderedMembers = this._orderedSceneMembers(config, rawMembers, options);
    if (!orderedMembers.length) {
      return;
    }
    const loopId = this._effectLoopId(scope.id, wanted);
    if (this._activePlayback(scope.id) === loopId) {
      this.stopScopeSceneLoops(scope.id);
      return;
    }
    this._playRoomEffect(config, scope.id, wanted, orderedMembers, options);
  }

  _playRoomEffect(config, scopeId, wanted, members, options, keepManualColors = false) {
    if (wanted === "cosmos" && dlPlaybackScope(scopeId, this)) {
      const sceneKey = this._effectLoopId(scopeId, wanted);
      this._playbackCommand(scopeId, sceneKey, "decentralight_cosmos_control", { request: {
        scope: dlPlaybackScope(scopeId, this), scene_key: sceneKey, colorloop_members: members, keep_manual_colors: keepManualColors,
      } });
      this._markSelection(scopeId, { type: "effect", key: this._selectionKey("effect", wanted), value: wanted, name: "Cosmos" });
      this._scheduleNotify(false);
      return;
    }
    const variation = dlFlameVariation(wanted);
    const effect = variation?.base || wanted;
    if (variation) {
      config = { ...config, native_effect_parameters: { [effect]: dlFlameSettings(config, effect, variation.colors[0]) } };
    }
    const native = DECENTRALIGHT_NATIVE_FIRST_EFFECTS.has(effect) && !!dlPlaybackScope(scopeId);
    const awaitingList = id => {
      const lamp = this.hass.states[id];
      return (variation || effect === "colorloop") &&
        (lamp?.attributes.effect_list == null || (lamp.state === "off" && !lamp.attributes.effect_list.length));
    };
    const nativeMembers = native ? members.filter(id => dlMaySupportEffect(this.hass.states[id], effect, config) ||
      awaitingList(id)) : [];
    const nativeSet = new Set(nativeMembers);
    const provisional = new Set(nativeMembers.filter(id => !this.hass.states[id] ||
      ["unknown", "unavailable"].includes(this.hass.states[id].state) ||
      awaitingList(id)));
    const nativeOnly = DECENTRALIGHT_NATIVE_ONLY_EFFECTS.has(effect);
    const simulated = nativeOnly ? [] : members.filter(id =>
      (!nativeSet.has(id) || provisional.has(id)) &&
      (effect !== "colorloop" || provisional.has(id) || this._lightSupportsColor(id)));
    if (!nativeMembers.length && !simulated.length) return;
    const frames = simulated.length ? this._effectLoopFrames(config, effect, simulated,
      { ...options, provisional, transition: DECENTRALIGHT_EFFECT_LOOP_TRANSITION }) : [{ commands: [] }];
    for (const frame of frames) {
      for (const command of frame.commands) {
        if (provisional.has(command.entity_id)) command.fallback_for = wanted;
      }
    }
    this._startServerLoop(this._effectLoopId(scopeId, wanted), scopeId, frames, nativeMembers,
      keepManualColors, nativeMembers.length ? effect : null, config);
    this._markSelection(scopeId, { type: "effect", key: this._selectionKey("effect", wanted), value: wanted, name: dlTitle(wanted) });
    this._scheduleNotify(false);
  }

  _scopeStillUsed(scopeId) {
    let used = false;
    this.cards.forEach((other) => {
      if (other._dlScopeId === scopeId) {
        used = true;
      }
    });
    return used;
  }

  ingestHass(hass) {
    if (!hass) {
      return;
    }
    this.hass = hass;
    this._refreshDynamicMembers();
    const now = Date.now();
    // Watchdog: if a brightness gesture never received its pointerup (the HA
    // mobile webview can drop pointer events during scroll negotiation), the
    // gesture would otherwise freeze every overlapping scope forever. A live
    // drag refreshes startedAt on every move, so only a truly abandoned gesture
    // expires here and lets reconciliation resume.
    if (this.activeGesture && now - (this.activeGesture.startedAt || 0) > DECENTRALIGHT_GESTURE_MAX_MS) {
      this.activeGesture = null;
    }
    // Keep a released gesture's last queued move subject to subsequent HA power updates.
    const gestures = new Set([...this.pendingSliderCalls.values()].map(call => call.gesture));
    if (this.activeGesture) gestures.add(this.activeGesture);
    for (const gesture of gestures) {
      const members = new Set(this._sliderMembers(this.scopes.get(gesture.scopeId)));
      for (const id of gesture.startLevels.keys()) {
        if (!members.has(id) || this._sliderLevel(id) === null) gesture.startLevels.delete(id);
      }
    }
    let changed = false;
    this._allKnownMembers().forEach((entityId) => {
      // Echo-vs-external: a held member is suppressed until HA confirms the
      // command using HA's own last_updated baseline. If a fixed gesture reaches
      // its safety ceiling first, keep the commanded optimistic value and ignore
      // pre-command HA echoes rather than reintroducing stale partial averages.
      const memberHold = this.localHoldByEntity.get(entityId);
      if (this._sliderLevel(entityId) === null) {
        if (memberHold?.slider) {
          this.localHoldByEntity.delete(entityId);
          this.memberCommandByEntity.delete(entityId);
          this.ignoreBeforeByEntity.delete(entityId);
          changed = this._readMemberFromHass(entityId) || changed;
          return;
        }
      }
      if (memberHold) {
        if (this._memberConfirmsCommand(entityId)) {
          this.localHoldByEntity.delete(entityId);
        } else {
          const until = memberHold && typeof memberHold === "object" ? memberHold.until : memberHold;
          const fixed = memberHold && typeof memberHold === "object" && memberHold.fixed;
          if (fixed && until <= now) {
            this._applyHeldFallback(entityId, memberHold);
            this.localHoldByEntity.delete(entityId);
            if (Number.isFinite(memberHold.baselineUpdatedAt)) {
              this.ignoreBeforeByEntity.set(entityId, memberHold.baselineUpdatedAt);
            }
            changed = true;
            return;
          }
          if (until > now) {
            return;
          }
          this.localHoldByEntity.delete(entityId);
        }
      } else if (this._ignoreStaleState(entityId)) {
        return;
      }
      changed = this._readMemberFromHass(entityId) || changed;
    });
    const frozen = this.activeGesture && this.activeGesture.frozenScopes;
    this.scopes.forEach((scope) => {
      if (!this.displayStateByScope.has(scope.id)) {
        this._seedScopeFromHass(scope);
        changed = true;
        return;
      }
      // The actively dragged scope and every scope overlapping the active gesture
      // stay frozen for the whole gesture, so parents never hunt under your finger.
      if (this._activeScopeId() === scope.id || (frozen && frozen.has(scope.id))) {
        return;
      }
      const next = this._stateFromGraph(scope);
      // Brightness gestures freeze aggregate scope displays for the whole local
      // echo window. Group/zone HA echoes arrive member-by-member, and early
      // release lets those partial averages sway the visible slider after the
      // finger lifts.
      const scopeHold = this._scopeHold(scope.id, now);
      if (scopeHold) {
        if (scopeHold.fixed) {
          if (this._scopeHoldMembersConfirmed(scopeHold)) {
            this.localHoldByScope.delete(scope.id);
          } else if (scopeHold.expired) {
            this._applyScopeHoldFallback(scope.id, scopeHold);
            this.localHoldByScope.delete(scope.id);
            changed = true;
            return;
          } else {
            return;
          }
        } else if (!scopeHold.expired && !this._stateMatches(this.displayStateByScope.get(scope.id), next)) {
          return;
        }
        this.localHoldByScope.delete(scope.id);
      }
      changed = this._setScopeState(scope.id, next) || changed;
    });
    if (changed) {
      this._scheduleExternalNotify();
    }
  }

  _memberConfirmsCommand(entityId) {
    const optimistic = this.memberState.get(entityId);
    const state = this.hass && this.hass.states[entityId];
    if (!optimistic || !state) {
      return false;
    }
    const hold = this.localHoldByEntity.get(entityId);
    const baselineUpdatedAt = hold && typeof hold === "object" ? hold.baselineUpdatedAt : 0;
    const updatedAt = this._haUpdatedAt(entityId);
    if (baselineUpdatedAt && Number.isFinite(updatedAt) && updatedAt <= baselineUpdatedAt) {
      return false;
    }
    const haOn = state.state === "on";
    if (haOn !== !!optimistic.on) {
      return false;
    }
    if (!haOn) {
      return true;
    }
    const haPercent = dlBrightnessToPercent((state.attributes || {}).brightness, optimistic.brightness || 100);
    return Math.abs(haPercent - (optimistic.brightness || 100)) <= DECENTRALIGHT_COMMAND_CONFIRM_TOLERANCE;
  }

  _haUpdatedAt(entityId) {
    const state = this.hass && this.hass.states[entityId];
    const updatedAt = state ? Date.parse(state.last_updated || state.last_changed || "") : NaN;
    return Number.isFinite(updatedAt) ? updatedAt : 0;
  }

  _ignoreScopeDisplayEchoes(scopeIds) {
    dlUnique(scopeIds).forEach((scopeId) => {
      const scope = this.scopes.get(scopeId);
      const baseline = scope && scope.displayEntity ? this._haUpdatedAt(scope.displayEntity) : 0;
      if (baseline > 0) {
        this.ignoreBeforeByEntity.set(scope.displayEntity, baseline);
      }
    });
  }

  _ignoreStaleState(entityId) {
    const baseline = this.ignoreBeforeByEntity.get(entityId);
    if (!baseline) {
      return false;
    }
    const updatedAt = this._haUpdatedAt(entityId);
    if (updatedAt && updatedAt > baseline) {
      this.ignoreBeforeByEntity.delete(entityId);
      return false;
    }
    return true;
  }

  _applyHeldFallback(entityId, hold) {
    if (!hold || typeof hold !== "object" || !hold.fallbackState) {
      return;
    }
    const previous = this.memberState.get(entityId) || {};
    this.memberState.set(entityId, {
      ...previous,
      ...hold.fallbackState,
      unavailable: false,
    });
  }

  _nextCommandGeneration() {
    this._commandGeneration += 1;
    return this._commandGeneration;
  }

  _recordMemberCommand(entityId, generation, sourceScopeId, commandedState, options = {}) {
    if (!entityId || !generation || !commandedState) {
      return;
    }
    const previousCommand = this.memberCommandByEntity.get(entityId);
    const nextGeneration = Math.max(previousCommand ? previousCommand.generation || 0 : 0, generation);
    this.memberCommandByEntity.set(entityId, {
      generation: nextGeneration,
      sourceScopeId,
      preCommandState: previousCommand && previousCommand.generation === nextGeneration
        ? previousCommand.preCommandState
        : dlStateSnapshot(this.memberState.get(entityId)),
      commandedState: dlStateSnapshot(commandedState),
      compareRgb: !!options.compareRgb,
      compareColorTemp: !!options.compareColorTemp,
      issuedAt: Date.now(),
      stableCandidate: previousCommand && previousCommand.generation === nextGeneration ? previousCommand.stableCandidate : null,
      stableSince: previousCommand && previousCommand.generation === nextGeneration ? previousCommand.stableSince : 0,
    });
  }

  _statesEquivalent(a, b, options = {}) {
    if (!a || !b) {
      return false;
    }
    if (!!a.on !== !!b.on) {
      return false;
    }
    if (Math.abs((a.brightness || 0) - (b.brightness || 0)) > DECENTRALIGHT_ECHO_MATCH_TOLERANCE) {
      return false;
    }
    if (options.compareRgb) {
      if (!Array.isArray(a.reportedRgb)) {
        return false;
      }
      const aRgb = dlSafeRgb(a.reportedRgb);
      const bRgb = dlSafeRgb(b.rgb);
      for (let index = 0; index < 3; index += 1) {
        if (Math.abs(aRgb[index] - bRgb[index]) > DECENTRALIGHT_RGB_MATCH_TOLERANCE) {
          return false;
        }
      }
    }
    if (options.compareColorTemp) {
      const aTemp = Number.isFinite(Number(a.reportedColorTempKelvin)) ? Number(a.reportedColorTempKelvin) : NaN;
      const bTemp = Number.isFinite(Number(b.colorTempKelvin)) ? Number(b.colorTempKelvin) : Number(b.reportedColorTempKelvin);
      if (!Number.isFinite(aTemp) || !Number.isFinite(bTemp)) {
        return false;
      }
      if (Math.abs(aTemp - bTemp) > DECENTRALIGHT_COLOR_TEMP_MATCH_TOLERANCE) {
        return false;
      }
    }
    return true;
  }

  _stateMatches(a, b) {
    if (!a || !b) {
      return false;
    }
    if (!!a.on !== !!b.on) {
      return false;
    }
    return Math.abs((a.brightness || 0) - (b.brightness || 0)) <= DECENTRALIGHT_ECHO_MATCH_TOLERANCE;
  }

  scope(scopeId) {
    return this.scopes.get(scopeId);
  }

  state(scopeId) {
    const scope = this.scopes.get(scopeId);
    if (!scope) {
      return null;
    }
    if (!this.displayStateByScope.has(scopeId)) {
      this._seedScopeFromHass(scope);
    }
    const state = this.displayStateByScope.get(scopeId);
    return {
      ...state,
      dragging: this._activeScopeId() === scopeId,
    };
  }

  beginBrightness(scopeId) {
    const scope = this.scopes.get(scopeId);
    if (!scope) {
      return false;
    }
    if (this.activeGesture && this.activeGesture.scopeId !== scopeId) {
      return false;
    }
    const startLevels = new Map();
    for (const id of this._sliderMembers(scope)) {
      const raw = this._sliderLevel(id);
      if (raw !== null) {
        const hold = this.localHoldByEntity.get(id);
        startLevels.set(id, hold?.slider && hold.until > Date.now() ? hold.slider : raw);
      }
    }
    if (!startLevels.size) return false;
    const members = [...startLevels.keys()];
    const zoneControl = Boolean(scope.isZone);
    const frozenScopes = new Set(this._affectedScopeIds(members));
    this._zonePeerScopeIds(scope).forEach((peerScopeId) => frozenScopes.add(peerScopeId));
    this.activeGesture = {
      type: "brightness",
      scopeId,
      startLevels,
      startPercent: dlAverage([...startLevels.values()].map(raw => dlBrightnessToPercent(raw, 1))),
      frozenScopes,
      generation: this._nextCommandGeneration(),
      lastCommitAt: 0,
      startedAt: Date.now(),
      zoneControl,
      commitTimer: 0,
    };
    this.activeGesture.percent = this.activeGesture.startPercent;
    // Each new gesture may correct a stale lamp report, even at the displayed level.
    this.activeGesture.lastSentPercent = null;
    return true;
  }

  updateBrightness(scopeId, percent, immediate = false) {
    const gesture = this.activeGesture;
    if (!gesture || gesture.type !== "brightness" || gesture.scopeId !== scopeId) {
      return;
    }
    const nextPercent = dlClamp(Math.round(percent), 1, 100);
    gesture.percent = nextPercent;
    gesture.startedAt = Date.now();
    this._previewSlider(gesture);
    this._commitBrightness(gesture, immediate);
  }

  finishBrightness(scopeId, percent) {
    const gesture = this.activeGesture;
    if (!gesture || gesture.type !== "brightness" || gesture.scopeId !== scopeId) {
      return;
    }
    const finalPercent = dlClamp(Math.round(percent ?? gesture.percent), 1, 100);
    this.updateBrightness(scopeId, finalPercent, true);
    this.activeGesture = null;
    this._applyGraphToAffectedScopes([...gesture.startLevels.keys()]);
    this._scheduleNotify(false);
  }

  toggleScope(scopeId) {
    const scope = this.scopes.get(scopeId);
    if (!scope || !this.hass) {
      return;
    }
    const current = this.state(scopeId);
    const nextOn = !(current && current.on);
    const members = scope.members.length ? scope.members : [scope.controlTarget];
    const brightness = current && current.brightness ? current.brightness : 100;
    const generation = this._nextCommandGeneration();
    members.forEach((entityId) => {
      const previous = this.memberState.get(entityId) || {};
      const memberBrightness = previous.lastOnBrightness || previous.brightness || brightness;
      // Do not fabricate a uniform group brightness onto every member; turning a
      // group on with `light.turn_on` (no brightness) restores each bulb's own
      // last level, so keep each member's prior brightness for an honest
      // optimistic display and let the real per-bulb average settle in.
      const next = {
        ...previous,
        on: nextOn,
        brightness: memberBrightness,
        lastOnBrightness: memberBrightness,
        rgb: previous.rgb || (current && current.rgb) || [103, 124, 255],
        unavailable: false,
      };
      this._recordMemberCommand(entityId, generation, scope.id, next);
      this.memberState.set(entityId, next);
    });
    const affectedScopeIds = this._affectedScopeIds(members);
    this._ignoreScopeDisplayEchoes(affectedScopeIds);
    this._applyGraphToAffectedScopes(members);
    this._holdLocal(members, [], {
      fixedEntities: true,
      fallbackState: {
        on: nextOn,
        brightness,
        rgb: current && current.rgb ? current.rgb : [103, 124, 255],
      },
      generation,
      sourceScopeId: scope.id,
    });
    this._holdAffectedScopeDisplays(members, affectedScopeIds);
    this._callService("light", nextOn ? "turn_on" : "turn_off", {
      entity_id: scope.controlTarget,
    });
  }

  setLightBrightness(entityId, percent) {
    if (this._sliderLevel(entityId) === null) return;
    const scope = [...this.scopes.values()].find(s => this._sliderMembers(s).includes(entityId));
    if (!scope) return;
    const brightness = dlClamp(Math.round(percent), 1, 100);
    const previous = this.memberState.get(entityId) || {};
    const generation = this._nextCommandGeneration();
    const next = {
      ...previous,
      on: true,
      brightness,
      lastOnBrightness: brightness,
      rgb: previous.rgb || [103, 124, 255],
      unavailable: false,
    };
    this._recordMemberCommand(entityId, generation, null, next);
    this.memberState.set(entityId, next);
    const affectedScopeIds = this._affectedScopeIds([entityId]);
    this._holdLocal([entityId], affectedScopeIds);
    this._applyGraphToAffectedScopes([entityId]);
    this._holdAffectedScopeDisplays([entityId], affectedScopeIds);
    if (this.hass?.states?.["script.decentralight_room_slider_brightness"]) {
      this._callService("script", "decentralight_room_slider_brightness", {
        room_group: scope.memberGroup,
        levels: [{ entity_id: entityId, brightness: dlPercentToBrightness(brightness) }],
      });
    } else {
      this._callService("light", "turn_on", {
        entity_id: entityId,
        brightness: dlPercentToBrightness(brightness),
        transition: 0,
      });
    }
  }

  setLightColor(entityId, rgb) {
    if (!this._lampOn(entityId)) return;
    const color = dlSafeRgb(rgb);
    const previous = this.memberState.get(entityId) || {};
    const generation = this._nextCommandGeneration();
    const next = {
      ...previous,
      on: true,
      brightness: previous.brightness || previous.lastOnBrightness || 100,
      lastOnBrightness: previous.lastOnBrightness || previous.brightness || 100,
      rgb: color,
      unavailable: false,
    };
    this._recordMemberCommand(entityId, generation, null, next, { compareRgb: true });
    this.memberState.set(entityId, next);
    const affectedScopeIds = this._affectedScopeIds([entityId]);
    this._holdLocal([entityId], affectedScopeIds);
    this._applyGraphToAffectedScopes([entityId]);
    this._holdAffectedScopeDisplays([entityId], affectedScopeIds);
    if (this.hass?.states?.["script.decentralight_scene_lamp_adjust"]) {
      this._callService("script", "decentralight_scene_lamp_adjust", { lamp: entityId, manual_color: true, look: { rgb_color: color } });
    } else {
      this._callService("light", "turn_on", { entity_id: entityId, rgb_color: color, transition: 0 });
    }
  }

  toggleLight(entityId) {
    if (!entityId) {
      return;
    }
    const current = this.memberState.get(entityId);
    const nextOn = !(current && current.on);
    const generation = this._nextCommandGeneration();
    const next = {
      ...(current || {}),
      on: nextOn,
      brightness: current && (current.lastOnBrightness || current.brightness) ? (current.lastOnBrightness || current.brightness) : 100,
      lastOnBrightness: current && (current.lastOnBrightness || current.brightness) ? (current.lastOnBrightness || current.brightness) : 100,
      rgb: current && current.rgb ? current.rgb : [103, 124, 255],
      unavailable: false,
    };
    this._recordMemberCommand(entityId, generation, null, next);
    this.memberState.set(entityId, next);
    const affectedScopeIds = this._affectedScopeIds([entityId]);
    this._holdLocal([entityId], affectedScopeIds);
    this._applyGraphToAffectedScopes([entityId]);
    this._holdAffectedScopeDisplays([entityId], affectedScopeIds);
    this._callService("light", nextOn ? "turn_on" : "turn_off", {
      entity_id: entityId,
    });
  }

  setLightTemperature(entityId, kelvin) {
    if (!this._lampOn(entityId)) return;
    const temperature = dlClamp(Math.round(kelvin), 2000, 6500);
    const rgb = dlKelvinToRgb(temperature);
    const previous = this.memberState.get(entityId) || {};
    const generation = this._nextCommandGeneration();
    const next = {
      ...previous,
      on: true,
      brightness: previous.brightness || previous.lastOnBrightness || 100,
      lastOnBrightness: previous.lastOnBrightness || previous.brightness || 100,
      rgb,
      colorTempKelvin: temperature,
      unavailable: false,
    };
    this._recordMemberCommand(entityId, generation, null, next, { compareColorTemp: true });
    this.memberState.set(entityId, next);
    const affectedScopeIds = this._affectedScopeIds([entityId]);
    this._holdLocal([entityId], affectedScopeIds);
    this._applyGraphToAffectedScopes([entityId]);
    this._holdAffectedScopeDisplays([entityId], affectedScopeIds);
    if (this.hass?.states?.["script.decentralight_scene_lamp_adjust"]) {
      this._callService("script", "decentralight_scene_lamp_adjust", { lamp: entityId, manual_color: true, look: { color_temp_kelvin: temperature } });
    } else {
      this._callService("light", "turn_on", { entity_id: entityId, color_temp_kelvin: temperature, transition: 0 });
    }
  }

  selectScene(config, sceneConfig, options = {}) {
    if (!config || !sceneConfig || !this.hass) return;
    const scene = dlNormalizeSceneRecipe(sceneConfig);
    if (!this.isSceneLoopActive(config.entity, scene.key)) {
      this.toggleSceneLoop(config, sceneConfig, options);
    }
  }

  reapplySceneLayout(config, sceneConfig, options) {
    const scene = dlNormalizeSceneRecipe(sceneConfig);
    const scope = this.scopes.get(config.entity);
    if (!scope) return;
    const { members: native } = this._nativeSceneEffectMembers(config, scene, scope.members);
    const regular = scope.members.filter(id => !native.includes(id));
    const loopId = this._sceneLoopId(scope.id, scene.key);
    if (this.isSceneLoopActive(scope.id, scene.key)) {
      const frames = this._sceneLoopFrames(config, scene, regular, options);
      this._startServerLoop(loopId, scope.id, frames, native, true);
    } else {
      if (!["galaxy", "tropical twilight", "savanna sunset"].includes(scene.key)) for (const cmd of this._sceneLoopFrameCommands(config, scene, regular, 0, options)) {
        if (cmd.mode !== "brightness" && this._lampOn(cmd.entity_id)) {
          this._callService("script", "decentralight_scene_lamp_adjust", { lamp: cmd.entity_id, look: cmd });
        }
      }
    }
  }

  _orderedSceneMembers(config, members, options = {}) {
    const explicitOrder = dlNormalizeEntityList(options.lightOrder);
    const memberSet = new Set(members);
    if (explicitOrder.length) {
      const orderedFromOption = explicitOrder.filter((entityId) => memberSet.has(entityId));
      const seenFromOption = new Set(orderedFromOption);
      members.forEach((entityId) => {
        if (!seenFromOption.has(entityId)) {
          orderedFromOption.push(entityId);
        }
      });
      return orderedFromOption;
    }
    const storedOrder = this._storedLightOrder(config.light_order_entity, members);
    if (storedOrder) {
      return storedOrder;
    }
    const configuredOrder = dlNormalizeEntityList(config.scene_layout || config.color_order || config.light_order || config.lights);
    if (!configuredOrder.length) {
      return members.slice();
    }
    const ordered = configuredOrder.filter((entityId) => memberSet.has(entityId));
    const seen = new Set(ordered);
    members.forEach((entityId) => {
      if (!seen.has(entityId)) {
        ordered.push(entityId);
      }
    });
    return ordered;
  }

  _helperText(entityId) {
    if (!entityId || !this.hass) {
      return "";
    }
    const state = this.hass.states[entityId];
    const value = state && typeof state.state === "string" ? state.state.trim() : "";
    return ["unknown", "unavailable"].includes(value) ? "" : value;
  }

  _storedLightOrder(entityId, members) {
    const raw = this._helperText(entityId);
    return dlStoredLightOrderFromText(raw, members);
  }

  _mapPositionsForConfig(config, members, options = {}) {
    if (options.mapPositions instanceof Map) {
      const positions = dlDefaultMapPositions(members);
      options.mapPositions.forEach((position, entityId) => {
        if (members.includes(entityId)) {
          positions.set(entityId, dlNormalizeMapPosition(position, 0, members.length));
        }
      });
      return positions;
    }
    const raw = this._helperText(config.light_order_entity);
    if (!String(raw || "").trim().startsWith("p:")) {
      return null;
    }
    return dlMapPositions(members, raw);
  }

  _sceneRgbByEntity(config, scene, members, options = {}) {
    const result = new Map();
    const phase = Math.round(Number(options.phase) || 0);
    const rotating = !!options.keepLoop;
    const positions = this._mapPositionsForConfig(config, members, options);
    if (!positions) {
      const colors = this._sceneRgbColors(scene, members.length, phase, rotating);
      members.forEach((entityId, index) => result.set(entityId, colors[index % colors.length]));
      return result;
    }
    if (scene.spread === "wheel") {
      const start = dlWheelStart(scene, phase);
      const angleByEntity = dlWheelAnglesByEntity(members, positions);
      members.forEach((entityId, index) => {
        const position = positions.get(entityId) || dlDefaultMapPosition(index, members.length);
        const radius = dlMapRadius(position);
        const angleDegrees = angleByEntity.has(entityId)
          ? angleByEntity.get(entityId)
          : (dlMapAngle(position) * 180 / Math.PI);
        const heightShift = (dlMapValue(position, "z") - 50) * 0.72;
        const saturation = dlClamp(0.5 + (radius * 0.28), 0.5, 0.78);
        result.set(entityId, dlHsvToRgb(start + angleDegrees + heightShift, saturation, 1));
      });
      return result;
    }
    const palette = scene.colors.map((color) => {
      const rgb = dlHexToRgb(color);
      return rotating ? dlLiftRgb(rgb) : rgb;
    });
    // Assign the saved room layout once. Rotating the assignment during scoring changes lamp order.
    const stable = rotating && dlSmoothRoomScene(config.entity, scene.key);
    const indexByEntity = dlSpatialPaletteIndexes(members, positions, palette.length, stable ? 0 : phase);
    members.forEach((entityId, index) => {
      const paletteIndex = indexByEntity.has(entityId) ? indexByEntity.get(entityId) : index % palette.length;
      result.set(entityId, palette[(paletteIndex + (stable ? phase : 0)) % palette.length].slice());
    });
    return result;
  }

  _sceneRgbColors(scene, memberCount, phase = 0, rotating = false) {
    const count = Math.max(1, memberCount || scene.colors.length || 1);
    if (scene.spread === "wheel") {
      const start = dlWheelStart(scene, phase);
      return Array.from({ length: count }, (_, index) => {
        const colorAngle = start + index * 360 / count;
        return dlHsvToRgb(colorAngle, 0.55, 1);
      });
    }
    const colors = scene.colors.map((color) => dlHexToRgb(color));
    const ordered = phase ? colors.map((_, index) => colors[(index + phase) % colors.length]) : colors;
    if (!rotating) {
      return ordered;
    }
    // Every rotation frame -- including the first one at phase 0 -- holds a
    // brightness floor so near-black palette colors read as dim color, not as
    // the light switching off. Static (one-tap) apply stays raw above.
    return ordered.map((rgb) => dlLiftRgb(rgb));
  }

  _lightSupportsColor(entityId) {
    const attributes = ((this.hass && this.hass.states[entityId]) || {}).attributes || {};
    const modes = (attributes.supported_color_modes || []).map((mode) => String(mode).toLowerCase());
    if (modes.length) {
      return modes.some((mode) => ["rgb", "rgbw", "rgbww", "hs", "xy"].includes(mode));
    }
    return Array.isArray(attributes.rgb_color);
  }

  _lightSupportsColorTemp(entityId) {
    const attributes = ((this.hass && this.hass.states[entityId]) || {}).attributes || {};
    const modes = (attributes.supported_color_modes || []).map((mode) => String(mode).toLowerCase());
    if (modes.length) {
      return modes.includes("color_temp");
    }
    return Number.isFinite(Number(attributes.min_color_temp_kelvin))
      || Number.isFinite(Number(attributes.max_color_temp_kelvin));
  }

  async applyBasePreset(config) {
    if (!config || !this.hass) {
      return;
    }
    const preset = dlNormalizeBasePreset(config.base_preset);
    if (!preset) {
      return;
    }
    const scope = this.scopes.get(config.entity) || this._scopeFromConfig(config);
    const stopping = this.stopScopeSceneLoops(scope.id);
    if (stopping) await stopping;
    const members = this._sliderMembers(scope).filter(id => this._sliderLevel(id) !== null);
    const rgb = dlKelvinToRgb(preset.colorTempKelvin);
    const generation = this._nextCommandGeneration();
    const colorTempMembers = [];
    members.forEach((entityId) => {
      const previous = this.memberState.get(entityId) || {};
      const supportsColorTemp = this._lightSupportsColorTemp(entityId);
      if (supportsColorTemp) {
        colorTempMembers.push(entityId);
      }
      const next = {
        ...previous,
        on: true,
        brightness: preset.brightnessPct,
        lastOnBrightness: preset.brightnessPct,
        rgb: supportsColorTemp ? rgb : (previous.rgb || [103, 124, 255]),
        colorTempKelvin: supportsColorTemp ? preset.colorTempKelvin : previous.colorTempKelvin,
        unavailable: false,
      };
      this._recordMemberCommand(entityId, generation, scope.id, next, { compareColorTemp: supportsColorTemp });
      this.memberState.set(entityId, next);
    });
    const affectedScopeIds = this._affectedScopeIds(members);
    this._applyGraphToAffectedScopes(members);
    this._holdAffectedScopeDisplays(members, affectedScopeIds);
    if (members.length) {
      this._callService("script", "decentralight_room_slider_brightness", {
        room_group: scope.memberGroup,
        levels: members.map(entity_id => ({ entity_id, brightness: dlPercentToBrightness(preset.brightnessPct) })),
      });
    }
    for (const lamp of colorTempMembers) {
      this._callService("script", "decentralight_scene_lamp_adjust", { static_scope: dlPlaybackScope(scope.id), lamp, look: { color_temp_kelvin: preset.colorTempKelvin } });
    }
    this._markSelection(scope.id, {
      type: "base",
      key: this._selectionKey("base", preset.name),
      name: preset.name,
    });
  }

  applyEffect(entityId, value, lamp = entityId, staticScope = null, config = null) {
    const cosmos = dlEffectValue(value) === "cosmos";
    const adjust = data => cosmos ? this._callService("script", "decentralight_cosmos_control", { request: data })
      : this._callService("script", "decentralight_scene_lamp_adjust", data);
    if (cosmos && this.individualCosmosActive(lamp)) {
      adjust({ lamp, pause_solo_cosmos: true, look: {} });
      return;
    }
    if (dlEffectValue(value) === "enchant" && this.individualEnchantActive(lamp)) {
      this._callService("script", "decentralight_scene_lamp_adjust", { lamp, pause_individual_enchant: true });
      return;
    }
    if (!value || !this._lampOn(lamp)) return;
    const scopeData = { ...dlNativeEffectSettings(config, value), ...(staticScope ? { static_scope: staticScope } : {}) };
    if (entityId.startsWith("select.")) {
      adjust({ ...scopeData, lamp, effect_select: entityId, option: value });
      return;
    }
    const options = this.hass.states[lamp].attributes.effect_list || [];
    const effect = cosmos && this._lightSupportsColor(lamp) ? "cosmos" :
      options.find(option => dlEffectValue(option) === dlEffectValue(value));
    if (effect) adjust({ ...scopeData, lamp, manual_color: true, look: { effect } });
  }

  individualEnchantActive(lamp) {
    return !!this.hass?.states["group.decentralight_individual_native_enchant"]?.attributes.entity_id?.includes(lamp);
  }

  individualCosmosActive(lamp) {
    const states = this.hass?.states || {};
    const marker = states["group.decentralight_effect_" + lamp.split(".")[1]]?.attributes.friendly_name || "";
    return marker.startsWith("individual:cosmos|") && states[lamp]?.state === "on" &&
      states["script.decentralight_individual_cosmos"]?.state === "on" &&
      Date.parse(marker.split("|")[2]) === Date.parse(states[lamp].last_changed);
  }

  async applyEffectToMembers(members, value, sourceScopeId = null, config = null, options = {}) {
    if (!value || !this.hass) return;
    const lights = dlUnique((members || []).filter(id => id?.startsWith("light.")));
    const ordered = config ? this._orderedSceneMembers(config, lights, options) : lights;
    if (!ordered.length) return;
    const wanted = dlEffectValue(value);
    if (sourceScopeId && this.isEffectLoopActive(sourceScopeId, wanted)) {
      if (options.refreshLayout) {
        this._playRoomEffect(config, sourceScopeId, wanted, ordered, options, true);
      }
      return;
    }
    if (dlPlaybackScope(sourceScopeId) && (wanted === "cosmos" || DECENTRALIGHT_NATIVE_FIRST_EFFECTS.has(wanted) || dlFlameVariation(wanted))) {
      this._playRoomEffect(config, sourceScopeId, wanted, ordered, options);
      return;
    }
    const stopping = sourceScopeId && this.stopScopeSceneLoops(sourceScopeId);
    if (stopping) await stopping;
    if (!sourceScopeId || DECENTRALIGHT_NATIVE_ONLY_EFFECTS.has(wanted)) {
      for (const id of ordered) this.applyEffect(id, wanted, id, dlPlaybackScope(sourceScopeId), config);
    } else {
      const commands = this._effectLoopFrameCommands(config, wanted, ordered, 0, options);
      for (const look of commands) {
        if (look.mode !== "brightness" && this._lampOn(look.entity_id)) {
          this._callService("script", "decentralight_scene_lamp_adjust", { static_scope: dlPlaybackScope(sourceScopeId), lamp: look.entity_id, look });
        }
      }
    }
    if (sourceScopeId) {
      this._markSelection(sourceScopeId, { type: "effect", key: this._selectionKey("effect", wanted), value: wanted, name: dlTitle(wanted) });
    }
  }

  _effectRgbByEntity(config, value, members, options = {}) {
    const result = new Map();
    const phase = Math.round(Number(options.phase) || 0);
    if (value === "colorloop") {
      members.forEach((id, index) => result.set(id,
        dlHsvToRgb(360 * (phase / DECENTRALIGHT_SERVER_LOOP_FRAME_COUNT + index / members.length), 0.85, 1)));
      return result;
    }
    if (value === "prism") {
      const [roomColor] = dlEffectRgbColors(value, 1, phase);
      return new Map(members.map(entityId => [entityId, roomColor]));
    }
    const positions = config ? this._mapPositionsForConfig(config, members, options) : null;
    if (!positions) {
      const colors = dlEffectRgbColors(value, members.length, phase);
      members.forEach((entityId, index) => result.set(entityId, colors[index % colors.length]));
      return result;
    }
    const tile = dlEffectCatalogTile(value);
    const palette = ((tile && tile.colors) || dlEffectFallbackColors(value))
      .map((color) => dlLiftRgb(dlHexToRgb(color)));
    const indexByEntity = dlSpatialPaletteIndexes(members, positions, palette.length, phase);
    members.forEach((entityId, index) => {
      const paletteIndex = indexByEntity.has(entityId) ? indexByEntity.get(entityId) : index % palette.length;
      result.set(entityId, palette[paletteIndex % palette.length].slice());
    });
    return result;
  }

  _scopeFromConfig(config) {
    const memberGroup = config.group_entity || config.entity;
    const controlTarget = config.command_entity || config.group_entity || config.entity;
    const configuredLights = dlNormalizeEntityList(config.lights);
    const liveGroupMembers = dlNormalizeEntityList(
      this.hass?.states?.[memberGroup]?.attributes?.entity_id
      || this.hass?.states?.[controlTarget]?.attributes?.entity_id
    );
    const members = dlUnique(configuredLights.length ? configuredLights : liveGroupMembers);
    const fallbackMembers = members.length ? members : (controlTarget && controlTarget.startsWith("light.") ? [controlTarget] : []);
    const isZone = Boolean(config.is_zone) || (Array.isArray(config.area_id) && config.area_id.length > 1);
    return {
      id: config.entity,
      displayEntity: config.entity,
      controlTarget,
      memberGroup,
      configuredLights,
      members: fallbackMembers,
      playbackScope: dlPlaybackScope(config, this),
      isZone,
      gradientStrips: dlNormalizeEntityList(config.gradient_strips),
      name: config.name || config.entity,
      icon: config.icon || "mdi:lightbulb",
    };
  }

  _refreshDynamicMembers() {
    if (!this.hass) {
      return;
    }
    this.scopes.forEach((scope) => {
      if (scope.configuredLights && scope.configuredLights.length) {
        return;
      }
      const live = dlNormalizeEntityList(
        this.hass.states?.[scope.memberGroup]?.attributes?.entity_id
        || this.hass.states?.[scope.controlTarget]?.attributes?.entity_id
      );
      if (live.length) {
        scope.members = dlUnique(live);
      }
    });
  }

  _allKnownMembers() {
    const members = new Set();
    for (const scope of this.scopes.values()) {
      scope.members.forEach(id => members.add(id));
      this._sliderMembers(scope).forEach(id => members.add(id));
    }
    return Array.from(members);
  }

  _readMemberFromHass(entityId) {
    const state = this.hass && this.hass.states[entityId];
    if (!state) {
      return false;
    }
    const previous = this.memberState.get(entityId);
    const attributes = state.attributes || {};
    const on = state.state === "on";
    const level = this._enchantSliderLevel(entityId) ?? attributes.brightness;
    const brightness = on && level === 0 ? 1
      : dlBrightnessToPercent(level, previous ? previous.brightness : 100);
    const reportedColorTempKelvin = Number(attributes.color_temp_kelvin);
    const hasReportedColorTemp = Number.isFinite(reportedColorTempKelvin);
    const hasReportedRgb = Array.isArray(attributes.rgb_color);
    const reportedRgb = hasReportedRgb ? dlSafeRgb(attributes.rgb_color) : undefined;
    const next = {
      on,
      unavailable: state.state === "unavailable" || state.state === "unknown",
      brightness,
      lastOnBrightness: on ? brightness : (previous && previous.lastOnBrightness) || brightness,
      rgb: hasReportedRgb ? reportedRgb : dlSafeRgb(attributes.rgb_color, previous ? previous.rgb : [103, 124, 255]),
      reportedRgb,
      colorTempKelvin: hasReportedColorTemp ? reportedColorTempKelvin : (previous && previous.colorTempKelvin),
      reportedColorTempKelvin: hasReportedColorTemp ? reportedColorTempKelvin : undefined,
      friendlyName: attributes.friendly_name || entityId,
      icon: attributes.icon || "mdi:lightbulb",
      rawState: state.state,
    };
    const commandRecord = this.memberCommandByEntity.get(entityId);
    if (commandRecord && !this._memberEchoAdoptable(entityId, next, commandRecord)) {
      return false;
    }
    if (!previous || JSON.stringify(previous) !== JSON.stringify(next)) {
      this.memberState.set(entityId, next);
      return true;
    }
    return false;
  }

  _memberEchoAdoptable(entityId, next, commandRecord) {
    if (!commandRecord || !commandRecord.commandedState) {
      return true;
    }
    const now = Date.now();
    if (commandRecord.issuedAt && now - commandRecord.issuedAt >= DECENTRALIGHT_MEMBER_COMMAND_TTL_MS) {
      this.memberCommandByEntity.delete(entityId);
      return true;
    }
    const compareOptions = {
      compareRgb: !!commandRecord.compareRgb,
      compareColorTemp: !!commandRecord.compareColorTemp,
    };
    if (this._statesEquivalent(next, commandRecord.commandedState, compareOptions)) {
      this.memberCommandByEntity.delete(entityId);
      return true;
    }
    if (commandRecord.preCommandState && this._statesEquivalent(next, commandRecord.preCommandState, compareOptions)) {
      commandRecord.stableCandidate = null;
      commandRecord.stableSince = 0;
      this.memberCommandByEntity.set(entityId, commandRecord);
      return false;
    }
    if (commandRecord.stableCandidate && this._statesEquivalent(next, commandRecord.stableCandidate, compareOptions)) {
      if (now - (commandRecord.stableSince || now) >= DECENTRALIGHT_MEMBER_STABLE_MS) {
        this.memberCommandByEntity.delete(entityId);
        return true;
      }
      return false;
    }
    commandRecord.stableCandidate = dlStateSnapshot(next);
    commandRecord.stableSince = now;
    this.memberCommandByEntity.set(entityId, commandRecord);
    return false;
  }

  _seedScopeFromHass(scope) {
    scope.members.forEach((entityId) => this._readMemberFromHass(entityId));
    this._setScopeState(scope.id, this._stateFromGraph(scope));
  }

  _stateFromGraph(scope) {
    const previous = this.displayStateByScope.get(scope.id);
    const memberStates = scope.members.map((entityId) => this.memberState.get(entityId)).filter(Boolean);
    const onMembers = memberStates.filter((state) => state.on && !state.unavailable);
    const compositeState = this._ignoreStaleState(scope.displayEntity)
      ? null
      : this.hass && this.hass.states[scope.displayEntity];
    const compositeAttrs = (compositeState && compositeState.attributes) || {};
    const compositeOn = compositeState && compositeState.state === "on";
    const on = onMembers.length > 0 || compositeOn;
    const levels = [];
    for (const id of this._sliderMembers(scope)) {
      const raw = this._sliderLevel(id);
      if (raw !== null) levels.push(this.memberState.get(id)?.brightness ?? dlBrightnessToPercent(raw, 1));
    }
    const brightness = levels.length
      ? dlAverage(levels)
      : dlBrightnessToPercent(compositeAttrs.brightness, previous ? previous.brightness : 100);
    const rgb = onMembers.length
      ? dlAverageRgb(onMembers, previous ? previous.rgb : dlSafeRgb(compositeAttrs.rgb_color))
      : dlSafeRgb(compositeAttrs.rgb_color, previous ? previous.rgb : [103, 124, 255]);
    return {
      on,
      brightness: dlClamp(brightness || 100, 1, 100),
      rgb,
      unavailable: compositeState && compositeState.state === "unavailable",
    };
  }

  _setScopeState(scopeId, next) {
    const previous = this.displayStateByScope.get(scopeId);
    const merged = {
      on: !!next.on,
      brightness: dlClamp(Math.round(next.brightness || 100), 1, 100),
      rgb: dlSafeRgb(next.rgb),
      unavailable: !!next.unavailable,
    };
    if (!previous || JSON.stringify(previous) !== JSON.stringify(merged)) {
      this.displayStateByScope.set(scopeId, merged);
      return true;
    }
    return false;
  }

  _sliderMembers(scope) {
    const members = this.hass?.states[scope?.memberGroup]?.attributes?.entity_id;
    return Array.isArray(members) ? members : [];
  }

  _lampOn(id) {
    const state = this.hass?.states[id];
    return state?.state === "on" && !state.attributes?.entity_id &&
      this.memberCommandByEntity.get(id)?.commandedState?.on !== false;
  }

  _enchantSliderLevel(entityId) {
    const states = this.hass?.states;
    const opalBase = Number(states?.["group.decentralight_opal_base_" + entityId.slice(6)]?.attributes.friendly_name);
    if (Number.isInteger(opalBase) && opalBase >= 1 && opalBase <= 255) return opalBase;
    if (!states?.["group.decentralight_matched_enchant"]?.attributes.entity_id?.includes(entityId)) return null;
    const level = Number(states["group.decentralight_enchant_level_" + entityId.slice(6)]?.attributes.friendly_name);
    return Number.isInteger(level) && level >= 1 && level <= 255 ? level : null;
  }

  _sliderLevel(entityId) {
    // A local power-off can precede its HA echo while the user is already dragging.
    if (this.memberCommandByEntity.get(entityId)?.commandedState?.on === false) return null;
    const state = this.hass?.states[entityId];
    const attrs = state?.attributes;
    if (state?.state !== "on" || attrs?.entity_id) return null;
    if (!Number.isInteger(attrs?.brightness) || attrs.brightness < 0 || attrs.brightness > 255) return null;
    if (!Array.isArray(attrs.supported_color_modes) || !attrs.supported_color_modes.some(mode => DECENTRALIGHT_DIMMABLE_MODES.has(mode))) return null;
    return this._enchantSliderLevel(entityId) ?? attrs.brightness;
  }

  _previewSlider(gesture) {
    const { percent, startPercent, startLevels, scopeId } = gesture;
    const endpoint = percent > startPercent ? 100 : 1;
    const fraction = percent === startPercent ? 0 : (percent - startPercent) / (endpoint - startPercent);
    const endRaw = dlPercentToBrightness(endpoint);
    gesture.levels = [];
    for (const [id, raw] of startLevels) {
      if (this._sliderLevel(id) === null) {
        startLevels.delete(id);
        continue;
      }
      const brightness = percent === 100 ? 255 : dlClamp(Math.round(raw + (endRaw - raw) * fraction), 1, 255);
      gesture.levels.push({ entity_id: id, brightness });
      const previous = this.memberState.get(id);
      const level = dlBrightnessToPercent(brightness);
      const next = { ...previous, on: true, unavailable: false, brightness: level, lastOnBrightness: level };
      this._holdLocal([id], [], {
        fixedEntities: true, slider: brightness, fallbackState: next,
        generation: gesture.generation, sourceScopeId: scopeId,
      });
      this.memberState.set(id, next);
    }
    const scope = this.scopes.get(scopeId);
    if (scope) this._setScopeState(scopeId, this._stateFromGraph(scope));
    this._scheduleNotify(false);
  }

  _applyGraphToAffectedScopes(members) {
    this._affectedScopeIds(members).forEach((scopeId) => {
      const scope = this.scopes.get(scopeId);
      if (scope) {
        this._setScopeState(scopeId, this._stateFromGraph(scope));
      }
    });
    this._scheduleNotify(false);
  }

  _affectedScopeIds(members) {
    const memberSet = new Set(members);
    const affected = [];
    this.scopes.forEach((scope, scopeId) => {
      if (scope.members.some((memberId) => memberSet.has(memberId)) || memberSet.has(scope.controlTarget) || memberSet.has(scope.displayEntity)) {
        affected.push(scopeId);
      }
    });
    return affected;
  }

  _zonePeerScopeIds(scope) {
    if (!scope || !scope.isZone) {
      return [];
    }
    const peers = [];
    this.scopes.forEach((other, scopeId) => {
      if (other.isZone) {
        peers.push(scopeId);
      }
    });
    return peers;
  }

  _commitBrightness(gesture, immediate) {
    if (!this.hass || !gesture) {
      return;
    }
    const now = Date.now();
    const interval = gesture.zoneControl ? DECENTRALIGHT_ZONE_BRIGHTNESS_COMMIT_MS : DECENTRALIGHT_BRIGHTNESS_COMMIT_MS;
    if (!immediate && now - gesture.lastCommitAt < interval) {
      if (gesture.zoneControl && !gesture.commitTimer) {
        gesture.commitTimer = window.setTimeout(() => {
          gesture.commitTimer = 0;
          if (this.activeGesture === gesture) {
            this._commitBrightness(gesture, false);
          }
        }, Math.max(0, interval - (now - gesture.lastCommitAt)));
      }
      return;
    }
    if (gesture.commitTimer) {
      window.clearTimeout(gesture.commitTimer);
      gesture.commitTimer = 0;
    }
    if (!gesture.levels?.length || gesture.lastSentPercent === gesture.percent) return;
    gesture.lastCommitAt = now;
    gesture.lastSentPercent = gesture.percent;
    // While HA is busy keep only the most recent move per scope, in gesture order.
    this.pendingSliderCalls.delete(gesture.scopeId);
    this.pendingSliderCalls.set(gesture.scopeId, { gesture, levels: gesture.levels });
    this._sendSliderCalls();
  }

  async _sendSliderCalls() {
    if (this.sendingSliderCall) return;
    this.sendingSliderCall = true;
    try {
      for (const [scopeId, { gesture, levels: pending }] of this.pendingSliderCalls) {
        this.pendingSliderCalls.delete(scopeId);
        const levels = pending.filter(({ entity_id }) => gesture.startLevels.has(entity_id) && this._sliderLevel(entity_id) !== null);
        const scope = this.scopes.get(scopeId);
        if (!levels.length || !scope) continue;
        try {
          await this.hass.callService("script", "decentralight_room_slider_brightness", { room_group: scope.memberGroup, levels });
        } catch (error) {
          console.error("Room slider service failed", scopeId, error);
          gesture.lastSentPercent = null;
          for (const { entity_id, brightness } of levels) {
            const hold = this.localHoldByEntity.get(entity_id);
            if (hold?.generation !== gesture.generation || hold.slider !== brightness) continue;
            this.localHoldByEntity.delete(entity_id);
            this.memberCommandByEntity.delete(entity_id);
            this._readMemberFromHass(entity_id);
          }
          this._applyGraphToAffectedScopes(levels.map(item => item.entity_id));
        }
      }
    } finally {
      this.sendingSliderCall = false;
    }
  }

  _holdLocal(entities, scopeIds, options = {}) {
    const until = Date.now() + DECENTRALIGHT_LOCAL_ECHO_HOLD_MS;
    const fallbackState = options.fallbackState ? {
      on: !!options.fallbackState.on,
      brightness: dlClamp(Math.round(options.fallbackState.brightness || 100), 1, 100),
      rgb: dlSafeRgb(options.fallbackState.rgb),
    } : null;
    const fixedEntities = !!options.fixedEntities;
    const fixedScopes = !!options.fixedScopes;
    const generation = options.generation || 0;
    const sourceScopeId = options.sourceScopeId || null;
    dlUnique(entities).forEach((entityId) => {
      const previous = this.localHoldByEntity.get(entityId);
      const previousUntil = previous && typeof previous === "object" ? previous.until : (previous || 0);
      const previousBaseline = previous && typeof previous === "object" ? previous.baselineUpdatedAt : 0;
      const previousCommand = this.memberCommandByEntity.get(entityId);
      const nextGeneration = Math.max(previousCommand ? previousCommand.generation || 0 : 0, generation);
      if (fixedEntities && fallbackState && nextGeneration) {
        this._recordMemberCommand(entityId, nextGeneration, sourceScopeId, fallbackState);
      }
      this.localHoldByEntity.set(entityId, {
        slider: options.slider,
        until: Math.max(previousUntil, until),
        baselineUpdatedAt: Math.max(previousBaseline, this._haUpdatedAt(entityId)),
        fixed: (previous && typeof previous === "object" ? !!previous.fixed : false) || fixedEntities,
        fallbackState: fallbackState || (previous && typeof previous === "object" ? previous.fallbackState : null),
        generation: nextGeneration,
      });
    });
    dlUnique(scopeIds).forEach((scopeId) => {
      const previous = this.localHoldByScope.get(scopeId);
      const previousUntil = previous && typeof previous === "object" ? previous.until : (previous || 0);
      const previousFixed = previous && typeof previous === "object" ? !!previous.fixed : false;
      this.localHoldByScope.set(scopeId, {
        until: Math.max(previousUntil, until),
        fixed: previousFixed || fixedScopes,
        members: dlUnique((previous && typeof previous === "object" ? previous.members : []).concat(options.scopeMembers || [])),
        fallbackState: fallbackState || (previous && typeof previous === "object" ? previous.fallbackState : null),
      });
    });
  }

  _scopeHold(scopeId, now) {
    const hold = this.localHoldByScope.get(scopeId);
    const until = hold && typeof hold === "object" ? hold.until : hold;
    if (!until) {
      return null;
    }
    return {
      until,
      expired: until <= now,
      fixed: !!(hold && typeof hold === "object" && hold.fixed),
      members: hold && typeof hold === "object" ? (hold.members || []) : [],
      fallbackState: hold && typeof hold === "object" ? hold.fallbackState : null,
    };
  }

  _scopeHoldMembersConfirmed(scopeHold) {
    const members = scopeHold && scopeHold.members ? scopeHold.members : [];
    return members.length > 0 && members.every((entityId) => !this.localHoldByEntity.has(entityId) && !this.memberCommandByEntity.has(entityId));
  }

  _applyScopeHoldFallback(scopeId, scopeHold) {
    if (!scopeHold || !scopeHold.fallbackState) {
      return;
    }
    this._setScopeState(scopeId, scopeHold.fallbackState);
  }

  _holdAffectedScopeDisplays(members, scopeIds) {
    const until = Date.now() + DECENTRALIGHT_LOCAL_ECHO_HOLD_MS;
    dlUnique(scopeIds).forEach((scopeId) => {
      const previous = this.localHoldByScope.get(scopeId);
      const previousUntil = previous && typeof previous === "object" ? previous.until : (previous || 0);
      const currentState = this.displayStateByScope.get(scopeId);
      const previousFallback = previous && typeof previous === "object" ? previous.fallbackState : null;
      const fallbackSource = currentState || previousFallback;
      const fallbackState = fallbackSource
        ? { ...fallbackSource, rgb: dlSafeRgb(fallbackSource.rgb) }
        : null;
      this.localHoldByScope.set(scopeId, {
        until: Math.max(previousUntil, until),
        fixed: true,
        members: dlUnique((previous && typeof previous === "object" ? previous.members : []).concat(members || [])),
        fallbackState,
      });
    });
  }

  _activeScopeId() {
    return this.activeGesture ? this.activeGesture.scopeId : null;
  }

  _callService(domain, service, data, options = {}) {
    if (!this.hass || !this.hass.callService) {
      return;
    }
    const notifyOnError = options.notifyOnError !== false;
    const request = this.hass.callService(domain, service, data, undefined, notifyOnError);
    if (request && typeof request.catch === "function") {
      request.catch((error) => console.error("decentralight-room-card v2 service failed", domain, service, data, error));
    }
    return request;
  }

  _scheduleExternalNotify() {
    window.clearTimeout(this._externalTimer);
    this._externalTimer = window.setTimeout(() => this._scheduleNotify(false), DECENTRALIGHT_EXTERNAL_DEBOUNCE_MS);
  }

  _scheduleNotify(immediate) {
    if (immediate) {
      this._notify();
      return;
    }
    if (this._notifyFrame) {
      return;
    }
    this._notifyFrame = window.requestAnimationFrame(() => {
      this._notifyFrame = 0;
      this._notify();
    });
  }

  _notify() {
    this.cards.forEach((card) => card.paintFromStore());
  }
}

function dlStore() {
  if (!window.__decentralightPresentationStoreV2) {
    window.__decentralightPresentationStoreV2 = new DecentralightPresentationStore();
  }
  return window.__decentralightPresentationStoreV2;
}

class DecentralightRoomCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.config = null;
    this._hass = null;
    this._dlScopeId = null;
    this._rendered = false;
    this._dragging = false;
    this._activeDrag = false;
    this._dragStartX = 0;
    this._dragStartY = 0;
    this._dragStartPercent = 100;
    this._dragMoved = false;
    this._dragSurface = null;
    this._editorEntity = null;
    this._editorMode = "color";
    this._editorDragActive = false;
    this._visibilityObserver = null;
    this._visibilityStopTimer = 0;
    this._mapReapplyTimer = 0;
    this._pendingMapReapplyOrder = null;
    this._pendingMapReapplyPositions = null;
    this._mapDrag = null;
    this._mapMoveBound = null;
    this._mapEndBound = null;
    this._selectedMapLight = null;
    this._helperPending = new Map();
    this._pendingEffectToggles = new Set();
    this._effectColorReports = new Map();
    this._editingSceneOrder = false;
    this._draftSceneOrder = null;
    this._selectedEditToken = null;
    this._sceneDrag = null;
    this._sceneDragSuppressClick = null;
    this._boundPointerEnd = (event) => this._endDrag(event);
  }

  connectedCallback() {
    window.addEventListener("pointerup", this._boundPointerEnd);
    window.addEventListener("pointercancel", this._boundPointerEnd);
    if (this.config) {
      dlStore().register(this, this.config);
    }
  }

  disconnectedCallback() {
    window.removeEventListener("pointerup", this._boundPointerEnd);
    window.removeEventListener("pointercancel", this._boundPointerEnd);
    if (this._moveDragBound) {
      window.removeEventListener("pointermove", this._moveDragBound);
    }
    if (this._visibilityObserver) {
      this._visibilityObserver.disconnect();
      this._visibilityObserver = null;
    }
    if (this._visibilityStopTimer) {
      window.clearTimeout(this._visibilityStopTimer);
      this._visibilityStopTimer = 0;
    }
    this._endMapDrag(null, false);
    this._cancelSceneDrag();
    if (this._mapReapplyTimer) {
      window.clearTimeout(this._mapReapplyTimer);
      this._mapReapplyTimer = 0;
    }
    this._pendingMapReapplyOrder = null;
    this._pendingMapReapplyPositions = null;
    dlStore().unregister(this);
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error("entity is required");
    }
    this.config = config;
    dlStore().register(this, config);
    this._render();
  }

  set hass(hass) {
    const firstHass = !this._hass;
    this._hass = hass;
    dlStore().ingestHass(hass);
    // Render once when config first lands, and once more the first time live
    // state arrives, so hass-derived sections (effect select lists, live effect
    // vocabulary and editor-driven sections are not blank on first paint.
    if (this.config && (!this._rendered || firstHass)) {
      this._render();
    }
    this.paintFromStore();
  }

  getCardSize() {
    return this._isDetailCard() ? 8 : 2;
  }

  paintFromStore() {
    if (!this.config || !this.shadowRoot) {
      return;
    }
    // If the live effect vocabulary (per-bulb effect_list or select options) has
    // grown since the last render, rebuild so newly-available effects/options
    // actually appear instead of only toggling already-rendered tiles. Skipped
    // during an active brightness gesture so a stray update can't tear down the
    // surface mid-drag.
    if (this._rendered && this._isDetailCard() && !dlStore().activeGesture && !this._editorDragActive && !this._editingSceneOrder) {
      const sig = this._currentEffectVocabSig();
      if (sig !== this._effectVocabSig) {
        this._effectVocabSig = sig;
        this._render();
        return;
      }
    }
    const state = dlStore().state(this._dlScopeId);
    if (!state) {
      return;
    }
    this._paintSurface(this.shadowRoot.querySelector("[data-dl-surface]"), state);
    this._paintSceneSelection();
    this._paintLightTiles();
    this._paintScopeEffects();
    this._paintWakeRamp();
    this._paintEditor();
  }

  _paintSurface(surface, state) {
    if (!surface) {
      return;
    }
    const percent = dlClamp(state.brightness || 100, 1, 100);
    surface.style.setProperty("--dl-rgb", dlRgbToCss(state.rgb));
    surface.style.setProperty("--dl-brightness", `${percent}%`);
    surface.classList.toggle("is-off", !state.on);
    surface.classList.toggle("is-dragging", !!state.dragging);
    surface.classList.toggle("is-unavailable", !!state.unavailable);
    const percentNode = surface.querySelector("[data-percent]");
    if (percentNode) {
      percentNode.textContent = `${percent}%`;
    }
    const fill = surface.querySelector("[data-idle-fill]");
    if (fill) {
      fill.style.removeProperty("width");
    }
    const thumb = surface.querySelector("[data-idle-thumb]");
    if (thumb) {
      thumb.style.removeProperty("left");
    }
    const toggle = surface.querySelector("[data-toggle]");
    if (toggle) {
      toggle.setAttribute("aria-pressed", state.on ? "true" : "false");
      toggle.setAttribute("aria-label", state.on ? "Turn off" : "Turn on");
    }
  }

  _paintSceneSelection() {
    const selection = dlStore().selection(this._dlScopeId);
    const selectedKey = selection && selection.key;
    this.shadowRoot.querySelectorAll("[data-selection-key]").forEach((tile) => {
      tile.classList.toggle("is-selected", !!selectedKey && tile.dataset.selectionKey === selectedKey);
    });
    this.shadowRoot.querySelectorAll("[data-scene-play-key]").forEach((button) => {
      const active = dlStore().isSceneLoopActive(this._dlScopeId, button.dataset.scenePlayKey);
      button.classList.toggle("is-playing", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
    this.shadowRoot.querySelectorAll("[data-effect-play-key]").forEach((button) => {
      const active = dlStore().isEffectLoopActive(this._dlScopeId, button.dataset.effectPlayKey);
      button.classList.toggle("is-playing", active);
      button.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  _render() {
    if (!this.config) {
      return;
    }
    if (this.shadowRoot.querySelector("[data-flame-dialog]")?.open) return;
    if (this._sceneDrag && this._sceneDrag.active) return;
    const prevStrip = this.shadowRoot.querySelector(".scene-strip");
    const prevScroll = prevStrip ? prevStrip.scrollLeft : 0;
    const openPanels = new Set();
    this.shadowRoot.querySelectorAll("details[data-panel-key]").forEach((el) => {
      if (el.open) openPanels.add(el.dataset.panelKey);
    });
    this.shadowRoot.innerHTML = `
      <style>${this._styles()}</style>
      ${this._isDetailCard() ? this._renderDetail() : this._renderOverview()}
    `;
    openPanels.forEach((key) => {
      const el = this.shadowRoot.querySelector(`details[data-panel-key="${key}"]`);
      if (el) el.open = true;
    });
    if (prevScroll > 0) {
      const nextStrip = this.shadowRoot.querySelector(".scene-strip");
      if (nextStrip) nextStrip.scrollLeft = prevScroll;
    }
    this._rendered = true;
    this._effectVocabSig = this._currentEffectVocabSig();
    this._attachEvents();
    this.paintFromStore();
  }

  _isDetailCard() {
    return dlNormalizeEntityList(this.config.lights).length > 0
      || dlNormalizeEntityList(this.config.area_id).length > 0
      || this._sceneConfigs().length > 0
      || dlNormalizeEntityList(this.config.effect_targets).length > 0;
  }

  _sceneConfigs() {
    const stored = this._storedKeyList(this.config.scene_store_entity);
    const source = stored || (this.config.scene_recipes || []).map((scene) => {
      const recipe = dlNormalizeSceneRecipe(scene);
      return recipe.key;
    });
    return source
      .map((key) => dlNormalizeSceneRecipe({ scene_id: key }))
      .filter((scene) => !!scene.key);
  }

  _helperText(entityId) {
    if (!entityId) {
      return "";
    }
    const pending = this._helperPending.get(entityId);
    if (pending) {
      if (Date.now() < pending.until) {
        return pending.value;
      }
      this._helperPending.delete(entityId);
    }
    const state = this._hass && this._hass.states[entityId];
    const value = state && typeof state.state === "string" ? state.state.trim() : "";
    return ["unknown", "unavailable"].includes(value) ? "" : value;
  }

  _writeHelperText(entityId, value) {
    if (!entityId) {
      return false;
    }
    if (String(value || "").length > DECENTRALIGHT_INPUT_TEXT_MAX_LENGTH) {
      console.error("decentralight-room-card v2 input_text value too long", entityId, String(value || "").length);
      return false;
    }
    this._helperPending.set(entityId, {
      value,
      until: Date.now() + DECENTRALIGHT_HELPER_PENDING_MS,
    });
    this._callHass("input_text", "set_value", { entity_id: entityId, value });
    this._render();
    return true;
  }

  _encodeKeyList(values) {
    const keys = dlUnique((values || []).map((value) => String(value || "").trim()).filter(Boolean));
    return keys.length ? keys.map((value) => encodeURIComponent(value)).join("|") : DECENTRALIGHT_EMPTY_LIST_VALUE;
  }

  _decodeKeyList(value) {
    const raw = String(value || "").trim();
    if (!raw) {
      return null;
    }
    if (raw === DECENTRALIGHT_EMPTY_LIST_VALUE) {
      return [];
    }
    return dlUnique(raw.split("|").map((part) => {
      try {
        return decodeURIComponent(part);
      } catch (error) {
        return part;
      }
    }).map((part) => part.trim()).filter(Boolean));
  }

  _storedKeyList(entityId) {
    return this._decodeKeyList(this._helperText(entityId));
  }

  _allSceneCatalog() {
    const fromConfig = (this.config.scene_recipes || []).map((scene) => dlNormalizeSceneRecipe(scene));
    const fromRecipes = Object.keys(DECENTRALIGHT_SCENE_RECIPES).map((key) => dlNormalizeSceneRecipe({ scene_id: key }));
    const byKey = new Map();
    fromConfig.concat(fromRecipes).forEach((scene) => {
      if (scene.key && !byKey.has(scene.key)) {
        byKey.set(scene.key, scene);
      }
    });
    return Array.from(byKey.values());
  }

  _renderOverview() {
    return `
      <div class="overview-wrap">
        ${this._renderDlSurface("overview")}
      </div>
    `;
  }

  _renderDetail() {
    const scenes = this._sceneConfigs();
    const lights = this._detailLightEntities();
    const repositoryTiles = this._renderSceneRepositoryTiles(scenes);
    return `
      <div class="detail-wrap">
        ${this._renderDlSurface("hero")}
        ${repositoryTiles ? `
          <section class="dl-section">
            <div class="dl-section-head">
              <div class="dl-section-title">MY SCENES</div>
              ${this._canReorderTiles() ? (this._editingSceneOrder ? `
                <div class="scene-edit-actions">
                  <button class="scene-head-btn" type="button" data-scene-order-cancel>Cancel</button>
                  <button class="scene-head-btn is-primary" type="button" data-scene-order-save>Save</button>
                </div>
              ` : `
                <button class="scene-head-btn" type="button" data-scene-order-edit>Reorder</button>
              `) : ""}
            </div>
            <div class="scene-strip ${this._editingSceneOrder ? "is-editing" : ""}">
              ${repositoryTiles}
            </div>
          </section>
        ` : ""}
        ${lights.length ? `
          <section class="dl-section">
            <div class="dl-section-title">LIGHTS</div>
            <div class="light-grid">
              ${lights.map((entityId) => this._renderLightTile(entityId)).join("")}
            </div>
          </section>
        ` : ""}
        ${this._renderScopeEffectsSection()}
        ${this._renderAutomationSection()}
        ${this._renderLightMapSection(lights)}
        <div data-editor-host>${this._editorEntity ? this._renderEditor() : ""}</div>
      </div>
    `;
  }

  _renderDlSurface(kind) {
    const isHero = kind === "hero";
    return `
      <div class="dl-surface ${isHero ? "hero-surface" : "overview-surface"}" data-dl-surface data-kind="${kind}" role="button" tabindex="0">
        <div class="surface-row">
          ${isHero ? `<button class="circle-button back-button" type="button" data-back aria-label="Back"><ha-icon icon="mdi:arrow-left"></ha-icon></button>` : ""}
          <ha-icon class="surface-icon" icon="${dlEscape(this.config.icon || "mdi:lightbulb")}"></ha-icon>
          <div class="surface-copy">
            <div class="surface-name">${dlEscape(this.config.name || this.config.entity)}</div>
            <div class="surface-percent" data-percent></div>
          </div>
          <button class="toggle" type="button" data-toggle aria-label="Toggle">
            <span></span>
          </button>
        </div>
        <div class="idle-track" aria-hidden="true">
          <div class="idle-fill" data-idle-fill></div>
          <div class="idle-thumb" data-idle-thumb></div>
        </div>
      </div>
    `;
  }

  _renderScene(scene, index) {
    const recipe = dlNormalizeSceneRecipe(scene);
    const colors = this._scenePreviewColors(recipe);
    const key = dlSelectionKey("scene", recipe.key || recipe.name);
    const playable = this._sceneLoopPlayable();
    return `
      <div class="scene-tile-wrap ${this._editingSceneOrder && this._selectedEditToken === `s:${recipe.key}` ? "is-edit-picked" : ""}" data-selection-key="${dlEscape(key)}" data-order-token="${dlEscape(`s:${recipe.key}`)}">
        <button class="scene-tile" type="button" data-scene-index="${index}">
          <span class="scene-art" style="--scene-a: ${colors[0]}; --scene-b: ${colors[1]};"></span>
          <span class="scene-name">${dlEscape(recipe.name)}</span>
          <span class="scene-palette">${colors.map((color) => `<span style="background: ${dlEscape(color)}"></span>`).join("")}</span>
        </button>
        <button class="scene-play" type="button" data-scene-play-index="${index}" data-scene-play-key="${dlEscape(recipe.key || recipe.name)}" aria-label="Play ${dlEscape(recipe.name)}" ${playable ? "" : "disabled"}></button>
      </div>
    `;
  }

  _scenePreviewColors(recipe) {
    if (recipe.spread === "wheel") {
      const start = dlWheelStart(recipe);
      return Array.from({ length: 6 }, (_, index) => {
        return `rgb(${dlRgbToCss(dlHsvToRgb(start + (index * 60), 0.55, 1))})`;
      });
    }
    return recipe.colors;
  }

  _canReorderTiles() {
    const entity = this.config && this.config.tile_order_entity;
    if (!entity || !this.config.scene_store_entity || !this.config.effect_store_entity) return false;
    return !this._hass || Boolean(this._hass.states[entity]);
  }

  _tileOrderMask() {
    const raw = this._helperText(this.config && this.config.tile_order_entity);
    if (!raw || raw === DECENTRALIGHT_EMPTY_LIST_VALUE) return "";
    return raw.replace(/[^bse]/g, "");
  }

  _favoriteOrderItems(scenes) {
    const baseItems = dlNormalizeBasePreset(this.config.base_preset) ? [{ token: "b:", kind: "base" }] : [];
    const sceneItems = [];
    (scenes || []).forEach((scene, index) => {
      const recipe = dlNormalizeSceneRecipe(scene);
      if (recipe.key) sceneItems.push({ token: `s:${recipe.key}`, kind: "scene", scene, index });
    });
    const favorites = this._assignedEffectPresets();
    const active = dlStore()._serverPlayback(this._dlScopeId)?.split(":effect:")[1];
    const playing = dlFlameVariation(active);
    if (playing && !favorites.some(preset => preset.value === active)) favorites.push({ ...playing, playingOnly: true });
    const effectItems = favorites
      .filter((preset) => dlEffectAllowed(preset.value))
      .map((preset) => ({ token: `e:${preset.value}`, kind: "effect", preset }));
    if (this._editingSceneOrder && Array.isArray(this._draftSceneOrder)) {
      const all = [...baseItems, ...sceneItems, ...effectItems];
      const byToken = new Map(all.map((item) => [item.token, item]));
      const ordered = [];
      const seen = new Set();
      this._draftSceneOrder.forEach((token) => {
        if (byToken.has(token) && !seen.has(token)) {
          ordered.push(byToken.get(token));
          seen.add(token);
        }
      });
      all.forEach((item) => {
        if (!seen.has(item.token)) ordered.push(item);
      });
      return ordered;
    }
    const mask = this._tileOrderMask();
    if (!mask) {
      return [...baseItems, ...sceneItems, ...effectItems];
    }
    const queues = { b: baseItems.slice(), s: sceneItems.slice(), e: effectItems.slice() };
    const ordered = [];
    for (const ch of mask) {
      const q = queues[ch];
      if (q && q.length) ordered.push(q.shift());
    }
    return ordered.concat(queues.b, queues.s, queues.e);
  }

  _renderSceneRepositoryTiles(scenes) {
    return this._favoriteOrderItems(scenes).map((item) => {
      if (item.kind === "base") return this._renderBasePresetTile();
      if (item.kind === "scene") return this._renderScene(item.scene, item.index);
      return this._renderEffectRepositoryTile(item.preset);
    }).join("");
  }

  _sceneLoopMemberCount() {
    const lights = this._detailLightEntities();
    if (lights.length) {
      return lights.length;
    }
    return this._effectMemberLights().length;
  }

  _sceneLoopPlayable() {
    const count = this._sceneLoopMemberCount();
    return count > 0;
  }

  _renderBasePresetTile() {
    const preset = dlNormalizeBasePreset(this.config.base_preset);
    if (!preset) {
      return "";
    }
    return `
      <div class="scene-tile-wrap ${this._editingSceneOrder && this._selectedEditToken === "b:" ? "is-edit-picked" : ""}" data-selection-key="${dlEscape(dlSelectionKey("base", preset.name))}" data-order-token="b:">
        <button class="scene-tile base-preset-tile" type="button" data-base-preset>
          <span class="scene-art" style="--scene-a: ${preset.colors[0]}; --scene-b: ${preset.colors[1]};"></span>
          <span class="scene-name">${dlEscape(preset.name)}</span>
          <span class="scene-palette">${preset.colors.map((color) => `<span style="background: ${dlEscape(color)}"></span>`).join("")}</span>
        </button>
      </div>
    `;
  }

  _renderEffectRepositoryTile(preset) {
    const tile = this._effectTileForValue(preset.value);
    const colors = preset.colors || (tile && tile.colors) || dlEffectFallbackColors(preset.value);
    const name = preset.name || (tile && tile.name) || dlTitle(preset.value);
    const playable = this._sceneLoopPlayable() && dlEffectAllowed(preset.value) &&
      (!DECENTRALIGHT_NATIVE_ONLY_EFFECTS.has(preset.value) || !!dlPlaybackScope(this._dlScopeId));
    return `
      <div class="scene-tile-wrap ${this._editingSceneOrder && this._selectedEditToken === `e:${preset.value}` ? "is-edit-picked" : ""}" data-selection-key="${dlEscape(dlSelectionKey("effect", preset.value))}" data-order-token="${dlEscape(`e:${preset.value}`)}">
        <button class="scene-tile effect-repository-tile" type="button" data-effect-value="${dlEscape(preset.value)}" data-effect-scope="1">
          <span class="scene-art" style="--scene-a: ${colors[0]}; --scene-b: ${colors[1]};"></span>
          <span class="scene-name">${dlEscape(name)}</span>
          <span class="scene-palette">${colors.map((color) => `<span style="background: ${dlEscape(color)}"></span>`).join("")}</span>
        </button>
        ${playable ? `<button class="scene-play" type="button" data-effect-play-value="${dlEscape(preset.value)}" data-effect-play-key="${dlEscape(preset.value)}" aria-label="Play ${dlEscape(name)}"></button>` : ""}
        ${this._flameEditButton(preset)}
      </div>
    `;
  }

  _effectTileForValue(value) {
    return dlEffectCatalogTile(value);
  }

  _assignedEffectPresets() {
    const stored = this._storedKeyList(this.config.effect_store_entity);
    const source = stored || dlNormalizeEffectPresets(this.config.effect_presets);
    const members = this._effectMemberLights();
    const hasLoadedMembers = !stored && Boolean(this._hass?.states) && members.some((id) => Boolean(this._hass.states[id]));
    return source
      .map((preset) => dlFlameVariation(typeof preset === "string" ? preset : preset.value) || ({
        ...(typeof preset === "object" ? preset : {}),
        value: dlEffectValue(typeof preset === "object" ? preset.value : preset),
        name: typeof preset === "object" ? preset.name : dlTitle(preset),
      }))
      .filter((preset) => {
        if (!dlEffectAllowed(preset.value)) return false;
        if (!hasLoadedMembers) return true;
        const base = preset.base || preset.value;
        if (!DECENTRALIGHT_NATIVE_ONLY_EFFECTS.has(base)) return true;
        if (base === "enchant") {
          return members.some((id) => dlStore()._lightSupportsColor(id) ||
            ((this._hass.states[id]?.attributes?.effect_list || []).some((opt) => dlEffectValue(opt) === "enchant")));
        }
        return members.some((id) => dlMaySupportEffect(this._hass.states[id], base, this.config));
      });
  }

  _allEffectCatalog() {
    const byValue = new Map();
    const members = this._effectMemberLights();
    DECENTRALIGHT_EFFECT_GROUPS.forEach((group) => {
      group.tiles.forEach((tile) => {
        if (dlEffectAllowed(tile.value) && (!DECENTRALIGHT_NATIVE_ONLY_EFFECTS.has(tile.value) ||
            members.some(id => dlMaySupportEffect(this._hass?.states[id], tile.value, this.config)))) {
          byValue.set(tile.value, { ...tile, group: group.label });
        }
      });
    });
    this._scopeEffectList().forEach((value) => {
      if (dlEffectAllowed(value) && !byValue.has(value)) {
        byValue.set(value, { value, name: dlTitle(value), colors: dlEffectFallbackColors(value), group: "DEVICE EFFECTS" });
      }
    });
    return Array.from(byValue.values());
  }

  _detailLightEntities() {
    const configuredLights = dlNormalizeEntityList(this.config.lights);
    if (configuredLights.length) {
      return configuredLights;
    }
    const targets = dlNormalizeEntityList(this.config.effect_targets).filter(id => id.startsWith("light."));
    if (targets.length) return dlUnique(targets);
    const group = this.config.group_entity;
    return dlUnique(dlNormalizeEntityList(this._hass?.states[group]?.attributes?.entity_id)
      .filter(id => id.startsWith("light.")));
  }

  _lightViewState(entityId) {
    const state = this._hass && this._hass.states[entityId];
    const attributes = (state && state.attributes) || {};
    const member = dlStore().memberState.get(entityId);
    const unavailable = member ? member.unavailable : state && state.state === "unavailable";
    const on = member ? member.on : state && state.state === "on";
    const brightness = member ? member.brightness : dlBrightnessToPercent(attributes.brightness);
    const rgb = member ? member.rgb : dlSafeRgb(attributes.rgb_color);
    return {
      on,
      unavailable,
      brightness,
      rgb,
      name: (member && member.friendlyName) || attributes.friendly_name || entityId,
      icon: (member && member.icon) || attributes.icon || "mdi:lamp",
      status: unavailable ? "Unreachable" : (on ? `${brightness}%` : "Off"),
    };
  }

  _nativeRoomEffect(entityId) {
    const states = this._hass?.states;
    const preview = states?.["group.decentralight_flame_preview_" + entityId.slice(6)]?.attributes.friendly_name;
    if (preview) {
      const [started, effect, color, power] = preview.split("|");
      if (["candle","fireplace"].includes(effect) && /^#[0-9a-f]{6}$/i.test(color) &&
          Date.parse(power) === Date.parse(states[entityId]?.last_changed) && Date.now() - Date.parse(started) < 8000) {
        return { stamp: preview, name: dlTitle(effect) + " preview", colors: [color, color] };
      }
    }
    if (!states?.["group.decentralight_native_active"]?.attributes.entity_id?.includes(entityId)) return null;

    // The room worker stamps each lamp after publishing its native start. The
    // light entity can retain the RGB from before that start through the entire run.
    const stamp = states["group.decentralight_effect_" + entityId.slice("light.".length)]?.attributes.friendly_name;
    const [run, powerSince] = (stamp || "").split("|");
    const [room, kind, effect] = run.split(":");
    const scope = dlPlaybackScope(room);
    const variation = dlFlameVariation(effect);
    if (!scope || kind !== "effect" || (!variation && !DECENTRALIGHT_NATIVE_FIRST_EFFECTS.has(effect)) ||
        Date.parse(powerSince) !== Date.parse(states[entityId]?.last_changed) ||
        states[`script.decentralight_play_${scope}`]?.state !== "on" ||
        states[`group.decentralight_${scope}_palette`]?.attributes.friendly_name !== run ||
        !states[`group.decentralight_${scope}_native`]?.attributes.entity_id?.includes(entityId)) return null;
    const palette = effect === "enchant" && this.config?.enchant_firmware ? dlEffectValue(this.config.enchant_firmware) : effect;
    const tile = dlEffectCatalogTile(palette) || dlEffectCatalogTile(effect);
    return { stamp, name: variation?.name || dlTitle(effect), colors: variation?.colors || tile?.colors || dlEffectFallbackColors(effect) };
  }

  _lightTileView(entityId) {
    const view = this._lightViewState(entityId);
    const active = view.on && !view.unavailable && this._nativeRoomEffect(entityId);
    if (!active) {
      this._effectColorReports.delete(entityId);
      return view;
    }
    const reported = this._hass.states[entityId].attributes.rgb_color;
    const rgbKey = Array.isArray(reported) ? reported.join(",") : null;
    let report = this._effectColorReports.get(entityId);
    if (report?.stamp !== active.stamp) {
      report = { stamp: active.stamp, initialRgb: rgbKey, changed: false };
      this._effectColorReports.set(entityId, report);
    } else if (rgbKey !== null && rgbKey !== report.initialRgb) {
      report.changed = true;
    }
    const status = `${active.name} · ${view.brightness}%`;
    if (report.changed && rgbKey !== null) return { ...view, status, rgb: dlSafeRgb(reported) };
    const { colors } = active;
    return { ...view, status, rgb: dlHexToRgb(colors[0]), endRgb: dlHexToRgb(colors[1]) };
  }

  _renderLightTile(entityId) {
    const view = this._lightTileView(entityId);
    const textTheme = dlTextThemeForRgb(view.rgb);
    return `
      <div class="light-tile ${view.on ? "is-on" : "is-off"}" data-light-card data-light-card-entity="${dlEscape(entityId)}" style="--light-rgb: ${dlRgbToCss(view.rgb)}; --light-end-rgb: ${dlRgbToCss(view.endRgb || view.rgb)}; --light-ink: ${textTheme.ink}; --light-muted: ${textTheme.muted}; --light-shadow: ${textTheme.shadow};">
        <div class="light-top">
          <ha-icon class="light-icon" icon="${dlEscape(view.icon)}"></ha-icon>
          <button class="light-toggle" type="button" data-light-toggle-entity="${dlEscape(entityId)}" aria-label="${view.on ? "Turn off" : "Turn on"}">
            <span></span>
          </button>
        </div>
        <button class="light-open" type="button" data-light-entity="${dlEscape(entityId)}">
          <span class="light-name">${dlEscape(view.name)}</span>
          <span class="light-status">${dlEscape(view.status)}</span>
        </button>
      </div>
    `;
  }

  _sceneLightOrder(lights = this._detailLightEntities()) {
    const stored = dlStoredLightOrderFromText(this._helperText(this.config.light_order_entity), lights);
    if (stored) {
      return stored;
    }
    const configuredOrder = dlNormalizeEntityList(this.config.scene_layout || this.config.color_order || this.config.light_order || this.config.lights);
    const lightSet = new Set(lights);
    const ordered = configuredOrder.filter((entityId) => lightSet.has(entityId));
    const seen = new Set(ordered);
    lights.forEach((entityId) => {
      if (!seen.has(entityId)) {
        ordered.push(entityId);
      }
    });
    return ordered;
  }

  _storedIndexOrder(entityId, lights) {
    return dlStoredLightOrderFromText(this._helperText(entityId), lights);
  }

  _lightOrderToken(entityId) {
    return dlLightOrderToken(entityId);
  }

  _renderLightMapSection(lights) {
    if (!lights || lights.length < 2 || !this.config.light_order_entity || lights.length > DECENTRALIGHT_ROOM_MAP_MAX_MEMBERS) {
      return "";
    }
    const positions = this._sceneMapPositions(lights);
    const selected = this._selectedMapLight && lights.includes(this._selectedMapLight)
      ? this._selectedMapLight
      : lights[0];
    const selectedView = this._lightViewState(selected);
    const selectedPosition = positions.get(selected) || dlDefaultMapPosition(0, lights.length);
    const selectedHeight = dlClamp(selectedPosition.z, 0, 99);
    return `
      <section class="dl-section map-section">
        <div class="dl-section-title">LIGHT MAP</div>
        <details class="map-card" data-panel-key="map">
          <summary>
            <span>Room placement</span>
            <span class="catalog-count">${lights.length}</span>
            <ha-icon icon="mdi:chevron-down"></ha-icon>
          </summary>
          <div class="room-map-shell">
            <div class="room-map-stage" data-room-map>
              <span class="room-map-wall room-map-wall-back"></span>
              <span class="room-map-wall room-map-wall-left"></span>
              <span class="room-map-wall room-map-wall-right"></span>
              <span class="room-map-floor"></span>
              ${lights.map((entityId, index) => this._renderMapLightDot(entityId, index, lights.length, positions.get(entityId), entityId === selected)).join("")}
            </div>
            <div class="map-height-card">
              <span class="map-selected-dot" style="--light-rgb: ${dlRgbToCss(selectedView.rgb)};"></span>
              <span class="map-selected-name">${dlEscape(selectedView.name)}</span>
              <label class="map-height-control">
                <span data-map-height-label>Height ${selectedHeight}%</span>
                <input type="range" min="0" max="99" value="${selectedHeight}" data-map-height="${dlEscape(selected)}">
              </label>
            </div>
          </div>
        </details>
      </section>
    `;
  }

  _sceneMapPositions(lights = this._detailLightEntities()) {
    return dlMapPositions(lights, this._helperText(this.config.light_order_entity));
  }

  _hasPhysicalMap() {
    return String(this._helperText(this.config.light_order_entity) || "").trim().startsWith("p:");
  }

  _mapApplyOptions(lights = this._detailLightEntities()) {
    const options = {
      lightOrder: this._sceneLightOrder(lights),
    };
    if (this._hasPhysicalMap()) {
      options.mapPositions = this._sceneMapPositions(lights);
    }
    return options;
  }

  _renderMapLightDot(entityId, index, total, position, selected) {
    const view = this._lightViewState(entityId);
    const pos = dlNormalizeMapPosition(position, index, total);
    return `
      <button class="room-light-dot ${selected ? "is-selected" : ""}" type="button" data-map-dot="${dlEscape(entityId)}" style="--map-x: ${pos.x}; --map-y: ${pos.y}; --map-z: ${pos.z}; --light-rgb: ${dlRgbToCss(view.rgb)};" aria-label="${dlEscape(view.name)}">
        <span class="room-light-stem"></span>
        <span class="room-light-core"><span>${index + 1}</span></span>
      </button>
    `;
  }

  _writeMapPositions(lights, positions) {
    const value = dlEncodeMapPositions(lights, positions);
    if (this._writeHelperText(this.config.light_order_entity, value)) {
      this._queueMappedReapply(dlMapOrder(lights, positions), positions);
    }
  }

  _selectMapLight(entityId) {
    if (!entityId || this._selectedMapLight === entityId) {
      return;
    }
    this._selectedMapLight = entityId;
    this._render();
  }

  _startMapDrag(event, entityId) {
    const map = event.currentTarget && event.currentTarget.closest("[data-room-map]");
    const lights = this._detailLightEntities();
    if (!map || !entityId || !lights.includes(entityId)) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this._selectedMapLight = entityId;
    const positions = this._sceneMapPositions(lights);
    const current = positions.get(entityId) || dlDefaultMapPosition(0, lights.length);
    const rect = map.getBoundingClientRect();
    const pointerX = rect.width && Number.isFinite(event.clientX)
      ? ((event.clientX - rect.left) / rect.width) * 100
      : current.x;
    const pointerY = rect.height && Number.isFinite(event.clientY)
      ? ((event.clientY - rect.top) / rect.height) * 100
      : current.y;
    this._mapDrag = {
      entityId,
      map,
      lights,
      positions,
      offsetX: current.x - pointerX,
      offsetY: current.y - pointerY,
      lastX: current.x,
      lastY: current.y,
      moved: false,
    };
    this._mapMoveBound = (moveEvent) => this._moveMapDrag(moveEvent);
    this._mapEndBound = (endEvent) => this._endMapDrag(endEvent);
    window.addEventListener("pointermove", this._mapMoveBound);
    window.addEventListener("pointerup", this._mapEndBound);
    window.addEventListener("pointercancel", this._mapEndBound);
    try {
      if (event.currentTarget.setPointerCapture && event.pointerId != null) {
        event.currentTarget.setPointerCapture(event.pointerId);
      }
    } catch (error) {
      // ignore
    }
    this._updateMapDragPosition(event);
  }

  _moveMapDrag(event) {
    if (!this._mapDrag) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this._updateMapDragPosition(event);
  }

  _endMapDrag(event = null, commit = true) {
    if (this._mapMoveBound) {
      window.removeEventListener("pointermove", this._mapMoveBound);
      this._mapMoveBound = null;
    }
    if (this._mapEndBound) {
      window.removeEventListener("pointerup", this._mapEndBound);
      window.removeEventListener("pointercancel", this._mapEndBound);
      this._mapEndBound = null;
    }
    const drag = this._mapDrag;
    if (!drag) {
      return;
    }
    if (event && Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
      this._updateMapDragPosition(event);
    }
    this._mapDrag = null;
    if (drag.moved && commit) {
      this._writeMapPositions(drag.lights, drag.positions);
    } else if (commit) {
      this._render();
    }
  }

  _updateMapDragPosition(event) {
    const drag = this._mapDrag;
    if (!drag || !event || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) {
      return;
    }
    const rect = drag.map.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      return;
    }
    const current = drag.positions.get(drag.entityId) || dlDefaultMapPosition(0, drag.lights.length);
    const pointerX = ((event.clientX - rect.left) / rect.width) * 100;
    const pointerY = ((event.clientY - rect.top) / rect.height) * 100;
    const position = {
      x: dlClamp(Math.round(pointerX + (drag.offsetX || 0)), 7, 93),
      y: dlClamp(Math.round(pointerY + (drag.offsetY || 0)), 9, 91),
      z: current.z,
    };
    drag.positions.set(drag.entityId, position);
    if (Math.abs(position.x - drag.lastX) > 0 || Math.abs(position.y - drag.lastY) > 0) {
      drag.moved = true;
      drag.lastX = position.x;
      drag.lastY = position.y;
    }
    const dot = this._mapDotForEntity(drag.entityId);
    if (dot) {
      dot.style.setProperty("--map-x", position.x);
      dot.style.setProperty("--map-y", position.y);
      dot.classList.add("is-selected");
    }
  }

  _setMapHeight(entityId, value, commit = false) {
    const lights = this._detailLightEntities();
    if (!entityId || !lights.includes(entityId)) {
      return;
    }
    this._selectedMapLight = entityId;
    const positions = this._sceneMapPositions(lights);
    const current = positions.get(entityId) || dlDefaultMapPosition(0, lights.length);
    const parsed = Number(value);
    const next = { ...current, z: dlClamp(Math.round(Number.isFinite(parsed) ? parsed : current.z), 0, 99) };
    positions.set(entityId, next);
    const dot = this._mapDotForEntity(entityId);
    if (dot) {
      dot.style.setProperty("--map-z", next.z);
      dot.classList.add("is-selected");
    }
    const label = this.shadowRoot.querySelector("[data-map-height-label]");
    if (label) {
      label.textContent = `Height ${next.z}%`;
    }
    if (commit) {
      this._writeMapPositions(lights, positions);
    }
  }

  _mapDotForEntity(entityId) {
    return Array.from(this.shadowRoot.querySelectorAll("[data-map-dot]"))
      .find((dot) => dot.dataset.mapDot === entityId) || null;
  }

  _queueMappedReapply(lightOrder, mapPositions = null) {
    this._pendingMapReapplyOrder = lightOrder.slice();
    this._pendingMapReapplyPositions = mapPositions instanceof Map ? new Map(mapPositions) : null;
    if (this._mapReapplyTimer) {
      window.clearTimeout(this._mapReapplyTimer);
    }
    this._mapReapplyTimer = window.setTimeout(() => {
      const order = this._pendingMapReapplyOrder ? this._pendingMapReapplyOrder.slice() : null;
      const positions = this._pendingMapReapplyPositions ? new Map(this._pendingMapReapplyPositions) : null;
      this._mapReapplyTimer = 0;
      this._pendingMapReapplyOrder = null;
      this._pendingMapReapplyPositions = null;
      if (order) {
        this._reapplyMappedSelection(order, positions);
      }
    }, DECENTRALIGHT_MAP_REAPPLY_MS);
  }

  _reapplyMappedSelection(lightOrder, mapPositions = null) {
    const selection = dlStore().selection(this._dlScopeId);
    if (!selection || !this.config) {
      return;
    }
    const options = { transition: 0, lightOrder, refreshLayout: true };
    if (mapPositions instanceof Map) {
      options.mapPositions = mapPositions;
    }
    if (selection.type === "scene") {
      const scene = this._sceneConfigs().find((candidate) => {
        return dlSelectionKey("scene", candidate.key || candidate.name) === selection.key;
      });
      if (scene) {
        dlStore().reapplySceneLayout(this.config, scene, options);
      }
      return;
    }
    if (selection.type === "effect") {
      const value = selection.value || String(selection.key || "").replace(/^effect:/, "");
      if (dlEffectAllowed(value)) {
        dlStore().applyEffectToMembers(this._effectMemberLights(), value, this._dlScopeId, this.config, options);
      }
      return;
    }
    if (selection.type === "base") {
      dlStore().applyBasePreset(this.config);
    }
  }

  _paintLightTiles() {
    this.shadowRoot.querySelectorAll("[data-light-card-entity]").forEach((tile) => {
      this._paintLightTile(tile, tile.dataset.lightCardEntity);
    });
  }

  _paintLightTile(tile, entityId) {
    if (!tile || !entityId) {
      return;
    }
    const view = this._lightTileView(entityId);
    tile.classList.toggle("is-on", !!view.on);
    tile.classList.toggle("is-off", !view.on);
    const textTheme = dlTextThemeForRgb(view.rgb);
    tile.style.setProperty("--light-rgb", dlRgbToCss(view.rgb));
    tile.style.setProperty("--light-end-rgb", dlRgbToCss(view.endRgb || view.rgb));
    tile.style.setProperty("--light-ink", textTheme.ink);
    tile.style.setProperty("--light-muted", textTheme.muted);
    tile.style.setProperty("--light-shadow", textTheme.shadow);
    const status = tile.querySelector(".light-status");
    if (status) {
      status.textContent = view.status;
    }
    const toggle = tile.querySelector("[data-light-toggle-entity]");
    if (toggle) {
      toggle.setAttribute("aria-label", view.on ? "Turn off" : "Turn on");
    }
  }

  _renderEditor() {
    const entityId = this._editorEntity;
    const mode = this._editorMode;
    const state = dlStore().memberState.get(entityId) || {};
    const name = (this._hass && this._hass.states[entityId] && this._hass.states[entityId].attributes.friendly_name) || entityId;
    return `
      <div class="editor-shell" data-editor>
        <div class="editor-top">
          <button class="circle-button" type="button" data-close-editor aria-label="Close"><ha-icon icon="mdi:close"></ha-icon></button>
          <button class="pill-button" type="button" data-close-editor>DONE</button>
        </div>
        <div class="editor-title-row">
          <div class="editor-title">${mode === "effects" ? "Effects" : dlEscape(name)}</div>
        </div>
        <div class="editor-body">
          ${mode === "effects" ? this._renderEffectsEditor(entityId) : ""}
          ${mode === "white" ? this._renderWhiteEditor() : ""}
          ${mode === "color" ? this._renderColorEditor() : ""}
        </div>
        <div class="editor-controls">
          <div class="mode-pill">
            <button class="${mode === "color" ? "active" : ""}" type="button" data-editor-mode="color" aria-label="Color"><span class="mode-color"></span></button>
            <button class="${mode === "white" ? "active" : ""}" type="button" data-editor-mode="white" aria-label="White"><span class="mode-white"></span></button>
            <span class="mode-divider"></span>
            <button class="${mode === "effects" ? "active" : ""}" type="button" data-editor-mode="effects" aria-label="Effects"><ha-icon icon="mdi:creation"></ha-icon></button>
          </div>
          <div class="editor-brightness-wrap">
            <span class="editor-brightness-label">${dlClamp(state.brightness || 100, 1, 100)}%</span>
            <button class="editor-brightness" type="button" data-editor-brightness aria-label="Brightness">
              <ha-icon icon="mdi:white-balance-sunny"></ha-icon>
            </button>
          </div>
        </div>
      </div>
    `;
  }

  _renderColorEditor() {
    const member = dlStore().memberState.get(this._editorEntity) || {};
    const rgb = dlSafeRgb(member.rgb || [103, 124, 255]);
    const [colorAngle, sat] = this._rgbToAngleSat(rgb);
    const rad = colorAngle * Math.PI / 180;
    // Place the pin at the same clockwise-from-top angle the wheel paints this
    // color angle, so the current-color pin sits on the matching color on the wheel.
    const left = dlClamp(50 + Math.sin(rad) * sat * 50, 0, 100);
    const top = dlClamp(50 - Math.cos(rad) * sat * 50, 0, 100);
    return `
      <button class="color-wheel" type="button" data-color-wheel aria-label="Set color">
        <span class="color-pin" style="left: ${left}%; top: ${top}%; background: rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]});"><ha-icon icon="mdi:lamp"></ha-icon></span>
      </button>
    `;
  }

  _rgbToAngleSat(rgb) {
    const r = (rgb[0] || 0) / 255;
    const g = (rgb[1] || 0) / 255;
    const b = (rgb[2] || 0) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    let colorAngle = 0;
    if (delta !== 0) {
      if (max === r) {
        colorAngle = (((g - b) / delta) % 6 + 6) % 6;
      } else if (max === g) {
        colorAngle = (b - r) / delta + 2;
      } else {
        colorAngle = (r - g) / delta + 4;
      }
      colorAngle *= 60;
    }
    const sat = max === 0 ? 0 : delta / max;
    return [colorAngle, sat];
  }

  _renderWhiteEditor() {
    const member = dlStore().memberState.get(this._editorEntity) || {};
    const kelvin = Number.isFinite(Number(member.colorTempKelvin))
      ? Number(member.colorTempKelvin)
      : Number.isFinite(Number(member.reportedColorTempKelvin))
        ? Number(member.reportedColorTempKelvin)
        : 4000;
    const ratio = this._whiteRatioForKelvin(kelvin);
    const rgb = dlKelvinToRgb(2200 + (ratio * 4300));
    return `
      <button class="white-field" type="button" data-white-field aria-label="Set color temperature">
        <span class="white-pin" style="left: ${dlClamp(8 + (ratio * 84), 8, 92)}%; background: rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]});"><ha-icon icon="mdi:lamp"></ha-icon></span>
      </button>
    `;
  }

  _whiteRatioForKelvin(kelvin) {
    return dlClamp((Number(kelvin) - 2200) / 4300, 0, 1);
  }

  _renderEffectsEditor(entityId) {
    const supported = this._effectList(entityId);
    const curated = new Set();
    DECENTRALIGHT_EFFECT_GROUPS.forEach((group) => group.tiles.forEach((tile) => curated.add(tile.value)));
    const extras = supported.filter((value) => !curated.has(value) && !["none", "off", "init"].includes(value));
    const groups = DECENTRALIGHT_EFFECT_GROUPS
      .map((group) => ({
        ...group,
        tiles: group.tiles.filter((tile) => supported.includes(tile.value)),
      }))
      .filter((group) => group.tiles.length > 0);
    return `
      <div class="effects-editor">
        ${groups.map((group) => `
          <section class="effect-group">
            <div class="dl-section-title">${dlEscape(group.label)}</div>
            <div class="effect-grid">
              ${group.tiles.map((tile) => `
                <button class="effect-tile" type="button" data-effect-value="${dlEscape(tile.value)}">
                  <span class="effect-art" style="--effect-a: ${tile.colors[0]}; --effect-b: ${tile.colors[1]};"></span>
                  <span class="effect-name">${tile.value === "enchant" && dlStore().individualEnchantActive(entityId) ? "Pause Enchant" : dlEscape(tile.name)}</span>
                  <span class="effect-variant">${dlEscape(tile.value)}</span>
                </button>
              `).join("")}
            </div>
          </section>
        `).join("")}
        ${extras.length ? `
          <section class="effect-group">
            <div class="dl-section-title">DEVICE EFFECTS</div>
            <div class="effect-grid">
              ${extras.map((value) => {
                const colors = dlEffectFallbackColors(value);
                return `
                  <button class="effect-tile" type="button" data-effect-value="${dlEscape(value)}">
                    <span class="effect-art" style="--effect-a: ${colors[0]}; --effect-b: ${colors[1]};"></span>
                    <span class="effect-name">${dlEscape(dlTitle(value))}</span>
                    <span class="effect-variant">${dlEscape(value)}</span>
                  </button>
                `;
              }).join("")}
            </div>
          </section>
        ` : ""}
        ${this._renderSelectEffectSections(entityId)}
      </div>
    `;
  }

  _renderSelectEffectSections(entityId = null) {
    return this._selectEffectTargets(entityId).map((target) => `
      <section class="effect-group">
        <div class="dl-section-title">${dlEscape(target.label)}</div>
        <div class="effect-grid">
          ${target.options.map((option) => {
            const colors = dlEffectFallbackColors(`${target.entity}:${option}`);
            return `
              <button class="effect-tile" type="button" data-effect-value="${dlEscape(option)}" data-effect-target="${dlEscape(target.entity)}">
                <span class="effect-art" style="--effect-a: ${colors[0]}; --effect-b: ${colors[1]};"></span>
                <span class="effect-name">${dlEscape(option)}</span>
              </button>
            `;
          }).join("")}
        </div>
      </section>
    `).join("");
  }

  _selectEffectTargets(entityId = null) {
    const selects = entityId ? this._selectTargetsForLight(entityId) : [];
    return selects.map((targetId) => {
      const state = this._hass && this._hass.states[targetId];
      const attributes = (state && state.attributes) || {};
      const options = (attributes.options || []).filter((option) => dlEffectAllowed(option));
      return {
        entity: targetId,
        label: attributes.friendly_name || targetId,
        options,
      };
    }).filter((target) => target.options.length > 0);
  }

  _selectTargetsForLight(entityId) {
    const mapped = [];
    const map = this.config.effect_select_targets;
    if (map && typeof map === "object" && !Array.isArray(map)) {
      const lightKey = String(entityId || "").replace(/^light\./, "");
      mapped.push(...dlNormalizeEntityList(map[entityId]));
      mapped.push(...dlNormalizeEntityList(map[lightKey]));
    }
    const legacy = dlNormalizeEntityList(this.config.effect_targets)
      .filter((targetId) => targetId.startsWith("select.") && this._selectBelongsToLight(targetId, entityId));
    return dlUnique(mapped.concat(legacy).filter((targetId) => targetId.startsWith("select.")));
  }

  _selectBelongsToLight(selectEntityId, lightEntityId) {
    const selectKey = String(selectEntityId || "").replace(/^select\./, "").toLowerCase();
    const lightKey = String(lightEntityId || "").replace(/^light\./, "").toLowerCase();
    return !!lightKey && (selectKey === `${lightKey}_gradient_scene` || selectKey.startsWith(`${lightKey}_`));
  }

  _effectMemberLights() {
    const lights = dlNormalizeEntityList(this.config.lights);
    if (lights.length) {
      return lights;
    }
    const fromEffects = dlNormalizeEntityList(this.config.effect_targets)
      .filter((entityId) => entityId.startsWith("light."));
    if (fromEffects.length) {
      return fromEffects;
    }
    const group = this.config.group_entity || this.config.entity;
    return dlNormalizeEntityList(this._hass?.states?.[group]?.attributes?.entity_id).filter((id) => id.startsWith("light."));
  }

  _scopeEffectList() {
    const set = new Set();
    this._effectMemberLights().forEach((entityId) => {
      this._effectList(entityId).forEach((value) => set.add(value));
    });
    return Array.from(set);
  }

  _renderScopeEffectsSection() {
    const scenes = this._allSceneCatalog();
    const effects = this._allEffectCatalog();
    if (!scenes.length && !effects.length) {
      return "";
    }
    const count = scenes.length + effects.length;
    return `
      <section class="dl-section catalog-section">
        <div class="dl-section-title">SCENE &amp; EFFECT LIBRARY</div>
        <details class="catalog-card" data-panel-key="catalog">
          <summary>
            <span>Browse scenes and effects</span>
            <span class="catalog-count">${count}</span>
            <ha-icon icon="mdi:chevron-down"></ha-icon>
          </summary>
          <div class="effects-editor effects-scope">
            <p class="catalog-hint">Tap a tile to try it &middot; Tap + or &#10003; to update My Scenes</p>
            ${scenes.length ? `
              <section class="effect-group">
                <div class="dl-section-title">SCENES</div>
                <div class="effect-grid">
                  ${scenes.map((scene) => this._renderCatalogSceneTile(scene)).join("")}
                </div>
              </section>
            ` : ""}
            ${effects.length ? `
              <section class="effect-group">
                <div class="dl-section-title">EFFECTS</div>
                <div class="effect-grid">
                  ${effects.map((effect) => this._renderCatalogEffectTile(effect)).join("")}
                </div>
              </section>
            ` : ""}
          </div>
        </details>
      </section>
    `;
  }

  _renderCatalogSceneTile(scene) {
    const assigned = new Set(this._sceneConfigs().map((item) => item.key)).has(scene.key);
    const colors = this._scenePreviewColors(scene);
    const editable = !!this.config.scene_store_entity;
    const key = dlEscape(scene.key);
    const name = dlEscape(scene.name);
    return `
      <div class="catalog-item">
        <button class="effect-tile catalog-tile ${assigned ? "is-assigned" : ""}" type="button" data-catalog-scene-apply="${key}" aria-label="Try ${name}">
          <span class="effect-art" style="--effect-a: ${colors[0]}; --effect-b: ${colors[1]};"></span>
          <span class="effect-name">${name}</span>
        </button>
        ${editable ? `<button class="catalog-pin ${assigned ? "is-assigned" : ""}" type="button" data-catalog-scene-toggle="${key}" aria-pressed="${assigned ? "true" : "false"}" aria-label="${assigned ? "Remove" : "Add"} ${name} ${assigned ? "from" : "to"} My Scenes"><ha-icon icon="${assigned ? "mdi:check" : "mdi:plus"}"></ha-icon></button>` : ""}
      </div>
    `;
  }

  _renderCatalogEffectTile(effect) {
    const assigned = new Set(this._assignedEffectPresets().map((preset) => preset.value)).has(effect.value);
    const colors = effect.colors || dlEffectFallbackColors(effect.value);
    const editable = !!this.config.effect_store_entity;
    const edit = this._flameEditButton(effect);
    const value = dlEscape(effect.value);
    const name = dlEscape(effect.name || dlTitle(effect.value));
    return `
      <div class="catalog-item${edit ? " flame-catalog-item" : ""}">
        <button class="effect-tile catalog-tile ${assigned ? "is-assigned" : ""}" type="button" data-catalog-effect-apply="${value}" aria-label="Try ${name}">
          <span class="effect-art" style="--effect-a: ${colors[0]}; --effect-b: ${colors[1]};"></span>
          <span class="effect-name">${name}</span>
        </button>
        ${edit}
        ${editable ? `<button class="catalog-pin ${assigned ? "is-assigned" : ""}" type="button" data-catalog-effect-toggle="${value}" aria-pressed="${assigned ? "true" : "false"}" aria-label="${assigned ? "Remove" : "Add"} ${name} ${assigned ? "from" : "to"} My Scenes"><ha-icon icon="${assigned ? "mdi:check" : "mdi:plus"}"></ha-icon></button>` : ""}
      </div>
    `;
  }

  _toggleSceneAssignment(sceneKey) {
    if (!this.config.scene_store_entity) {
      return;
    }
    const key = dlSceneKey(sceneKey);
    if (!key) {
      return;
    }
    const keys = this._sceneConfigs().map((scene) => scene.key);
    const idx = keys.indexOf(key);
    const assigned = idx >= 0;
    const next = assigned ? keys.filter((item) => item !== key) : keys.concat([key]);
    const encoded = this._encodeKeyList(next);
    if (encoded.length > DECENTRALIGHT_INPUT_TEXT_MAX_LENGTH) {
      this.dispatchEvent(new CustomEvent("hass-notification", {
        bubbles: true,
        composed: true,
        detail: { message: "Room scene favorites are full. Remove an unused scene first." },
      }));
      return;
    }
    if (this._writeHelperText(this.config.scene_store_entity, encoded)) {
      this._syncTileOrderMask("s", assigned ? idx : -1);
    }
  }

  _flameEditButton(preset) {
    const base = preset.base || preset.value;
    if (preset.playingOnly || !this.config.effect_store_entity || !["candle", "fireplace"].includes(base)) return "";
    const members = this._effectMemberLights();
    if (this._hass?.states && members.some((id) => Boolean(this._hass.states[id])) &&
        !members.some((id) => dlMaySupportEffect(this._hass.states[id], base, this.config))) {
      return "";
    }
    return `<button class="flame-edit" type="button" data-flame-edit="${dlEscape(preset.value)}" aria-label="Edit ${dlEscape(preset.name)}">Edit</button>`;
  }

  async _changeEffectFavorite(key, options = {}) {
    const scope = dlPlaybackScope(this.config, dlStore());
    const helper = this.config.effect_store_entity;
    if (!helper || !helper.startsWith("input_text.")) {
      throw new Error("A room favorites helper is required.");
    }
    const defaults = dlNormalizeEffectPresets(this.config.effect_presets).map(item => encodeURIComponent(dlEffectValue(item.value)));
    const encoded = encodeURIComponent(key);
    const result = await this._hass.callWS({ type: "call_service", domain: "script", service: "decentralight_effect_favorite",
      service_data: { scope: scope || "", helper, defaults, key: encoded, ...options }, return_response: true });
    const response = result?.response;
    if (response?.error) throw new Error(response.error);
    if (typeof response?.value !== "string" || response.value.split("|").includes(encoded) === Boolean(options.remove)) {
      throw new Error("Home Assistant could not confirm the favorite change.");
    }
    this._helperPending.set(this.config.effect_store_entity, {
      value: response.value,
      until: Date.now() + DECENTRALIGHT_HELPER_PENDING_MS,
    });
    this._render();
    return response.value;
  }

  _openFlameEditor(key) {
    const saved = dlFlameVariation(key);
    const effect = saved?.base || key;
    const lamps = this._effectMemberLights().filter(id =>
      this._hass.states[id]?.state === "on" && dlStore()._lightSupportsColor(id) &&
      (this._hass.states[id].attributes.effect_list || []).some(v => dlEffectValue(v) === effect));
    const dialog = document.createElement("dialog");
    dialog.setAttribute("data-flame-dialog", "");
    dialog.setAttribute("aria-label", `Edit ${dlTitle(effect)}`);
    dialog.innerHTML = `<form>
      <h2>Edit ${dlTitle(effect)}</h2>
      <label>Flame color <input type="color" name="color" value="${saved?.colors[0] || dlEffectCatalogTile(effect).colors[0]}"></label>
      <label>Preview lamp <select name="lamp">${lamps.length ? lamps.map(id =>
        `<option value="${dlEscape(id)}">${dlEscape(this._hass.states[id].attributes.friendly_name || dlTitle(id.slice(6)))}</option>`).join("") : "<option>No lit compatible lamp</option>"}</select></label>
      <button type="button" data-flame-preview ${lamps.length ? "" : "disabled"}>Preview for 5 seconds</button>
      <label>Favorite name <input name="favorite" maxlength="40" required value="${dlEscape(saved?.name || "")}" placeholder="${effect === "candle" ? "Blue Candle" : "Violet Fireplace"}"></label>
      <div role="status" aria-live="polite"></div>
      <div class="flame-actions"><button type="button" data-close>Close</button>
      ${saved ? '<button type="button" data-remove>Remove favorite</button>' : ""}
      <button type="submit">${saved ? "Save changes" : "Save as favorite"}</button></div></form>`;
    this.shadowRoot.append(dialog);
    const form = dialog.querySelector("form");
    const fields = form.elements;
    const status = form.querySelector('[role="status"]');
    dialog.addEventListener("close", () => { dialog.remove(); this._render(); }, { once: true });
    form.querySelector("[data-close]").onclick = () => dialog.close();
    const preview = form.querySelector("[data-flame-preview]");
    preview.onclick = async () => {
      preview.disabled = true;
      try {
        const parameters = dlFlameSettings(this.config, effect, fields.color.value);
        status.textContent = "Previewing on one lamp…";
        const { response } = await this._hass.callWS({
          type: "call_service", domain: "script", service: "decentralight_flame_preview", return_response: true,
          service_data: { lamp: fields.lamp.value, effect, parameters, color: fields.color.value }
        });
        if (response?.error) throw new Error(response.error);
        if (typeof response?.finished !== "boolean") throw new Error("Home Assistant could not confirm the preview.");
        status.textContent = response.finished ? "Preview finished." : "Preview interrupted.";
      } catch (error) { status.textContent = error.message || "Preview failed."; }
      finally { preview.disabled = false; }
    };
    const save = async (event, remove = false) => {
      event.preventDefault();
      const submit = form.querySelector('[type="submit"]');
      if (submit.disabled) return;
      submit.disabled = true;
      try {
        const name = fields.favorite.value.trim();
        if (!remove && !name) throw new Error("Enter a name for this favorite.");
        if (!remove) dlFlameSettings(this.config, effect, fields.color.value);
        const next = remove ? key : dlFlameKey(effect, fields.color.value, name);
        await this._changeEffectFavorite(next, { ...(saved ? { previous: key } : {}), remove });
        dialog.close();
      } catch (error) { status.textContent = error.message || "The favorite could not be saved."; }
      finally { submit.disabled = false; }
    };
    form.onsubmit = event => save(event);
    const remove = form.querySelector("[data-remove]");
    if (remove) remove.onclick = event => save(event, true);
    dialog.showModal();
  }

  _toggleEffectAssignment(value) {
    if (!this.config.effect_store_entity) {
      return;
    }
    const effect = dlEffectValue(value);
    if (!dlEffectAllowed(effect)) {
      return;
    }
    const values = this._assignedEffectPresets().map((preset) => preset.value);
    const idx = values.indexOf(effect);
    const assigned = idx >= 0;
    if (this.config.effect_store_entity && this.config.effect_store_entity.startsWith("input_text.") &&
        this._hass?.states?.["script.decentralight_effect_favorite"]) {
      if (this._pendingEffectToggles.has(effect)) return;
      this._pendingEffectToggles.add(effect);
      this._changeEffectFavorite(effect, { remove: assigned })
        .then(() => this._syncTileOrderMask("e", assigned ? idx : -1))
        .catch(error => {
          this.dispatchEvent(new CustomEvent("hass-notification", { bubbles: true, composed: true,
            detail: { message: error.message || "Could not update room favorites." } }));
        })
        .finally(() => {
          this._pendingEffectToggles.delete(effect);
        });
      return;
    }
    const next = assigned ? values.filter((item) => item !== effect) : values.concat([effect]);
    const encoded = this._encodeKeyList(next);
    if (encoded.length > DECENTRALIGHT_INPUT_TEXT_MAX_LENGTH) {
      this.dispatchEvent(new CustomEvent("hass-notification", {
        bubbles: true,
        composed: true,
        detail: { message: "Room favorites are full. Remove an unused favorite first." },
      }));
      return;
    }
    if (this._writeHelperText(this.config.effect_store_entity, encoded)) {
      this._syncTileOrderMask("e", assigned ? idx : -1);
    }
  }

  _paintScopeEffects() {
    const tiles = this.shadowRoot.querySelectorAll("[data-effect-scope][data-effect-value]");
    if (!tiles.length) {
      return;
    }
    tiles.forEach((tile) => {
      tile.classList.remove("disabled");
      tile.removeAttribute("disabled");
    });
  }

  _currentEffectVocabSig() {
    if (!this._isDetailCard()) {
      return "";
    }
    const selects = this._selectEffectTargets(this._editorEntity)
      .map((target) => `${target.entity}:${target.options.join(",")}`)
      .join("|");
    const active = dlStore()._serverPlayback(this._dlScopeId)?.split(":effect:")[1];
    const loaded = this._effectMemberLights().filter((id) => Boolean(this._hass?.states?.[id])).length;
    return `${this._scopeEffectList().slice().sort().join(",")}#${selects}#${this._helperText(this.config.effect_store_entity)}#${this._helperText(this.config.scene_store_entity)}#${this._helperText(this.config.tile_order_entity)}#${dlFlameVariation(active) ? active : ""}#${loaded}`;
  }

  _wakeScheduleConfig() {
    const explicit = this.config.wake_schedule;
    if (explicit === false) {
      return null;
    }
    if (explicit && typeof explicit === "object" && explicit.time_entity && explicit.weekdays_entity && explicit.script_entity) {
      return {
        timeId: explicit.time_entity,
        weekdaysId: explicit.weekdays_entity,
        scriptId: explicit.script_entity,
        label: explicit.label || "Weekday sunrise",
        meta: explicit.meta || "30 min to 100%",
      };
    }
    const scope = dlPlaybackScope(this.config, dlStore()) || (typeof this.config.area_id === "string" ? this.config.area_id : null);
    if (!scope || !this._hass?.states) {
      return null;
    }
    const timeId = `input_datetime.decentralight_${scope}_schedule_time`;
    const weekdaysId = `input_boolean.decentralight_${scope}_schedule_weekdays_enabled`;
    const scriptId = `script.decentralight_wake_${scope}`;
    if (this._hass.states[timeId] && this._hass.states[weekdaysId] && this._hass.states[scriptId]) {
      return { timeId, weekdaysId, scriptId, label: "Weekday sunrise", meta: "30 min to 100%" };
    }
    return null;
  }

  _sunsetScheduleConfig() {
    const explicit = this.config.sunset_schedule;
    if (explicit === false) {
      return null;
    }
    if (explicit && typeof explicit === "object" && explicit.enabled_entity && explicit.script_entity) {
      return {
        enabledId: explicit.enabled_entity,
        scriptId: explicit.script_entity,
        label: explicit.label || "Sunset lights",
        meta: explicit.meta || "On 30 min before sunset",
      };
    }
    const scope = dlPlaybackScope(this.config, dlStore()) || (typeof this.config.area_id === "string" ? this.config.area_id : null);
    if (!scope || !this._hass?.states) {
      return null;
    }
    const enabledId = `input_boolean.decentralight_${scope}_sunset_enabled`;
    const scriptId = `script.decentralight_sunset_${scope}`;
    if (this._hass.states[enabledId] && this._hass.states[scriptId]) {
      return { enabledId, scriptId, label: "Sunset lights", meta: "On 30 min before sunset" };
    }
    return null;
  }

  _paintWakeRamp() {
    if (!this._hass) {
      return;
    }
    const timeInput = this.shadowRoot.querySelector("[data-wake-time]");
    if (timeInput) {
      const state = this._hass.states[timeInput.dataset.wakeTime];
      const raw = state && typeof state.state === "string" ? state.state : "";
      const value = /^\d{2}:\d{2}/.test(raw) ? raw.slice(0, 5) : "";
      if (value && timeInput.value !== value && this.shadowRoot.activeElement !== timeInput) {
        timeInput.value = value;
      }
    }
    const weekdaysToggle = this.shadowRoot.querySelector("[data-wake-weekdays]");
    if (weekdaysToggle) {
      const state = this._hass.states[weekdaysToggle.dataset.wakeWeekdays];
      weekdaysToggle.setAttribute("aria-pressed", state && state.state === "on" ? "true" : "false");
    }
    this.shadowRoot.querySelectorAll("[data-automation-toggle]").forEach((toggle) => {
      const state = this._hass.states[toggle.dataset.automationToggle];
      toggle.setAttribute("aria-pressed", state && state.state === "on" ? "true" : "false");
    });
  }

  _renderAutomationSection() {
    const scenes = this._sceneConfigs();
    const hasLights = this._detailLightEntities().length > 0;
    const wake = this._renderWakeRampControls();
    const sunset = this._renderOutdoorSunsetControls();
    if ((!scenes.length || !hasLights) && !wake && !sunset) {
      return "";
    }
    const playable = this._sceneLoopPlayable();
    const sceneRows = scenes.length && hasLights ? `
      <div class="automation-group">
        ${scenes.map((scene, index) => {
          const colors = this._scenePreviewColors(scene);
          return `
            <div class="automation-row">
              <span class="automation-art" style="--scene-a: ${colors[0]}; --scene-b: ${colors[1]};"></span>
              <span class="automation-name">${dlEscape(scene.name)}</span>
              <button class="scene-play automation-play" type="button" data-scene-play-index="${index}" data-scene-play-key="${dlEscape(scene.key || scene.name)}" aria-label="Play ${dlEscape(scene.name)}" ${playable ? "" : "disabled"}></button>
            </div>
          `;
        }).join("")}
      </div>
    ` : "";
    const count = (scenes.length && hasLights ? scenes.length : 0) + (wake ? 1 : 0) + (sunset ? 1 : 0);
    return `
      <section class="dl-section automation-section">
        <div class="dl-section-title">AUTOMATIONS</div>
        <details class="automation-card" data-panel-key="automations">
          <summary>
            <span>Room actions</span>
            <span class="catalog-count">${count}</span>
            <ha-icon icon="mdi:chevron-down"></ha-icon>
          </summary>
          <div class="automation-list">
            ${sceneRows}
            ${wake}
            ${sunset}
          </div>
        </details>
      </section>
    `;
  }

  _renderWakeRampControls() {
    const wake = this._wakeScheduleConfig();
    if (!wake) {
      return "";
    }
    const { timeId, weekdaysId, scriptId, label, meta } = wake;
    const timeState = this._hass && this._hass.states[timeId];
    const rawTime = timeState && typeof timeState.state === "string" ? timeState.state : "";
    const timeValue = /^\d{2}:\d{2}/.test(rawTime) ? rawTime.slice(0, 5) : "";
    const weekdaysState = this._hass && this._hass.states[weekdaysId];
    const weekdaysOn = !!(weekdaysState && weekdaysState.state === "on");
    return `
      <div class="wake-card">
        <div class="automation-subtitle">WAKE RAMP</div>
        <div class="wake-row">
          <span class="wake-copy">
            <span class="wake-name">${dlEscape(label)}</span>
            <span class="wake-meta">${dlEscape(meta)}</span>
          </span>
          <button class="toggle wake-toggle" type="button" data-wake-weekdays="${dlEscape(weekdaysId)}" aria-pressed="${weekdaysOn ? "true" : "false"}" aria-label="Toggle ${dlEscape(label)}"><span></span></button>
        </div>
        <div class="wake-row">
          <span class="wake-copy">
            <span class="wake-name">Start time</span>
            <span class="wake-meta">Skipped if already on</span>
          </span>
          <input class="wake-time" type="time" value="${dlEscape(timeValue)}" data-wake-time="${dlEscape(timeId)}" aria-label="Wake ramp start time" />
        </div>
        <button class="pill-button wake-run" type="button" data-run-wake="${dlEscape(scriptId)}">Run sunrise ramp</button>
      </div>
    `;
  }

  _renderOutdoorSunsetControls() {
    const sunset = this._sunsetScheduleConfig();
    if (!sunset) {
      return "";
    }
    const { enabledId, scriptId, label, meta } = sunset;
    const enabledState = this._hass && this._hass.states[enabledId];
    const enabled = !!(enabledState && enabledState.state === "on");
    return `
      <div class="wake-card sunset-card">
        <div class="automation-subtitle">SUNSET</div>
        <div class="wake-row">
          <span class="wake-copy">
            <span class="wake-name">${dlEscape(label)}</span>
            <span class="wake-meta">${dlEscape(meta)}</span>
          </span>
          <button class="toggle wake-toggle" type="button" data-automation-toggle="${dlEscape(enabledId)}" aria-pressed="${enabled ? "true" : "false"}" aria-label="Toggle ${dlEscape(label)}"><span></span></button>
        </div>
        <button class="pill-button wake-run" type="button" data-run-script="${dlEscape(scriptId)}">Run sunset lights</button>
      </div>
    `;
  }

  _callHass(domain, service, data) {
    if (!this._hass || !this._hass.callService) {
      return;
    }
    const request = this._hass.callService(domain, service, data);
    if (request && typeof request.catch === "function") {
      request.catch((error) => console.error("decentralight-room-card v2 service failed", domain, service, data, error));
    }
  }

  _attachDragControl(element, handler) {
    if (!element) {
      return;
    }
    let dragging = false;
    let pointerId = null;
    let lastCall = 0;
    let moved = false;
    const move = (event) => {
      if (!dragging) {
        return;
      }
      if (pointerId != null && event.pointerId != null && event.pointerId !== pointerId) {
        return;
      }
      event.preventDefault();
      const now = Date.now();
      if (now - lastCall < DECENTRALIGHT_BRIGHTNESS_COMMIT_MS) {
        return;
      }
      lastCall = now;
      moved = true;
      handler(event, "move", element);
    };
    const end = (event) => {
      if (!dragging) {
        return;
      }
      if (pointerId != null && event.pointerId != null && event.pointerId !== pointerId) {
        return;
      }
      dragging = false;
      this._editorDragActive = false;
      // A real release applies the final position; a cancel aborts without
      // applying the possibly-stale cancel coordinates.
      if (event.type !== "pointercancel" && moved) {
        handler(event, "move", element);
      }
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      try {
        if (pointerId != null && element.hasPointerCapture && element.hasPointerCapture(pointerId)) {
          element.releasePointerCapture(pointerId);
        }
      } catch (error) {
        // ignore
      }
      pointerId = null;
    };
    element.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (dragging) {
        return;
      }
      dragging = true;
      this._editorDragActive = true;
      pointerId = event.pointerId;
      lastCall = 0;
      moved = false;
      // Capture is best-effort only; the window-level move/end listeners keep the
      // drag alive even if the HA webview rejects capture or the finger leaves
      // this small control — the same fallback the main surface slider uses.
      try {
        element.setPointerCapture(pointerId);
      } catch (error) {
        // best-effort
      }
      window.addEventListener("pointermove", move, { passive: false });
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
      handler(event, "start", element);
      handler(event, "move", element);
    });
  }

  _refreshEditor() {
    const host = this.shadowRoot.querySelector("[data-editor-host]");
    if (!host) {
      this._render();
      return;
    }
    host.innerHTML = this._editorEntity ? this._renderEditor() : "";
    this._attachEditorEvents(host);
    this._attachEffectEvents(host);
    this._paintEditor();
  }

  _attachEditorEvents(root) {
    if (!root) {
      return;
    }
    root.querySelectorAll("[data-close-editor]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this._editorEntity = null;
        this._refreshEditor();
      });
    });
    root.querySelectorAll("[data-editor-mode]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this._editorMode = button.dataset.editorMode;
        this._refreshEditor();
      });
    });
    root.querySelectorAll("[data-light-toggle-entity]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        dlStore().toggleLight(button.dataset.lightToggleEntity);
      });
    });
    this._attachDragControl(root.querySelector("[data-color-wheel]"), (event, phase, element) => this._setColorFromWheel(event, phase, element));
    this._attachDragControl(root.querySelector("[data-white-field]"), (event, phase, element) => this._setWhiteFromField(event, phase, element));
    this._attachDragControl(root.querySelector("[data-editor-brightness]"), (event, phase) => this._setEditorBrightness(event, phase));
  }

  _attachEffectEvents(root) {
    if (!root) {
      return;
    }
    root.querySelectorAll("[data-effect-value]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const value = button.dataset.effectValue;
        if (button.dataset.effectScope) {
          if (this._editingSceneOrder) return;
          const lights = this._effectMemberLights();
          dlStore().applyEffectToMembers(lights, value, this._dlScopeId, this.config, this._mapApplyOptions(lights));
        } else if (button.dataset.effectTarget) {
          dlStore().applyEffect(button.dataset.effectTarget, value, this._editorEntity, null, this.config);
        } else {
          dlStore().applyEffect(this._editorEntity, value, this._editorEntity, null, this.config);
        }
      });
    });
  }

  _attachEvents() {
    this.shadowRoot.querySelectorAll("[data-flame-edit]").forEach(button => {
      button.onclick = () => this._openFlameEditor(button.dataset.flameEdit);
    });
    this.shadowRoot.querySelectorAll("[data-dl-surface]").forEach((surface) => {
      surface.addEventListener("pointerdown", (event) => this._startDrag(event));
      surface.addEventListener("click", (event) => this._openCard(event));
      surface.addEventListener("keydown", (event) => this._surfaceKey(event));
    });
    this.shadowRoot.querySelectorAll("[data-toggle]").forEach((button) => {
      button.addEventListener("click", (event) => this._toggle(event));
      button.addEventListener("pointerdown", (event) => event.stopPropagation());
    });
    this.shadowRoot.querySelectorAll("[data-back]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this._navigateToHome();
      });
      button.addEventListener("pointerdown", (event) => event.stopPropagation());
    });
    this.shadowRoot.querySelectorAll("[data-scene-order-edit]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this._enterSceneOrderEdit();
      });
    });
    this.shadowRoot.querySelectorAll("[data-scene-order-cancel]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this._cancelSceneOrderEdit();
      });
    });
    this.shadowRoot.querySelectorAll("[data-scene-order-save]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this._saveSceneOrderEdit();
      });
    });
    if (this._editingSceneOrder) {
      this._attachSceneOrderDrag();
    }
    this.shadowRoot.querySelectorAll("[data-scene-index]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (this._editingSceneOrder) return;
        const scene = this._sceneConfigs()[Number(button.dataset.sceneIndex)];
        dlStore().selectScene(this.config, scene, this._mapApplyOptions(this._detailLightEntities()));
      });
    });
    this.shadowRoot.querySelectorAll("[data-scene-play-index]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (this._editingSceneOrder) return;
        const scene = this._sceneConfigs()[Number(button.dataset.scenePlayIndex)];
        dlStore().toggleSceneLoop(this.config, scene, this._mapApplyOptions(this._detailLightEntities()));
      });
    });
    this.shadowRoot.querySelectorAll("[data-effect-play-value]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (this._editingSceneOrder) return;
        const lights = this._effectMemberLights();
        dlStore().toggleEffectLoop(this.config, button.dataset.effectPlayValue, lights, this._mapApplyOptions(lights));
      });
    });
    this.shadowRoot.querySelectorAll("[data-base-preset]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (this._editingSceneOrder) return;
        dlStore().applyBasePreset(this.config);
      });
    });
    this.shadowRoot.querySelectorAll("[data-catalog-scene-apply]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        dlStore().selectScene(this.config, { scene_id: button.dataset.catalogSceneApply }, this._mapApplyOptions(this._detailLightEntities()));
      });
    });
    this.shadowRoot.querySelectorAll("[data-catalog-effect-apply]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        const lights = this._effectMemberLights();
        dlStore().applyEffectToMembers(lights, button.dataset.catalogEffectApply, this._dlScopeId, this.config, this._mapApplyOptions(lights));
      });
    });
    this.shadowRoot.querySelectorAll("[data-catalog-scene-toggle]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this._toggleSceneAssignment(button.dataset.catalogSceneToggle);
      });
    });
    this.shadowRoot.querySelectorAll("[data-catalog-effect-toggle]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this._toggleEffectAssignment(button.dataset.catalogEffectToggle);
      });
    });
    this.shadowRoot.querySelectorAll("[data-map-dot]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this._selectMapLight(button.dataset.mapDot);
      });
      button.addEventListener("pointerdown", (event) => this._startMapDrag(event, button.dataset.mapDot));
    });
    this.shadowRoot.querySelectorAll("[data-map-height]").forEach((input) => {
      input.addEventListener("pointerdown", (event) => event.stopPropagation());
      input.addEventListener("input", (event) => {
        event.stopPropagation();
        this._setMapHeight(input.dataset.mapHeight, input.value, false);
      });
      input.addEventListener("change", (event) => {
        event.stopPropagation();
        this._setMapHeight(input.dataset.mapHeight, input.value, true);
      });
    });
    this.shadowRoot.querySelectorAll("[data-light-entity]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this._editorEntity = button.dataset.lightEntity;
        this._editorMode = "color";
        this._refreshEditor();
      });
    });
    this.shadowRoot.querySelectorAll("[data-light-toggle-entity]").forEach((button) => {
      if (button.closest("[data-editor-host]")) {
        return;
      }
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        dlStore().toggleLight(button.dataset.lightToggleEntity);
      });
    });
    this.shadowRoot.querySelectorAll("[data-wake-time]").forEach((input) => {
      input.addEventListener("pointerdown", (event) => event.stopPropagation());
      input.addEventListener("click", (event) => event.stopPropagation());
      input.addEventListener("change", (event) => {
        const raw = event.target.value;
        if (!raw) {
          return;
        }
        const time = raw.length === 5 ? `${raw}:00` : raw;
        this._callHass("input_datetime", "set_datetime", { entity_id: event.target.dataset.wakeTime, time });
      });
    });
    this.shadowRoot.querySelectorAll("[data-wake-weekdays]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        button.setAttribute("aria-pressed", button.getAttribute("aria-pressed") !== "true" ? "true" : "false");
        this._callHass("input_boolean", "toggle", { entity_id: button.dataset.wakeWeekdays });
      });
    });
    this.shadowRoot.querySelectorAll("[data-automation-toggle]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        button.setAttribute("aria-pressed", button.getAttribute("aria-pressed") !== "true" ? "true" : "false");
        this._callHass("input_boolean", "toggle", { entity_id: button.dataset.automationToggle });
      });
    });
    this.shadowRoot.querySelectorAll("[data-run-wake]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this._flashActionButton(button, "Running...");
        this._callHass("script", "turn_on", { entity_id: button.dataset.runWake });
      });
    });
    this.shadowRoot.querySelectorAll("[data-run-script]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        this._flashActionButton(button, "Running...");
        this._callHass("script", "turn_on", { entity_id: button.dataset.runScript });
      });
    });
    this._attachEditorEvents(this.shadowRoot.querySelector("[data-editor-host]"));
    this._attachEffectEvents(this.shadowRoot);
  }

  _syncTileOrderMask(kindChar, removedOrdinal) {
    if (!this._canReorderTiles()) return;
    const mask = this._tileOrderMask();
    if (!mask) return;
    const chars = Array.from(mask);
    if (removedOrdinal >= 0) {
      let seen = 0;
      for (let i = 0; i < chars.length; i++) {
        if (chars[i] === kindChar) {
          if (seen === removedOrdinal) {
            chars.splice(i, 1);
            break;
          }
          seen += 1;
        }
      }
    } else if (chars.length < DECENTRALIGHT_INPUT_TEXT_MAX_LENGTH) {
      chars.push(kindChar);
    }
    const next = chars.join("") || DECENTRALIGHT_EMPTY_LIST_VALUE;
    this._writeHelperText(this.config.tile_order_entity, next);
  }

  _enterSceneOrderEdit() {
    if (!this._canReorderTiles()) {
      return;
    }
    this._cancelSceneDrag();
    this._editingSceneOrder = true;
    this._selectedEditToken = null;
    this._draftSceneOrder = this._favoriteOrderItems(this._sceneConfigs())
      .filter((item) => !(item.kind === "effect" && item.preset && item.preset.playingOnly))
      .map((item) => item.token);
    this._render();
  }

  _cancelSceneOrderEdit() {
    this._cancelSceneDrag();
    this._editingSceneOrder = false;
    this._draftSceneOrder = null;
    this._selectedEditToken = null;
    this._render();
  }

  _saveSceneOrderEdit() {
    if (!this._canReorderTiles() || !Array.isArray(this._draftSceneOrder)) {
      this._cancelSceneOrderEdit();
      return;
    }
    this._cancelSceneDrag();
    // Intersect draft with LIVE scenes & effects so a favorite removed during Reorder is never resurrected!
    const liveHasBase = Boolean(dlNormalizeBasePreset(this.config.base_preset));
    const liveSceneKeys = this._sceneConfigs().map((scene) => scene.key);
    const liveSceneSet = new Set(liveSceneKeys);
    const liveEffectKeys = this._assignedEffectPresets().map((preset) => preset.value);
    const liveEffectSet = new Set(liveEffectKeys);

    const finalTokens = [];
    const seen = new Set();
    this._draftSceneOrder.forEach((tok) => {
      if (seen.has(tok)) return;
      if (tok === "b:" && liveHasBase) {
        finalTokens.push(tok);
        seen.add(tok);
      } else if (tok.startsWith("s:") && liveSceneSet.has(tok.slice(2))) {
        finalTokens.push(tok);
        seen.add(tok);
      } else if (tok.startsWith("e:") && liveEffectSet.has(tok.slice(2))) {
        finalTokens.push(tok);
        seen.add(tok);
      }
    });
    if (liveHasBase && !seen.has("b:")) finalTokens.push("b:");
    liveSceneKeys.forEach((k) => { if (!seen.has(`s:${k}`)) finalTokens.push(`s:${k}`); });
    liveEffectKeys.forEach((v) => { if (!seen.has(`e:${v}`)) finalTokens.push(`e:${v}`); });

    const orderedScenes = finalTokens.filter((t) => t.startsWith("s:")).map((t) => t.slice(2));
    const orderedEffects = finalTokens.filter((t) => t.startsWith("e:")).map((t) => t.slice(2));
    const mask = finalTokens.map((t) => t[0]).join("") || DECENTRALIGHT_EMPTY_LIST_VALUE;
    const encodedScenes = this._encodeKeyList(orderedScenes);
    const encodedEffects = this._encodeKeyList(orderedEffects);

    if (mask.length > DECENTRALIGHT_INPUT_TEXT_MAX_LENGTH || encodedScenes.length > DECENTRALIGHT_INPUT_TEXT_MAX_LENGTH || encodedEffects.length > DECENTRALIGHT_INPUT_TEXT_MAX_LENGTH) {
      this.dispatchEvent(new CustomEvent("hass-notification", {
        bubbles: true,
        composed: true,
        detail: { message: "Too many favorites to save this order. Remove an unused favorite first." },
      }));
      return;
    }

    this._editingSceneOrder = false;
    this._draftSceneOrder = null;
    this._selectedEditToken = null;
    this._writeHelperText(this.config.scene_store_entity, encodedScenes);
    this._writeHelperText(this.config.effect_store_entity, encodedEffects);
    this._writeHelperText(this.config.tile_order_entity, mask);
  }

  _moveDraftToken(fromToken, toToken) {
    if (!Array.isArray(this._draftSceneOrder) || !fromToken || !toToken || fromToken === toToken) {
      return false;
    }
    const fromIdx = this._draftSceneOrder.indexOf(fromToken);
    const toIdx = this._draftSceneOrder.indexOf(toToken);
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) {
      return false;
    }
    this._draftSceneOrder.splice(fromIdx, 1);
    this._draftSceneOrder.splice(toIdx, 0, fromToken);
    return true;
  }

  _cancelSceneDrag() {
    const drag = this._sceneDrag;
    if (!drag) {
      return;
    }
    if (drag.holdTimer) window.clearTimeout(drag.holdTimer);
    if (drag.autoScrollRaf) window.cancelAnimationFrame(drag.autoScrollRaf);
    if (drag.onMove) window.removeEventListener("pointermove", drag.onMove);
    if (drag.onUp) {
      window.removeEventListener("pointerup", drag.onUp);
      window.removeEventListener("pointercancel", drag.onUp);
    }
    if (drag.onTouchMove && drag.strip) {
      drag.strip.removeEventListener("touchmove", drag.onTouchMove);
    }
    if (drag.tile) {
      drag.tile.classList.remove("is-dragging");
      drag.tile.style.transform = "";
      try {
        if (drag.pointerId != null) drag.tile.releasePointerCapture(drag.pointerId);
      } catch (error) {
        // Ignore release errors when pointer capture was not active.
      }
    }
    this._sceneDrag = null;
  }

  _attachSceneOrderDrag() {
    const strip = this.shadowRoot.querySelector(".scene-strip.is-editing");
    if (!strip) {
      return;
    }
    strip.querySelectorAll("[data-order-token]").forEach((tile) => {
      tile.addEventListener("click", (event) => {
        if (!this._editingSceneOrder) return;
        event.preventDefault();
        event.stopPropagation();
        const token = tile.dataset.orderToken;
        if (!this._selectedEditToken && this._sceneDragSuppressClick && this._sceneDragSuppressClick.token === token && Date.now() < this._sceneDragSuppressClick.until) {
          this._sceneDragSuppressClick = null;
          return;
        }
        this._sceneDragSuppressClick = null;
        if (!token || !Array.isArray(this._draftSceneOrder) || !this._draftSceneOrder.includes(token)) return;
        if (!this._selectedEditToken) {
          this._selectedEditToken = token;
          this._render();
        } else if (this._selectedEditToken === token) {
          this._selectedEditToken = null;
          this._render();
        } else {
          this._moveDraftToken(this._selectedEditToken, token);
          this._selectedEditToken = null;
          this._render();
        }
      });
      tile.addEventListener("pointerdown", (event) => {
        if (!this._editingSceneOrder || (event.button != null && event.button !== 0)) {
          return;
        }
        const token = tile.dataset.orderToken;
        if (!token || !Array.isArray(this._draftSceneOrder) || !this._draftSceneOrder.includes(token)) {
          return;
        }
        this._cancelSceneDrag();
        const isMouse = event.pointerType === "mouse";
        const drag = {
          strip,
          tile,
          token,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          lastX: event.clientX,
          lastY: event.clientY,
          anchorX: event.clientX,
          anchorY: event.clientY,
          active: false,
          holdTimer: 0,
          autoScrollRaf: 0,
          onMove: null,
          onUp: null,
          onTouchMove: null,
        };
        const reorderAt = (clientX, clientY) => {
          const tiles = Array.from(strip.querySelectorAll("[data-order-token]"));
          const hit = tiles.find((candidate) => {
            if (candidate === tile) return false;
            const r = candidate.getBoundingClientRect();
            return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
          });
          if (!hit) return;
          const targetToken = hit.dataset.orderToken;
          const fromIdx = this._draftSceneOrder.indexOf(token);
          const toIdx = this._draftSceneOrder.indexOf(targetToken);
          if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return;
          const before = tile.getBoundingClientRect();
          this._moveDraftToken(token, targetToken);
          if (fromIdx < toIdx) {
            strip.insertBefore(tile, hit.nextSibling);
          } else {
            strip.insertBefore(tile, hit);
          }
          const after = tile.getBoundingClientRect();
          drag.anchorX += (after.left - before.left);
          drag.anchorY += (after.top - before.top);
          tile.style.transform = `translate3d(${clientX - drag.anchorX}px, ${clientY - drag.anchorY}px, 0) scale(1.04)`;
        };
        const activate = () => {
          if (drag.active || this._sceneDrag !== drag) return;
          drag.active = true;
          drag.anchorX = drag.lastX;
          drag.anchorY = drag.lastY;
          this._selectedEditToken = null;
          strip.querySelectorAll(".is-edit-picked").forEach((el) => el.classList.remove("is-edit-picked"));
          tile.classList.add("is-dragging");
          try {
            if (drag.pointerId != null) tile.setPointerCapture(drag.pointerId);
          } catch (error) {
            // Best-effort pointer capture for mobile webviews.
          }
          tile.style.transform = "translate3d(0px, 0px, 0) scale(1.04)";
          const tickScroll = () => {
            if (!drag.active || this._sceneDrag !== drag) return;
            const rect = strip.getBoundingClientRect();
            const edge = 44;
            let step = 0;
            if (drag.lastX < rect.left + edge) step = -8;
            else if (drag.lastX > rect.right - edge) step = 8;
            if (step) {
              const prev = strip.scrollLeft;
              strip.scrollLeft += step;
              const delta = strip.scrollLeft - prev;
              if (delta) {
                drag.anchorX -= delta;
                tile.style.transform = `translate3d(${drag.lastX - drag.anchorX}px, ${drag.lastY - drag.anchorY}px, 0) scale(1.04)`;
                reorderAt(drag.lastX, drag.lastY);
              }
            }
            drag.autoScrollRaf = window.requestAnimationFrame(tickScroll);
          };
          drag.autoScrollRaf = window.requestAnimationFrame(tickScroll);
        };
        drag.onTouchMove = (touchEvent) => {
          if (drag.active) {
            touchEvent.preventDefault();
          }
        };
        strip.addEventListener("touchmove", drag.onTouchMove, { passive: false });
        if (!isMouse) {
          drag.holdTimer = window.setTimeout(activate, 180);
        }
        drag.onMove = (moveEvent) => {
          if (drag.pointerId != null && moveEvent.pointerId != null && moveEvent.pointerId !== drag.pointerId) return;
          drag.lastX = moveEvent.clientX;
          drag.lastY = moveEvent.clientY;
          const dist = Math.hypot(moveEvent.clientX - drag.startX, moveEvent.clientY - drag.startY);
          if (!drag.active) {
            if (isMouse && dist >= 6) {
              activate();
            } else if (!isMouse && dist > 8) {
              this._cancelSceneDrag();
              return;
            }
          }
          if (!drag.active) return;
          moveEvent.preventDefault();
          tile.style.transform = `translate3d(${moveEvent.clientX - drag.anchorX}px, ${moveEvent.clientY - drag.anchorY}px, 0) scale(1.04)`;
          reorderAt(moveEvent.clientX, moveEvent.clientY);
        };
        drag.onUp = (upEvent) => {
          if (drag.pointerId != null && upEvent && upEvent.pointerId != null && upEvent.pointerId !== drag.pointerId) return;
          const wasDrag = drag.active;
          this._cancelSceneDrag();
          if (wasDrag) {
            this._sceneDragSuppressClick = { token, until: Date.now() + 350 };
          }
        };
        this._sceneDrag = drag;
        window.addEventListener("pointermove", drag.onMove, { passive: false });
        window.addEventListener("pointerup", drag.onUp);
        window.addEventListener("pointercancel", drag.onUp);
      });
    });
  }

  _flashActionButton(button, label) {
    if (!button) {
      return;
    }
    const original = button.dataset.originalLabel || button.textContent || "";
    button.dataset.originalLabel = original;
    button.classList.add("is-running");
    button.setAttribute("aria-busy", "true");
    button.textContent = label;
    window.clearTimeout(button._dlResetTimer);
    button._dlResetTimer = window.setTimeout(() => {
      button.classList.remove("is-running");
      button.removeAttribute("aria-busy");
      button.textContent = button.dataset.originalLabel || original;
    }, 1800);
  }

  _startDrag(event) {
    if (!this._hass || this._dragging || (event.pointerType === "mouse" && event.button !== 0) || this._isInteractiveEvent(event)) {
      return;
    }
    this._dragging = true;
    this._activeDrag = false;
    this._dragMoved = false;
    this._dragStartX = event.clientX;
    this._dragStartY = event.clientY;
    const current = dlStore().state(this._dlScopeId);
    this._dragStartPercent = dlClamp((current && current.brightness) || 100, 1, 100);
    this._dragSurface = event.currentTarget;
    this._dragPointerId = event.pointerId;
    // Do NOT capture the pointer here. Capturing on pointerdown — before we know
    // whether this is a horizontal brightness drag or a vertical scroll — makes
    // the HA mobile webview hand the touch to this element and swallow the user's
    // scroll. Capture is deferred to _moveDrag once horizontal intent is proven.
    window.addEventListener("pointermove", this._moveDragBound || (this._moveDragBound = (moveEvent) => this._moveDrag(moveEvent)), { passive: false });
  }

  _moveDrag(event) {
    if (!this._dragging) {
      return;
    }
    if (this._dragPointerId != null && event.pointerId != null && event.pointerId !== this._dragPointerId) {
      return;
    }
    const surface = this._dragSurface || this.shadowRoot.querySelector("[data-dl-surface]");
    const deltaX = Math.abs(event.clientX - this._dragStartX);
    const deltaY = Math.abs(event.clientY - this._dragStartY);
    if (!this._activeDrag) {
      if (deltaY > 8 && deltaY > deltaX) {
        this._cancelPendingDrag();
        return;
      }
      if (deltaX <= 5 || deltaX <= deltaY * 1.1) {
        return;
      }
    }
    event.preventDefault();
    event.stopPropagation();
    if (!this._activeDrag) {
      this._activeDrag = true;
      this._dragMoved = true;
      // Now that horizontal intent is proven, capture the pointer so the rest of
      // the drag tracks cleanly even if the finger leaves the surface.
      try {
        if (surface && this._dragPointerId != null) {
          surface.setPointerCapture(this._dragPointerId);
        }
      } catch (error) {
        // Some HA mobile webviews reject pointer capture; best-effort only.
      }
      if (!dlStore().beginBrightness(this._dlScopeId)) {
        this._cancelPendingDrag();
        return;
      }
      this._dragStartPercent = dlStore().activeGesture.startPercent;
      dlStore().updateBrightness(this._dlScopeId, this._percentFromDragDelta(surface, event), false);
      return;
    }
    dlStore().updateBrightness(this._dlScopeId, this._percentFromDragDelta(surface, event), false);
  }

  _endDrag(event) {
    if (!this._dragging) {
      return;
    }
    if (this._dragPointerId != null && event && event.pointerId != null && event.pointerId !== this._dragPointerId) {
      return;
    }
    if (event && this._activeDrag) {
      event.preventDefault();
      event.stopPropagation();
    }
    const surface = this._dragSurface || this.shadowRoot.querySelector("[data-dl-surface]");
    // On pointercancel the coordinates can be stale or the system reclaimed the
    // touch, so commit the last good gesture value rather than the cancel point.
    const cancelled = event && event.type === "pointercancel";
    const percent = !cancelled && this._activeDrag && surface && event && Number.isFinite(event.clientX)
      ? this._percentFromDragDelta(surface, event)
      : (dlStore().activeGesture && dlStore().activeGesture.percent);
    if (this._activeDrag) {
      dlStore().finishBrightness(this._dlScopeId, percent);
    }
    this._releasePointer();
    this._dragging = false;
    this._activeDrag = false;
    this._dragSurface = null;
    this._dragStartPercent = 100;
    if (this._moveDragBound) {
      window.removeEventListener("pointermove", this._moveDragBound);
    }
    if (this._dragMoved) {
      // Suppress the synthetic click that follows a real drag (it can otherwise
      // navigate into the room). Timestamp-gated so a genuine later tap still
      // opens the card; replaces the fragile 0ms-timeout reset.
      this._dragEndedAt = Date.now();
    }
    this._dragMoved = false;
  }

  _cancelPendingDrag() {
    this._releasePointer();
    this._dragging = false;
    this._activeDrag = false;
    this._dragSurface = null;
    this._dragStartPercent = 100;
    if (this._moveDragBound) {
      window.removeEventListener("pointermove", this._moveDragBound);
    }
  }

  _releasePointer() {
    const surface = this._dragSurface;
    if (surface && this._dragPointerId != null) {
      try {
        if (surface.hasPointerCapture && surface.hasPointerCapture(this._dragPointerId)) {
          surface.releasePointerCapture(this._dragPointerId);
        }
      } catch (error) {
        // ignore
      }
    }
    this._dragPointerId = null;
  }

  _toggle(event) {
    event.preventDefault();
    event.stopPropagation();
    dlStore().toggleScope(this._dlScopeId);
  }

  _openCard(event) {
    if (this._dragMoved || this._isInteractiveEvent(event) || (Date.now() - (this._dragEndedAt || 0) < 350)) {
      return;
    }
    if (!this.config.navigation_path || this._isDetailCard()) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this._navigateTo(this.config.navigation_path);
  }

  _dashboardPath() {
    return String(this.config?.dashboard_path || DECENTRALIGHT_DASHBOARD_PATH).replace(/^\/+|\/+$/g, "") || DECENTRALIGHT_DASHBOARD_PATH;
  }

  _navigateToHome() {
    const target = this.config?.home_path || `/${this._dashboardPath()}/home`;
    this._navigateTo(target, { replace: true });
  }

  _navigateTo(path, options = {}) {
    if (!path || typeof window === "undefined") {
      return;
    }
    const method = options.replace ? "replaceState" : "pushState";
    if (window.history && typeof window.history[method] === "function") {
      window.history[method](null, "", path);
    } else if (window.location && typeof window.location.assign === "function") {
      window.location.assign(path);
      return;
    }
    window.dispatchEvent(new Event("location-changed"));
  }

  _surfaceKey(event) {
    if (event.key === "Enter" || event.key === " ") {
      this._openCard(event);
    }
  }

  _setColorFromWheel(event, phase, element) {
    event.preventDefault();
    event.stopPropagation();
    if (phase === "start") {
      return;
    }
    const wheel = element || event.currentTarget;
    const rect = wheel.getBoundingClientRect();
    const x = event.clientX - rect.left - rect.width / 2;
    const y = event.clientY - rect.top - rect.height / 2;
    const radius = rect.width / 2;
    const dist = Math.sqrt((x * x) + (y * y));
    // Wheel is conic-gradient starting red at top, clockwise. Match the pick
    // angle to that orientation: atan2(x, -y) = clockwise angle from 12 o'clock.
    const colorAngle = ((Math.atan2(x, -y) * 180 / Math.PI) + 360) % 360;
    const saturation = dlClamp(dist / radius, 0, 1);
    const rgb = this._hsvToRgb(colorAngle, saturation, 1);
    dlStore().setLightColor(this._editorEntity, rgb);
    // Move the pin to the picked point (clamped onto the wheel) and recolor it.
    const pin = wheel.querySelector(".color-pin");
    if (pin) {
      const k = dist > radius ? radius / dist : 1;
      pin.style.left = `${dlClamp(50 + (x * k / rect.width) * 100, 0, 100)}%`;
      pin.style.top = `${dlClamp(50 + (y * k / rect.height) * 100, 0, 100)}%`;
      pin.style.background = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    }
  }

  _setWhiteFromField(event, phase, element) {
    event.preventDefault();
    event.stopPropagation();
    if (phase === "start") {
      return;
    }
    const rect = (element || event.currentTarget).getBoundingClientRect();
    const ratio = dlClamp((event.clientX - rect.left) / rect.width, 0, 1);
    const kelvin = 2200 + (ratio * 4300);
    const rgb = dlKelvinToRgb(kelvin);
    const pin = (element || event.currentTarget).querySelector(".white-pin");
    if (pin) {
      pin.style.left = `${dlClamp(8 + (ratio * 84), 8, 92)}%`;
      pin.style.background = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    }
    dlStore().setLightTemperature(this._editorEntity, kelvin);
  }

  _setEditorBrightness(event, phase) {
    event.preventDefault();
    event.stopPropagation();
    if (phase === "start") {
      const member = dlStore().memberState.get(this._editorEntity) || {};
      this._brightnessDragStartY = event.clientY;
      this._brightnessDragStartValue = dlClamp(member.brightness || 100, 1, 100);
      return;
    }
    // Relative vertical drag: ~2px per percent so the full range is reachable on
    // a compact control. Drag up to brighten, down to dim.
    const deltaPercent = (this._brightnessDragStartY - event.clientY) / 2;
    if (Math.abs(deltaPercent) < 0.5) {
      return;
    }
    const value = dlClamp(Math.round((this._brightnessDragStartValue || 100) + deltaPercent), 1, 100);
    dlStore().setLightBrightness(this._editorEntity, value);
  }

  _visibleBounds(rect) {
    // The hero/room-header surface uses negative horizontal margins to bleed
    // full-width, so its rect extends past the screen on both sides. Both the
    // pointer mapping uses these on-screen bounds so 100%/1% are reachable at
    // the physical screen edges. Overview tiles live inside the viewport, so
    // this is a no-op for them.
    const viewportWidth = window.innerWidth || document.documentElement.clientWidth || rect.width;
    const left = Math.max(rect.left, 0);
    const right = Math.min(rect.right, viewportWidth);
    return { left, right, width: Math.max(0, right - left) };
  }

  _percentFromPointer(element, event) {
    if (!element) {
      return 100;
    }
    const bounds = this._visibleBounds(element.getBoundingClientRect());
    if (bounds.width <= 0) {
      return 100;
    }
    return dlClamp(Math.round(((event.clientX - bounds.left) / bounds.width) * 100), 1, 100);
  }

  _percentFromDragDelta(element, event) {
    if (!element || !event || !Number.isFinite(event.clientX)) {
      return dlClamp(this._dragStartPercent || 100, 1, 100);
    }
    const bounds = this._visibleBounds(element.getBoundingClientRect());
    if (bounds.width <= 0) {
      return dlClamp(this._dragStartPercent || 100, 1, 100);
    }
    const deltaPercent = ((event.clientX - this._dragStartX) / bounds.width) * 100;
    return dlClamp(Math.round((this._dragStartPercent || 100) + deltaPercent), 1, 100);
  }

  _isInteractiveEvent(event) {
    return !!(event.target && event.target.closest && event.target.closest("button, a, ha-icon-button, [data-no-drag]"));
  }

  _effectList(entityId) {
    const state = this._hass && this._hass.states[entityId];
    const effects = ((state && state.attributes && state.attributes.effect_list) || [])
      .map(dlEffectValue)
      .filter(dlEffectAllowed);
    if (dlStore()._lightSupportsColor(entityId) && !effects.includes("cosmos")) effects.push("cosmos");
    return effects;
  }

  _paintEditor() {
    if (!this._editorEntity) {
      return;
    }
    const enchantLabel = this.shadowRoot.querySelector('[data-editor] [data-effect-value="enchant"] .effect-name');
    if (enchantLabel) enchantLabel.textContent = dlStore().individualEnchantActive(this._editorEntity) ? "Pause Enchant" : "Enchant";
    const cosmosLabels = this.shadowRoot.querySelectorAll('[data-editor] [data-effect-value="cosmos" i] .effect-name');
    for (const label of cosmosLabels) label.textContent = dlStore().individualCosmosActive(this._editorEntity) ? "Pause Cosmos" : "Cosmos";
    const state = dlStore().memberState.get(this._editorEntity);
    const label = this.shadowRoot.querySelector(".editor-brightness-label");
    if (label && state) {
      label.textContent = `${dlClamp(state.brightness || 100, 1, 100)}%`;
    }
    const control = this.shadowRoot.querySelector(".editor-brightness");
    if (control && state) {
      control.style.setProperty("--editor-brightness", `${dlClamp(state.brightness || 100, 1, 100)}%`);
    }
    const colorPin = this.shadowRoot.querySelector(".color-pin");
    if (colorPin && state && Array.isArray(state.rgb)) {
      const rgb = dlSafeRgb(state.rgb);
      const [colorAngle, sat] = this._rgbToAngleSat(rgb);
      const rad = colorAngle * Math.PI / 180;
      colorPin.style.left = `${dlClamp(50 + Math.sin(rad) * sat * 50, 0, 100)}%`;
      colorPin.style.top = `${dlClamp(50 - Math.cos(rad) * sat * 50, 0, 100)}%`;
      colorPin.style.background = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    }
    const whitePin = this.shadowRoot.querySelector(".white-pin");
    if (whitePin && state) {
      const kelvin = Number.isFinite(Number(state.colorTempKelvin))
        ? Number(state.colorTempKelvin)
        : Number.isFinite(Number(state.reportedColorTempKelvin))
          ? Number(state.reportedColorTempKelvin)
          : 4000;
      const ratio = this._whiteRatioForKelvin(kelvin);
      const rgb = dlKelvinToRgb(2200 + (ratio * 4300));
      whitePin.style.left = `${dlClamp(8 + (ratio * 84), 8, 92)}%`;
      whitePin.style.background = `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    }
  }

  _hsvToRgb(h, s, v) {
    const c = v * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = v - c;
    let r = 0;
    let g = 0;
    let b = 0;
    if (h < 60) {
      r = c; g = x; b = 0;
    } else if (h < 120) {
      r = x; g = c; b = 0;
    } else if (h < 180) {
      r = 0; g = c; b = x;
    } else if (h < 240) {
      r = 0; g = x; b = c;
    } else if (h < 300) {
      r = x; g = 0; b = c;
    } else {
      r = c; g = 0; b = x;
    }
    return [
      Math.round((r + m) * 255),
      Math.round((g + m) * 255),
      Math.round((b + m) * 255),
    ];
  }

  _styles() {
    return `
      :host {
        display: block;
        max-width: 100%;
        min-width: 0;
        overflow-x: hidden;
        color: #fff;
        -webkit-tap-highlight-color: transparent;
      }

      .surface-name,
      .surface-percent,
      .light-name,
      .light-status {
        text-shadow: 0 1px 3px rgba(0, 0, 0, 0.45);
      }

      * {
        box-sizing: border-box;
      }

      button {
        font: inherit;
      }

      .overview-wrap,
      .detail-wrap {
        width: 100%;
        max-width: 100%;
        min-width: 0;
        overflow-x: hidden;
      }

      .dl-surface {
        --dl-rgb: 103, 124, 255;
        --dl-brightness: 74%;
        position: relative;
        min-height: 118px;
        overflow: hidden;
        border-radius: 22px;
        border: 0;
        background:
          linear-gradient(180deg, rgba(var(--dl-rgb), 0.86), rgba(var(--dl-rgb), 0.46)),
          #323849;
        box-shadow: 0 12px 26px rgba(0, 0, 0, 0.2);
        cursor: pointer;
        touch-action: pan-y;
        user-select: none;
      }

      .overview-surface {
        margin: 4px 0;
      }

      .hero-surface {
        min-height: 132px;
        border-radius: 22px;
        margin: 4px 0 14px;
        padding-top: 10px;
      }

      .dl-surface.is-off {
        background: linear-gradient(90deg, #2b2d33, #343740);
        box-shadow: none;
      }

      .dl-surface.is-unavailable {
        opacity: 0.7;
      }

      .surface-row {
        position: relative;
        z-index: 3;
        display: grid;
        grid-template-columns: auto 1fr auto;
        align-items: center;
        gap: 16px;
        min-height: 88px;
        padding: 20px 24px 30px;
      }

      .hero-surface .surface-row {
        grid-template-columns: auto 1fr auto;
        min-height: 92px;
        padding: 12px 22px 30px;
      }

      .surface-icon {
        width: 38px;
        height: 38px;
        color: #fff;
      }

      .hero-surface .surface-icon {
        display: none;
      }

      .surface-copy {
        min-width: 0;
      }

      .surface-name {
        overflow-wrap: break-word;
        font-size: 27px;
        font-weight: 760;
        letter-spacing: 0;
        line-height: 1.08;
        color: #fff;
      }

      .hero-surface .surface-name {
        font-size: 27px;
      }

      .surface-percent {
        display: none;
        margin-top: 5px;
        font-size: 17px;
        font-weight: 720;
        color: rgba(255, 255, 255, 0.78);
      }

      .toggle {
        position: relative;
        width: 78px;
        height: 44px;
        border: 0;
        border-radius: 999px;
        padding: 4px;
        background: rgba(31, 36, 58, 0.38);
        box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.07);
      }

      .toggle span {
        display: block;
        width: 36px;
        height: 36px;
        border-radius: 50%;
        background: #fff;
        box-shadow: 0 4px 10px rgba(0, 0, 0, 0.35);
        transform: translateX(34px);
        transition: transform 120ms ease;
      }

      .toggle[aria-pressed="false"] span {
        transform: translateX(0);
      }

      .is-off .idle-track {
        display: none;
      }

      .idle-track {
        --thumb-size: 28px;
        --thumb-half: 14px;
        --thumb-center: clamp(var(--thumb-half), var(--dl-brightness), calc(100% - var(--thumb-half)));
        position: absolute;
        z-index: 3;
        left: 28px;
        right: 28px;
        bottom: 18px;
        height: 10px;
        border-radius: 999px;
        background: rgba(20, 26, 52, 0.26);
        overflow: visible;
      }

      .idle-fill {
        position: absolute;
        inset: 0 auto 0 0;
        width: var(--thumb-center);
        border-radius: inherit;
        background: rgba(255, 255, 255, 0.28);
      }

      .idle-thumb {
        position: absolute;
        top: 50%;
        left: var(--thumb-center);
        width: var(--thumb-size);
        height: var(--thumb-size);
        border-radius: 50%;
        background: #fff;
        box-shadow: 0 4px 9px rgba(0, 0, 0, 0.32);
        transform: translate(-50%, -50%);
      }

      .is-dragging {
        background:
          linear-gradient(180deg, rgba(var(--dl-rgb), 0.72), rgba(var(--dl-rgb), 0.38)),
          #28304c;
      }

      .is-dragging .toggle {
        display: none;
      }

      .is-dragging .surface-percent {
        display: block;
      }

      .circle-button,
      .pill-button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border: 0;
        color: #fff;
        background: rgba(255, 255, 255, 0.14);
      }

      .circle-button {
        width: 52px;
        height: 52px;
        border-radius: 50%;
      }

      .pill-button {
        height: 44px;
        padding: 0 22px;
        border-radius: 999px;
        font-weight: 800;
      }

      .back-button {
        margin-right: 8px;
      }

      .dl-section {
        margin: 0 0 20px;
      }

      .dl-section-title {
        margin: 0 0 10px 8px;
        color: rgba(235, 235, 244, 0.66);
        font-size: 13px;
        font-weight: 820;
        letter-spacing: 0.18em;
      }

      .dl-section-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin: 0 8px 10px;
      }

      .dl-section-head .dl-section-title {
        margin: 0;
      }

      .scene-edit-actions {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .scene-head-btn {
        border: 0;
        border-radius: 999px;
        padding: 4px 10px;
        background: transparent;
        color: rgba(235, 235, 244, 0.72);
        font: inherit;
        font-size: 12px;
        font-weight: 760;
        letter-spacing: 0.06em;
        cursor: pointer;
      }

      .scene-head-btn.is-primary {
        background: rgba(255, 255, 255, 0.9);
        color: #181b22;
        padding: 4px 12px;
      }

      .scene-strip.is-editing .scene-play,
      .scene-strip.is-editing .flame-edit {
        display: none;
      }

      .scene-strip.is-editing .scene-tile-wrap {
        cursor: grab;
        user-select: none;
        -webkit-user-select: none;
      }

      .scene-strip.is-editing .scene-tile {
        box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, 0.22);
      }

      .scene-strip.is-editing .scene-tile-wrap.is-edit-picked .scene-tile {
        box-shadow:
          inset 0 0 0 3px rgba(255, 255, 255, 0.94),
          0 8px 20px rgba(0, 0, 0, 0.34);
      }

      .scene-strip.is-editing .scene-tile-wrap.is-dragging {
        z-index: 8;
        cursor: grabbing;
        pointer-events: none;
      }

      .scene-strip.is-editing .scene-tile-wrap.is-dragging .scene-tile {
        box-shadow:
          inset 0 0 0 2.5px rgba(255, 255, 255, 0.96),
          0 14px 30px rgba(0, 0, 0, 0.48);
      }

      .scene-strip {
        display: grid;
        grid-auto-flow: column;
        grid-template-rows: repeat(2, 122px);
        grid-auto-columns: 124px;
        gap: 12px;
        overflow-x: auto;
        padding: 0 0 4px;
        scrollbar-width: none;
      }

      .scene-strip::-webkit-scrollbar,
      .effects-editor::-webkit-scrollbar {
        display: none;
      }

      .scene-tile-wrap {
        position: relative;
        width: 124px;
        height: 122px;
        min-width: 0;
      }

      .scene-tile,
      .effect-tile,
      .control-placeholder {
        border: 0;
        border-radius: 18px;
        background: linear-gradient(90deg, #30333a, #393c44);
        color: #fff;
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.04);
      }

      .scene-tile {
        display: grid;
        grid-template-rows: 46px 34px 10px;
        grid-template-areas:
          "art"
          "name"
          "palette";
        width: 100%;
        height: 100%;
        align-items: center;
        justify-items: center;
        gap: 6px;
        padding: 10px 9px;
      }

      .scene-tile-wrap.is-selected .scene-tile {
        box-shadow:
          inset 0 0 0 3px rgba(255, 255, 255, 0.92),
          0 10px 22px rgba(0, 0, 0, 0.22);
      }

      .scene-tile.disabled {
        opacity: 0.34;
      }

      .scene-art,
      .effect-art {
        grid-area: art;
        display: block;
        place-self: center;
        width: 46px;
        height: 46px;
        flex: 0 0 46px;
        border-radius: 50%;
        background:
          radial-gradient(circle at 45% 42%, rgba(255,255,255,0.35), transparent 26%),
          linear-gradient(135deg, var(--scene-a, var(--effect-a)), var(--scene-b, var(--effect-b)));
        box-shadow: 0 6px 12px rgba(0, 0, 0, 0.28);
      }

      .scene-name,
      .effect-name {
        grid-area: name;
        place-self: center;
        width: 100%;
        color: #fff;
        font-size: 16px;
        font-weight: 760;
        line-height: 1.04;
        text-align: center;
        overflow-wrap: anywhere;
      }

      .scene-name {
        display: -webkit-box;
        height: 34px;
        overflow: hidden;
        -webkit-box-orient: vertical;
        -webkit-box-pack: center;
        -webkit-line-clamp: 2;
      }

      .scene-palette {
        grid-area: palette;
        display: flex;
        align-items: center;
        justify-content: center;
        place-self: center;
        width: 72px;
        height: 10px;
        gap: 3px;
      }

      .scene-palette span {
        display: block;
        flex: 0 0 auto;
        width: 9px;
        height: 9px;
        border-radius: 50%;
        box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.2);
      }

      .scene-play {
        position: absolute;
        z-index: 2;
        top: 7px;
        right: 7px;
        display: grid;
        place-items: center;
        width: 28px;
        height: 28px;
        border: 0;
        border-radius: 50%;
        color: #fff;
        background: rgba(16, 18, 24, 0.52);
      }

      .flame-edit { position: absolute; left: 5px; top: 5px; padding: 6px 10px; border: 0;
        border-radius: 14px; background: rgba(16, 18, 24, 0.72); color: #fff; font: inherit; font-size: 12px; font-weight: 720; cursor: pointer; z-index: 2; }
      .catalog-item,
      .flame-catalog-item { position: relative; }
      .catalog-item .catalog-tile,
      .flame-catalog-item .catalog-tile { width: 100%; height: 100%; cursor: pointer; }
      .catalog-pin,
      .flame-pin { position: absolute; right: 5px; top: 5px; z-index: 2; display: grid; place-items: center; width: 30px; height: 30px;
        padding: 0; color: #fff; background: rgba(16, 18, 24, 0.58); border: 0; border-radius: 50%; cursor: pointer; }
      .catalog-pin ha-icon { --mdc-icon-size: 18px; width: 18px; height: 18px; pointer-events: none; }
      .catalog-pin.is-assigned { color: #181b22; background: rgba(255, 255, 255, 0.92); }
      .catalog-hint { margin: 0 0 12px 4px; color: rgba(235, 235, 244, 0.64); font-size: 12px; font-weight: 600; line-height: 1.3; }
      dialog[data-flame-dialog] { width: min(340px, 85vw); max-height: 85dvh; overflow: auto;
        color: var(--primary-text-color); background: var(--card-background-color); border: 0; border-radius: 16px; padding: 20px; }
      dialog[data-flame-dialog]::backdrop { background: #0009; }
      [data-flame-dialog] form, [data-flame-dialog] label { display: grid; gap: 8px; }
      [data-flame-dialog] form { gap: 16px; }
      [data-flame-dialog] h2 { margin: 0; }
      [data-flame-dialog] input, [data-flame-dialog] select, [data-flame-dialog] button {
        box-sizing: border-box; max-width: 100%; min-height: 42px; font: inherit; border-radius: 8px; }
      [data-flame-dialog] input[type=color] { width: 100%; }
      .flame-actions { display: flex; gap: 8px; flex-wrap: wrap; }

      .scene-play::before {
        content: "";
        display: block;
        width: 0;
        height: 0;
        border-top: 7px solid transparent;
        border-bottom: 7px solid transparent;
        border-left: 10px solid currentColor;
        transform: translateX(2px);
      }

      .scene-play.is-playing::before {
        width: 4px;
        height: 14px;
        border: 0;
        background: currentColor;
        box-shadow: 7px 0 0 currentColor;
        transform: translateX(-4px);
      }

      .scene-play.is-playing {
        background: rgba(255, 255, 255, 0.9);
        color: #181b22;
      }

      .scene-play:disabled {
        opacity: 0.32;
        pointer-events: none;
      }

      .light-grid {
        display: grid;
        grid-auto-flow: column;
        grid-template-rows: repeat(2, auto);
        grid-auto-columns: 158px;
        gap: 12px;
        overflow-x: auto;
        scrollbar-width: none;
        padding-bottom: 2px;
      }

      .light-tile {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 12px 14px 14px;
        border: 0;
        border-radius: 16px;
        color: var(--light-ink, #fff);
        background:
          linear-gradient(180deg, rgba(var(--light-rgb), 0.86), rgba(var(--light-end-rgb), 0.46)),
          #343a56;
        overflow: hidden;
      }

      .light-tile .light-name,
      .light-tile .light-status {
        text-shadow: var(--light-shadow, 0 1px 3px rgba(0, 0, 0, 0.45));
      }

      .light-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
      }

      .light-open {
        display: flex;
        width: 100%;
        flex-direction: column;
        align-items: flex-start;
        gap: 2px;
        border: 0;
        color: inherit;
        background: transparent;
        text-align: left;
      }

      .light-tile.is-off {
        --light-ink: #fff;
        --light-muted: rgba(255, 255, 255, 0.72);
        --light-shadow: 0 1px 3px rgba(0, 0, 0, 0.45);
        background: linear-gradient(90deg, #30333a, #393c44);
      }

      .light-icon {
        width: 28px;
        height: 28px;
      }

      .light-name {
        margin-top: 2px;
        font-size: 17px;
        font-weight: 760;
        line-height: 1.1;
        text-align: left;
        overflow-wrap: anywhere;
      }

      .light-status {
        color: var(--light-muted, rgba(255, 255, 255, 0.72));
        font-size: 13px;
        font-weight: 700;
      }

      .light-toggle {
        flex: 0 0 auto;
        width: 60px;
        height: 34px;
        border: 0;
        border-radius: 999px;
        padding: 4px;
        background: rgba(31, 36, 58, 0.38);
      }

      .light-toggle span {
        display: block;
        width: 26px;
        height: 26px;
        border-radius: 50%;
        background: #fff;
        box-shadow: 0 4px 10px rgba(0, 0, 0, 0.32);
        transform: translateX(26px);
      }

      .light-tile.is-off .light-toggle span {
        transform: translateX(0);
      }

      .editor-shell {
        position: fixed;
        z-index: 30;
        inset: 0;
        display: flex;
        flex-direction: column;
        padding: max(22px, env(safe-area-inset-top)) 28px max(18px, env(safe-area-inset-bottom));
        background:
          radial-gradient(circle at 48% 42%, rgba(88, 103, 255, 0.2), transparent 46%),
          #15181d;
        color: #fff;
      }

      .editor-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 14px;
        margin-bottom: 14px;
      }

      .editor-top .circle-button {
        width: 56px;
        height: 56px;
      }

      .editor-top .pill-button {
        min-width: 96px;
        height: 56px;
        padding: 0 14px;
      }

      .editor-title-row {
        display: flex;
        justify-content: center;
        min-height: 54px;
        margin: 0 0 18px;
        padding: 0 18px;
      }

      .editor-title {
        min-width: 0;
        max-width: 100%;
        font-size: 24px;
        font-weight: 820;
        line-height: 1.08;
        overflow-wrap: break-word;
        text-align: center;
        white-space: normal;
      }

      .editor-body {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding-bottom: 116px;
      }

      .color-wheel {
        position: relative;
        display: block;
        width: min(100%, 440px);
        aspect-ratio: 1;
        margin: 36px auto 0;
        border: 0;
        border-radius: 50%;
        touch-action: none;
        background:
          radial-gradient(circle, #fff 0 13%, rgba(255,255,255,0.75) 17%, transparent 49%),
          conic-gradient(red, yellow, lime, cyan, blue, magenta, red);
        box-shadow: 0 18px 42px rgba(0, 0, 0, 0.3);
      }

      .color-pin {
        position: absolute;
        left: 32%;
        top: 60%;
        display: grid;
        place-items: center;
        width: 58px;
        height: 58px;
        border-radius: 50%;
        background: rgb(103, 124, 255);
        color: rgba(16, 21, 32, 0.86);
        transform: translate(-50%, -50%);
        box-shadow: 0 5px 16px rgba(0, 0, 0, 0.38);
      }

      .color-pin ha-icon {
        width: 28px;
        height: 28px;
      }

      .white-field {
        position: relative;
        display: block;
        width: min(100%, 440px);
        aspect-ratio: 1;
        margin: 36px auto 0;
        padding: 0;
        border: 0;
        border-radius: 50%;
        color: #fff;
        touch-action: none;
        background: linear-gradient(90deg, #ffd18a, #fff4d2, #d7f2ff);
        box-shadow: 0 18px 42px rgba(0, 0, 0, 0.3);
        overflow: visible;
      }

      .white-pin {
        position: absolute;
        top: 50%;
        display: grid;
        place-items: center;
        width: 58px;
        height: 58px;
        border-radius: 50%;
        color: rgba(16, 21, 32, 0.82);
        transform: translate(-50%, -50%);
        box-shadow: 0 5px 16px rgba(0, 0, 0, 0.34);
      }

      .white-pin ha-icon {
        width: 28px;
        height: 28px;
      }

      .effects-editor {
        height: 100%;
        overflow-y: auto;
        padding-bottom: 150px;
        scrollbar-width: none;
      }

      .effects-editor.effects-scope {
        height: auto;
        overflow: visible;
        padding-bottom: 0;
      }

      .effect-group {
        margin-bottom: 28px;
      }

      .effect-grid {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 12px;
        padding-bottom: 2px;
      }

      .effect-tile {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 6px;
        min-height: 112px;
        padding: 10px;
      }

      .effect-name {
        font-size: 16px;
        line-height: 1.08;
        overflow-wrap: break-word;
      }

      .effect-tile.disabled {
        opacity: 0.34;
      }

      .effect-variant {
        display: none;
      }

      .catalog-card,
      .automation-card {
        border-radius: 16px;
        background: rgba(52, 58, 86, 0.46);
        overflow: hidden;
      }

      .map-card {
        border-radius: 16px;
        background: rgba(52, 58, 86, 0.46);
        overflow: hidden;
      }

      .map-card summary,
      .catalog-card summary,
      .automation-card summary {
        display: grid;
        grid-template-columns: 1fr auto auto;
        align-items: center;
        gap: 10px;
        min-height: 52px;
        padding: 0 16px;
        color: #fff;
        font-size: 17px;
        font-weight: 760;
        list-style: none;
        cursor: pointer;
      }

      .map-card summary::-webkit-details-marker,
      .catalog-card summary::-webkit-details-marker,
      .automation-card summary::-webkit-details-marker {
        display: none;
      }

      .map-card[open] summary ha-icon,
      .catalog-card[open] summary ha-icon,
      .automation-card[open] summary ha-icon {
        transform: rotate(180deg);
      }

      .catalog-count {
        display: inline-grid;
        place-items: center;
        min-width: 28px;
        height: 28px;
        padding: 0 8px;
        border-radius: 999px;
        color: rgba(255, 255, 255, 0.86);
        background: rgba(255, 255, 255, 0.12);
        font-size: 13px;
        font-weight: 820;
      }

      .catalog-card .effects-editor {
        padding: 0 12px 14px;
      }

      .room-map-shell {
        display: grid;
        gap: 10px;
        padding: 0 10px 10px;
      }

      .room-map-stage {
        position: relative;
        height: clamp(250px, 70vw, 318px);
        border-radius: 16px;
        overflow: hidden;
        background:
          linear-gradient(180deg, rgba(27, 32, 47, 0.96), rgba(18, 22, 33, 0.98));
        box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
        touch-action: none;
        user-select: none;
      }

      .room-map-wall,
      .room-map-floor {
        position: absolute;
        pointer-events: none;
      }

      .room-map-wall-back {
        left: 15%;
        right: 15%;
        top: 12%;
        height: 33%;
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-bottom: 0;
        border-radius: 14px 14px 0 0;
        background:
          linear-gradient(180deg, rgba(255,255,255,0.055), rgba(255,255,255,0.015)),
          rgba(73, 82, 118, 0.14);
      }

      .room-map-wall-left,
      .room-map-wall-right {
        top: 22%;
        width: 22%;
        height: 53%;
        border: 1px solid rgba(255, 255, 255, 0.065);
        background: rgba(62, 70, 101, 0.1);
      }

      .room-map-wall-left {
        left: 6%;
        transform: skewY(-22deg);
        transform-origin: right top;
      }

      .room-map-wall-right {
        right: 6%;
        transform: skewY(22deg);
        transform-origin: left top;
      }

      .room-map-floor {
        left: 12%;
        right: 12%;
        bottom: 7%;
        height: 52%;
        border: 1px solid rgba(255, 255, 255, 0.075);
        border-radius: 0 0 16px 16px;
        transform: perspective(430px) rotateX(58deg);
        transform-origin: bottom center;
        background:
          linear-gradient(90deg, rgba(255,255,255,0.055) 1px, transparent 1px),
          linear-gradient(180deg, rgba(255,255,255,0.055) 1px, transparent 1px),
          linear-gradient(180deg, rgba(103,124,255,0.085), rgba(20, 26, 52, 0.32));
        background-size: 34px 34px, 34px 34px, auto;
      }

      .room-light-dot {
        --map-x: 50;
        --map-y: 50;
        --map-z: 58;
        position: absolute;
        z-index: 3;
        left: calc(var(--map-x) * 1%);
        top: calc(var(--map-y) * 1%);
        display: grid;
        place-items: center;
        width: 44px;
        height: 44px;
        border: 0;
        border-radius: 50%;
        background: transparent;
        transform: translate(-50%, -50%) translateY(calc((50 - var(--map-z)) * 0.22px));
        touch-action: none;
      }

      .room-light-dot.is-selected {
        z-index: 5;
      }

      .room-light-stem {
        position: absolute;
        left: 50%;
        top: 50%;
        width: 2px;
        height: calc(12px + (var(--map-z) * 0.3px));
        background: linear-gradient(180deg, rgba(var(--light-rgb), 0.62), rgba(255,255,255,0.08));
        transform: translate(-50%, -4px);
        transform-origin: top;
        opacity: 0.5;
      }

      .room-light-core {
        position: relative;
        display: grid;
        place-items: center;
        width: 23px;
        height: 23px;
        border-radius: 50%;
        background: rgb(var(--light-rgb));
        box-shadow:
          0 0 0 3px rgba(255, 255, 255, 0.14),
          0 8px 20px rgba(var(--light-rgb), 0.3);
      }

      .room-light-core span {
        color: rgba(255, 255, 255, 0.9);
        font-size: 10px;
        font-weight: 900;
        line-height: 1;
        text-shadow: 0 1px 4px rgba(0, 0, 0, 0.62);
      }

      .room-light-dot.is-selected .room-light-core {
        width: 28px;
        height: 28px;
        box-shadow:
          0 0 0 3px rgba(255, 255, 255, 0.85),
          0 0 0 7px rgba(var(--light-rgb), 0.2),
          0 10px 26px rgba(var(--light-rgb), 0.38);
      }

      .map-height-card {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        gap: 6px 10px;
        align-items: center;
        min-height: 58px;
        padding: 10px 12px;
        border-radius: 12px;
        background: rgba(20, 26, 52, 0.3);
      }

      .map-selected-dot {
        grid-row: span 2;
        width: 26px;
        height: 26px;
        border-radius: 50%;
        background: rgb(var(--light-rgb));
        box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.18);
      }

      .map-selected-name {
        min-width: 0;
        overflow: hidden;
        color: #fff;
        font-size: 15px;
        font-weight: 780;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .map-height-control {
        display: grid;
        grid-template-columns: 74px minmax(0, 1fr);
        align-items: center;
        gap: 8px;
        color: rgba(255, 255, 255, 0.66);
        font-size: 12px;
        font-weight: 820;
        letter-spacing: 0;
        text-transform: uppercase;
      }

      .map-height-control input {
        width: 100%;
        accent-color: #ffffff;
      }

      .catalog-tile.is-assigned {
        box-shadow:
          inset 0 0 0 2px rgba(255, 255, 255, 0.8),
          0 8px 18px rgba(0, 0, 0, 0.2);
      }

      .catalog-tile {
        position: relative;
      }

      .catalog-action {
        position: absolute;
        top: 7px;
        right: 7px;
        display: grid;
        place-items: center;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        background: rgba(16, 18, 24, 0.55);
      }

      .catalog-tile.is-assigned .catalog-action {
        color: #181b22;
        background: rgba(255, 255, 255, 0.9);
      }

      .automation-list {
        display: grid;
        gap: 12px;
        padding: 0 12px 14px;
      }

      .automation-group {
        display: grid;
        gap: 8px;
      }

      .automation-row {
        display: grid;
        grid-template-columns: auto 1fr auto;
        align-items: center;
        gap: 12px;
        min-height: 52px;
        padding: 0 10px;
        border-radius: 12px;
        background: rgba(20, 26, 52, 0.34);
      }

      .automation-art {
        width: 30px;
        height: 30px;
        border-radius: 50%;
        background:
          radial-gradient(circle at 45% 42%, rgba(255,255,255,0.35), transparent 26%),
          linear-gradient(135deg, var(--scene-a), var(--scene-b));
      }

      .automation-name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: #fff;
        font-size: 16px;
        font-weight: 760;
      }

      .automation-play {
        position: static;
      }

      .automation-subtitle {
        margin: 0 0 2px;
        color: rgba(235, 235, 244, 0.58);
        font-size: 11px;
        font-weight: 820;
        letter-spacing: 0.16em;
      }

      .wake-card {
        display: grid;
        gap: 10px;
        padding: 12px;
        border-radius: 16px;
        background: rgba(52, 58, 86, 0.46);
      }

      .automation-card .wake-card {
        padding: 0;
        border-radius: 0;
        background: transparent;
      }

      .wake-row {
        display: grid;
        grid-template-columns: 1fr auto;
        align-items: center;
        gap: 14px;
        min-height: 56px;
        padding: 0 10px;
        border-radius: 12px;
        background: rgba(20, 26, 52, 0.34);
      }

      .wake-copy {
        display: grid;
        gap: 3px;
        min-width: 0;
      }

      .wake-name {
        color: #fff;
        font-size: 16px;
        font-weight: 780;
      }

      .wake-meta {
        color: rgba(255, 255, 255, 0.62);
        font-size: 12px;
        font-weight: 720;
      }

      .wake-time {
        min-width: 112px;
        padding: 9px 12px;
        border: 0;
        border-radius: 12px;
        color: #fff;
        background: rgba(255, 255, 255, 0.12);
        font: inherit;
        font-size: 16px;
        font-weight: 760;
      }

      .wake-run {
        height: 48px;
        border-radius: 14px;
        font-size: 16px;
        font-weight: 780;
        background: rgba(103, 124, 255, 0.9);
      }

      .wake-run.is-running {
        background: rgba(255, 255, 255, 0.9);
        color: #181b22;
      }

      .wake-toggle[aria-pressed="true"] {
        background: linear-gradient(135deg, rgba(255, 198, 102, 0.98), rgba(255, 132, 72, 0.86));
      }

      .wake-toggle[aria-pressed="false"] {
        background: rgba(31, 36, 58, 0.48);
      }

      .editor-controls {
        position: fixed;
        left: 28px;
        right: 28px;
        bottom: calc(24px + env(safe-area-inset-bottom));
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        pointer-events: none;
      }

      .mode-pill,
      .editor-brightness-wrap {
        pointer-events: auto;
      }

      .mode-pill {
        display: inline-flex;
        align-items: center;
        gap: 12px;
        padding: 8px 10px;
        border-radius: 999px;
        background: rgba(78, 82, 90, 0.9);
        box-shadow: 0 10px 24px rgba(0, 0, 0, 0.28);
      }

      .mode-pill button {
        display: grid;
        place-items: center;
        width: 46px;
        height: 46px;
        border: 0;
        border-radius: 50%;
        color: #fff;
        background: transparent;
      }

      .mode-pill button.active {
        box-shadow: 0 0 0 4px #fff;
      }

      .mode-color,
      .mode-white {
        width: 36px;
        height: 36px;
        border-radius: 50%;
      }

      .mode-color {
        background: conic-gradient(red, yellow, lime, cyan, blue, magenta, red);
      }

      .mode-white {
        background: linear-gradient(135deg, #ffcf7d, #fff6dc);
      }

      .mode-divider {
        width: 2px;
        height: 38px;
        background: rgba(255, 255, 255, 0.22);
      }

      .editor-brightness-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
      }

      .editor-brightness-label {
        font-size: 17px;
        font-weight: 780;
      }

      .editor-brightness {
        display: grid;
        place-items: center;
        width: 108px;
        height: 66px;
        border: 0;
        border-radius: 999px;
        color: #fff;
        touch-action: none;
        /* Fill rises from the bottom with brightness (drag up to brighten). */
        background: linear-gradient(0deg, #d8d8d8 0 var(--editor-brightness, 74%), #4f535d var(--editor-brightness, 74%) 100%);
      }

      @media (max-width: 420px) {
        .surface-row {
          padding-left: 22px;
          padding-right: 22px;
          gap: 14px;
        }

        .surface-name {
          font-size: 24px;
        }

        .toggle {
          width: 70px;
        }

        .toggle span {
          transform: translateX(26px);
        }

        .hero-surface .surface-row {
          grid-template-columns: auto 1fr auto;
        }

        .hero-surface .surface-icon {
          display: none;
        }
      }
    `;
  }
}

class DecentralightSectionLabel extends HTMLElement {
  setConfig(config) {
    this.config = config || {};
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
        }

        .label {
          margin: 20px 4px 8px;
          color: rgba(235, 235, 244, 0.66);
          font-size: 13px;
          font-weight: 820;
          letter-spacing: 0.18em;
          text-transform: uppercase;
        }
      </style>
      <div class="label">${dlEscape(this.config.label || "")}</div>
    `;
  }
}

class DecentralightDefaultDashboard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = `
      <style>
        :host { display: block; padding: 8px 4px; }
        button { min-height: 44px; padding: 8px 16px; font: inherit; cursor: pointer;
          border: 1px solid var(--divider-color); border-radius: 12px;
          background: var(--card-background-color); color: var(--primary-text-color); }
        button:disabled { cursor: default; }
        p { margin: 6px 4px; color: var(--secondary-text-color); font-size: 0.875rem; }
      </style>
      <button type="button" aria-describedby="scope" disabled>Make Decentralight my default dashboard</button>
      <p id="scope">Applies to your Home Assistant account on all devices.</p>
      <p role="status"></p>`;
    this._button = this.shadowRoot.querySelector("button");
    this._status = this.shadowRoot.querySelector('[role="status"]');
    this._button.addEventListener("click", () => this._saveDefault());
  }

  setConfig(config) {
    this.config = config || {};
  }

  _dashboardPath() {
    return String(this.config?.dashboard_path || DECENTRALIGHT_DASHBOARD_PATH).replace(/^\/+|\/+$/g, "") || DECENTRALIGHT_DASHBOARD_PATH;
  }

  getCardSize() { return 2; }

  set hass(hass) {
    const previous = this._hass;
    this._hass = hass;
    if (previous?.connection !== hass.connection || previous?.user?.id !== hass.user?.id) {
      this._pending = null;
      this._result = "";
    } else if (!this._pending && previous?.userData?.default_panel !== hass.userData?.default_panel) {
      this._result = "";
    }
    this._update();
  }

  _update() {
    const dashboardPath = this._dashboardPath();
    const saved = this._result === "saved" || this._hass?.userData?.default_panel === dashboardPath;
    const failed = this._result === "error";
    let message = "";
    if (this._pending) message = "Saving…";
    else if (failed) message = "Couldn’t confirm the default dashboard. Tap to retry.";
    else if (saved) message = "Decentralight is your default dashboard.";
    this._button.disabled = !this._hass?.connection || !!this._pending || (saved && !failed);
    if (this._status.textContent !== message) this._status.textContent = message;
  }

  async _saveDefault() {
    if (this._button.disabled) return;
    const dashboardPath = this._dashboardPath();
    const connection = this._hass.connection;
    const attempt = Symbol();
    this._pending = attempt;
    this._result = "";
    this._update();
    const getCore = () => connection.sendMessagePromise({ type: "frontend/get_user_data", key: "core" });
    try {
      const { value } = await getCore();
      if (this._pending !== attempt) return;
      if (value?.default_panel !== dashboardPath) {
        await connection.sendMessagePromise({
          type: "frontend/set_user_data",
          key: "core",
          value: { ...value, default_panel: dashboardPath },
        });
        const verified = await getCore();
        if (verified.value?.default_panel !== dashboardPath) throw new Error("Default changed");
      }
      if (this._pending === attempt) this._result = "saved";
    } catch {
      if (this._pending === attempt) this._result = "error";
    } finally {
      if (this._pending === attempt) {
        this._pending = null;
        this._update();
      }
    }
  }
}

if (!customElements.get("decentralight-default-dashboard")) {
  customElements.define("decentralight-default-dashboard", DecentralightDefaultDashboard);
}

if (!customElements.get("decentralight-room-card")) {
  customElements.define("decentralight-room-card", DecentralightRoomCard);
}

if (!customElements.get("decentralight-section-label")) {
  customElements.define("decentralight-section-label", DecentralightSectionLabel);
}

console.info(`decentralight-room-card ${DECENTRALIGHT_ROOM_CARD_VERSION} loaded`);
