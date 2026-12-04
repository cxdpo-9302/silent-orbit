// Silent Orbit — world state, route settlement, scanning, and ending rules.

window.SilentOrbit = window.SilentOrbit || {};

function getRoute(fromId, toId) {
  const routes = window.SilentOrbit.config.ROUTES;
  for (let i = 0; i < routes.length; i++) {
    const r = routes[i];
    if ((r.a === fromId && r.b === toId) || (r.b === fromId && r.a === toId)) {
      return r;
    }
  }
  return null;
}

function getRouteCost(state, routeOrFrom, maybeTo) {
  const route = typeof routeOrFrom === 'string'
    ? getRoute(routeOrFrom, maybeTo)
    : routeOrFrom;
  if (!route) return Infinity;
  if (route.id === 'nix-vesper' && state.shortcutUnlocked) {
    return route.shortcutCost;
  }
  return route.cost;
}

function getNeighbors(nodeId) {
  const routes = window.SilentOrbit.config.ROUTES;
  const out = [];
  for (let i = 0; i < routes.length; i++) {
    const r = routes[i];
    if (r.a === nodeId) out.push({ id: r.b, route: r });
    else if (r.b === nodeId) out.push({ id: r.a, route: r });
  }
  return out;
}

// Shortest known total fuel cost from any node back to Home using Dijkstra.
function minReturnCost(state, fromId) {
  if (fromId === 'home') return 0;
  const nodeIds = window.SilentOrbit.config.NODE_ORDER;
  const dist = {};
  const visited = {};
  for (let i = 0; i < nodeIds.length; i++) {
    dist[nodeIds[i]] = Infinity;
  }
  dist[fromId] = 0;

  for (let step = 0; step < nodeIds.length; step++) {
    let best = null;
    let bestDist = Infinity;
    for (let i = 0; i < nodeIds.length; i++) {
      const id = nodeIds[i];
      if (!visited[id] && dist[id] < bestDist) {
        best = id;
        bestDist = dist[id];
      }
    }
    if (!best || best === 'home') break;
    visited[best] = true;
    const neighbors = getNeighbors(best);
    for (let i = 0; i < neighbors.length; i++) {
      const next = neighbors[i];
      const cost = getRouteCost(state, next.route);
      if (bestDist + cost < dist[next.id]) {
        dist[next.id] = bestDist + cost;
      }
    }
  }
  return dist.home;
}

function canAfford(state, routeOrDest) {
  if (state.transit || state.ending) return false;
  const route = typeof routeOrDest === 'string'
    ? getRoute(state.location, routeOrDest)
    : routeOrDest;
  if (!route) return false;
  const cost = getRouteCost(state, route);
  return state.fuel >= cost;
}

// Computes leg cost, arrival fuel, minimum return cost, and return margin for a destination.
function returnMargin(state, destId) {
  const route = getRoute(state.location, destId);
  if (!route) return null;
  const legCost = getRouteCost(state, route);
  const arrivalFuel = state.fuel - legCost;
  const minReturn = minReturnCost(state, destId);
  const margin = arrivalFuel - minReturn;
  return {
    destId,
    routeId: route.id,
    legCost,
    arrivalFuel,
    minReturn,
    margin,
    affordable: state.fuel >= legCost,
    shortfall: margin < 0,
    isShortcut: route.id === 'nix-vesper' && state.shortcutUnlocked,
  };
}

function addDiscovery(state, discoveryId) {
  if (state.discoveries[discoveryId]) return false;
  const def = window.SilentOrbit.config.DISCOVERIES[discoveryId];
  if (!def) return false;
  state.discoveries[discoveryId] = true;
  state.log.unshift({
    id: def.id,
    node: def.node,
    title: def.title,
    detail: def.detail,
    tone: def.tone,
    isClue: def.isClue,
    step: state.log.length + 1,
  });
  if (def.isClue && def.reportBullet) {
    state.clues.push({
      id: def.id,
      node: def.node,
      title: def.title,
      bullet: def.reportBullet,
    });
  }
  return true;
}

function createInitialState(seed) {
  const cfg = window.SilentOrbit.config;
  const cleanSeed = cfg.parseSeed(seed);
  const state = {
    seed: cleanSeed,
    fuel: cfg.START_FUEL,
    maxFuel: cfg.START_FUEL,
    power: cfg.START_POWER,
    maxPower: cfg.START_POWER,
    location: 'home',
    selectedDest: 'nix',
    hoveredDest: null,
    transit: null,
    scanned: {
      home: false,
      nix: false,
      relay: false,
      vesper: false,
      umbra: false,
    },
    echoFound: false,
    shortcutUnlocked: false,
    sourceConfirmed: false,
    discoveries: {},
    clues: [],
    log: [],
    visitedOrder: ['home'],
    traversedLegs: [],
    ending: null,
    dockedMessage: null,
    scanWave: null,
    particles: [],
    clock: 0,
    shotMode: null,
    frozen: false,
    muted: false,
  };
  addDiscovery(state, 'launch_signal');
  return state;
}

function canNormalScan(state) {
  if (state.transit || state.ending) return false;
  if (state.location === 'home') return false;
  return !state.scanned[state.location];
}

function canDeepScan(state) {
  if (state.transit || state.ending) return false;
  if (state.location !== 'nix') return false;
  if (!state.echoFound) return false;
  if (state.shortcutUnlocked) return false;
  return state.power >= 1;
}

function selectDestination(state, destId) {
  if (state.transit || state.ending) return false;
  if (!destId || destId === state.location) return false;
  const route = getRoute(state.location, destId);
  if (!route) return false;
  state.selectedDest = destId;
  return true;
}

function pickDefaultSelection(state) {
  if (state.ending || state.transit) return null;
  if (state.location === 'home') return state.scanned.nix ? 'relay' : 'nix';
  if (state.location === 'nix') {
    if (state.shortcutUnlocked) return 'vesper';
    if (state.echoFound) return 'vesper';
    return 'home';
  }
  if (state.location === 'vesper') return 'home';
  if (state.location === 'relay') return state.echoFound && !state.sourceConfirmed ? 'home' : 'home';
  if (state.location === 'umbra') return 'home';
  return null;
}

// Settlement rule: deduct route cost ONCE on confirmation. No second deduction on arrival.
function flyTo(state, destId) {
  if (state.transit || state.ending) return { ok: false, reason: 'locked' };
  const route = getRoute(state.location, destId);
  if (!route) return { ok: false, reason: 'no_route' };
  const cost = getRouteCost(state, route);
  if (state.fuel < cost) return { ok: false, reason: 'unaffordable' };

  const fromId = state.location;
  const usedShortcut = route.id === 'nix-vesper' && state.shortcutUnlocked;
  state.fuel -= cost;
  state.dockedMessage = null;
  state.selectedDest = destId;
  state.transit = {
    from: fromId,
    to: destId,
    routeId: route.id,
    cost,
    usedShortcut,
    progress: 0,
    duration: window.SilentOrbit.config.TRANSIT_DURATION_SEC,
  };
  return { ok: true, from: fromId, to: destId, cost, remainingFuel: state.fuel };
}

function finishTransit(state) {
  if (!state.transit) return null;
  const leg = state.transit;
  state.location = leg.to;
  state.visitedOrder.push(leg.to);
  state.traversedLegs.push({
    from: leg.from,
    to: leg.to,
    routeId: leg.routeId,
    cost: leg.cost,
    usedShortcut: leg.usedShortcut,
  });
  state.transit = null;
  state.selectedDest = pickDefaultSelection(state);
  evaluateOutcome(state);
  return leg;
}

function stepTransit(state, dt) {
  if (state.scanWave && !state.frozen) {
    state.scanWave.elapsed += dt;
    if (state.scanWave.elapsed >= state.scanWave.duration) {
      state.scanWave = null;
      return { arrived: false, scanFinished: true };
    }
  }
  if (!state.transit || state.frozen) return { arrived: false, scanFinished: false };
  state.transit.progress += dt / state.transit.duration;
  if (state.transit.progress >= 1) {
    state.transit.progress = 1;
    const leg = finishTransit(state);
    return { arrived: true, scanFinished: false, leg };
  }
  return { arrived: false, scanFinished: false };
}

function normalScan(state) {
  if (!canNormalScan(state)) return { ok: false, reason: 'unavailable' };
  const loc = state.location;
  state.scanned[loc] = true;
  state.scanWave = {
    node: loc,
    kind: 'normal',
    elapsed: 0,
    duration: window.SilentOrbit.config.SCAN_WAVE_DURATION_SEC,
  };

  let discoveryId = null;
  if (loc === 'nix') {
    state.echoFound = true;
    discoveryId = 'nix_echo';
    state.selectedDest = 'vesper';
  } else if (loc === 'relay') {
    discoveryId = 'relay_verify';
    state.selectedDest = 'home';
  } else if (loc === 'vesper') {
    state.sourceConfirmed = true;
    discoveryId = 'vesper_source';
    state.selectedDest = 'home';
  } else if (loc === 'umbra') {
    discoveryId = 'umbra_clear';
    state.selectedDest = 'home';
  }

  if (discoveryId) addDiscovery(state, discoveryId);
  evaluateOutcome(state);
  return { ok: true, node: loc, discoveryId };
}

function deepScan(state) {
  if (!canDeepScan(state)) return { ok: false, reason: 'unavailable' };
  state.power -= 1;
  state.shortcutUnlocked = true;
  state.scanWave = {
    node: 'nix',
    kind: 'deep',
    elapsed: 0,
    duration: window.SilentOrbit.config.SCAN_WAVE_DURATION_SEC * 1.15,
  };
  addDiscovery(state, 'nix_shortcut');
  state.selectedDest = 'vesper';
  evaluateOutcome(state);
  return { ok: true, shortcutCost: window.SilentOrbit.config.ROUTES.find(function (r) { return r.id === 'nix-vesper'; }).shortcutCost };
}

function buildReportSummary(state, type) {
  const nodes = window.SilentOrbit.config.NODES;
  const routeNames = state.visitedOrder.map(function (id) { return nodes[id].name; });
  const evidence = state.clues.map(function (c) { return c.bullet; });

  if (type === 'complete') {
    return {
      type: 'complete',
      badge: 'MISSION COMPLETE',
      title: 'Survey Report — Source Confirmed',
      routeText: routeNames.join(' → '),
      evidence,
      conclusion: 'Primary 43 s distress transmitter confirmed on Vesper and returned to Home with ' + state.fuel + ' fuel remaining.',
      fuelLeft: state.fuel,
      powerLeft: state.power,
    };
  }
  if (type === 'interim') {
    return {
      type: 'interim',
      badge: 'INTERIM REPORT',
      title: 'Survey Report — Partial Evidence',
      routeText: routeNames.join(' → '),
      evidence,
      conclusion: 'Returned safely with ' + state.fuel + ' fuel and verified anomaly evidence; primary transmitter on Vesper remains unconfirmed.',
      fuelLeft: state.fuel,
      powerLeft: state.power,
    };
  }
  const minRet = minReturnCost(state, state.location);
  const deficit = Math.max(0, minRet - state.fuel);
  const confirmedLine = state.sourceConfirmed
    ? 'Signal source on Vesper was confirmed before fuel ran dry, but return requires ' + minRet + ' fuel (shortfall ' + deficit + ').'
    : 'Stranded at ' + nodes[state.location].name + ' with ' + state.fuel + ' fuel; shortest return to Home requires ' + minRet + ' (shortfall ' + deficit + ').';
  return {
    type: 'stranded',
    badge: 'VESSEL STRANDED',
    title: state.sourceConfirmed ? 'Stranded — Signal Source Confirmed' : 'Stranded in Orbit',
    routeText: routeNames.join(' → '),
    evidence: evidence.length > 0 ? evidence : ['No verified anomaly clues logged before fuel depletion.'],
    conclusion: confirmedLine,
    fuelLeft: state.fuel,
    powerLeft: state.power,
    shortfall: deficit,
  };
}

function evaluateOutcome(state) {
  if (state.transit || state.ending) return state.ending;

  // Returning to Home after leaving at least once
  if (state.location === 'home' && state.visitedOrder.length > 1) {
    if (state.clues.length === 0) {
      state.dockedMessage = 'Docked at Home — No valid clues logged yet. Plot a route to continue the survey.';
      return null;
    }
    state.ending = buildReportSummary(state, state.sourceConfirmed ? 'complete' : 'interim');
    return state.ending;
  }

  // Away from Home: stranded when no affordable return route exists AND local scans are handled.
  if (state.location !== 'home') {
    const retCost = minReturnCost(state, state.location);
    const scansHandled = !canNormalScan(state) && !canDeepScan(state);
    if (state.fuel < retCost && scansHandled) {
      state.ending = buildReportSummary(state, 'stranded');
      return state.ending;
    }
  }
  return null;
}

// Reproducible frozen states for ?shot=start|play|divert|report
function applyShotMode(state, shotName) {
  const shots = window.SilentOrbit.config.SHOT_MODES;
  if (!shotName || !shots[shotName]) return state;

  const preset = shots[shotName];
  state.shotMode = shotName;
  state.frozen = true;
  state.muted = true;
  state.clock = preset.phaseTime;

  if (shotName === 'start') {
    flyTo(state, 'nix');
    state.transit.progress = 0.5;
    state.selectedDest = 'nix';
    return state;
  }

  if (shotName === 'play') {
    flyTo(state, 'nix');
    finishTransit(state);
    normalScan(state);
    state.scanWave = {
      node: 'nix',
      kind: 'normal',
      elapsed: preset.scanWavePhase * window.SilentOrbit.config.SCAN_WAVE_DURATION_SEC,
      duration: window.SilentOrbit.config.SCAN_WAVE_DURATION_SEC,
    };
    state.selectedDest = 'vesper';
    return state;
  }

  if (shotName === 'divert') {
    flyTo(state, 'nix');
    finishTransit(state);
    normalScan(state);
    state.scanWave = null;
    state.selectedDest = 'vesper';
    return state;
  }

  if (shotName === 'report') {
    flyTo(state, 'nix');
    finishTransit(state);
    normalScan(state);
    deepScan(state);
    state.scanWave = null;
    flyTo(state, 'vesper');
    finishTransit(state);
    normalScan(state);
    state.scanWave = null;
    flyTo(state, 'home');
    finishTransit(state);
    return state;
  }

  return state;
}

window.SilentOrbit.world = {
  getRoute,
  getRouteCost,
  getNeighbors,
  minReturnCost,
  canAfford,
  returnMargin,
  addDiscovery,
  createInitialState,
  canNormalScan,
  canDeepScan,
  selectDestination,
  flyTo,
  finishTransit,
  stepTransit,
  normalScan,
  deepScan,
  evaluateOutcome,
  applyShotMode,
};
