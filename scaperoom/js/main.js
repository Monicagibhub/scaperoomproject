/*!
 * main.js — interfaz y control del Escape Room.
 *
 * Conecta js/puzzleGen.js y js/gameState.js con la habitación SVG, el inventario,
 * el reloj, el cuaderno y las cuatro cerraduras.
 */
(function () {
  'use strict';

  const PuzzleGen = window.PuzzleGen;
  const G = window.GameState;

  if (!PuzzleGen || !G) {
    document.body.innerHTML = '<p style="padding:2rem;font-family:sans-serif;color:#fff;background:#111">' +
      'Faltan js/puzzleGen.js o js/gameState.js.</p>';
    return;
  }

  const LABELS = {
    code: 'Candado numérico',
    colors: 'Secuencia de colores',
    frequency: 'Sintonizador de frecuencias',
    uv: 'Sigilos ultravioleta'
  };
  const SHORT = {
    code: 'Candado',
    colors: 'Colores',
    frequency: 'Frecuencia',
    uv: 'Sigilos'
  };
  const SUBTITLES = {
    code: 'Caja fuerte',
    colors: 'Vitral',
    frequency: 'Radio de válvulas',
    uv: 'Emblema de la puerta'
  };
  const SUBMIT_LABELS = {
    code: 'Abrir candado',
    colors: 'Alinear colores',
    frequency: 'Sintonizar',
    uv: 'Grabar sigilos'
  };
  const DONE_LABELS = {
    code: 'Abierta',
    colors: 'Abierta',
    frequency: 'Abierta',
    uv: 'Grabado'
  };
  const WRONG_TEXT = {
    code: 'La caja sigue cerrada. Revisa las pistas y vuelve a intentarlo.',
    colors: 'La secuencia no encaja. El vitral permanece apagado.',
    frequency: 'El dial no sintoniza nada. Ajusta las apariciones.',
    uv: 'Los sigilos no responden. Revisa las formas y el orden.'
  };
  const SOLVED_TEXT = {
    code: 'El candado cede con un chasquido metálico.',
    colors: 'Los colores encajan y el vitral arde en violeta.',
    frequency: 'La radio sintoniza una frecuencia imposible.',
    uv: 'Las cuatro marcas del emblema se encienden a la vez.'
  };

  const ITEMS = {
    linterna: {
      name: 'Linterna UV',
      desc: 'Revela marcas ocultas en la pared y en el cuadro.',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3h6v3l-2 2v13H11V8L9 6V3Z"/><path d="M10 12h4"/><path d="M7 14l-2 2M17 14l2 2"/></svg>'
    },
    cuaderno: {
      name: 'Cuaderno',
      desc: 'Guarda todas las pistas que has descubierto.',
      icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h13a2 2 0 0 1 2 2v16l-4-2-4 2-4-2-4 2V6a2 2 0 0 1 2-2Z"/><path d="M9 8h7M9 12h5"/></svg>'
    }
  };

  // Deben coincidir con las posiciones descritas en puzzleGen.js.
  const UV_SPOTS = [
    { x: 65, y: 220 },
    { x: 1035, y: 95 },
    { x: 300, y: 650 },
    { x: 950, y: 650 }
  ];

  const dom = {};
  const state = { current: null };
  let timerId = null;
  let warned = new Set();
  let modalOpen = false;
  let modalKind = null;
  let activePuzzle = null;
  let lastFocus = null;
  let closeTimer = null;
  let endShown = false;
  let codeInput = [];
  let colorInput = [];
  let freqCounts = new Array(10).fill(0);
  let uvInput = [];
  let introOpen = true;

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $$(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function escapeHTML(value) {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value).replace(/[&<>"']/g, function (char) { return map[char]; });
  }

  function formatTime(totalSeconds) {
    const seconds = Math.max(0, Math.floor(totalSeconds));
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    return String(minutes).padStart(2, '0') + ':' + String(rest).padStart(2, '0');
  }

  function isRuleClue(clue) {
    return clue.kind === 'color.sameAsCode' ||
      clue.kind === 'freq.sameAsCode' ||
      clue.kind === 'uv.rule';
  }

  // ---------------------------------------------------------------------------
  // Arranque
  // ---------------------------------------------------------------------------

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    cacheDom();
    bindEvents();
    showIntro();
  }

  function showIntro() {
    introOpen = true;
    dom.app.hidden = true;
    dom.app.inert = true;
    dom.intro.hidden = false;
    document.body.classList.add('intro-open');
    if (dom.introMinutes) {
      dom.introMinutes.textContent = String(Math.round(G.TIME_LIMIT / 60));
    }
    window.setTimeout(function () {
      if (dom.startBtn) dom.startBtn.focus({ preventScroll: true });
    }, 80);
  }

  function beginGame() {
    if (!introOpen) return;
    introOpen = false;

    dom.intro.hidden = true;
    document.body.classList.remove('intro-open');
    dom.app.hidden = false;
    dom.app.inert = false;

    startNewGame(readSeedFromUrl());

    window.setTimeout(function () {
      const firstLock = document.querySelector('.lock-item');
      if (firstLock) firstLock.focus({ preventScroll: true });
    }, 140);
  }

  function cacheDom() {
    dom.intro = document.getElementById('intro');
    dom.startBtn = document.getElementById('start-btn');
    dom.introMinutes = document.getElementById('intro-minutes');
    dom.app = document.getElementById('app');
    dom.room = document.getElementById('room');
    dom.roomLegend = document.querySelector('.room-legend');
    dom.caption = document.getElementById('room-caption');
    dom.timer = document.getElementById('timer');
    dom.timerValue = document.getElementById('timer-value');
    dom.timerBar = document.getElementById('timer-bar');
    dom.hintBtn = document.getElementById('hint-btn');
    dom.hintCost = document.getElementById('hint-cost');
    dom.restartBtn = document.getElementById('restart-btn');
    dom.inventory = document.getElementById('inventory');
    dom.inventoryCount = document.getElementById('inventory-count');
    dom.inventoryHint = document.getElementById('inventory-hint');
    dom.lockList = document.getElementById('lock-list');
    dom.locksCount = document.getElementById('locks-count');
    dom.notebookBtn = document.getElementById('notebook-btn');
    dom.clueCount = document.getElementById('clue-count');
    dom.seedLabel = document.getElementById('seed-label');
    dom.toasts = document.getElementById('toasts');
    dom.modalLayer = document.getElementById('modal-layer');
    dom.modal = document.getElementById('modal');
    dom.modalKicker = document.getElementById('modal-kicker');
    dom.modalTitle = document.getElementById('modal-title');
    dom.modalBody = document.getElementById('modal-body');
    dom.modalFooter = document.getElementById('modal-footer');
    dom.uvSigils = document.getElementById('uv-sigils');
    dom.endScreen = document.getElementById('end-screen');
    dom.endKicker = document.getElementById('end-kicker');
    dom.endTitle = document.getElementById('end-title');
    dom.endMessage = document.getElementById('end-message');
    dom.endStats = document.getElementById('end-stats');
    dom.endSeed = document.getElementById('end-seed');
    dom.playAgain = document.getElementById('play-again');
    dom.sameSeed = document.getElementById('same-seed');
  }

  function readSeedFromUrl() {
    try {
      const raw = new URLSearchParams(window.location.search).get('seed');
      if (raw === null || raw === '') return undefined;
      return /^-?\d+$/.test(raw) ? Number(raw) : raw;
    } catch (error) {
      return undefined;
    }
  }

  function writeSeedToUrl(seed) {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('seed', String(seed));
      window.history.replaceState(null, '', url);
    } catch (error) {
      // file:// u otros contextos pueden impedir replaceState; la partida sigue.
    }
  }

  // ---------------------------------------------------------------------------
  // Nueva partida y render base
  // ---------------------------------------------------------------------------

  function startNewGame(seed) {
    if (timerId) {
      window.clearInterval(timerId);
      timerId = null;
    }

    endShown = false;
    hideEndScreen();
    closeModal(true);

    resetInputs();
    warned = new Set();
    state.current = G.newGame(seed);
    writeSeedToUrl(state.current.seed);

    renderAll();
    updateTimerUI();
    timerId = window.setInterval(tick, 250);

    toast('Tienes ' + Math.floor(G.TIME_LIMIT / 60) + ' minutos. La puerta se cerró a tu espalda.', 'info', 5200);
  }

  function resetInputs() {
    codeInput = [];
    colorInput = [];
    freqCounts = new Array(10).fill(0);
    uvInput = [];
  }

  function renderAll() {
    renderLocks();
    renderInventory();
    renderClueUI();
    renderRoomState();
    renderUVSigils();
    updateCaption();
    updateTimerUI();
    dom.seedLabel.textContent = String(state.current.seed);
    if (dom.hintCost) dom.hintCost.textContent = '−' + G.HINT_COST + ' s';
  }

  function renderLocks() {
    const game = state.current;
    const totals = G.clueTotals(game);

    dom.lockList.innerHTML = G.PUZZLES.map(function (key) {
      const solved = game.solved[key];
      const total = totals[key];
      return '<li>' +
        '<button type="button" class="lock-item' + (solved ? ' is-solved' : '') + '"' +
        ' data-puzzle="' + key + '"' +
        ' aria-label="' + LABELS[key] + (solved ? ', resuelta' : ', pendiente') + '">' +
        '<span class="lock-dot" aria-hidden="true"></span>' +
        '<span class="lock-text"><strong>' + LABELS[key] + '</strong>' +
        '<small>' + SUBTITLES[key] + ' · ' + total.discovered + '/' + total.total + ' pistas</small></span>' +
        '<span class="lock-status">' + (solved ? DONE_LABELS[key] : 'Pendiente') + '</span>' +
        '</button></li>';
    }).join('');

    const solvedCount = G.PUZZLES.filter(function (key) { return game.solved[key]; }).length;
    dom.locksCount.textContent = solvedCount + ' / ' + G.PUZZLES.length;
  }

  function renderInventory() {
    const game = state.current;
    const slots = [];

    game.inventory.forEach(function (id) {
      const item = ITEMS[id];
      if (!item) return;
      if (id === 'linterna') {
        slots.push(
          '<button type="button" class="inventory-item' + (game.uv ? ' is-active' : '') + '"' +
          ' data-item="linterna" aria-pressed="' + (game.uv ? 'true' : 'false') + '">' +
          '<span class="item-icon" aria-hidden="true">' + item.icon + '</span>' +
          '<span class="item-info"><span class="item-name">' + item.name + '</span>' +
          '<span class="item-state">' + (game.uv ? 'Encendida' : 'Apagada') + '</span></span>' +
          '</button>'
        );
      } else if (id === 'cuaderno') {
        slots.push(
          '<button type="button" class="inventory-item" data-item="cuaderno">' +
          '<span class="item-icon" aria-hidden="true">' + item.icon + '</span>' +
          '<span class="item-info"><span class="item-name">' + item.name + '</span>' +
          '<span class="item-state">Abrir</span></span>' +
          '</button>'
        );
      }
    });

    while (slots.length < 4) {
      slots.push('<div class="inventory-slot" aria-hidden="true"><span>vacío</span></div>');
    }

    dom.inventory.innerHTML = slots.join('');
    dom.inventoryCount.textContent = String(game.inventory.length);
    dom.inventoryHint.textContent = game.inventory.indexOf('linterna') !== -1
      ? 'Toca la linterna para alternar la visión ultravioleta.'
      : 'Inspecciona el escritorio y la estantería para encontrar objetos.';
  }

  function renderClueUI() {
    let total = 0;
    G.PUZZLES.forEach(function (key) {
      total += state.current.discovered[key].size;
    });
    dom.clueCount.textContent = total + (total === 1 ? ' pista' : ' pistas');
  }

  function renderRoomState() {
    const game = state.current;
    dom.room.classList.toggle('uv-active', game.uv);
    dom.room.classList.toggle('solved-code', game.solved.code);
    dom.room.classList.toggle('solved-colors', game.solved.colors);
    dom.room.classList.toggle('solved-frequency', game.solved.frequency);
    dom.room.classList.toggle('solved-uv', game.solved.uv);
    dom.room.classList.toggle('door-ready', G.allSolved(game) && game.status === 'playing');
    dom.room.classList.toggle('escaped', game.status === 'won');

    G.PUZZLES.forEach(function (key) {
      const light = dom.room.querySelector('[data-light="' + key + '"]');
      if (light) {
        light.classList.toggle('on', game.solved[key]);
        light.setAttribute('fill', game.solved[key] ? '#57d38c' : '#3b4252');
      }
    });

    const safeDisplay = dom.room.querySelector('.safe-display');
    if (safeDisplay) {
      safeDisplay.textContent = game.solved.code ? state.current.game.code.solution : '----';
    }

    const radioDisplay = dom.room.querySelector('.radio-display');
    if (radioDisplay) radioDisplay.textContent = game.solved.frequency ? 'OK' : '-.-';
  }

  function symbolSVG(symbol) {
    return '<svg viewBox="0 0 24 24" class="sigil-svg" aria-hidden="true">' + symbol.svg + '</svg>';
  }

  function renderUVSigils() {
    if (!dom.uvSigils || !state.current) return;
    const uv = state.current.game.uv;
    const byId = {};
    uv.symbols.forEach(function (symbol) { byId[symbol.id] = symbol; });

    dom.uvSigils.innerHTML = UV_SPOTS.map(function (spot, index) {
      const symbol = byId[uv.solution[index]];
      if (!symbol) return '';
      const order = index + 1;
      return '<g class="uv-mark uv-sigil" data-uv-order="' + order + '"' +
        ' transform="translate(' + spot.x + ' ' + spot.y + ')" tabindex="-1"' +
        ' role="button" aria-label="Sigilo ultravioleta ' + order + '">' +
        '<circle r="30" fill="rgba(157,123,255,.12)" stroke="#9d7bff" stroke-width="1.2"/>' +
        '<circle r="36" fill="none" stroke="#9d7bff" stroke-width=".8" stroke-dasharray="3 5"/>' +
        '<svg x="-12" y="-12" width="24" height="24" viewBox="0 0 24 24" class="sigil-svg">' +
        symbol.svg + '</svg>' +
        '<g transform="translate(24 -24)">' +
        '<circle r="9" fill="#0b1018" stroke="#9d7bff" stroke-width="1"/>' +
        '<text y="4" text-anchor="middle" fill="#d9ccff" font-family="monospace" font-size="10">' +
        order + '</text></g>' +
        '</g>';
    }).join('');
  }

  function updateCaption() {
    const game = state.current;
    if (!game) return;

    if (game.status === 'won') {
      dom.caption.textContent = 'Has escapado.';
      return;
    }
    if (game.status === 'lost') {
      dom.caption.textContent = 'El tiempo se agotó. La habitación queda sellada.';
      return;
    }
    if (G.allSolved(game)) {
      dom.caption.textContent = 'Las cuatro cerraduras están abiertas. Haz clic en la puerta para escapar.';
      return;
    }
    if (game.uv) {
      dom.caption.textContent = 'Luz UV activa: busca marcas violetas y toca los sigilos para anotarlos.';
      return;
    }
    dom.caption.textContent = 'Explora la habitación. Haz clic en los objetos y revisa el cuaderno.';
  }

  // ---------------------------------------------------------------------------
  // Reloj
  // ---------------------------------------------------------------------------

  function updateTimerUI() {
    const game = state.current;
    if (!game) return;

    const seconds = G.timeLeftSeconds(game);
    dom.timerValue.textContent = formatTime(seconds);
    const percent = game.timeLimit > 0
      ? Math.max(0, Math.min(100, (seconds / game.timeLimit) * 100))
      : 0;
    dom.timerBar.style.width = percent + '%';
    dom.timer.classList.toggle('is-low', seconds <= 60);
    dom.timer.classList.toggle('is-critical', seconds <= 15);

    if (game.status === 'playing') {
      if (seconds <= 60 && !warned.has(60)) {
        warned.add(60);
        toast('Queda un minuto.', 'warn', 3500);
      }
      if (seconds <= 30 && !warned.has(30)) {
        warned.add(30);
        toast('Quedan 30 segundos.', 'warn', 3000);
      }
      if (seconds <= 10 && !warned.has(10)) {
        warned.add(10);
        toast('Quedan 10 segundos.', 'warn', 2500);
      }
    }
  }

  function tick() {
    if (!state.current) return;
    if (state.current.status === 'playing') {
      if (G.expireIfNeeded(state.current)) {
        updateTimerUI();
        showEnd('lost');
        return;
      }
    }
    updateTimerUI();
  }

  // ---------------------------------------------------------------------------
  // Interacción con la habitación
  // ---------------------------------------------------------------------------

  function bindEvents() {
    $$('#room [data-object]').forEach(function (element) {
      const name = element.getAttribute('data-object');
      element.addEventListener('click', function (event) {
        event.stopPropagation();
        handleObject(name);
      });
      element.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          handleObject(name);
        }
      });
    });

    dom.roomLegend.addEventListener('click', function (event) {
      const button = event.target.closest('[data-jump]');
      if (!button) return;
      handleObject(button.getAttribute('data-jump'));
    });

    dom.room.addEventListener('pointermove', function (event) {
      const rect = dom.room.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const x = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
      const y = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
      dom.room.style.setProperty('--mx', x + '%');
      dom.room.style.setProperty('--my', y + '%');
    });

    dom.room.addEventListener('click', function (event) {
      const sigil = event.target.closest('[data-uv-order]');
      if (!sigil) return;
      event.preventDefault();
      event.stopPropagation();
      handleUVSigil(Number(sigil.getAttribute('data-uv-order')));
    });

    dom.startBtn.addEventListener('click', beginGame);
    dom.hintBtn.addEventListener('click', function () { requestHint(null, false); });
    dom.restartBtn.addEventListener('click', openRestartConfirm);
    dom.notebookBtn.addEventListener('click', openNotebook);

    dom.lockList.addEventListener('click', function (event) {
      const button = event.target.closest('[data-puzzle]');
      if (!button || !state.current || state.current.status !== 'playing') return;
      const key = button.getAttribute('data-puzzle');
      openPuzzleModal(key);
    });

    dom.inventory.addEventListener('click', function (event) {
      const button = event.target.closest('[data-item]');
      if (!button || !state.current || state.current.status !== 'playing') return;
      const id = button.getAttribute('data-item');
      if (id === 'linterna') toggleFlashlight();
      else if (id === 'cuaderno') openNotebook();
    });

    dom.modalLayer.addEventListener('click', function (event) {
      if (event.target.closest('[data-close]')) {
        event.preventDefault();
        closeModal();
      }
    });
    dom.modalLayer.addEventListener('keydown', trapFocus);
    dom.modalFooter.addEventListener('click', onModalFooterClick);
    dom.modalBody.addEventListener('click', onModalBodyClick);
    document.addEventListener('keydown', onGlobalKeydown);

    dom.playAgain.addEventListener('click', function () { startNewGame(); });
    dom.sameSeed.addEventListener('click', function () {
      const seed = state.current ? state.current.seed : undefined;
      startNewGame(seed);
    });
  }

  function handleObject(name) {
    if (!state.current || state.current.status !== 'playing') return;

    switch (name) {
      case 'safe':
        openPuzzleModal('code');
        break;
      case 'glass':
        openPuzzleModal('colors');
        break;
      case 'radio':
        openPuzzleModal('frequency');
        break;
      case 'sigils':
        openPuzzleModal('uv');
        break;
      case 'door':
        handleDoor();
        break;
      default:
        inspectObject(name);
        break;
    }
  }

  function handleDoor() {
    const game = state.current;
    if (!game || game.status !== 'playing') return;

    if (G.allSolved(game)) {
      if (G.openDoor(game)) {
        renderRoomState();
        updateCaption();
        dom.caption.textContent = 'La puerta cede y la luz entra...';
        toast('Las cuatro cerraduras ceden a la vez.', 'success', 3500);
        window.setTimeout(function () { showEnd('won'); }, 1200);
      }
      return;
    }

    inspectObject('door');
  }

  function inspectObject(name) {
    const game = state.current;
    if (!game || game.status !== 'playing') return;

    const result = G.inspect(game, name);

    if (result.item) {
      renderInventory();
      toast('Has encontrado ' + ITEMS[result.item].name + '.', 'success', 3800);
    }

    if (result.reason === 'uv') {
      openInspectModal(name, { item: null, clue: null },
        'Está demasiado oscuro. Necesitas una luz ultravioleta.');
      return;
    }
    if (!result.ok) return;

    if (result.clue) {
      renderClueUI();
      renderLocks();
    }

    const extra = name === 'door' ? doorStatusText() : '';
    openInspectModal(name, result, extra);

    if (result.clue) {
      toast('Pista guardada en el cuaderno (' + SHORT[result.key] + ').', 'info', 3200);
    }
  }

  function doorStatusText() {
    const pending = G.PUZZLES
      .filter(function (key) { return !state.current.solved[key]; })
      .map(function (key) { return LABELS[key]; });
    return pending.length
      ? 'Cerraduras pendientes: ' + pending.join(', ') + '.'
      : 'La puerta está lista para abrirse.';
  }

  function toggleFlashlight() {
    const game = state.current;
    if (!game || game.status !== 'playing') return;
    if (game.inventory.indexOf('linterna') === -1) return;

    if (G.toggleUV(game)) {
      renderRoomState();
      renderInventory();
      updateCaption();
      toast(game.uv
        ? 'Linterna UV encendida. Busca marcas violetas y toca los sigilos para anotarlos.'
        : 'Linterna UV apagada.', 'info', 3400);
    }
  }

  function handleUVSigil(order) {
    const game = state.current;
    if (!game || game.status !== 'playing') return;

    const result = G.seeUVSigil(game, order);
    if (!result) return;

    const symbol = game.game.uv.symbols.find(function (entry) {
      return entry.id === result.symbol;
    });
    if (!symbol) return;

    const seen = game.uvSeen.size;
    const body = '<p class="lead">La linterna UV revela un sigilo que no estaba ahí antes.</p>' +
      '<div class="sigil-inspect">' +
      '<span class="sigil-inspect-icon">' + symbolSVG(symbol) + '</span>' +
      '<div><strong>' + escapeHTML(symbol.name) + '</strong>' +
      '<p>Orden ' + result.order + ' · ' + seen + ' de 4 sigilos anotados.</p></div></div>' +
      (seen === 4
        ? '<p class="notice">Has anotado los cuatro sigilos. Abre el emblema de la puerta para introducirlos.</p>'
        : '<p class="muted">Sigue explorando con la linterna UV. Después abre el emblema de la puerta.</p>');

    openModal({
      kind: 'uv-sigil',
      cls: 'modal--inspect',
      kicker: 'Sigilo ultravioleta',
      title: 'Sigilo ' + result.order,
      body: body,
      footer: '<button type="button" class="btn btn-ghost" data-close>Cerrar</button>'
    });

    if (seen === 4) {
      toast('Has anotado los cuatro sigilos. Abre el emblema.', 'success', 5000);
    } else {
      toast('Sigilo ' + result.order + ' anotado (' + seen + '/4).', 'info', 3000);
    }
  }

  // ---------------------------------------------------------------------------
  // Modales
  // ---------------------------------------------------------------------------

  function getFocusable() {
    return $$('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', dom.modal)
      .filter(function (element) { return element.offsetParent !== null; });
  }

  function openModal(config) {
    if (closeTimer) {
      window.clearTimeout(closeTimer);
      closeTimer = null;
    }
    if (!modalOpen) lastFocus = document.activeElement;

    modalOpen = true;
    modalKind = config.kind || 'generic';
    activePuzzle = config.puzzle || null;

    dom.modal.className = 'modal ' + (config.cls || '');
    dom.modalKicker.textContent = config.kicker || '';
    dom.modalTitle.textContent = config.title || '';
    dom.modalBody.innerHTML = config.body || '';
    dom.modalBody.classList.remove('is-solved');
    dom.modalBody.scrollTop = 0;
    dom.modalFooter.innerHTML = config.footer || '';
    dom.modalFooter.hidden = !config.footer;
    dom.modalLayer.hidden = false;
    document.body.classList.add('modal-open');
    dom.app.inert = true;

    window.requestAnimationFrame(function () {
      dom.modalLayer.classList.add('is-open');

      if (config.puzzle === 'code') {
        const display = document.getElementById('code-display');
        if (display) {
          display.focus({ preventScroll: true });
          return;
        }
      }

      const focusable = getFocusable();
      if (focusable.length) focusable[0].focus({ preventScroll: true });
    });
  }

  function closeModal(immediate) {
    if (!modalOpen) {
      if (immediate) {
        if (closeTimer) {
          window.clearTimeout(closeTimer);
          closeTimer = null;
        }
        dom.modalLayer.hidden = true;
        dom.modalLayer.classList.remove('is-open');
        dom.modalBody.innerHTML = '';
        dom.modalFooter.innerHTML = '';
        dom.modal.className = 'modal';
        document.body.classList.remove('modal-open');
        if (!endShown) dom.app.inert = false;
      }
      return;
    }

    modalOpen = false;
    activePuzzle = null;
    modalKind = null;
    dom.modalLayer.classList.remove('is-open');
    document.body.classList.remove('modal-open');

    function finishClose() {
      closeTimer = null;
      dom.modalLayer.hidden = true;
      dom.modalBody.innerHTML = '';
      dom.modalFooter.innerHTML = '';
      dom.modal.className = 'modal';
      if (!endShown) dom.app.inert = false;

      if (lastFocus && typeof lastFocus.focus === 'function' && document.contains(lastFocus)) {
        try {
          lastFocus.focus({ preventScroll: true });
        } catch (error) {
          // Ignorar focos imposibles.
        }
      }
      lastFocus = null;
    }

    if (immediate) {
      if (closeTimer) window.clearTimeout(closeTimer);
      finishClose();
    } else {
      if (closeTimer) window.clearTimeout(closeTimer);
      closeTimer = window.setTimeout(finishClose, 200);
    }
  }

  function trapFocus(event) {
    if (!modalOpen || event.key !== 'Tab') return;

    const focusable = getFocusable();
    if (!focusable.length) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (!dom.modal.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function onGlobalKeydown(event) {
    if (!modalOpen) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
      return;
    }

    if (!state.current || state.current.status !== 'playing' || activePuzzle !== 'code') return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (/^[0-9]$/.test(event.key)) {
      event.preventDefault();
      addCodeDigit(event.key);
      return;
    }
    if (event.key === 'Backspace') {
      event.preventDefault();
      removeCodeDigit();
      return;
    }
    if (event.key === 'Delete') {
      event.preventDefault();
      clearCode();
      return;
    }
    if (event.key === 'Enter') {
      const active = document.activeElement;
      if (active && active.closest && active.closest('button')) return;
      event.preventDefault();
      submitPuzzle('code');
    }
  }

  function onModalFooterClick(event) {
    const button = event.target.closest('button');
    if (!button) return;

    if (button.id === 'modal-hint-btn') {
      requestHint(activePuzzle, true);
    } else if (button.id === 'modal-submit') {
      submitPuzzle(activePuzzle);
    } else if (button.id === 'confirm-restart') {
      closeModal(true);
      startNewGame();
    } else if (button.hasAttribute('data-close')) {
      closeModal();
    }
  }

  function onModalBodyClick(event) {
    if (!state.current || !modalOpen) return;
    const button = event.target.closest('button');
    if (!button || button.disabled) return;

    if (activePuzzle === 'code') {
      if (button.hasAttribute('data-digit')) {
        addCodeDigit(button.getAttribute('data-digit'));
      } else if (button.getAttribute('data-code-action') === 'back') {
        removeCodeDigit();
      } else if (button.getAttribute('data-code-action') === 'clear') {
        clearCode();
      }
      return;
    }

    if (activePuzzle === 'colors') {
      if (button.hasAttribute('data-color')) {
        addColor(button.getAttribute('data-color'));
      } else if (button.getAttribute('data-color-action') === 'undo') {
        undoColor();
      } else if (button.getAttribute('data-color-action') === 'clear') {
        clearColor();
      }
      return;
    }

    if (activePuzzle === 'frequency' && button.hasAttribute('data-step')) {
      changeFreq(Number(button.getAttribute('data-digit')), Number(button.getAttribute('data-step')));
      return;
    }

    if (activePuzzle === 'uv') {
      if (button.hasAttribute('data-sigil')) {
        addSigil(button.getAttribute('data-sigil'));
      } else if (button.getAttribute('data-sigil-action') === 'undo') {
        undoSigil();
      } else if (button.getAttribute('data-sigil-action') === 'clear') {
        clearSigil();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Cerradura numérica
  // ---------------------------------------------------------------------------

  function codeSlotsHTML() {
    let html = '';
    for (let index = 0; index < 4; index += 1) {
      const value = codeInput[index];
      const isNext = index === codeInput.length;
      html += '<span class="code-digit' + (value !== undefined ? ' is-filled' : '') +
        (isNext ? ' is-next' : '') + '">' +
        (value !== undefined ? escapeHTML(value) : '•') + '</span>';
    }
    return html;
  }

  function renderCodeSlots() {
    const display = document.getElementById('code-display');
    if (!display) return;
    display.innerHTML = codeSlotsHTML();
    display.setAttribute('aria-label', codeInput.length
      ? 'Código introducido: ' + codeInput.join(' ')
      : 'Código vacío');
  }

  function addCodeDigit(digit) {
    if (!state.current || state.current.status !== 'playing') return;
    if (codeInput.length >= 4) return;
    codeInput.push(String(digit));
    clearFeedback();
    renderCodeSlots();
  }

  function removeCodeDigit() {
    if (!codeInput.length) return;
    codeInput.pop();
    clearFeedback();
    renderCodeSlots();
  }

  function clearCode() {
    codeInput = [];
    clearFeedback();
    renderCodeSlots();
  }

  // ---------------------------------------------------------------------------
  // Secuencia de colores
  // ---------------------------------------------------------------------------

  function colorSlotsHTML() {
    const key = state.current.game.colors.key;
    let html = '';
    for (let index = 0; index < 4; index += 1) {
      const id = colorInput[index];
      if (!id) {
        html += '<span class="color-slot"><span class="slot-empty">?</span>' +
          '<span class="slot-name">libre</span></span>';
        continue;
      }
      const entry = key.find(function (item) { return item.color === id; });
      html += '<span class="color-slot is-filled" style="--swatch:' + entry.hex + '"' +
        ' aria-label="' + escapeHTML(entry.name) + '">' +
        '<span class="slot-dot"></span>' +
        '<span class="slot-name">' + escapeHTML(entry.name) + '</span></span>';
    }
    return html;
  }

  function renderColorSlots() {
    const slots = document.getElementById('color-slots');
    if (!slots) return;
    slots.innerHTML = colorSlotsHTML();
  }

  function addColor(colorId) {
    if (!state.current || state.current.status !== 'playing') return;
    if (colorInput.length >= 4) return;
    const exists = state.current.game.colors.key.some(function (entry) {
      return entry.color === colorId;
    });
    if (!exists) return;
    colorInput.push(colorId);
    clearFeedback();
    renderColorSlots();
  }

  function undoColor() {
    if (!colorInput.length) return;
    colorInput.pop();
    clearFeedback();
    renderColorSlots();
  }

  function clearColor() {
    colorInput = [];
    clearFeedback();
    renderColorSlots();
  }

  // ---------------------------------------------------------------------------
  // Sintonizador de frecuencias
  // ---------------------------------------------------------------------------

  function freqTotal() {
    return freqCounts.reduce(function (acc, value) { return acc + value; }, 0);
  }

  function freqCellHTML(digit) {
    const count = freqCounts[digit];
    const total = freqTotal();
    const bars = [0, 1, 2, 3].map(function (index) {
      return '<i class="' + (index < count ? 'on' : '') + '"></i>';
    }).join('');

    return '<div class="freq-cell" data-freq-digit="' + digit + '">' +
      '<span class="freq-digit">' + digit + '</span>' +
      '<div class="freq-stepper">' +
      '<button type="button" class="step" data-step="-1" data-digit="' + digit + '"' +
      ' aria-label="Quitar una aparición del dígito ' + digit + '"' +
      (count === 0 ? ' disabled' : '') + '>−</button>' +
      '<span class="freq-count" id="freq-count-' + digit + '">' + count + '</span>' +
      '<button type="button" class="step" data-step="1" data-digit="' + digit + '"' +
      ' aria-label="Añadir una aparición al dígito ' + digit + '"' +
      (total >= 4 ? ' disabled' : '') + '>+</button>' +
      '</div>' +
      '<div class="freq-bars" aria-hidden="true">' + bars + '</div>' +
      '</div>';
  }

  function updateFreqUI() {
    const total = freqTotal();

    for (let digit = 0; digit < 10; digit += 1) {
      const countElement = document.getElementById('freq-count-' + digit);
      if (!countElement) return;

      countElement.textContent = String(freqCounts[digit]);
      const cell = countElement.closest('.freq-cell');
      const bars = $$('.freq-bars i', cell);
      bars.forEach(function (bar, index) {
        bar.classList.toggle('on', index < freqCounts[digit]);
      });

      const minus = cell.querySelector('[data-step="-1"]');
      const plus = cell.querySelector('[data-step="1"]');
      if (minus) minus.disabled = freqCounts[digit] === 0;
      if (plus) plus.disabled = total >= 4;
    }

    const totalElement = document.getElementById('freq-total');
    if (totalElement) totalElement.textContent = String(total);

    const totalWrap = document.getElementById('freq-total-wrap');
    if (totalWrap) totalWrap.classList.toggle('is-ready', total === 4);
  }

  function changeFreq(digit, delta) {
    if (!state.current || state.current.status !== 'playing') return;

    const total = freqTotal();
    if (delta > 0 && total >= 4) {
      setFeedback('Solo hay cuatro dígitos en el código.', 'warn');
      return;
    }

    let next = freqCounts[digit] + delta;
    if (next < 0) next = 0;
    if (next > 4) next = 4;
    freqCounts[digit] = next;
    clearFeedback();
    updateFreqUI();
  }

  // ---------------------------------------------------------------------------
  // Contenido de las cerraduras
  // ---------------------------------------------------------------------------

  function openPuzzleModal(key) {
    const game = state.current;
    if (!game || game.status !== 'playing') return;

    if (game.solved[key]) {
      toast(LABELS[key] + ' ya está abierta.', 'info', 2800);
      return;
    }

    const newClues = G.openPuzzle(game, key) || [];
    if (newClues.length) {
      toast(newClues.length === 1
        ? 'Has encontrado una pista grabada en la cerradura.'
        : 'Has encontrado ' + newClues.length + ' pistas grabadas en la cerradura.', 'info', 3400);
    }
    renderClueUI();
    renderLocks();

    openModal({
      kind: 'puzzle',
      puzzle: key,
      cls: 'modal--' + key,
      kicker: 'Cerradura',
      title: LABELS[key],
      body: puzzleBody(key, newClues.length),
      footer: puzzleFooter(key)
    });
  }

  function puzzleBody(key, newClueCount) {
    const notice = newClueCount === 1
      ? '<p class="notice">Al abrir la cerradura has encontrado una pista grabada. Ya está en el cuaderno.</p>'
      : newClueCount > 1
        ? '<p class="notice">Al abrir la cerradura has encontrado ' + newClueCount +
          ' pistas grabadas. Ya están en el cuaderno.</p>'
        : '';

    if (key === 'code') {
      return '<p class="lead">Cuatro dígitos abren la caja fuerte. Este panel se puede resolver con sus propias pistas; las de colores y frecuencia también describen el mismo código.</p>' +
        notice +
        '<div class="code-display" id="code-display" tabindex="-1" role="group" aria-label="Código introducido">' +
        codeSlotsHTML() + '</div>' +
        '<div class="keypad" id="keypad">' +
        '<button type="button" class="key" data-digit="1">1</button>' +
        '<button type="button" class="key" data-digit="2">2</button>' +
        '<button type="button" class="key" data-digit="3">3</button>' +
        '<button type="button" class="key" data-digit="4">4</button>' +
        '<button type="button" class="key" data-digit="5">5</button>' +
        '<button type="button" class="key" data-digit="6">6</button>' +
        '<button type="button" class="key" data-digit="7">7</button>' +
        '<button type="button" class="key" data-digit="8">8</button>' +
        '<button type="button" class="key" data-digit="9">9</button>' +
        '<button type="button" class="key key-aux" data-code-action="clear">C</button>' +
        '<button type="button" class="key" data-digit="0">0</button>' +
        '<button type="button" class="key key-aux" data-code-action="back" aria-label="Borrar">⌫</button>' +
        '</div>' +
        '<div class="puzzle-feedback" id="puzzle-feedback" role="status" aria-live="polite"></div>' +
        '<div id="clues-panel">' + cluesHTML('code') + '</div>';
    }

    if (key === 'colors') {
      const keyEntries = state.current.game.colors.key.slice().sort(function (a, b) {
        return a.digit - b.digit;
      });
      const chips = keyEntries.map(function (entry) {
        return '<button type="button" class="color-chip" data-color="' + entry.color + '"' +
          ' style="--swatch:' + entry.hex + '"' +
          ' aria-label="Añadir ' + escapeHTML(entry.name) + ', vale ' + entry.digit + '">' +
          '<span class="swatch" aria-hidden="true"></span>' +
          '<span class="chip-text"><span class="chip-digit">' + entry.digit + '</span>' +
          '<span class="chip-name">' + escapeHTML(entry.name) + '</span></span></button>';
      }).join('');

      return '<p class="lead">Traduce el código que abre la caja fuerte, dígito a dígito, con la llave cromática. Si no lo recuerdas, míralo en el display de la caja. Toca los colores en orden.</p>' +
        notice +
        '<div class="color-slots" id="color-slots" role="group" aria-label="Secuencia de colores elegida">' +
        colorSlotsHTML() + '</div>' +
        '<p class="mini-label">Llave cromática</p>' +
        '<div class="color-key" id="color-key">' + chips + '</div>' +
        '<div class="row-actions">' +
        '<button type="button" class="btn btn-ghost btn-small" data-color-action="undo">Deshacer</button>' +
        '<button type="button" class="btn btn-ghost btn-small" data-color-action="clear">Limpiar</button>' +
        '</div>' +
        '<div class="puzzle-feedback" id="puzzle-feedback" role="status" aria-live="polite"></div>' +
        '<div id="clues-panel">' + cluesHTML('colors') + '</div>';
    }

    if (key === 'uv') {
      return uvPuzzleBody(notice);
    }

    const cells = [];
    for (let digit = 0; digit < 10; digit += 1) cells.push(freqCellHTML(digit));
    const total = freqTotal();

    return '<p class="lead">Cuenta cuántas veces aparece cada dígito en el código de la caja fuerte. Si no lo recuerdas, míralo en su display. La suma debe ser 4.</p>' +
      notice +
      '<div class="freq-grid" id="freq-grid">' + cells.join('') + '</div>' +
      '<div class="freq-total' + (total === 4 ? ' is-ready' : '') + '" id="freq-total-wrap">' +
      'Apariciones asignadas: <strong id="freq-total">' + total + '</strong><span>/ 4</span></div>' +
      '<div class="puzzle-feedback" id="puzzle-feedback" role="status" aria-live="polite"></div>' +
      '<div id="clues-panel">' + cluesHTML('frequency') + '</div>';
  }

  function uvPuzzleBody(notice) {
    const game = state.current;
    const uv = game.game.uv;
    const chips = uv.symbols.map(function (symbol) {
      return '<button type="button" class="sigil-chip" data-sigil="' + symbol.id + '"' +
        ' aria-label="Añadir ' + escapeHTML(symbol.name) + '">' +
        '<span class="sigil-icon">' + symbolSVG(symbol) + '</span>' +
        '<span class="sigil-name">' + escapeHTML(symbol.name) + '</span></button>';
    }).join('');

    let flashlightNote = '';
    if (game.inventory.indexOf('linterna') === -1) {
      flashlightNote = '<p class="notice">Todavía no tienes la linterna UV. Búscala en el escritorio.</p>';
    } else if (!game.uv) {
      flashlightNote = '<p class="notice">Enciende la linterna UV desde el inventario para ver los sigilos en la habitación.</p>';
    }

    return '<p class="lead">Los sigilos solo se ven con la linterna UV. Enciéndela, explora la pared y el suelo y toca cada sigilo para anotarlo. Después selecciona los cuatro en orden.</p>' +
      notice + flashlightNote +
      '<p class="mini-label">Sigilos anotados · ' + game.uvSeen.size + ' / 4</p>' +
      '<div class="sigil-seen" id="sigil-seen">' + sigilSeenHTML() + '</div>' +
      '<div class="sigil-slots" id="sigil-slots" role="group" aria-label="Secuencia de sigilos elegida">' +
      sigilSlotsHTML() + '</div>' +
      '<p class="mini-label">Elige un sigilo</p>' +
      '<div class="sigil-key" id="sigil-key">' + chips + '</div>' +
      '<div class="row-actions">' +
      '<button type="button" class="btn btn-ghost btn-small" data-sigil-action="undo">Deshacer</button>' +
      '<button type="button" class="btn btn-ghost btn-small" data-sigil-action="clear">Limpiar</button>' +
      '</div>' +
      '<div class="puzzle-feedback" id="puzzle-feedback" role="status" aria-live="polite"></div>' +
      '<div id="clues-panel">' + cluesHTML('uv') + '</div>';
  }

  function sigilSlotsHTML() {
    const uv = state.current.game.uv;
    const byId = {};
    uv.symbols.forEach(function (symbol) { byId[symbol.id] = symbol; });

    let html = '';
    for (let index = 0; index < 4; index += 1) {
      const id = uvInput[index];
      if (!id) {
        html += '<span class="sigil-slot"><span class="slot-empty">?</span>' +
          '<span class="slot-name">orden ' + (index + 1) + '</span></span>';
        continue;
      }
      const symbol = byId[id];
      html += '<span class="sigil-slot is-filled">' +
        '<span class="sigil-icon">' + symbolSVG(symbol) + '</span>' +
        '<span class="slot-name">' + escapeHTML(symbol.name) + '</span></span>';
    }
    return html;
  }

  function sigilSeenHTML() {
    const game = state.current;
    const uv = game.game.uv;
    const byId = {};
    uv.symbols.forEach(function (symbol) { byId[symbol.id] = symbol; });

    let html = '';
    for (let order = 1; order <= 4; order += 1) {
      if (game.uvSeen.has(order)) {
        const symbol = byId[uv.solution[order - 1]];
        html += '<span class="seen-sigil"><span class="seen-order">' + order + '</span>' +
          '<span class="sigil-icon">' + symbolSVG(symbol) + '</span>' +
          '<span class="seen-name">' + escapeHTML(symbol.name) + '</span></span>';
      } else {
        html += '<span class="seen-sigil is-empty"><span class="seen-order">' + order +
          '</span><span class="seen-q">?</span></span>';
      }
    }
    return html;
  }

  function renderSigilSlots() {
    const slots = document.getElementById('sigil-slots');
    if (slots) slots.innerHTML = sigilSlotsHTML();
  }

  function addSigil(symbolId) {
    if (!state.current || state.current.status !== 'playing') return;
    if (uvInput.length >= 4) return;
    const exists = state.current.game.uv.symbols.some(function (symbol) {
      return symbol.id === symbolId;
    });
    if (!exists) return;
    uvInput.push(symbolId);
    clearFeedback();
    renderSigilSlots();
  }

  function undoSigil() {
    if (!uvInput.length) return;
    uvInput.pop();
    clearFeedback();
    renderSigilSlots();
  }

  function clearSigil() {
    uvInput = [];
    clearFeedback();
    renderSigilSlots();
  }

  function puzzleFooter(key) {
    return '<p class="modal-hint-result" id="modal-hint-result" role="status" aria-live="polite"></p>' +
      hintButtonHTML() +
      '<button type="button" class="btn btn-primary" id="modal-submit">' +
      SUBMIT_LABELS[key] + '</button>';
  }

  function cluesHTML(key) {
    const clues = G.getPuzzleClues(state.current, key);
    const found = clues.filter(function (clue) { return clue.discovered; });
    const remaining = clues.length - found.length;

    const rows = found.map(function (clue) {
      const rule = isRuleClue(clue);
      return '<li class="clue-row' + (rule ? ' is-rule' : '') + '">' +
        '<span class="clue-tag">' + (rule ? 'Regla' : SHORT[key]) + '</span>' +
        '<span>' + escapeHTML(clue.text) + '</span></li>';
    }).join('');

    const emptyText = found.length
      ? ''
      : '<p class="muted">Todavía no has encontrado pistas para esta cerradura.</p>';

    const remainingText = remaining > 0
      ? '<p class="muted small">Quedan ' + remaining + (remaining === 1 ? ' pista' : ' pistas') +
        ' por descubrir en la habitación.</p>'
      : '<p class="muted small">Todas las pistas de esta cerradura están reunidas.</p>';

    return '<section class="clues-panel">' +
      '<div class="clues-head"><h3>Pistas</h3><span>' + found.length + '/' + clues.length + '</span></div>' +
      emptyText +
      (found.length ? '<ul class="clue-list">' + rows + '</ul>' : '') +
      remainingText +
      '</section>';
  }

  function hintAvailable() {
    if (!state.current || state.current.status !== 'playing') return false;
    return G.PUZZLES.some(function (key) {
      return !state.current.solved[key] && G.nextUndiscovered(state.current, key) !== null;
    });
  }

  function hintButtonHTML() {
    if (!hintAvailable()) {
      return '<button type="button" class="btn btn-hint" id="modal-hint-btn" disabled>Sin pistas pendientes</button>';
    }
    return '<button type="button" class="btn btn-hint" id="modal-hint-btn">Pedir pista ' +
      '<span class="btn-cost">−' + G.HINT_COST + ' s</span></button>';
  }

  function updateHintButtonState() {
    const button = document.getElementById('modal-hint-btn');
    if (!button) return;
    if (!hintAvailable()) {
      button.disabled = true;
      button.textContent = 'Sin pistas pendientes';
    } else {
      button.disabled = false;
      button.innerHTML = 'Pedir pista <span class="btn-cost">−' + G.HINT_COST + ' s</span>';
    }
  }

  // ---------------------------------------------------------------------------
  // Inspecciones y cuaderno
  // ---------------------------------------------------------------------------

  function inspectionInfo(name) {
    const uv = state.current.uv;

    switch (name) {
      case 'painting':
        return uv
          ? { title: 'El cuadro bajo la luz UV', text: 'La luz violeta revela trazos y números que la pintura escondía.' }
          : { title: 'El cuadro sin firmar', text: 'Un óleo oscuro con un marco de madera. Alguien dejó una inscripción en el reverso.' };
      case 'desk':
        return { title: 'El escritorio', text: 'Polvo, papeles viejos y un cajón entreabierto. Algo brilla entre la madera.' };
      case 'shelf':
        return { title: 'La estantería', text: 'Libros sin título y un cuaderno con las tapas gastadas.' };
      case 'note':
        return { title: 'La nota arrugada', text: 'Una nota con una caligrafía temblorosa. Parece hablar de frecuencias.' };
      case 'wall':
        return { title: 'La pared', text: uv
          ? 'Las marcas violetas forman símbolos que solo la linterna UV permite leer.'
          : 'La pared está cubierta de sombras. Bajo la pintura hay algo, pero necesitas otra luz para verlo.' };
      case 'clock':
        return { title: 'El reloj detenido', text: 'El reloj se detuvo hace años. Alguien dejó una inscripción detrás de la esfera.' };
      case 'rug':
        return { title: 'La alfombra desgastada', text: 'Bajo la alfombra, el suelo guarda marcas de tiza casi borradas.' };
      case 'vent':
        return { title: 'La rejilla de ventilación', text: 'La rejilla está floja. Detrás hay un papel con manchas de color.' };
      case 'door':
        return { title: 'La puerta sellada', text: 'Cuatro indicadores, cuatro cerraduras. Todos deben brillar antes de que la puerta ceda.' };
      default:
        return { title: 'Un rincón de la habitación', text: 'No hay nada más que destacar.' };
    }
  }

  function openInspectModal(name, result, extra) {
    const info = inspectionInfo(name);
    const parts = ['<p class="lead">' + escapeHTML(info.text) + '</p>'];

    if (extra) parts.push('<p class="notice">' + escapeHTML(extra) + '</p>');
    if (result.item) parts.push(itemFoundHTML(result.item));
    if (result.clue) parts.push(clueFoundHTML(result.key, result.clue));
    if (!result.item && !result.clue) {
      parts.push('<p class="muted">No encuentras nada nuevo aquí.</p>');
    }

    openModal({
      kind: 'inspect',
      cls: 'modal--inspect',
      kicker: 'Inspección',
      title: info.title,
      body: parts.join(''),
      footer: '<button type="button" class="btn btn-ghost" data-close>Cerrar</button>'
    });
  }

  function itemFoundHTML(itemId) {
    const item = ITEMS[itemId];
    return '<div class="item-found">' +
      '<span class="item-icon" aria-hidden="true">' + item.icon + '</span>' +
      '<div><strong>Has encontrado ' + item.name + '</strong>' +
      '<p>' + item.desc + '</p></div></div>';
  }

  function clueFoundHTML(key, clue) {
    const rule = isRuleClue(clue);
    return '<article class="clue-card">' +
      '<span class="clue-tag">' + (rule ? 'Regla' : SHORT[key]) + '</span>' +
      '<p>' + escapeHTML(clue.text) + '</p></article>';
  }

  function openNotebook() {
    if (!state.current) return;

    openModal({
      kind: 'notebook',
      cls: 'modal--notebook',
      kicker: 'Tus notas',
      title: 'Cuaderno de pistas',
      body: notebookHTML(),
      footer: '<p class="modal-hint-result" id="modal-hint-result" role="status" aria-live="polite"></p>' +
        hintButtonHTML() +
        '<button type="button" class="btn btn-ghost" data-close>Cerrar</button>'
    });
  }

  function notebookHTML() {
    const sections = G.PUZZLES.map(function (key) {
      const clues = G.getPuzzleClues(state.current, key);
      const found = clues.filter(function (clue) { return clue.discovered; });

      const rows = found.map(function (clue) {
        const rule = isRuleClue(clue);
        return '<li class="clue-row' + (rule ? ' is-rule' : '') + '">' +
          '<span class="clue-tag">' + (rule ? 'Regla' : SHORT[key]) + '</span>' +
          '<span>' + escapeHTML(clue.text) + '</span></li>';
      }).join('');

      return '<section class="notebook-section">' +
        '<div class="notebook-head"><h3>' + LABELS[key] + '</h3>' +
        '<span>' + found.length + ' / ' + clues.length + '</span></div>' +
        (key === 'colors' ? chromaticKeyHTML() : '') +
        (key === 'uv'
          ? '<p class="mini-label">Sigilos anotados · ' + state.current.uvSeen.size + ' / 4</p>' +
            '<div class="sigil-seen">' + sigilSeenHTML() + '</div>'
          : '') +
        (found.length ? '<ul class="clue-list">' + rows + '</ul>'
          : '<p class="muted">Todavía no hay pistas descubiertas.</p>') +
        '</section>';
    }).join('');

    const guide = '<section class="notebook-guide">' +
      '<h3>Ruta sugerida</h3>' +
      '<ol>' +
      '<li>Abre el <strong>candado numérico</strong> con las pistas de su panel.</li>' +
      '<li>El código queda en el display de la caja fuerte; úsalo para los otros paneles.</li>' +
      '<li>Traduce cada dígito a un color con la llave cromática.</li>' +
      '<li>Cuenta las apariciones de cada dígito para sintonizar la radio.</li>' +
      '<li>Enciende la linterna UV y anota los cuatro sigilos del emblema.</li>' +
      '</ol></section>';

    return guide + sections +
      '<p class="muted small">Las pistas se descubren al inspeccionar objetos o al pedir pista (−' +
      G.HINT_COST + ' s).</p>';
  }

  function chromaticKeyHTML() {
    const key = state.current.game.colors.key.slice().sort(function (a, b) {
      return a.digit - b.digit;
    });
    return '<div class="key-grid">' + key.map(function (entry) {
      return '<span class="key-row"><span class="swatch" style="--swatch:' + entry.hex + '"></span>' +
        '<span class="key-digit">' + entry.digit + '</span>' +
        '<span class="key-name">' + escapeHTML(entry.name) + '</span></span>';
    }).join('') + '</div>';
  }

  function openRestartConfirm() {
    openModal({
      kind: 'confirm',
      cls: 'modal--confirm',
      kicker: 'Nueva partida',
      title: '¿Reiniciar la habitación?',
      body: '<p class="lead">Se generará una partida nueva y perderás el progreso, las pistas y el tiempo restante.</p>',
      footer: '<button type="button" class="btn btn-ghost" data-close>Cancelar</button>' +
        '<button type="button" class="btn btn-primary" id="confirm-restart">Reiniciar</button>'
    });
  }

  // ---------------------------------------------------------------------------
  // Pistas, envío de respuestas y animaciones
  // ---------------------------------------------------------------------------

  function requestHint(preferredKey, fromModal) {
    const game = state.current;
    if (!game || game.status !== 'playing') return;

    const result = G.hint(game, preferredKey || null);

    if (!result.ok) {
      const message = result.reason === 'no-clues'
        ? 'No quedan pistas por descubrir.'
        : 'La partida ha terminado.';
      if (modalOpen) setHintResult(message);
      if (fromModal && activePuzzle) setFeedback(message, 'warn');
      else toast(message, 'warn', 3000);
      updateHintButtonState();
      return;
    }

    updateTimerUI();
    renderClueUI();
    renderLocks();

    if (modalOpen) {
      setHintResult('Pista de ' + SHORT[result.key] + ' (−' + result.cost + ' s): ' + result.clue.text);
      if (activePuzzle) {
        refreshOpenClues();
        if (fromModal) {
          setFeedback('Pista revelada. Está en el cuaderno.', 'info');
        }
      } else if (modalKind === 'notebook') {
        const scroll = dom.modalBody.scrollTop;
        dom.modalBody.innerHTML = notebookHTML();
        dom.modalBody.scrollTop = scroll;
      }
      updateHintButtonState();
    }

    toast('Pista de ' + SHORT[result.key] + ' (−' + result.cost + ' s): ' +
      result.clue.text, 'hint', 7600);

    if (result.lost) {
      window.setTimeout(function () {
        if (state.current.status === 'lost') showEnd('lost');
      }, 400);
    }
  }

  function refreshOpenClues() {
    if (!modalOpen || !activePuzzle) return;
    const panel = document.getElementById('clues-panel');
    if (panel) panel.innerHTML = cluesHTML(activePuzzle);
  }

  function setHintResult(message) {
    const element = document.getElementById('modal-hint-result');
    if (!element) return;
    element.textContent = message;
  }

  function submitPuzzle(key) {
    const game = state.current;
    if (!game || !modalOpen || game.status !== 'playing' || !key) return;

    if (key === 'code') {
      if (codeInput.length !== 4) {
        setFeedback('Faltan dígitos: el candado necesita cuatro.', 'warn');
        shake('#code-display');
        return;
      }
      const result = G.attempt(game, 'code', codeInput.join(''));
      if (result.ok) handleSolved('code');
      else failAttempt('code', '#code-display');
      return;
    }

    if (key === 'colors') {
      if (colorInput.length !== 4) {
        setFeedback('La secuencia necesita cuatro colores.', 'warn');
        shake('#color-slots');
        return;
      }
      const result = G.attempt(game, 'colors', colorInput.slice());
      if (result.ok) handleSolved('colors');
      else failAttempt('colors', '#color-slots');
      return;
    }

    if (key === 'frequency') {
      if (freqTotal() !== 4) {
        setFeedback('La suma de apariciones debe ser 4.', 'warn');
        shake('#freq-grid');
        return;
      }
      const result = G.attempt(game, 'frequency', freqCounts.slice());
      if (result.ok) handleSolved('frequency');
      else failAttempt('frequency', '#freq-grid');
      return;
    }

    if (key === 'uv') {
      if (uvInput.length !== 4) {
        setFeedback('Selecciona cuatro sigilos en orden.', 'warn');
        shake('#sigil-slots');
        return;
      }
      const result = G.attempt(game, 'uv', uvInput.slice());
      if (result.ok) handleSolved('uv');
      else failAttempt('uv', '#sigil-slots');
    }
  }

  function failAttempt(key, selector) {
    setFeedback(WRONG_TEXT[key] + ' Intento ' + state.current.attempts[key] + '.', 'error');
    shake(selector);
  }

  function handleSolved(key) {
    // La cerradura ya no guarda secretos: todas sus pistas pasan al cuaderno.
    state.current.game[key].clues.forEach(function (clue) {
      state.current.discovered[key].add(clue.id);
    });

    setFeedback(SOLVED_TEXT[key], 'success');
    dom.modalBody.classList.add('is-solved');
    dom.modal.classList.add('modal--solved');

    const submit = document.getElementById('modal-submit');
    if (submit) {
      submit.disabled = true;
      submit.textContent = DONE_LABELS[key];
    }
    $$('#modal-body button').forEach(function (button) { button.disabled = true; });

    const burst = document.createElement('div');
    burst.className = 'solve-burst';
    burst.setAttribute('aria-hidden', 'true');
    burst.innerHTML = '<span>✓</span>';
    dom.modalBody.appendChild(burst);

    renderLocks();
    renderRoomState();
    renderClueUI();
    updateCaption();
    renderInventory();

    toast(key === 'uv' ? 'Emblema UV grabado.' : LABELS[key] + ' abierta.', 'success', 3400);

    if (G.allSolved(state.current)) {
      window.setTimeout(function () {
        toast('La puerta está desbloqueada. Haz clic en ella para escapar.', 'success', 6200);
      }, 500);
    }

    window.setTimeout(function () {
      if (modalOpen && activePuzzle === key) closeModal();
    }, 1400);
  }

  function setFeedback(message, type) {
    const element = document.getElementById('puzzle-feedback');
    if (!element) {
      if (message) toast(message, type || 'info', 3200);
      return;
    }
    element.textContent = message;
    element.className = 'puzzle-feedback' + (type ? ' is-' + type : '');
  }

  function clearFeedback() {
    const element = document.getElementById('puzzle-feedback');
    if (!element) return;
    element.textContent = '';
    element.className = 'puzzle-feedback';
  }

  function shake(selector) {
    const element = document.querySelector(selector);
    if (!element) return;
    element.classList.remove('shake');
    void element.offsetWidth;
    element.classList.add('shake');
    window.setTimeout(function () { element.classList.remove('shake'); }, 460);
  }

  // ---------------------------------------------------------------------------
  // Avisos, fin de partida y utilidades
  // ---------------------------------------------------------------------------

  function toast(message, type, duration) {
    if (!dom.toasts) return;
    const element = document.createElement('div');
    element.className = 'toast toast--' + (type || 'info');
    element.setAttribute('role', 'status');
    element.textContent = message;
    dom.toasts.appendChild(element);

    while (dom.toasts.children.length > 4) {
      dom.toasts.removeChild(dom.toasts.firstElementChild);
    }

    window.setTimeout(function () {
      element.classList.add('is-leaving');
      window.setTimeout(function () { element.remove(); }, 280);
    }, duration || 4600);
  }

  function showEnd(kind) {
    if (endShown || !state.current) return;
    endShown = true;

    if (timerId) {
      window.clearInterval(timerId);
      timerId = null;
    }
    closeModal(true);

    const won = kind === 'won';
    const summary = G.stats(state.current);

    dom.endScreen.hidden = false;
    dom.endScreen.classList.remove('is-open', 'is-victory', 'is-defeat');
    dom.endScreen.classList.add(won ? 'is-victory' : 'is-defeat');

    dom.endKicker.textContent = won ? 'Escape logrado' : 'Tiempo agotado';
    dom.endTitle.textContent = won ? 'Has escapado' : 'La habitación se sella';
    dom.endMessage.textContent = won
      ? 'Las cuatro cerraduras cedieron y la puerta se abrió a la noche. Nadie sabe quién cerró la habitación, pero ya no importa.'
      : 'El reloj llegó a cero. Las luces se apagan y la puerta queda sellada... hasta la próxima partida.';

    const items = [
      ['Tiempo restante', formatTime(summary.timeLeft)],
      ['Tiempo empleado', formatTime(summary.elapsed)],
      ['Pistas usadas', String(summary.hints)],
      ['Intentos', String(summary.attempts)],
      ['Cerraduras', summary.solvedCount + ' / ' + G.PUZZLES.length],
      ['Estado', won ? 'Escapaste' : 'Atrapado']
    ];

    dom.endStats.innerHTML = items.map(function (item) {
      return '<div><dt>' + item[0] + '</dt><dd>' + item[1] + '</dd></div>';
    }).join('');

    dom.endSeed.textContent = 'Semilla ' + summary.seed;
    dom.app.inert = true;
    document.body.classList.add('end-open');

    window.requestAnimationFrame(function () {
      dom.endScreen.classList.add('is-open');
    });
    window.setTimeout(function () {
      dom.playAgain.focus({ preventScroll: true });
    }, 80);
  }

  function hideEndScreen() {
    dom.endScreen.hidden = true;
    dom.endScreen.classList.remove('is-open', 'is-victory', 'is-defeat');
    document.body.classList.remove('end-open');
    if (!modalOpen) dom.app.inert = false;
  }
})();
