/*!
 * gameState.js — estado de una partida del Escape Room.
 *
 * Centraliza el reloj, las pistas descubiertas, el inventario, la linterna UV,
 * los intentos de cada cerradura y la victoria/derrota. No toca el DOM.
 *
 * Depende de js/puzzleGen.js (window.PuzzleGen o require('./puzzleGen.js')).
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./puzzleGen.js'));
  } else {
    root.GameState = factory(root.PuzzleGen);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (PuzzleGen) {
  'use strict';

  if (!PuzzleGen) {
    throw new Error('GameState necesita que puzzleGen.js se cargue antes.');
  }

  const PUZZLES = Object.freeze(['code', 'colors', 'frequency', 'uv']);
  const TIME_LIMIT = 7 * 60; // segundos
  const HINT_COST = 10; // segundos por pista

  // Objetos inspeccionables y la cerradura cuyas pistas revelan.
  // Si la partida tiene la linterna UV encendida, se usa la variante `uv`.
  const SOURCES = Object.freeze({
    painting: { normal: 'code', uv: 'colors' },
    desk: { normal: 'code' },
    door: { normal: 'code' },
    clock: { normal: 'code' },
    wall: { uv: 'colors' },
    vent: { normal: 'colors' },
    note: { normal: 'frequency' },
    shelf: { normal: 'frequency' },
    rug: { normal: 'frequency' }
  });

  function isInfoClue(clue) {
    return clue.kind === 'color.sameAsCode' ||
      clue.kind === 'freq.sameAsCode' ||
      clue.kind === 'uv.rule';
  }

  function isSolved(state, key) {
    return state.solved[key] === true;
  }

  function allSolved(state) {
    return PUZZLES.every(function (key) { return state.solved[key]; });
  }

  function timeLeftSeconds(state) {
    return Math.max(0, Math.ceil((state.deadline - Date.now()) / 1000));
  }

  function expireIfNeeded(state) {
    if (state.status === 'playing' && timeLeftSeconds(state) <= 0) {
      state.deadline = Date.now();
      state.finishedAt = Date.now();
      state.status = 'lost';
      return true;
    }
    return false;
  }

  function spendTime(state, seconds) {
    if (state.status !== 'playing') return false;
    state.deadline -= seconds * 1000;
    if (state.deadline <= Date.now()) {
      state.deadline = Date.now();
      state.finishedAt = Date.now();
      state.status = 'lost';
      return true;
    }
    return false;
  }

  function nextUndiscovered(state, key) {
    const clues = state.game[key].clues;
    for (let i = 0; i < clues.length; i += 1) {
      if (!state.discovered[key].has(clues[i].id)) return clues[i];
    }
    return null;
  }

  function discoveredClues(state, key) {
    return state.game[key].clues.filter(function (clue) {
      return state.discovered[key].has(clue.id);
    });
  }

  function newGame(seed) {
    const game = PuzzleGen.generateGame(seed);
    const now = Date.now();
    const solved = {};
    const discovered = {};
    const opened = {};
    const attempts = {};

    PUZZLES.forEach(function (key) {
      solved[key] = false;
      discovered[key] = new Set();
      opened[key] = false;
      attempts[key] = 0;
    });

    const state = {
      game: game,
      seed: game.seed,
      status: 'playing', // 'playing' | 'won' | 'lost'
      startedAt: now,
      finishedAt: null,
      deadline: now + TIME_LIMIT * 1000,
      timeLimit: TIME_LIMIT,
      solved: solved,
      // Las reglas de colores, frecuencia y UV se conocen desde el inicio.
      discovered: discovered,
      opened: opened,
      inventory: [],
      uv: false,
      uvSeen: new Set(),
      attempts: attempts,
      hintsUsed: 0,
      hintCursor: 0
    };

    PUZZLES.forEach(function (key) {
      game[key].clues.forEach(function (clue) {
        if (isInfoClue(clue)) state.discovered[key].add(clue.id);
      });
    });

    return state;
  }

  /** Revela una pista de una cerradura. Devuelve la pista o null. */
  function discoverNext(state, key) {
    const clue = nextUndiscovered(state, key);
    if (clue) state.discovered[key].add(clue.id);
    return clue;
  }

  /**
   * Pide una pista. `preferredKey` (opcional) prioriza la cerradura abierta.
   * Cuesta HINT_COST segundos. Devuelve {ok, key, clue, cost, lost} o
   * {ok:false, reason}.
   */
  function hint(state, preferredKey) {
    if (state.status !== 'playing') return { ok: false, reason: 'ended' };

    const start = preferredKey && PUZZLES.indexOf(preferredKey) !== -1
      ? PUZZLES.indexOf(preferredKey)
      : state.hintCursor;

    for (let i = 0; i < PUZZLES.length; i += 1) {
      const key = PUZZLES[(start + i) % PUZZLES.length];
      if (state.solved[key]) continue;
      const clue = nextUndiscovered(state, key);
      if (!clue) continue;

      state.discovered[key].add(clue.id);
      state.hintsUsed += 1;
      state.hintCursor = (PUZZLES.indexOf(key) + 1) % PUZZLES.length;
      const lost = spendTime(state, HINT_COST);
      return { ok: true, key: key, clue: clue, cost: HINT_COST, lost: lost };
    }

    return { ok: false, reason: 'no-clues' };
  }

  function sourcePuzzle(state, source) {
    const rule = SOURCES[source];
    if (!rule) return null;
    if (state.uv && rule.uv) return rule.uv;
    return rule.normal || null;
  }

  /**
   * Inspecciona un objeto: puede entregar un objeto de inventario y revelar
   * una pista de la cerradura asociada.
   */
  function inspect(state, source) {
    if (state.status !== 'playing') return { ok: false, reason: 'ended' };

    let item = null;
    if (source === 'desk' && state.inventory.indexOf('linterna') === -1) {
      state.inventory.push('linterna');
      item = 'linterna';
    }
    if (source === 'shelf' && state.inventory.indexOf('cuaderno') === -1) {
      state.inventory.push('cuaderno');
      item = 'cuaderno';
    }

    const key = sourcePuzzle(state, source);
    if (!key) return { ok: false, reason: 'uv', item: item };

    const clue = discoverNext(state, key);
    return { ok: true, key: key, clue: clue, item: item };
  }

  /**
   * Primer acercamiento a una cerradura: revela una pista grabada. El candado
   * numérico revela dos para que el jugador tenga un punto de partida claro.
   * Devuelve el arreglo de pistas nuevas (puede estar vacío).
   */
  function openPuzzle(state, key) {
    if (state.status !== 'playing' || state.solved[key]) return [];
    if (state.opened[key]) return [];
    state.opened[key] = true;

    const found = [];
    const amount = key === 'code' ? 2 : 1;
    for (let i = 0; i < amount; i += 1) {
      const clue = discoverNext(state, key);
      if (clue) found.push(clue);
    }
    return found;
  }

  function frequencyMatches(state, answer) {
    if (!Array.isArray(answer) || answer.length !== 10) return false;
    const expected = new Array(10).fill(0);
    state.game.frequency.solution.forEach(function (entry) {
      expected[entry.digit] = entry.count;
    });
    for (let digit = 0; digit < 10; digit += 1) {
      if (Number(answer[digit]) !== expected[digit]) return false;
    }
    return true;
  }

  /**
   * Registra un intento. Devuelve {ok, key, reason?}. `answer` es:
   *   code      -> cadena de 4 dígitos
   *   colors    -> array de 4 ids de color
   *   frequency -> array de 10 contadores (dígito 0..9)
   *   uv        -> array de 4 ids de sigilo, en orden
   */
  function attempt(state, key, answer) {
    if (state.status !== 'playing') return { ok: false, reason: 'ended' };
    if (state.solved[key]) return { ok: false, reason: 'solved' };

    let correct = false;
    if (key === 'code') {
      correct = typeof answer === 'string' && answer === state.game.code.solution;
    } else if (key === 'colors') {
      correct = Array.isArray(answer) && answer.length === 4 &&
        answer.every(function (color, index) {
          return color === state.game.colors.solution[index];
        });
    } else if (key === 'frequency') {
      correct = frequencyMatches(state, answer);
    } else if (key === 'uv') {
      correct = Array.isArray(answer) && answer.length === 4 &&
        answer.every(function (symbol, index) {
          return symbol === state.game.uv.solution[index];
        });
    }

    state.attempts[key] += 1;
    if (correct) state.solved[key] = true;
    return { ok: correct, key: key };
  }

  function toggleUV(state) {
    if (state.status !== 'playing') return false;
    if (state.inventory.indexOf('linterna') === -1) return false;
    state.uv = !state.uv;
    return true;
  }

  /**
   * Anota un sigilo encontrado con la linterna UV. El número de orden lo muestra
   * la marca en la habitación. Devuelve {order, symbol} o null.
   */
  function seeUVSigil(state, order) {
    if (state.status !== 'playing') return null;
    const numeric = Number(order);
    if (!Number.isInteger(numeric) || numeric < 1 || numeric > 4) return null;
    state.uvSeen.add(numeric);
    return { order: numeric, symbol: state.game.uv.solution[numeric - 1] };
  }

  function openDoor(state) {
    if (state.status !== 'playing' || !allSolved(state)) return false;
    state.status = 'won';
    state.finishedAt = Date.now();
    return true;
  }

  function getPuzzleClues(state, key) {
    return state.game[key].clues.map(function (clue) {
      return Object.assign({}, clue, { discovered: state.discovered[key].has(clue.id) });
    });
  }

  function clueTotals(state) {
    const totals = {};
    PUZZLES.forEach(function (key) {
      totals[key] = {
        discovered: state.discovered[key].size,
        total: state.game[key].clues.length
      };
    });
    return totals;
  }

  function stats(state) {
    const now = state.finishedAt || Date.now();
    const elapsed = Math.max(0, Math.min(state.timeLimit, Math.round((now - state.startedAt) / 1000)));
    return {
      seed: state.seed,
      status: state.status,
      timeLeft: timeLeftSeconds(state),
      timeLimit: state.timeLimit,
      elapsed: elapsed,
      hints: state.hintsUsed,
      attempts: PUZZLES.reduce(function (total, key) {
        return total + state.attempts[key];
      }, 0),
      solvedCount: PUZZLES.filter(function (key) { return state.solved[key]; }).length
    };
  }

  return Object.freeze({
    PUZZLES: PUZZLES,
    TIME_LIMIT: TIME_LIMIT,
    HINT_COST: HINT_COST,
    SOURCES: SOURCES,
    newGame: newGame,
    timeLeftSeconds: timeLeftSeconds,
    expireIfNeeded: expireIfNeeded,
    spendTime: spendTime,
    hint: hint,
    inspect: inspect,
    openPuzzle: openPuzzle,
    attempt: attempt,
    toggleUV: toggleUV,
    seeUVSigil: seeUVSigil,
    openDoor: openDoor,
    allSolved: allSolved,
    isSolved: isSolved,
    nextUndiscovered: nextUndiscovered,
    discoveredClues: discoveredClues,
    getPuzzleClues: getPuzzleClues,
    clueTotals: clueTotals,
    stats: stats
  });
});
