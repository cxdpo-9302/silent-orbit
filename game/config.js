// Silent Orbit — configuration, route costs, discoveries, and shot presets.
// Single source of truth for all gameplay numbers and deterministic seeding.

window.SilentOrbit = window.SilentOrbit || {};

const START_FUEL = 40;
const START_POWER = 1;
const TRANSIT_DURATION_SEC = 1.45;
const SCAN_WAVE_DURATION_SEC = 1.35;

const NODES = {
  home: {
    id: 'home',
    name: 'Home',
    subtitle: 'Orbital Station',
    kind: 'station',
    orbitFrac: 0.80,
    baseAngleDeg: 158,
    radius: 17,
    color: '#7dd3fc',
    accent: '#e0f2fe',
    ringColor: 'rgba(125, 211, 252, 0.22)',
    labelOffset: { x: 0, y: 34 },
  },
  umbra: {
    id: 'umbra',
    name: 'Umbra',
    subtitle: 'Shadow Moon',
    kind: 'moon',
    orbitFrac: 0.48,
    baseAngleDeg: 244,
    radius: 14,
    color: '#8b95b0',
    accent: '#c4cede',
    ringColor: 'rgba(148, 163, 184, 0.16)',
    labelOffset: { x: -8, y: -28 },
  },
  relay: {
    id: 'relay',
    name: 'Relay',
    subtitle: 'Comm Beacon',
    kind: 'moon',
    orbitFrac: 0.64,
    baseAngleDeg: 286,
    radius: 15,
    color: '#5eead4',
    accent: '#ccfbf1',
    ringColor: 'rgba(94, 234, 212, 0.18)',
    labelOffset: { x: 0, y: -30 },
  },
  nix: {
    id: 'nix',
    name: 'Nix',
    subtitle: 'Ice Moon',
    kind: 'moon',
    orbitFrac: 0.78,
    baseAngleDeg: 45,
    radius: 18,
    color: '#93c5fd',
    accent: '#eff6ff',
    ringColor: 'rgba(147, 197, 253, 0.20)',
    labelOffset: { x: 0, y: 34 },
  },
  vesper: {
    id: 'vesper',
    name: 'Vesper',
    subtitle: 'Sulfur Outer Moon',
    kind: 'moon',
    orbitFrac: 0.94,
    baseAngleDeg: 353,
    radius: 17,
    color: '#fbbf24',
    accent: '#fef3c7',
    ringColor: 'rgba(251, 191, 36, 0.20)',
    labelOffset: { x: 0, y: 34 },
  },
};

const NODE_ORDER = ['home', 'umbra', 'relay', 'nix', 'vesper'];

// Bidirectional integer route costs (exact acceptance baseline).
// curveBend shifts the quadratic Bezier control point perpendicular to the segment.
const ROUTES = [
  { id: 'home-nix', a: 'home', b: 'nix', cost: 14, curveBend: 72 },
  { id: 'home-relay', a: 'home', b: 'relay', cost: 8, curveBend: 24 },
  { id: 'home-vesper', a: 'home', b: 'vesper', cost: 18, curveBend: -545 },
  { id: 'home-umbra', a: 'home', b: 'umbra', cost: 10, curveBend: -52 },
  { id: 'nix-relay', a: 'nix', b: 'relay', cost: 8, curveBend: 24 },
  { id: 'nix-vesper', a: 'nix', b: 'vesper', cost: 16, shortcutCost: 7, curveBend: 54, shortcutBend: -38 },
  { id: 'relay-vesper', a: 'relay', b: 'vesper', cost: 10, curveBend: -24 },
  { id: 'relay-umbra', a: 'relay', b: 'umbra', cost: 6, curveBend: -28 },
];

const DISCOVERIES = {
  launch_signal: {
    id: 'launch_signal',
    node: 'home',
    title: 'Strongest Signal: Nix',
    detail: 'Carrier peaks on ice moon Nix (14 fuel burn). Fly there to run a close-range scan.',
    reportBullet: null,
    isClue: false,
    tone: 'info',
  },
  nix_echo: {
    id: 'nix_echo',
    node: 'nix',
    title: 'Echo suspected (43 s cycle)',
    detail: 'Repeats every 43 s — matches Relay self-test. Marks Vesper (-8 return) and Relay (+10) routes.',
    reportBullet: 'Nix ice crust reflected a 43 s carrier echo matching Relay self-test cadence.',
    isClue: true,
    tone: 'alert',
  },
  nix_shortcut: {
    id: 'nix_shortcut',
    node: 'nix',
    title: 'Slingshot Vector Locked (7 fuel)',
    detail: 'Deep scan spent 1 power: Nix ↔ Vesper burn cut from 16 to 7, opening a +1 return margin.',
    reportBullet: 'Deep scan mapped a 7-fuel slingshot corridor from Nix to Vesper.',
    isClue: true,
    tone: 'accent',
  },
  relay_verify: {
    id: 'relay_verify',
    node: 'relay',
    title: 'Relay Self-Test Verified (43 s)',
    detail: 'Transponder logs confirm a 43 s ping cycle and safe 8-fuel corridor back to Home.',
    reportBullet: 'Relay transponder confirmed the 43 s self-test echo and safe return corridor.',
    isClue: true,
    tone: 'safe',
  },
  vesper_source: {
    id: 'vesper_source',
    node: 'vesper',
    title: 'Signal Source Confirmed',
    detail: 'Located derelict probe core on Vesper broadcasting the primary 43 s distress carrier.',
    reportBullet: 'Confirmed primary distress transmitter inside a derelict probe core on Vesper.',
    isClue: true,
    tone: 'success',
  },
  umbra_clear: {
    id: 'umbra_clear',
    node: 'umbra',
    title: 'Occlusion Ruled Out',
    detail: 'Shadowed inner band is silent; planetary eclipse is not masking a closer transmitter.',
    reportBullet: 'Umbra shadow scan ruled out inner-orbit planetary occlusion (negative evidence).',
    isClue: true,
    tone: 'info',
  },
};

// Frozen deterministic presets for automated capture (?shot=start|play|divert|report&seed=1).
const SHOT_MODES = {
  start: {
    id: 'start',
    label: 'Transit to Nix',
    phaseTime: 1.8,
  },
  play: {
    id: 'play',
    label: 'Nix Echo Scan',
    phaseTime: 3.4,
    scanWavePhase: 0.46,
  },
  divert: {
    id: 'divert',
    label: 'Divert Decision',
    phaseTime: 4.2,
  },
  report: {
    id: 'report',
    label: 'Complete Survey Report',
    phaseTime: 6.0,
  },
};

function parseSeed(raw) {
  if (raw === null || raw === undefined || raw === '') return 1;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  return Math.floor(parsed) % 2147483647 || 1;
}

function createSeededRng(seed) {
  let state = (parseSeed(seed) >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

window.SilentOrbit.config = {
  START_FUEL,
  START_POWER,
  TRANSIT_DURATION_SEC,
  SCAN_WAVE_DURATION_SEC,
  NODES,
  NODE_ORDER,
  ROUTES,
  DISCOVERIES,
  SHOT_MODES,
  parseSeed,
  createSeededRng,
};
