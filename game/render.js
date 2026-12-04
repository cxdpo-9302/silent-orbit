// Silent Orbit — Canvas orbital map renderer, procedural celestial art, and HTML sidebar HUD.

window.SilentOrbit = window.SilentOrbit || {};

function buildStarfield(width, height, seed) {
  const rng = window.SilentOrbit.config.createSeededRng(seed * 7919 + 31);
  const stars = [];
  const palette = ['#f8fafc', '#e0f2fe', '#bae6fd', '#fde68a', '#cbd5e1', '#fed7aa'];
  const count = 210;
  for (let i = 0; i < count; i++) {
    const tier = rng();
    const r = tier > 0.94 ? 1.85 + rng() * 0.9 : (tier > 0.65 ? 1.05 + rng() * 0.6 : 0.55 + rng() * 0.45);
    stars.push({
      x: rng() * width,
      y: rng() * height,
      r,
      alpha: 0.25 + rng() * 0.72,
      twinkleSpeed: 0.8 + rng() * 2.2,
      phase: rng() * Math.PI * 2,
      glint: tier > 0.94,
      color: palette[Math.floor(rng() * palette.length)],
    });
  }
  const nebulaHueShift = (rng() - 0.5) * 26;
  const nebulae = [
    {
      x: width * (0.24 + (rng() - 0.5) * 0.08),
      y: height * (0.26 + (rng() - 0.5) * 0.08),
      r: Math.max(width, height) * 0.36,
      hue: Math.round(212 + nebulaHueShift),
      alpha: 0.14,
    },
    {
      x: width * (0.76 + (rng() - 0.5) * 0.08),
      y: height * (0.70 + (rng() - 0.5) * 0.08),
      r: Math.max(width, height) * 0.34,
      hue: Math.round(192 + nebulaHueShift * 0.7),
      alpha: 0.11,
    },
    {
      x: width * (0.72 + (rng() - 0.5) * 0.06),
      y: height * (0.24 + (rng() - 0.5) * 0.06),
      r: Math.max(width, height) * 0.24,
      hue: Math.round(34 + nebulaHueShift * 0.4),
      alpha: 0.07,
    },
  ];
  return { stars, nebulae };
}

function computeMapLayout(width, height, seed) {
  const cfg = window.SilentOrbit.config;
  const rng = cfg.createSeededRng(seed);
  const cx = width * 0.485;
  const cy = height * 0.505;
  const baseRadius = Math.min(width * 0.425, height * 0.44);
  const yScale = 0.84;

  const nodes = {};
  for (let i = 0; i < cfg.NODE_ORDER.length; i++) {
    const id = cfg.NODE_ORDER[i];
    const def = cfg.NODES[id];
    // Subtle per-seed orbital variation while guaranteeing non-overlapping layout.
    const jitterDeg = (rng() - 0.5) * 6.0;
    const rad = ((def.baseAngleDeg + jitterDeg) * Math.PI) / 180;
    const orbitR = def.orbitFrac * baseRadius;
    const x = cx + Math.cos(rad) * orbitR;
    const y = cy + Math.sin(rad) * orbitR * yScale;
    nodes[id] = {
      id,
      x,
      y,
      orbitR,
      angleRad: rad,
      radius: def.radius,
      def,
    };
  }

  return {
    width,
    height,
    seed,
    cx,
    cy,
    baseRadius,
    yScale,
    planetRadius: Math.max(48, Math.min(64, baseRadius * 0.185)),
    nodes,
    backdrop: buildStarfield(width, height, seed),
  };
}

function getRouteControlPoint(route, fromNode, toNode, useShortcut) {
  const mx = (fromNode.x + toNode.x) * 0.5;
  const my = (fromNode.y + toNode.y) * 0.5;
  const dx = toNode.x - fromNode.x;
  const dy = toNode.y - fromNode.y;
  const len = Math.hypot(dx, dy) || 1;
  const canonicalFlip = (fromNode.id === route.a) ? 1 : -1;
  const nx = (-dy / len) * canonicalFlip;
  const ny = (dx / len) * canonicalFlip;
  const bend = (useShortcut && route.shortcutBend !== undefined) ? route.shortcutBend : (route.curveBend || 0);
  return {
    x: mx + nx * bend,
    y: my + ny * bend,
  };
}

function sampleQuadBezier(p0, cp, p1, t) {
  const mt = 1 - t;
  const x = mt * mt * p0.x + 2 * mt * t * cp.x + t * t * p1.x;
  const y = mt * mt * p0.y + 2 * mt * t * cp.y + t * t * p1.y;
  const tx = 2 * mt * (cp.x - p0.x) + 2 * t * (p1.x - cp.x);
  const ty = 2 * mt * (cp.y - p0.y) + 2 * t * (p1.y - cp.y);
  return { x, y, angle: Math.atan2(ty, tx) };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawPillLabel(ctx, x, y, text, bgColor, borderColor, textColor, font) {
  ctx.save();
  ctx.font = font || '700 11.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  const metrics = ctx.measureText(text);
  const padX = 8;
  const w = Math.ceil(metrics.width) + padX * 2;
  const h = 21;
  drawRoundedRect(ctx, x - w * 0.5, y - h * 0.5, w, h, 6);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

function drawStarfield(ctx, state, layout) {
  // Base cosmic gradient
  const bg = ctx.createRadialGradient(
    layout.cx * 0.85,
    layout.cy * 0.85,
    24,
    layout.cx,
    layout.cy,
    Math.max(layout.width, layout.height) * 0.82
  );
  bg.addColorStop(0, '#0f1c34');
  bg.addColorStop(0.54, '#070e1c');
  bg.addColorStop(1, '#03060d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, layout.width, layout.height);

  // Soft nebula clouds
  const nebulae = layout.backdrop.nebulae;
  for (let i = 0; i < nebulae.length; i++) {
    const n = nebulae[i];
    const g = ctx.createRadialGradient(n.x, n.y, 4, n.x, n.y, n.r);
    g.addColorStop(0, 'hsla(' + n.hue + ', 72%, 44%, ' + n.alpha + ')');
    g.addColorStop(0.55, 'hsla(' + n.hue + ', 64%, 26%, ' + (n.alpha * 0.38) + ')');
    g.addColorStop(1, 'hsla(' + n.hue + ', 60%, 10%, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, layout.width, layout.height);
  }

  // Subtle astrometry reticle crosshairs & compass ticks
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.065)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(layout.cx, 54);
  ctx.lineTo(layout.cx, layout.height - 46);
  ctx.moveTo(40, layout.cy);
  ctx.lineTo(layout.width - 40, layout.cy);
  ctx.stroke();

  const outerR = layout.baseRadius * 0.99;
  for (let deg = 0; deg < 360; deg += 15) {
    const a = (deg * Math.PI) / 180;
    const major = deg % 45 === 0;
    const r0 = outerR - (major ? 7 : 3);
    const r1 = outerR + (major ? 4 : 2);
    ctx.beginPath();
    ctx.moveTo(layout.cx + Math.cos(a) * r0, layout.cy + Math.sin(a) * r0 * layout.yScale);
    ctx.lineTo(layout.cx + Math.cos(a) * r1, layout.cy + Math.sin(a) * r1 * layout.yScale);
    ctx.strokeStyle = major ? 'rgba(125, 211, 252, 0.18)' : 'rgba(148, 163, 184, 0.09)';
    ctx.stroke();
  }
  ctx.restore();

  // Seeded starfield with subtle twinkle
  const stars = layout.backdrop.stars;
  for (let i = 0; i < stars.length; i++) {
    const s = stars[i];
    const tw = 0.72 + 0.28 * Math.sin(state.clock * s.twinkleSpeed + s.phase);
    const alpha = Math.min(1, s.alpha * tw);
    ctx.fillStyle = s.color;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();

    if (s.glint) {
      ctx.strokeStyle = s.color;
      ctx.globalAlpha = alpha * 0.45;
      ctx.lineWidth = 0.85;
      const arm = s.r * 3.1;
      ctx.beginPath();
      ctx.moveTo(s.x - arm, s.y);
      ctx.lineTo(s.x + arm, s.y);
      ctx.moveTo(s.x, s.y - arm);
      ctx.lineTo(s.x, s.y + arm);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

function drawOrbitRings(ctx, layout) {
  const cfg = window.SilentOrbit.config;
  ctx.save();
  for (let i = 0; i < cfg.NODE_ORDER.length; i++) {
    const id = cfg.NODE_ORDER[i];
    const n = layout.nodes[id];
    ctx.beginPath();
    ctx.ellipse(layout.cx, layout.cy, n.orbitR, n.orbitR * layout.yScale, 0, 0, Math.PI * 2);
    ctx.strokeStyle = n.def.ringColor;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 7]);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

function drawGasGiant(ctx, layout) {
  const cx = layout.cx;
  const cy = layout.cy;
  const r = layout.planetRadius;
  const umbra = layout.nodes.umbra;

  // Subtle eclipse shadow cone pointing toward Umbra to ground the occlusion clue visually
  ctx.save();
  const shAngle = Math.atan2(umbra.y - cy, umbra.x - cx);
  ctx.translate(cx, cy);
  ctx.rotate(shAngle);
  const coneLen = Math.hypot(umbra.x - cx, umbra.y - cy) + 42;
  const coneGrad = ctx.createLinearGradient(0, 0, coneLen, 0);
  coneGrad.addColorStop(0, 'rgba(3, 6, 15, 0.56)');
  coneGrad.addColorStop(0.75, 'rgba(3, 6, 15, 0.24)');
  coneGrad.addColorStop(1, 'rgba(3, 6, 15, 0)');
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.92);
  ctx.lineTo(coneLen, -r * 0.54);
  ctx.lineTo(coneLen, r * 0.54);
  ctx.lineTo(0, r * 0.92);
  ctx.closePath();
  ctx.fillStyle = coneGrad;
  ctx.fill();
  ctx.restore();

  // Outer atmospheric halo
  const halo = ctx.createRadialGradient(cx, cy, r * 0.88, cx, cy, r * 1.55);
  halo.addColorStop(0, 'rgba(217, 174, 126, 0.22)');
  halo.addColorStop(0.6, 'rgba(56, 189, 248, 0.08)');
  halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.55, 0, Math.PI * 2);
  ctx.fill();

  // Back ring layers
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.26);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 2.15, r * 0.57, 0, Math.PI, Math.PI * 2);
  ctx.strokeStyle = 'rgba(186, 165, 134, 0.22)';
  ctx.lineWidth = 7;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.88, r * 0.50, 0, Math.PI, Math.PI * 2);
  ctx.strokeStyle = 'rgba(218, 196, 164, 0.36)';
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.restore();

  // Planet sphere with clipped atmospheric bands and storm oval
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  const baseGrad = ctx.createRadialGradient(cx + r * 0.28, cy + r * 0.22, r * 0.1, cx, cy, r * 1.15);
  baseGrad.addColorStop(0, '#d8b083');
  baseGrad.addColorStop(0.55, '#86604d');
  baseGrad.addColorStop(1, '#262134');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

  // Tilted atmospheric belts
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.26);
  const bands = [
    { y: -0.68, h: 0.18, color: 'rgba(236, 212, 181, 0.24)' },
    { y: -0.36, h: 0.22, color: 'rgba(116, 74, 58, 0.36)' },
    { y: -0.05, h: 0.18, color: 'rgba(241, 218, 184, 0.28)' },
    { y: 0.22, h: 0.20, color: 'rgba(92, 60, 56, 0.38)' },
    { y: 0.52, h: 0.20, color: 'rgba(195, 152, 114, 0.24)' },
  ];
  for (let i = 0; i < bands.length; i++) {
    ctx.fillStyle = bands[i].color;
    ctx.fillRect(-r * 1.2, bands[i].y * r, r * 2.4, bands[i].h * r);
  }
  // Anticyclonic storm oval
  ctx.beginPath();
  ctx.ellipse(r * 0.22, r * 0.14, r * 0.20, r * 0.10, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(224, 150, 102, 0.52)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 224, 186, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  // Terminator shadow (sunlit from bottom-right, shadowed toward upper-left / Umbra)
  const term = ctx.createRadialGradient(cx + r * 0.45, cy + r * 0.35, r * 0.2, cx - r * 0.25, cy - r * 0.25, r * 1.22);
  term.addColorStop(0, 'rgba(255, 240, 215, 0.08)');
  term.addColorStop(0.52, 'rgba(15, 16, 30, 0.16)');
  term.addColorStop(1, 'rgba(4, 7, 16, 0.88)');
  ctx.fillStyle = term;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();

  // Rim highlight
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(244, 214, 178, 0.35)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();

  // Front ring arcs
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-0.26);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 2.15, r * 0.57, 0, 0, Math.PI);
  ctx.strokeStyle = 'rgba(196, 172, 138, 0.32)';
  ctx.lineWidth = 7;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.88, r * 0.50, 0, 0, Math.PI);
  ctx.strokeStyle = 'rgba(232, 210, 175, 0.54)';
  ctx.lineWidth = 8;
  ctx.stroke();

  // Crisp inner ring edge
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.56, r * 0.41, 0, 0, Math.PI);
  ctx.strokeStyle = 'rgba(248, 236, 214, 0.36)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Planet caption
  ctx.save();
  ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.72)';
  ctx.textAlign = 'center';
  ctx.fillText('KESTREL-IV', cx, cy + r + 24);
  ctx.restore();
}

function drawRouteArrow(ctx, x, y, angle, color, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.72, -size * 0.65);
  ctx.lineTo(-size * 0.32, 0);
  ctx.lineTo(-size * 0.72, size * 0.65);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawPartialBezier(ctx, p0, cp, p1, tEnd, steps) {
  const n = steps || 28;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * tEnd;
    const pt = sampleQuadBezier(p0, cp, p1, t);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
}

function drawRoutes(ctx, state, layout) {
  const cfg = window.SilentOrbit.config;
  const world = window.SilentOrbit.world;
  const focusDest = state.hoveredDest || state.selectedDest;
  const isNixScanReveal = Boolean(state.scanWave && state.scanWave.node === 'nix' && state.scanWave.kind === 'normal');
  const showDivertDual = (state.location === 'nix' && state.echoFound && !state.shortcutUnlocked && !state.transit && !state.ending && !isNixScanReveal);
  const flowOffset = -state.clock * 22;

  // 1. Network edges
  for (let i = 0; i < cfg.ROUTES.length; i++) {
    const route = cfg.ROUTES[i];
    const a = layout.nodes[route.a];
    const b = layout.nodes[route.b];
    const isShortcutEdge = route.id === 'nix-vesper' && state.shortcutUnlocked;
    const cp = getRouteControlPoint(route, a, b, isShortcutEdge);
    const cost = world.getRouteCost(state, route);
    const isAdjacent = !state.transit && !state.ending && (route.a === state.location || route.b === state.location);
    const destId = route.a === state.location ? route.b : route.a;
    const isFocused = isAdjacent && focusDest === destId;
    const isDivertVesper = showDivertDual && route.id === 'nix-vesper';
    const isDivertRelay = showDivertDual && route.id === 'nix-relay';
    const isPlayCandidateVesper = isNixScanReveal && route.id === 'nix-vesper';
    const isTransitRoute = state.transit && state.transit.routeId === route.id;

    let stroke = 'rgba(148, 163, 184, 0.20)';
    let width = 1.3;
    let dash = [5, 7];
    let glowColor = null;

    if (isAdjacent) {
      stroke = 'rgba(148, 197, 232, 0.44)';
      width = 1.9;
      dash = [6, 5];
    }
    if (isShortcutEdge) {
      stroke = 'rgba(45, 212, 191, 0.92)';
      width = 2.8;
      dash = [];
      glowColor = 'rgba(45, 212, 191, 0.35)';
    }
    if (isPlayCandidateVesper) {
      stroke = 'rgba(251, 146, 60, 0.88)';
      width = 2.8;
      dash = [8, 6];
      glowColor = 'rgba(251, 146, 60, 0.32)';
    }
    if (isDivertRelay) {
      stroke = '#34d399';
      width = 3.4;
      dash = [];
      glowColor = 'rgba(52, 211, 153, 0.36)';
    }
    if (isDivertVesper) {
      stroke = '#fb923c';
      width = 3.4;
      dash = [10, 5];
      glowColor = 'rgba(251, 146, 60, 0.36)';
    }
    if (isFocused && !isDivertVesper && !isDivertRelay && !isPlayCandidateVesper) {
      const info = world.returnMargin(state, destId);
      if (info && !info.affordable) {
        stroke = 'rgba(248, 113, 113, 0.78)';
      } else if (info && info.shortfall) {
        stroke = '#fb923c';
        glowColor = 'rgba(251, 146, 60, 0.30)';
      } else {
        stroke = '#38bdf8';
        glowColor = 'rgba(56, 189, 248, 0.34)';
      }
      width = 3.2;
      dash = [];
    }
    if (isTransitRoute) {
      stroke = 'rgba(56, 189, 248, 0.42)';
      width = 2.6;
      dash = [7, 6];
      glowColor = 'rgba(56, 189, 248, 0.28)';
    }

    ctx.save();
    if (glowColor) {
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(cp.x, cp.y, b.x, b.y);
      ctx.strokeStyle = glowColor;
      ctx.lineWidth = width + 5;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(cp.x, cp.y, b.x, b.y);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    if (dash.length > 0 && (isFocused || isDivertVesper || isPlayCandidateVesper || isTransitRoute)) {
      ctx.lineDashOffset = flowOffset;
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Directional arrowheads for active diversion choices
    if (isDivertVesper) {
      const nixNode = layout.nodes.nix;
      const vNode = layout.nodes.vesper;
      const dcp = getRouteControlPoint(route, nixNode, vNode, false);
      const ap = sampleQuadBezier(nixNode, dcp, vNode, 0.72);
      drawRouteArrow(ctx, ap.x, ap.y, ap.angle, '#fb923c', 8);
    } else if (isDivertRelay) {
      const nixNode = layout.nodes.nix;
      const rNode = layout.nodes.relay;
      const dcp = getRouteControlPoint(route, nixNode, rNode, false);
      const ap = sampleQuadBezier(nixNode, dcp, rNode, 0.72);
      drawRouteArrow(ctx, ap.x, ap.y, ap.angle, '#34d399', 8);
    } else if (isPlayCandidateVesper) {
      const nixNode = layout.nodes.nix;
      const vNode = layout.nodes.vesper;
      const dcp = getRouteControlPoint(route, nixNode, vNode, false);
      const ap = sampleQuadBezier(nixNode, dcp, vNode, 0.68);
      drawRouteArrow(ctx, ap.x, ap.y, ap.angle, '#fb923c', 7.5);
    }

    // Active transit illuminated wake behind the vessel
    if (isTransitRoute) {
      const fromNode = layout.nodes[state.transit.from];
      const toNode = layout.nodes[state.transit.to];
      const tcp = getRouteControlPoint(route, fromNode, toNode, state.transit.usedShortcut);
      ctx.save();
      drawPartialBezier(ctx, fromNode, tcp, toNode, state.transit.progress, 32);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.stroke();

      drawPartialBezier(ctx, fromNode, tcp, toNode, state.transit.progress, 32);
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 3.4;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // Cost / status pill along route
    const mid = sampleQuadBezier(a, cp, b, 0.5);
    if (isDivertVesper) {
      const m = world.returnMargin(state, 'vesper');
      drawPillLabel(
        ctx,
        mid.x + 8,
        mid.y + 8,
        '16 FUEL · SHORTFALL ' + m.margin,
        'rgba(67, 20, 7, 0.95)',
        '#fb923c',
        '#ffedd5'
      );
    } else if (isDivertRelay) {
      const m = world.returnMargin(state, 'relay');
      drawPillLabel(
        ctx,
        mid.x - 16,
        mid.y,
        '8 FUEL · MARGIN +' + m.margin,
        'rgba(6, 78, 59, 0.95)',
        '#34d399',
        '#d1fae5'
      );
    } else if (isPlayCandidateVesper) {
      drawPillLabel(
        ctx,
        mid.x + 8,
        mid.y + 8,
        'CANDIDATE VECTOR · 16',
        'rgba(67, 20, 7, 0.94)',
        '#fb923c',
        '#ffedd5'
      );
    } else if (isTransitRoute) {
      drawPillLabel(
        ctx,
        mid.x,
        mid.y + 30,
        'LEG COST ' + state.transit.cost + ' · FUEL LEFT ' + state.fuel,
        'rgba(9, 28, 50, 0.96)',
        '#38bdf8',
        '#e0f2fe'
      );
    } else if (isFocused && isAdjacent) {
      const info = world.returnMargin(state, destId);
      const marginTxt = info.margin < 0 ? ('SHORTFALL ' + info.margin) : ('MARGIN +' + info.margin);
      const label = (info.isShortcut ? 'SHORTCUT ' : '') + cost + ' FUEL · ' + marginTxt;
      drawPillLabel(
        ctx,
        mid.x,
        mid.y - 12,
        label,
        info.shortfall ? 'rgba(67, 20, 7, 0.95)' : (info.isShortcut ? 'rgba(13, 56, 56, 0.96)' : 'rgba(9, 28, 50, 0.96)'),
        info.shortfall ? '#fb923c' : (info.isShortcut ? '#2dd4bf' : '#38bdf8'),
        info.shortfall ? '#ffedd5' : '#e0f2fe'
      );
    } else if (isShortcutEdge && !state.ending) {
      drawPillLabel(
        ctx,
        mid.x,
        mid.y,
        'SLINGSHOT ' + cost,
        'rgba(13, 56, 56, 0.94)',
        '#2dd4bf',
        '#ccfbf1',
        '700 11px ui-monospace, SFMono-Regular, Menlo, monospace'
      );
    } else if (!state.ending) {
      drawPillLabel(
        ctx,
        mid.x,
        mid.y,
        String(cost),
        'rgba(11, 19, 36, 0.88)',
        isAdjacent ? 'rgba(125, 211, 252, 0.52)' : 'rgba(100, 116, 139, 0.34)',
        isAdjacent ? '#e2e8f0' : '#94a3b8',
        '600 11px ui-monospace, SFMono-Regular, Menlo, monospace'
      );
    }
  }

  // 2. Highlighted traversed route history (glowing full loop in report/ending!)
  for (let i = 0; i < state.traversedLegs.length; i++) {
    const leg = state.traversedLegs[i];
    const route = world.getRoute(leg.from, leg.to);
    if (!route) continue;
    const fromNode = layout.nodes[leg.from];
    const toNode = layout.nodes[leg.to];
    const cp = getRouteControlPoint(route, fromNode, toNode, leg.usedShortcut);
    const strokeCol = leg.usedShortcut ? '#2dd4bf' : '#38bdf8';

    ctx.save();
    if (state.ending) {
      ctx.beginPath();
      ctx.moveTo(fromNode.x, fromNode.y);
      ctx.quadraticCurveTo(cp.x, cp.y, toNode.x, toNode.y);
      ctx.strokeStyle = leg.usedShortcut ? 'rgba(45, 212, 191, 0.28)' : 'rgba(56, 189, 248, 0.25)';
      ctx.lineWidth = 10;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(fromNode.x, fromNode.y);
    ctx.quadraticCurveTo(cp.x, cp.y, toNode.x, toNode.y);
    ctx.strokeStyle = strokeCol;
    ctx.lineWidth = state.ending ? 3.8 : 2.6;
    ctx.stroke();

    const arrowPos = sampleQuadBezier(fromNode, cp, toNode, 0.62);
    drawRouteArrow(ctx, arrowPos.x, arrowPos.y, arrowPos.angle, leg.usedShortcut ? '#99f6e4' : '#bae6fd', 8);

    if (state.ending) {
      const labelPos = sampleQuadBezier(fromNode, cp, toNode, 0.44);
      const legTag = (i + 1) + '. ' + (leg.usedShortcut ? 'SHORTCUT ' : '') + leg.cost + ' FUEL';
      drawPillLabel(
        ctx,
        labelPos.x,
        labelPos.y + (leg.from === 'vesper' && leg.to === 'home' ? -14 : 16),
        legTag,
        leg.usedShortcut ? 'rgba(13, 56, 56, 0.95)' : 'rgba(9, 28, 50, 0.94)',
        strokeCol,
        leg.usedShortcut ? '#ccfbf1' : '#e0f2fe',
        '700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace'
      );
    }
    ctx.restore();
  }
}

function drawMoonBody(ctx, node, isCurrent, isDimmed) {
  const def = node.def;
  const r = node.radius;
  ctx.save();
  if (isDimmed) ctx.globalAlpha = 0.72;

  if (def.kind === 'station') {
    // Modular orbital ring station with twin solar wings
    ctx.save();
    ctx.translate(node.x, node.y);
    ctx.rotate(-0.35);
    ctx.fillStyle = '#0c4a6e';
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 1.4;
    ctx.fillRect(-r - 11, -3.5, 10, 7);
    ctx.strokeRect(-r - 11, -3.5, 10, 7);
    ctx.fillRect(r + 1, -3.5, 10, 7);
    ctx.strokeRect(r + 1, -3.5, 10, 7);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#0c1f35';
    ctx.fill();
    ctx.strokeStyle = '#7dd3fc';
    ctx.lineWidth = 3.2;
    ctx.stroke();

    // Inner docking ring & core
    ctx.beginPath();
    ctx.arc(node.x, node.y, r * 0.52, 0, Math.PI * 2);
    ctx.fillStyle = '#e0f2fe';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(node.x, node.y, r * 0.24, 0, Math.PI * 2);
    ctx.fillStyle = '#0284c7';
    ctx.fill();
  } else {
    // Clipped textured moon sphere
    ctx.save();
    ctx.beginPath();
    ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
    ctx.clip();

    const grad = ctx.createRadialGradient(
      node.x + r * 0.34,
      node.y + r * 0.28,
      r * 0.1,
      node.x - r * 0.12,
      node.y - r * 0.12,
      r * 1.2
    );
    grad.addColorStop(0, def.accent);
    grad.addColorStop(0.58, def.color);
    grad.addColorStop(1, '#0d1322');
    ctx.fillStyle = grad;
    ctx.fillRect(node.x - r, node.y - r, r * 2, r * 2);

    if (node.id === 'nix') {
      // Glacial surface fractures
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(node.x - r * 0.7, node.y - r * 0.2);
      ctx.lineTo(node.x + r * 0.1, node.y + r * 0.12);
      ctx.lineTo(node.x + r * 0.65, node.y - r * 0.35);
      ctx.moveTo(node.x + r * 0.1, node.y + r * 0.12);
      ctx.lineTo(node.x - r * 0.22, node.y + r * 0.72);
      ctx.stroke();
    } else if (node.id === 'vesper') {
      // Volcanic sulfur bands & caldera glow
      ctx.strokeStyle = 'rgba(254, 215, 170, 0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(node.x + r * 0.15, node.y + r * 0.1, r * 0.52, 0.2, 2.4);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(node.x - r * 0.25, node.y - r * 0.18, r * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(234, 88, 12, 0.65)';
      ctx.fill();
    } else if (node.id === 'umbra') {
      // Deep planetary eclipse shadow across moon
      ctx.fillStyle = 'rgba(5, 8, 18, 0.62)';
      ctx.beginPath();
      ctx.arc(node.x - r * 0.26, node.y - r * 0.22, r * 0.96, 0, Math.PI * 2);
      ctx.fill();
    } else if (node.id === 'relay') {
      // Craters + subtle grid sheen
      ctx.fillStyle = 'rgba(15, 23, 42, 0.36)';
      ctx.beginPath();
      ctx.arc(node.x - r * 0.3, node.y + r * 0.18, r * 0.22, 0, Math.PI * 2);
      ctx.arc(node.x + r * 0.25, node.y - r * 0.25, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Moon rim stroke
    ctx.beginPath();
    ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
    ctx.strokeStyle = isCurrent ? '#ffffff' : 'rgba(226, 232, 240, 0.56)';
    ctx.lineWidth = isCurrent ? 2.5 : 1.4;
    ctx.stroke();

    // Relay orbital comm mast on rim
    if (node.id === 'relay') {
      ctx.strokeStyle = '#5eead4';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(node.x + r * 0.55, node.y - r * 0.78);
      ctx.lineTo(node.x + r * 0.92, node.y - r * 1.32);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(node.x + r * 0.92, node.y - r * 1.32, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = '#99f6e4';
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawNodes(ctx, state, layout) {
  const cfg = window.SilentOrbit.config;
  const world = window.SilentOrbit.world;
  const focusDest = state.hoveredDest || state.selectedDest;
  const pulse = 0.5 + 0.5 * Math.sin(state.clock * 3.0);

  for (let i = 0; i < cfg.NODE_ORDER.length; i++) {
    const id = cfg.NODE_ORDER[i];
    const node = layout.nodes[id];
    const def = node.def;
    const isCurrent = !state.transit && state.location === id;
    const isTransitTarget = state.transit && state.transit.to === id;
    const isReachable = !state.transit && !state.ending && world.getRoute(state.location, id) !== null;
    const isFocused = !state.transit && !state.ending && focusDest === id && isReachable;
    const isInitialBeacon = id === 'nix' && !state.echoFound;
    const isCandidateVesper = id === 'vesper' && state.echoFound && !state.sourceConfirmed;
    const isCandidateRelay = id === 'relay' && state.echoFound && !state.scanned.relay && state.location === 'nix';
    const isConfirmedSource = id === 'vesper' && state.sourceConfirmed;
    const isDimmed = !state.transit && !state.ending && !isCurrent && !isReachable && !isCandidateVesper;

    // Signal / target indicator rings
    if (isInitialBeacon || isTransitTarget) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 11 + pulse * 4, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.92)';
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 21 + pulse * 7, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.36)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    if (isCandidateVesper) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 12 + pulse * 4, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.95)';
      ctx.lineWidth = 2.6;
      ctx.setLineDash([7, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    if (isCandidateRelay) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 11, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.9)';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
    }

    if (isConfirmedSource) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 11, 0, Math.PI * 2);
      ctx.strokeStyle = '#34d399';
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();
    }

    if (isFocused) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius + 7, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
    }

    drawMoonBody(ctx, node, isCurrent, isDimmed);

    // High-contrast label plate
    const lx = node.x + def.labelOffset.x;
    const ly = node.y + def.labelOffset.y;
    ctx.save();
    ctx.font = '700 14px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isDimmed ? 'rgba(226, 232, 240, 0.72)' : '#f8fafc';
    ctx.fillText(def.name, lx, ly);

    ctx.font = '700 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    let tagText = def.subtitle.toUpperCase();
    let tagColor = '#94a3b8';
    if (isInitialBeacon) {
      tagText = 'STRONG SIGNAL';
      tagColor = '#38bdf8';
    } else if (isConfirmedSource) {
      tagText = 'SOURCE CONFIRMED';
      tagColor = '#34d399';
    } else if (isCandidateVesper) {
      tagText = 'CANDIDATE SIGNAL';
      tagColor = '#fb923c';
    } else if (id === 'nix' && state.echoFound) {
      tagText = 'ECHO · 43 s';
      tagColor = '#fbbf24';
    } else if (isCandidateRelay) {
      tagText = 'SAFE RETURN (+10)';
      tagColor = '#34d399';
    } else if (state.scanned[id]) {
      tagText = 'SCANNED';
      tagColor = '#5eead4';
    }
    ctx.fillStyle = tagColor;
    ctx.fillText(tagText, lx, ly + 15);
    ctx.restore();
  }
}

function drawScanWave(ctx, state, layout) {
  if (!state.scanWave) return;
  const node = layout.nodes[state.scanWave.node];
  if (!node) return;
  const t = Math.min(1, Math.max(0, state.scanWave.elapsed / state.scanWave.duration));
  const isDeep = state.scanWave.kind === 'deep';
  const maxR = isDeep ? 175 : 126;
  const r = node.radius + t * maxR;
  const alpha = Math.max(0.18, (1 - t) * 0.94);

  ctx.save();
  // Soft radial scan fill
  const fillGrad = ctx.createRadialGradient(node.x, node.y, Math.max(4, r - 36), node.x, node.y, r);
  fillGrad.addColorStop(0, isDeep ? 'rgba(45, 212, 191, 0)' : 'rgba(251, 191, 36, 0)');
  fillGrad.addColorStop(1, isDeep ? ('rgba(45, 212, 191, ' + (alpha * 0.22).toFixed(2) + ')') : ('rgba(251, 191, 36, ' + (alpha * 0.22).toFixed(2) + ')'));
  ctx.fillStyle = fillGrad;
  ctx.beginPath();
  ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
  ctx.fill();

  // Primary expanding wave ring
  ctx.beginPath();
  ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
  ctx.strokeStyle = isDeep
    ? 'rgba(45, 212, 191, ' + alpha.toFixed(2) + ')'
    : 'rgba(251, 191, 36, ' + alpha.toFixed(2) + ')';
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Secondary harmonic echo ring
  if (r > node.radius + 22) {
    ctx.beginPath();
    ctx.arc(node.x, node.y, r - 22, 0, Math.PI * 2);
    ctx.strokeStyle = isDeep
      ? 'rgba(153, 246, 228, ' + (alpha * 0.55).toFixed(2) + ')'
      : 'rgba(254, 240, 138, ' + (alpha * 0.55).toFixed(2) + ')';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // On-map echo callout when scanning Nix
  if (state.scanWave.node === 'nix' && !isDeep) {
    drawPillLabel(
      ctx,
      node.x - 16,
      node.y - node.radius - 34,
      '43 s REPEAT · ECHO SUSPECTED',
      'rgba(69, 26, 3, 0.94)',
      '#fbbf24',
      '#fef3c7'
    );
  }
  ctx.restore();
}

function getShipPose(state, layout) {
  const world = window.SilentOrbit.world;
  if (state.transit) {
    const route = world.getRoute(state.transit.from, state.transit.to);
    const fromNode = layout.nodes[state.transit.from];
    const toNode = layout.nodes[state.transit.to];
    const cp = getRouteControlPoint(route, fromNode, toNode, state.transit.usedShortcut);
    const sample = sampleQuadBezier(fromNode, cp, toNode, state.transit.progress);
    return {
      x: sample.x,
      y: sample.y,
      angle: sample.angle,
      inTransit: true,
    };
  }
  const host = layout.nodes[state.location];
  const offsetAngle = state.location === 'home' ? -0.62 : -2.28;
  const orbitDist = host.radius + 23;
  return {
    x: host.x + Math.cos(offsetAngle) * orbitDist,
    y: host.y + Math.sin(offsetAngle) * orbitDist,
    angle: offsetAngle + Math.PI * 0.5,
    inTransit: false,
  };
}

function drawShip(ctx, state, layout) {
  const pose = getShipPose(state, layout);
  ctx.save();
  ctx.translate(pose.x, pose.y);

  // Subtle vessel locator ring (makes ship instantly readable even in shrunk contact sheet)
  ctx.save();
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.52)';
  ctx.lineWidth = 1.25;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  ctx.rotate(pose.angle);

  // Soft thruster / cabin glow
  const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
  halo.addColorStop(0, 'rgba(56, 189, 248, 0.40)');
  halo.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, 30, 0, Math.PI * 2);
  ctx.fill();

  // Ion thruster plume + deterministic spark trail during transit
  if (pose.inTransit) {
    const flameLen = 22 + Math.sin(state.clock * 26) * 3.5;
    const flame = ctx.createLinearGradient(-11, 0, -11 - flameLen, 0);
    flame.addColorStop(0, '#ffffff');
    flame.addColorStop(0.32, '#38bdf8');
    flame.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.beginPath();
    ctx.moveTo(-11, -4.5);
    ctx.lineTo(-11 - flameLen, 0);
    ctx.lineTo(-11, 4.5);
    ctx.closePath();
    ctx.fillStyle = flame;
    ctx.fill();

    // Deterministic exhaust motes
    for (let k = 0; k < 5; k++) {
      const p = ((state.clock * 2.4 + k * 0.21) % 1);
      const px = -14 - p * 34;
      const py = Math.sin(k * 2.3 + state.clock * 9) * (1.8 + p * 3.6);
      ctx.fillStyle = 'rgba(186, 230, 253, ' + ((1 - p) * 0.78).toFixed(2) + ')';
      ctx.beginPath();
      ctx.arc(px, py, Math.max(0.8, 2.2 * (1 - p)), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Swept sensor wings
  ctx.beginPath();
  ctx.moveTo(-5, -14.5);
  ctx.lineTo(3.5, -5.5);
  ctx.lineTo(-10.5, -5.5);
  ctx.closePath();
  ctx.moveTo(-5, 14.5);
  ctx.lineTo(3.5, 5.5);
  ctx.lineTo(-10.5, 5.5);
  ctx.closePath();
  ctx.fillStyle = '#38bdf8';
  ctx.fill();

  // Wingtip nav beacons
  ctx.fillStyle = '#fbbf24';
  ctx.beginPath();
  ctx.arc(-5.5, -13.5, 1.8, 0, Math.PI * 2);
  ctx.arc(-5.5, 13.5, 1.8, 0, Math.PI * 2);
  ctx.fill();

  // Survey hull silhouette
  ctx.beginPath();
  ctx.moveTo(17, 0);
  ctx.lineTo(3, -7);
  ctx.lineTo(-12, -5.8);
  ctx.lineTo(-9, 0);
  ctx.lineTo(-12, 5.8);
  ctx.lineTo(3, 7);
  ctx.closePath();
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Cockpit visor
  ctx.beginPath();
  ctx.ellipse(5, 0, 4.4, 2.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#0284c7';
  ctx.fill();

  ctx.restore();
}

function drawMap(ctx, state, layout) {
  ctx.clearRect(0, 0, layout.width, layout.height);
  drawStarfield(ctx, state, layout);
  drawOrbitRings(ctx, layout);
  drawGasGiant(ctx, layout);
  drawRoutes(ctx, state, layout);
  drawScanWave(ctx, state, layout);
  drawNodes(ctx, state, layout);
  drawShip(ctx, state, layout);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatMarginText(info) {
  if (!info) return '—';
  if (info.margin < 0) return 'Return shortfall ' + info.margin;
  return 'Return margin +' + info.margin;
}

function renderSidebar(state, ui) {
  const cfg = window.SilentOrbit.config;
  const world = window.SilentOrbit.world;
  const currentDef = cfg.NODES[state.location];

  // Top resource strip
  ui.fuelValue.textContent = String(state.fuel);
  ui.fuelMax.textContent = '/ ' + state.maxFuel;
  const fuelPct = Math.max(0, Math.min(100, (state.fuel / state.maxFuel) * 100));
  ui.fuelBar.style.width = fuelPct + '%';
  ui.fuelBar.className = 'meter-fill ' + (state.fuel <= 10 ? 'danger' : state.fuel <= 18 ? 'warn' : 'ok');

  ui.powerValue.textContent = state.power + ' / ' + state.maxPower;
  ui.powerCell.className = 'power-cell ' + (state.power > 0 ? 'charged' : 'spent');
  ui.powerCell.textContent = state.power > 0 ? '1 CHARGE READY' : 'DEPLETED';

  if (state.transit) {
    ui.locationBadge.textContent = 'IN TRANSIT · ' + cfg.NODES[state.transit.from].name.toUpperCase() + ' → ' + cfg.NODES[state.transit.to].name.toUpperCase();
    ui.locationBadge.className = 'status-pill transit';
  } else if (state.ending) {
    ui.locationBadge.textContent = state.ending.badge;
    ui.locationBadge.className = 'status-pill ' + state.ending.type;
  } else {
    ui.locationBadge.textContent = 'ORBITING ' + currentDef.name.toUpperCase() + ' · ' + currentDef.subtitle.toUpperCase();
    ui.locationBadge.className = 'status-pill idle';
  }

  ui.seedBadge.textContent = 'SEED #' + state.seed;
  if (ui.muteBtn) {
    ui.muteBtn.textContent = state.muted ? 'SFX: OFF' : 'SFX: ON';
  }

  const canNormal = world.canNormalScan(state);
  const canDeep = world.canDeepScan(state);
  const isNixScanReveal = Boolean(state.scanWave && state.scanWave.node === 'nix' && state.scanWave.kind === 'normal');

  if (state.ending) {
    const end = state.ending;
    const bullets = end.evidence.map(function (b) {
      return '<li>' + escapeHtml(b) + '</li>';
    }).join('');
    ui.contextPanel.innerHTML =
      '<div class="report-card ' + end.type + '">' +
        '<div class="card-kicker">' + escapeHtml(end.badge) + '</div>' +
        '<h2 class="report-title">' + escapeHtml(end.title) + '</h2>' +
        '<div class="report-meta">' +
          '<span><strong>Route:</strong> ' + escapeHtml(end.routeText) + '</span>' +
          '<span><strong>Fuel left:</strong> ' + end.fuelLeft + '</span>' +
        '</div>' +
        '<ul class="evidence-list">' + bullets + '</ul>' +
        '<p class="report-conclusion">' + escapeHtml(end.conclusion) + '</p>' +
        '<button type="button" class="btn-primary full" data-action="new-run">New run</button>' +
      '</div>';
  } else if (state.transit) {
    const destDef = cfg.NODES[state.transit.to];
    const minRet = world.minReturnCost(state, state.transit.to);
    const margin = state.fuel - minRet;
    const marginLabel = margin < 0 ? ('Return shortfall ' + margin) : ('Return margin +' + margin);
    ui.contextPanel.innerHTML =
      '<div class="nav-card transit-card">' +
        '<div class="card-kicker">FLIGHT IN PROGRESS</div>' +
        '<div class="dest-header">' +
          '<div><div class="dest-name">' + escapeHtml(cfg.NODES[state.transit.from].name + ' → ' + destDef.name) + '</div>' +
          '<div class="dest-sub">Burn committed once at launch · Controls locked</div></div>' +
        '</div>' +
        '<div class="telemetry-grid">' +
          '<div class="tele-box"><span class="tele-k">Leg cost</span><span class="tele-v">' + state.transit.cost + ' fuel</span></div>' +
          '<div class="tele-box"><span class="tele-k">Fuel remaining</span><span class="tele-v accent">' + state.fuel + '</span></div>' +
          '<div class="tele-box"><span class="tele-k">Min return</span><span class="tele-v">' + minRet + ' fuel</span></div>' +
          '<div class="tele-box"><span class="tele-k">Projected return</span><span class="tele-v ' + (margin < 0 ? 'bad' : 'good') + '">' + escapeHtml(marginLabel) + '</span></div>' +
        '</div>' +
        '<div class="action-row">' +
          '<button type="button" class="btn-primary" disabled>In transit...</button>' +
          '<button type="button" class="btn-scan" disabled>[Space] Scan</button>' +
        '</div>' +
      '</div>';
  } else if (isNixScanReveal) {
    ui.contextPanel.innerHTML =
      '<div class="nav-card scan-alert-card">' +
        '<div class="card-kicker amber">SCAN RESULT · NIX SURFACE ECHO</div>' +
        '<div class="echo-headline">Echo suspected — 43 s repeat</div>' +
        '<div class="cadence-strip" aria-hidden="true">' +
          '<span class="pulse-bar">43 s</span><span class="pulse-sep"></span>' +
          '<span class="pulse-bar">43 s</span><span class="pulse-sep"></span>' +
          '<span class="pulse-bar">43 s</span>' +
        '</div>' +
        '<p class="scan-summary">Period matches Relay self-test. Candidate source vector marked on <strong>Vesper</strong>; safe verification corridor open via <strong>Relay</strong>.</p>' +
        '<div class="deep-hint">' +
          '<strong>1 Deep Scan charge intact:</strong> press <strong>D</strong> at Nix to probe a shorter Nix → Vesper vector.' +
        '</div>' +
        '<div class="action-row">' +
          '<button type="button" class="btn-deep" data-action="deep-scan"' + (canDeep ? '' : ' disabled') + '>[D] Deep Scan (1 power)</button>' +
          '<button type="button" class="btn-primary" data-action="dismiss-scan">Compare routes</button>' +
        '</div>' +
      '</div>';
  } else {
    const showDivertChoice = (state.location === 'nix' && state.echoFound && !state.shortcutUnlocked);
    const inspectDest = state.hoveredDest || state.selectedDest;
    const info = inspectDest ? world.returnMargin(state, inspectDest) : null;
    const selectedInfo = state.selectedDest ? world.returnMargin(state, state.selectedDest) : null;
    const canConfirm = Boolean(selectedInfo && selectedInfo.affordable);

    let html = '';
    if (state.dockedMessage) {
      html += '<div class="dock-banner">' + escapeHtml(state.dockedMessage) + '</div>';
    }

    if (showDivertChoice) {
      const vInfo = world.returnMargin(state, 'vesper');
      const rInfo = world.returnMargin(state, 'relay');
      const selV = state.selectedDest === 'vesper' ? ' selected' : '';
      const selR = state.selectedDest === 'relay' ? ' selected' : '';

      html +=
        '<div class="nav-card divert-panel">' +
          '<div class="card-kicker">DIVERT DECISION · 43 s ECHO DETECTED</div>' +
          '<div class="divert-grid">' +
            '<button type="button" class="divert-card warn' + selV + '" data-select-dest="vesper">' +
              '<div class="dc-head"><span>Vesper</span><span class="dc-cost">Cost ' + vInfo.legCost + '</span></div>' +
              '<div class="dc-margin bad">Return shortfall ' + vInfo.margin + '</div>' +
              '<div class="dc-sub">Arrive ' + vInfo.arrivalFuel + ' · Return ' + vInfo.minReturn + ' (strands)</div>' +
            '</button>' +
            '<button type="button" class="divert-card safe' + selR + '" data-select-dest="relay">' +
              '<div class="dc-head"><span>Relay</span><span class="dc-cost">Cost ' + rInfo.legCost + '</span></div>' +
              '<div class="dc-margin good">Return margin +' + rInfo.margin + '</div>' +
              '<div class="dc-sub">Arrive ' + rInfo.arrivalFuel + ' · Return ' + rInfo.minReturn + ' (safe)</div>' +
            '</button>' +
          '</div>' +
          '<div class="deep-hint">' +
            '<strong>Deep Scan [D]</strong> (1 power): probe Nix → Vesper slingshot before committing fuel.' +
          '</div>' +
          '<div class="action-row">' +
            '<button type="button" class="btn-primary' + (selectedInfo && selectedInfo.shortfall ? ' warn-btn' : '') + '" data-action="confirm-flight"' + (canConfirm ? '' : ' disabled') + '>' +
              (selectedInfo ? ('Confirm flight → ' + escapeHtml(cfg.NODES[selectedInfo.destId].name) + ' (-' + selectedInfo.legCost + ')') : 'Select destination') +
            '</button>' +
            '<button type="button" class="btn-deep" data-action="deep-scan"' + (canDeep ? '' : ' disabled') + '>[D] Deep Scan (1)</button>' +
          '</div>' +
        '</div>';
    } else {
      const destDef = info ? cfg.NODES[info.destId] : null;
      const warnNote = info && !info.affordable
        ? '<div class="warn-line bad">Insufficient fuel for this leg (' + state.fuel + ' available, ' + info.legCost + ' needed).</div>'
        : (info && info.shortfall
          ? '<div class="warn-line warn">Warning: arrival fuel (' + info.arrivalFuel + ') leaves a Return shortfall of ' + info.margin + ' — vessel will strand.</div>'
          : '');
      const scanHint = canNormal
        ? 'Press Space to run a free local scan of ' + currentDef.name + '.'
        : (state.location === 'home'
          ? 'Click a connected moon on the orbital map, then confirm flight.'
          : 'Local scan complete. Select your next destination.');

      html +=
        '<div class="nav-card">' +
          '<div class="card-kicker">' + (state.hoveredDest ? 'ROUTE PREVIEW (HOVER)' : 'PLOTTED COURSE') + '</div>' +
          (info && destDef
            ? '<div class="dest-header">' +
                '<div><div class="dest-name">' + escapeHtml(currentDef.name + ' → ' + destDef.name) + (info.isShortcut ? ' <span class="tag-shortcut">SHORTCUT</span>' : '') + '</div>' +
                '<div class="dest-sub">' + escapeHtml(destDef.subtitle) + '</div></div>' +
              '</div>' +
              '<div class="telemetry-grid">' +
                '<div class="tele-box"><span class="tele-k">Leg cost</span><span class="tele-v">' + info.legCost + ' fuel</span></div>' +
                '<div class="tele-box"><span class="tele-k">Arrival fuel</span><span class="tele-v">' + info.arrivalFuel + '</span></div>' +
                '<div class="tele-box"><span class="tele-k">Min return</span><span class="tele-v">' + info.minReturn + ' fuel</span></div>' +
                '<div class="tele-box"><span class="tele-k">Return check</span><span class="tele-v ' + (info.shortfall ? 'bad' : 'good') + '">' + escapeHtml(formatMarginText(info)) + '</span></div>' +
              '</div>' +
              warnNote
            : '<div class="empty-route">' + escapeHtml(scanHint) + '</div>') +
          '<div class="action-row">' +
            '<button type="button" class="btn-primary' + (selectedInfo && selectedInfo.shortfall ? ' warn-btn' : '') + '" data-action="confirm-flight"' + (canConfirm ? '' : ' disabled') + '>' +
              (selectedInfo ? ('Confirm flight → ' + escapeHtml(cfg.NODES[selectedInfo.destId].name)) : 'Confirm flight') +
            '</button>' +
            '<button type="button" class="btn-scan' + (canNormal ? ' ready' : '') + '" data-action="normal-scan"' + (canNormal ? '' : ' disabled') + '>[Space] Scan</button>' +
          '</div>' +
          (canDeep
            ? '<div class="action-row single"><button type="button" class="btn-deep" data-action="deep-scan">[D] Deep Scan — Spend 1 power</button></div>'
            : '') +
        '</div>';
    }
    ui.contextPanel.innerHTML = html;
  }

  // Survey Log (always visible)
  const logItems = state.log.slice(0, 4).map(function (entry, idx) {
    const highlight = (entry.id === 'nix_echo' && (state.shotMode === 'play' || state.shotMode === 'divert' || idx === 0))
      ? ' highlight'
      : '';
    return (
      '<li class="log-item tone-' + entry.tone + highlight + '">' +
        '<div class="log-head">' +
          '<span class="log-title">' + escapeHtml(entry.title) + '</span>' +
          '<span class="log-node">' + escapeHtml(cfg.NODES[entry.node].name) + '</span>' +
        '</div>' +
        '<div class="log-detail">' + escapeHtml(entry.detail) + '</div>' +
      '</li>'
    );
  }).join('');
  ui.logList.innerHTML = logItems;
}

window.SilentOrbit.render = {
  buildStarfield,
  computeMapLayout,
  getRouteControlPoint,
  sampleQuadBezier,
  drawMap,
  drawRoutes,
  drawShip,
  renderSidebar,
};
