// Silent Orbit — pointer hover/selection, flight confirmation, and keyboard scanning.

window.SilentOrbit = window.SilentOrbit || {};

function hitTestNode(layout, x, y) {
  const order = window.SilentOrbit.config.NODE_ORDER;
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < order.length; i++) {
    const id = order[i];
    const node = layout.nodes[id];
    const hitR = node.radius + 18;
    const d = Math.hypot(x - node.x, y - node.y);
    if (d <= hitR && d < bestDist) {
      best = id;
      bestDist = d;
    }
  }
  return best;
}

function getCanvasPoint(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

function bindInput(app) {
  const canvas = app.canvas;
  const sidebar = app.ui.sidebar;

  function onPointerMove(event) {
    if (!app.layout || app.state.frozen) return;
    const pt = getCanvasPoint(canvas, event);
    const hit = hitTestNode(app.layout, pt.x, pt.y);
    const world = window.SilentOrbit.world;
    let nextHover = null;
    if (hit && hit !== app.state.location && !app.state.transit && !app.state.ending) {
      if (world.getRoute(app.state.location, hit)) {
        nextHover = hit;
      }
    }
    canvas.style.cursor = nextHover ? 'pointer' : 'default';
    if (nextHover !== app.state.hoveredDest) {
      app.state.hoveredDest = nextHover;
      app.refreshSidebar();
    }
  }

  function onPointerLeave() {
    if (app.state.hoveredDest !== null) {
      app.state.hoveredDest = null;
      canvas.style.cursor = 'default';
      app.refreshSidebar();
    }
  }

  function onCanvasClick(event) {
    if (!app.layout) return;
    app.unlockAudio();
    if (app.state.frozen || app.state.transit || app.state.ending) return;
    const pt = getCanvasPoint(canvas, event);
    const hit = hitTestNode(app.layout, pt.x, pt.y);
    if (!hit || hit === app.state.location) return;
    if (window.SilentOrbit.world.selectDestination(app.state, hit)) {
      app.playSfx('select');
      app.refreshSidebar();
    }
  }

  function onSidebarClick(event) {
    const btn = event.target.closest('button');
    if (!btn || btn.disabled) return;
    app.unlockAudio();
    // Blur focused button so subsequent Space presses trigger Scan without re-clicking the button.
    if (typeof btn.blur === 'function') btn.blur();

    const dest = btn.getAttribute('data-select-dest');
    if (dest) {
      if (app.state.frozen) return;
      if (window.SilentOrbit.world.selectDestination(app.state, dest)) {
        app.playSfx('select');
        app.refreshSidebar();
      }
      return;
    }

    const action = btn.getAttribute('data-action');
    if (action === 'confirm-flight') {
      app.confirmFlight();
    } else if (action === 'normal-scan') {
      app.triggerNormalScan();
    } else if (action === 'deep-scan') {
      app.triggerDeepScan();
    } else if (action === 'dismiss-scan') {
      app.dismissScanReveal();
    } else if (action === 'new-run') {
      app.newRun();
    } else if (action === 'toggle-mute') {
      app.toggleMute();
    }
  }

  function onKeyDown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (event.code === 'Space' || event.key === ' ') {
      // Prevent page scroll and prevent activating any focused button.
      event.preventDefault();
      if (event.repeat) return;
      app.unlockAudio();
      app.triggerNormalScan();
      return;
    }

    if (event.key === 'd' || event.key === 'D') {
      if (event.repeat) return;
      event.preventDefault();
      app.unlockAudio();
      app.triggerDeepScan();
      return;
    }

    if (event.key === 'Enter') {
      if (event.repeat) return;
      if (document.activeElement && document.activeElement.tagName === 'BUTTON') return;
      event.preventDefault();
      app.unlockAudio();
      app.confirmFlight();
    }
  }

  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerleave', onPointerLeave);
  canvas.addEventListener('click', onCanvasClick);
  sidebar.addEventListener('click', onSidebarClick);
  if (app.ui.muteBtn) {
    app.ui.muteBtn.addEventListener('click', function () {
      app.ui.muteBtn.blur();
      app.toggleMute();
    });
  }
  window.addEventListener('keydown', onKeyDown);

  return function unbind() {
    canvas.removeEventListener('pointermove', onPointerMove);
    canvas.removeEventListener('pointerleave', onPointerLeave);
    canvas.removeEventListener('click', onCanvasClick);
    sidebar.removeEventListener('click', onSidebarClick);
    window.removeEventListener('keydown', onKeyDown);
  };
}

window.SilentOrbit.input = {
  hitTestNode,
  bindInput,
};
