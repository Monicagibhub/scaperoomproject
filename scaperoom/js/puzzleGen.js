/*!
 * puzzleGen.js — generador de acertijos interconectados para el Escape Room.
 *
 * Una partida deriva tres acertijos de un único código secreto de 4 dígitos y añade
 * un acertijo visual independiente:
 *   - candado de 4 dígitos   -> el propio código
 *   - secuencia de 4 colores -> el código traducido con una llave cromática
 *   - frecuencia numérica    -> las apariciones de cada dígito del código
 *   - sigilos ultravioleta   -> 4 símbolos ocultos que revela la linterna UV
 *
 * Las pistas del sistema derivado del código son ciertas y, en conjunto, admiten
 * exactamente una solución entre los 10 000 códigos posibles; el candado además se
 * resuelve por sí solo. Las pistas UV se validan aparte contra su secuencia.
 * `generateGame` valida todo antes de devolver la partida.
 *
 * Sin dependencias. Compatible con navegador (`globalThis.PuzzleGen`) y Node
 * (`module.exports`).
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PuzzleGen = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const VERSION = 2;
  const CODE_LENGTH = 4;
  const CANDIDATE_COUNT = 10000; // 0000..9999
  const ALL_DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

  const COLORS = Object.freeze([
    Object.freeze({ id: 'rojo', name: 'Rojo', hex: '#E63946' }),
    Object.freeze({ id: 'naranja', name: 'Naranja', hex: '#F4A261' }),
    Object.freeze({ id: 'amarillo', name: 'Amarillo', hex: '#E9C46A' }),
    Object.freeze({ id: 'verde', name: 'Verde', hex: '#2A9D8F' }),
    Object.freeze({ id: 'cian', name: 'Cian', hex: '#48CAE4' }),
    Object.freeze({ id: 'azul', name: 'Azul', hex: '#1D70B8' }),
    Object.freeze({ id: 'violeta', name: 'Violeta', hex: '#7B2CBF' }),
    Object.freeze({ id: 'rosa', name: 'Rosa', hex: '#F72585' }),
    Object.freeze({ id: 'marron', name: 'Marrón', hex: '#8D6E63' }),
    Object.freeze({ id: 'gris', name: 'Gris', hex: '#9AA0A6' })
  ]);
  const COLOR_BY_ID = new Map(COLORS.map(function (color) { return [color.id, color]; }));

  const UV_SYMBOLS = Object.freeze([
    Object.freeze({ id: 'circulo', name: 'Círculo', svg: '<circle cx="12" cy="12" r="8"/>' }),
    Object.freeze({ id: 'triangulo', name: 'Triángulo', svg: '<path d="M12 3 21 20H3Z"/>' }),
    Object.freeze({ id: 'rombo', name: 'Rombo', svg: '<path d="M12 2 22 12 12 22 2 12Z"/>' }),
    Object.freeze({ id: 'cruz', name: 'Cruz', svg: '<path d="M12 2v20M2 12h20"/>' }),
    Object.freeze({ id: 'estrella', name: 'Estrella', svg: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.3-6.2 3.3 1.2-6.8-5-4.9 6.9-1Z"/>' }),
    Object.freeze({ id: 'hexagono', name: 'Hexágono', svg: '<path d="M12 2 21 7v10l-9 5-9-5V7Z"/>' }),
    Object.freeze({ id: 'luna', name: 'Luna', svg: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>' }),
    Object.freeze({ id: 'espiral', name: 'Espiral', svg: '<path d="M12 12a2.5 2.5 0 1 1-2.5-2.5 4.5 4.5 0 0 1 4.5 4.5 6.5 6.5 0 0 1-6.5 6.5A9 9 0 0 1 3 12"/>' })
  ]);

  // Posiciones fijas de los sigilos UV en la habitación (deben coincidir con main.js).
  const UV_SPOTS = Object.freeze([
    Object.freeze({ order: 1, place: 'en la pared de la izquierda' }),
    Object.freeze({ order: 2, place: 'sobre la puerta' }),
    Object.freeze({ order: 3, place: 'en el suelo, a la izquierda' }),
    Object.freeze({ order: 4, place: 'en el suelo, a la derecha' })
  ]);

  const PATTERNS = Object.freeze(['pair', 'twoPairs', 'triple']);
  const ARRANGEMENTS = Object.freeze([
    'ascending', 'descending', 'maxLast', 'minFirst', 'groupedRepeats', 'shuffled'
  ]);

  const MIN_CLUES_PER_PUZZLE = 3;
  const MIN_SELECTED = { code: 3, colors: 2, frequency: 2 }; // colors/frequency incluyen 1 pista informativa

  const COLOR_INFO_CLUE = Object.freeze({
    kind: 'color.sameAsCode',
    text: 'La secuencia se obtiene traduciendo el código de la puerta, dígito a dígito, mediante la llave cromática.',
    data: Object.freeze({})
  });
  const FREQUENCY_INFO_CLUE = Object.freeze({
    kind: 'freq.sameAsCode',
    text: 'La frecuencia pedida es la de los dígitos del código de la puerta: cuenta cuántas veces aparece cada uno.',
    data: Object.freeze({})
  });
  const UV_INFO_CLUE = Object.freeze({
    kind: 'uv.rule',
    text: 'Enciende la linterna UV y busca cuatro sigilos ocultos. Cada uno lleva un número de orden; tócalos para anotarlos y repítelos en este emblema.',
    data: Object.freeze({})
  });

  // ---------------------------------------------------------------------------
  // PRNG determinista (mulberry32) y utilidades de azar
  // ---------------------------------------------------------------------------

  function hashSeed(seed) {
    if (typeof seed === 'number' && Number.isFinite(seed)) return seed >>> 0;
    const text = String(seed);
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash >>> 0;
  }

  function mulberry32(seed) {
    let state = seed >>> 0;
    return function next() {
      state = (state + 0x6d2b79f5) | 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeRng(seed) {
    const next = mulberry32(hashSeed(seed));
    const rng = {
      next: next,
      int: function (maxExclusive) {
        return Math.floor(next() * maxExclusive);
      },
      pick: function (list) {
        return list[Math.floor(next() * list.length)];
      },
      shuffle: function (list) {
        const out = list.slice();
        for (let i = out.length - 1; i > 0; i -= 1) {
          const j = Math.floor(next() * (i + 1));
          const tmp = out[i];
          out[i] = out[j];
          out[j] = tmp;
        }
        return out;
      },
      sample: function (list, count) {
        return rng.shuffle(list).slice(0, count);
      }
    };
    return rng;
  }

  // ---------------------------------------------------------------------------
  // Utilidades numéricas
  // ---------------------------------------------------------------------------

  function digitsOf(code) {
    return String(code).split('').map(Number);
  }

  function sumOf(list) {
    return list.reduce(function (acc, value) { return acc + value; }, 0);
  }

  function countDigits(code) {
    return countDigitsFromList(digitsOf(code));
  }

  function countDigitsFromList(digits) {
    const counts = {};
    for (let i = 0; i < digits.length; i += 1) {
      const digit = digits[i];
      counts[digit] = (counts[digit] || 0) + 1;
    }
    return counts;
  }

  function frequencySolution(counts) {
    return Object.keys(counts)
      .map(Number)
      .sort(function (a, b) { return a - b; })
      .map(function (digit) { return { digit: digit, count: counts[digit] }; });
  }

  function sortedCounts(counts) {
    return Object.keys(counts)
      .map(function (key) { return counts[key]; })
      .sort(function (a, b) { return b - a; });
  }

  function times(n) {
    return n === 1 ? 'vez' : 'veces';
  }

  function hasAdjacentEqual(list) {
    for (let i = 1; i < list.length; i += 1) {
      if (list[i] === list[i - 1]) return true;
    }
    return false;
  }

  function allRepeatsContiguous(list) {
    const positions = new Map();
    list.forEach(function (value, index) {
      if (!positions.has(value)) positions.set(value, []);
      positions.get(value).push(index);
    });
    let contiguous = true;
    positions.forEach(function (indexes) {
      for (let i = 1; i < indexes.length; i += 1) {
        if (indexes[i] !== indexes[i - 1] + 1) contiguous = false;
      }
    });
    return contiguous;
  }

  function isNonDecreasing(list) {
    for (let i = 1; i < list.length; i += 1) {
      if (list[i] < list[i - 1]) return false;
    }
    return true;
  }

  function isNonIncreasing(list) {
    for (let i = 1; i < list.length; i += 1) {
      if (list[i] > list[i - 1]) return false;
    }
    return true;
  }

  function uniqueMode(counts) {
    let bestValue = -1;
    let bestDigit = null;
    let tied = false;
    Object.keys(counts).forEach(function (key) {
      const value = counts[key];
      if (value > bestValue) {
        bestValue = value;
        bestDigit = Number(key);
        tied = false;
      } else if (value === bestValue) {
        tied = true;
      }
    });
    if (bestDigit === null || tied) return null;
    return { digit: bestDigit, count: bestValue };
  }

  // ---------------------------------------------------------------------------
  // Llave cromática y contexto de una partida
  // ---------------------------------------------------------------------------

  function keyMaps(key) {
    const byDigit = {};
    const byColor = {};
    for (let i = 0; i < key.length; i += 1) {
      const entry = key[i];
      byDigit[entry.digit] = entry.color;
      byColor[entry.color] = entry.digit;
    }
    return { byDigit: byDigit, byColor: byColor };
  }

  function translateCode(code, key) {
    const maps = keyMaps(key);
    return digitsOf(code).map(function (digit) { return maps.byDigit[digit]; });
  }

  function contextFor(code, key) {
    const digits = digitsOf(code);
    const maps = keyMaps(key);
    const colors = digits.map(function (digit) { return maps.byDigit[digit]; });
    const colorCounts = {};
    for (let i = 0; i < colors.length; i += 1) {
      const color = colors[i];
      colorCounts[color] = (colorCounts[color] || 0) + 1;
    }
    return {
      code: String(code),
      digits: digits,
      counts: countDigitsFromList(digits),
      colors: colors,
      colorCounts: colorCounts
    };
  }

  // ---------------------------------------------------------------------------
  // Evaluación de pistas
  // ---------------------------------------------------------------------------

  function evaluateClue(clue, ctx) {
    const data = clue.data || {};
    switch (clue.kind) {
      // --- candado de dígitos ---
      case 'code.sum':
        return sumOf(ctx.digits) === data.sum;
      case 'code.distinct':
        return Object.keys(ctx.counts).length === data.count;
      case 'code.digitCount':
        return (ctx.counts[data.digit] || 0) === data.count;
      case 'code.absent':
        return ctx.counts[data.digit] === undefined;
      case 'code.max':
        return Math.max.apply(null, ctx.digits) === data.digit;
      case 'code.min':
        return Math.min.apply(null, ctx.digits) === data.digit;
      case 'code.oddCount':
        return ctx.digits.filter(function (digit) { return digit % 2 === 1; }).length === data.count;
      case 'code.position':
        return ctx.digits[data.index] === data.digit;
      case 'code.sortedAsc':
        return isNonDecreasing(ctx.digits);
      case 'code.sortedDesc':
        return isNonIncreasing(ctx.digits);
      case 'code.lastIsMax':
        return ctx.digits[CODE_LENGTH - 1] === Math.max.apply(null, ctx.digits);
      case 'code.firstIsMin':
        return ctx.digits[0] === Math.min.apply(null, ctx.digits);
      case 'code.repeatsGrouped':
        return allRepeatsContiguous(ctx.digits);
      case 'code.noAdjacentEqual':
        return !hasAdjacentEqual(ctx.digits);

      // --- secuencia de colores ---
      case 'color.distinct':
        return Object.keys(ctx.colorCounts).length === data.count;
      case 'color.count':
        return (ctx.colorCounts[data.color] || 0) === data.count;
      case 'color.absent':
        return ctx.colorCounts[data.color] === undefined;
      case 'color.position':
        return ctx.colors[data.index] === data.color;
      case 'color.noAdjacentEqual':
        return !hasAdjacentEqual(ctx.colors);
      case 'color.firstLastDifferent':
        return ctx.colors[0] !== ctx.colors[ctx.colors.length - 1];
      case 'color.sameAsCode':
        return true; // pista informativa; la traducción se valida aparte

      // --- frecuencia numérica ---
      case 'freq.distinct':
        return Object.keys(ctx.counts).length === data.count;
      case 'freq.count':
        return (ctx.counts[data.digit] || 0) === data.count;
      case 'freq.absent':
        return ctx.counts[data.digit] === undefined;
      case 'freq.maxCount':
        return Math.max.apply(null, Object.keys(ctx.counts).map(function (key) {
          return ctx.counts[key];
        })) === data.count;
      case 'freq.mode': {
        const mode = uniqueMode(ctx.counts);
        return !!mode && mode.digit === data.digit && mode.count === data.count;
      }
      case 'freq.pattern':
        return sortedCounts(ctx.counts).join(',') === data.counts.join(',');
      case 'freq.oddFrequency': {
        const total = Object.keys(ctx.counts)
          .map(Number)
          .filter(function (digit) { return digit % 2 === 1; })
          .reduce(function (acc, digit) { return acc + ctx.counts[digit]; }, 0);
        return total === data.sum;
      }
      case 'freq.digitPlusCount':
        return data.digit + (ctx.counts[data.digit] || 0) === data.total;
      case 'freq.sameAsCode':
        return true; // pista informativa; las frecuencias se validan aparte

      default:
        return false;
    }
  }

  // ---------------------------------------------------------------------------
  // Generación del secreto y de la llave
  // ---------------------------------------------------------------------------

  function generateSecret(rng) {
    const pattern = rng.pick(PATTERNS);
    let bag;
    if (pattern === 'pair') {
      const picked = rng.sample(ALL_DIGITS, 3);
      bag = [picked[0], picked[0], picked[1], picked[2]];
    } else if (pattern === 'twoPairs') {
      const picked = rng.sample(ALL_DIGITS, 2);
      bag = [picked[0], picked[0], picked[1], picked[1]];
    } else {
      const picked = rng.sample(ALL_DIGITS, 2);
      bag = [picked[0], picked[0], picked[0], picked[1]];
    }
    const arrangement = rng.pick(ARRANGEMENTS);
    const digits = arrangeBag(rng, bag, arrangement);
    return {
      pattern: pattern,
      arrangement: arrangement,
      digits: digits,
      code: digits.join('')
    };
  }

  function arrangeBag(rng, bag, arrangement) {
    const digits = bag.slice();
    const last = digits.length - 1;
    switch (arrangement) {
      case 'ascending':
        return digits.sort(function (a, b) { return a - b; });
      case 'descending':
        return digits.sort(function (a, b) { return b - a; });
      case 'maxLast': {
        const max = Math.max.apply(null, digits);
        const index = digits.indexOf(max);
        const tmp = digits[index];
        digits[index] = digits[last];
        digits[last] = tmp;
        return rng.shuffle(digits.slice(0, last)).concat([digits[last]]);
      }
      case 'minFirst': {
        const min = Math.min.apply(null, digits);
        const index = digits.indexOf(min);
        const tmp = digits[0];
        digits[0] = digits[index];
        digits[index] = tmp;
        return [digits[0]].concat(rng.shuffle(digits.slice(1)));
      }
      case 'groupedRepeats': {
        const groups = [];
        const seen = new Map();
        for (let i = 0; i < digits.length; i += 1) {
          const digit = digits[i];
          if (!seen.has(digit)) {
            seen.set(digit, []);
            groups.push(seen.get(digit));
          }
          seen.get(digit).push(digit);
        }
        const shuffledGroups = rng.shuffle(groups);
        return [].concat.apply([], shuffledGroups);
      }
      default:
        return rng.shuffle(digits);
    }
  }

  function generateKey(rng) {
    const colors = rng.shuffle(COLORS);
    const digits = rng.shuffle(ALL_DIGITS);
    return colors.map(function (color, index) {
      return {
        color: color.id,
        name: color.name,
        hex: color.hex,
        digit: digits[index]
      };
    });
  }

  /**
   * Acertijo visual independiente: cuatro sigilos ocultos que se leen con la
   * linterna UV. La solución es la secuencia de sigilos en orden.
   */
  function generateUV(rng) {
    const chosen = rng.shuffle(UV_SYMBOLS).slice(0, 4);
    const clues = [{
      kind: UV_INFO_CLUE.kind,
      data: {},
      text: UV_INFO_CLUE.text,
      tier: 0
    }];

    chosen.forEach(function (symbol, index) {
      clues.push({
        kind: 'uv.order',
        data: { order: index + 1, symbol: symbol.id },
        text: 'El sigilo ' + (index + 1) + ', ' + UV_SPOTS[index].place + ', es ' + symbol.name + '.',
        tier: 1
      });
    });

    return {
      title: 'Sigilos ultravioleta',
      prompt: 'Enciende la linterna UV, encuentra los cuatro sigilos y selecciónalos en orden.',
      solution: chosen.map(function (symbol) { return symbol.id; }),
      symbols: UV_SYMBOLS.map(function (symbol) {
        return { id: symbol.id, name: symbol.name, svg: symbol.svg };
      }),
      clues: clues
    };
  }

  // ---------------------------------------------------------------------------
  // Bancos de pistas verdaderas
  // ---------------------------------------------------------------------------

  function buildCodeCluePool(rng, secret, counts) {
    const digits = secret.digits;
    const pool = [];
    function add(kind, data, text, tier) {
      pool.push({ kind: kind, data: data, text: text, tier: tier || 1 });
    }

    const total = sumOf(digits);
    add('code.sum', { sum: total },
      'La suma de los cuatro dígitos del código es ' + total + '.');

    const distinct = Object.keys(counts).length;
    add('code.distinct', { count: distinct },
      'El código usa exactamente ' + distinct + ' dígitos distintos.');

    const presentDigits = Object.keys(counts).map(Number);
    rng.shuffle(presentDigits).forEach(function (digit) {
      const count = counts[digit];
      add('code.digitCount', { digit: digit, count: count },
        'El dígito ' + digit + ' aparece ' + count + ' ' + times(count) + ' en el código.');
    });

    const absent = ALL_DIGITS.filter(function (digit) {
      return counts[digit] === undefined;
    });
    rng.sample(absent, Math.min(4, absent.length)).forEach(function (digit) {
      add('code.absent', { digit: digit },
        'El dígito ' + digit + ' no aparece en el código.');
    });

    const max = Math.max.apply(null, digits);
    const min = Math.min.apply(null, digits);
    add('code.max', { digit: max }, 'El dígito más alto del código es el ' + max + '.');
    add('code.min', { digit: min }, 'El dígito más bajo del código es el ' + min + '.');

    const odd = digits.filter(function (digit) { return digit % 2 === 1; }).length;
    add('code.oddCount', { count: odd },
      'El código contiene exactamente ' + odd + ' ' +
      (odd === 1 ? 'dígito impar' : 'dígitos impares') + '.');

    if (secret.arrangement === 'ascending') {
      add('code.sortedAsc', {},
        'Leídos de izquierda a derecha, los dígitos del código nunca disminuyen.', 2);
    }
    if (secret.arrangement === 'descending') {
      add('code.sortedDesc', {},
        'Leídos de izquierda a derecha, los dígitos del código nunca aumentan.', 2);
    }
    if (secret.arrangement === 'maxLast') {
      add('code.lastIsMax', {}, 'El último dígito del código es el más alto.', 2);
    }
    if (secret.arrangement === 'minFirst') {
      add('code.firstIsMin', {}, 'El primer dígito del código es el más bajo.', 2);
    }
    if (secret.arrangement === 'groupedRepeats') {
      add('code.repeatsGrouped', {},
        'Los dígitos que se repiten ocupan posiciones consecutivas.', 2);
    }
    if (!hasAdjacentEqual(digits)) {
      add('code.noAdjacentEqual', {},
        'Dos posiciones consecutivas nunca contienen el mismo dígito.', 2);
    }

    digits.forEach(function (digit, index) {
      add('code.position', { index: index, digit: digit },
        'El dígito de la posición ' + (index + 1) + ' del código es el ' + digit + '.', 3);
    });

    return pool;
  }

  function buildColorCluePool(rng, ctx, key) {
    const pool = [];
    function add(kind, data, text, tier) {
      pool.push({ kind: kind, data: data, text: text, tier: tier || 1 });
    }
    function colorName(id) {
      const color = COLOR_BY_ID.get(id);
      return color ? color.name : id;
    }

    const digitByColor = {};
    key.forEach(function (entry) { digitByColor[entry.color] = entry.digit; });

    const distinct = Object.keys(ctx.colorCounts).length;
    add('color.distinct', { count: distinct },
      'La secuencia contiene exactamente ' + distinct + ' colores distintos.');

    rng.shuffle(Object.keys(ctx.colorCounts)).forEach(function (color) {
      const count = ctx.colorCounts[color];
      add('color.count', { color: color, count: count },
        'El color ' + colorName(color) + ' (dígito ' + digitByColor[color] + ') aparece ' +
        count + ' ' + times(count) + ' en la secuencia.');
    });

    const absentColors = key.filter(function (entry) {
      return ctx.colorCounts[entry.color] === undefined;
    });
    rng.sample(absentColors, Math.min(4, absentColors.length)).forEach(function (entry) {
      add('color.absent', { color: entry.color },
        'El color ' + entry.name + ' (dígito ' + entry.digit + ') no aparece en la secuencia.');
    });

    if (!hasAdjacentEqual(ctx.colors)) {
      add('color.noAdjacentEqual', {},
        'Dos colores consecutivos de la secuencia nunca son iguales.', 2);
    }
    if (ctx.colors[0] !== ctx.colors[ctx.colors.length - 1]) {
      add('color.firstLastDifferent', {},
        'El primer color y el último color de la secuencia son distintos.', 2);
    }

    ctx.colors.forEach(function (color, index) {
      add('color.position', { index: index, color: color },
        'El color de la posición ' + (index + 1) + ' de la secuencia es ' +
        colorName(color) + ' (dígito ' + digitByColor[color] + ').', 3);
    });

    return pool;
  }

  function buildFrequencyCluePool(rng, ctx, counts) {
    const pool = [];
    function add(kind, data, text, tier) {
      pool.push({ kind: kind, data: data, text: text, tier: tier || 1 });
    }

    const pattern = sortedCounts(counts);
    const patternKey = pattern.join(',');
    let patternText;
    if (patternKey === '2,1,1') {
      patternText = 'Exactamente un dígito se repite; los otros dos aparecen una sola vez.';
    } else if (patternKey === '2,2') {
      patternText = 'Hay dos dígitos que aparecen dos veces cada uno.';
    } else {
      patternText = 'Un dígito aparece tres veces y otro aparece una sola vez.';
    }
    add('freq.pattern', { counts: pattern }, patternText);

    const distinct = Object.keys(counts).length;
    add('freq.distinct', { count: distinct },
      'En total hay ' + distinct + ' dígitos distintos.');

    const presentDigits = Object.keys(counts).map(Number);
    rng.shuffle(presentDigits).forEach(function (digit) {
      const count = counts[digit];
      add('freq.count', { digit: digit, count: count },
        'El dígito ' + digit + ' aparece ' + count + ' ' + times(count) + '.');
    });

    const absent = ALL_DIGITS.filter(function (digit) {
      return counts[digit] === undefined;
    });
    rng.sample(absent, Math.min(4, absent.length)).forEach(function (digit) {
      add('freq.absent', { digit: digit }, 'El dígito ' + digit + ' aparece cero veces.');
    });

    const maxCount = Math.max.apply(null, Object.keys(counts).map(function (key) {
      return counts[key];
    }));
    add('freq.maxCount', { count: maxCount },
      'Ningún dígito aparece más de ' + maxCount + ' ' + times(maxCount) + '.');

    const mode = uniqueMode(counts);
    if (mode) {
      add('freq.mode', { digit: mode.digit, count: mode.count },
        'El dígito ' + mode.digit + ' es el que más aparece, con ' + mode.count + ' ' +
        times(mode.count) + '.');
      const total = mode.digit + mode.count;
      add('freq.digitPlusCount', { digit: mode.digit, total: total },
        'Si sumas el dígito más frecuente (' + mode.digit + ') y las veces que aparece (' +
        mode.count + '), obtienes ' + total + '.');
    }

    const oddFrequency = Object.keys(counts)
      .map(Number)
      .filter(function (digit) { return digit % 2 === 1; })
      .reduce(function (acc, digit) { return acc + counts[digit]; }, 0);
    add('freq.oddFrequency', { sum: oddFrequency },
      'La suma de las frecuencias de los dígitos impares es ' + oddFrequency + '.');

    return pool;
  }

  // ---------------------------------------------------------------------------
  // Búsqueda de soluciones conjuntas y selección de pistas
  // ---------------------------------------------------------------------------

  function splitTiers(pool) {
    const tiers = { 1: [], 2: [], 3: [] };
    pool.forEach(function (clue) { tiers[clue.tier].push(clue); });
    return tiers;
  }

  let codeFactsCache = null;

  /** Datos de los 10 000 códigos que no dependen de la llave cromática. */
  function getCodeFacts() {
    if (!codeFactsCache) {
      codeFactsCache = [];
      for (let n = 0; n < CANDIDATE_COUNT; n += 1) {
        const code = String(n).padStart(CODE_LENGTH, '0');
        const digits = code.split('').map(Number);
        codeFactsCache.push({
          code: code,
          digits: digits,
          counts: countDigitsFromList(digits)
        });
      }
    }
    return codeFactsCache;
  }

  /** Contexto evaluable de los 10 000 códigos para una llave concreta. */
  function buildAllContexts(key) {
    const byDigit = keyMaps(key).byDigit;
    return getCodeFacts().map(function (fact) {
      const colors = fact.digits.map(function (digit) { return byDigit[digit]; });
      const colorCounts = {};
      for (let i = 0; i < colors.length; i += 1) {
        colorCounts[colors[i]] = (colorCounts[colors[i]] || 0) + 1;
      }
      return {
        code: fact.code,
        digits: fact.digits,
        counts: fact.counts,
        colors: colors,
        colorCounts: colorCounts
      };
    });
  }

  /** Filtra los contextos ya construidos y devuelve como máximo `limit` códigos. */
  function countMatchesInContexts(contexts, clues, limit) {
    const max = typeof limit === 'number' ? limit : 2;
    const matches = [];
    for (let c = 0; c < contexts.length; c += 1) {
      const ctx = contexts[c];
      let ok = true;
      for (let i = 0; i < clues.length; i += 1) {
        if (!evaluateClue(clues[i], ctx)) {
          ok = false;
          break;
        }
      }
      if (ok) {
        matches.push(ctx.code);
        if (matches.length >= max) return matches;
      }
    }
    return matches;
  }

  /**
   * El candado numérico debe poder resolverse con sus propias pistas, sin
   * depender de los paneles de colores o frecuencia. Añade pistas del banco de
   * códigos (posicionales incluidas) hasta que solo quede un código posible.
   */
  function ensureCodeUnique(state, allContexts) {
    let candidates = allContexts.filter(function (ctx) {
      for (let i = 0; i < state.code.selected.length; i += 1) {
        if (!evaluateClue(state.code.selected[i], ctx)) return false;
      }
      return true;
    });

    while (candidates.length > 1) {
      let best = null;
      let bestTier = 0;
      let bestIndex = -1;
      let bestCount = Infinity;

      [1, 2, 3].forEach(function (tier) {
        const bucket = state.code.tiers[tier];
        for (let i = 0; i < bucket.length; i += 1) {
          const clue = bucket[i];
          let count = 0;
          for (let c = 0; c < candidates.length; c += 1) {
            if (evaluateClue(clue, candidates[c])) count += 1;
          }
          if (count > 0 && count < bestCount) {
            best = clue;
            bestTier = tier;
            bestIndex = i;
            bestCount = count;
          }
        }
      });

      if (!best) {
        throw new Error('puzzleGen: no se pudo reforzar la unicidad del candado.');
      }

      state.code.tiers[bestTier].splice(bestIndex, 1);
      state.code.selected.push(best);
      candidates = candidates.filter(function (ctx) { return evaluateClue(best, ctx); });
    }
  }

  /**
   * Elimina pistas redundantes sin perder la unicidad. Para cada pista se
   * comprueba si algún código quedaría satisfaciendo TODAS las demás: si lo hay,
   * la pista es necesaria; si no, se puede quitar.
   */
  function pruneClues(rng, selections, allContexts) {
    const names = ['code', 'colors', 'frequency'];
    const informative = new Set(['color.sameAsCode', 'freq.sameAsCode']);
    const items = [];
    const counts = {
      code: selections.code.length,
      colors: selections.colors.length,
      frequency: selections.frequency.length
    };

    names.forEach(function (name) {
      selections[name].forEach(function (clue) {
        if (!informative.has(clue.kind)) items.push({ name: name, clue: clue });
      });
    });

    const clueCount = items.length;
    if (clueCount === 0) return;

    const failures = [];
    for (let i = 0; i < clueCount; i += 1) failures.push([]);
    const failCount = new Array(allContexts.length).fill(0);

    for (let c = 0; c < allContexts.length; c += 1) {
      for (let i = 0; i < clueCount; i += 1) {
        if (!evaluateClue(items[i].clue, allContexts[c])) {
          failures[i].push(c);
          failCount[c] += 1;
        }
      }
    }

    const removed = new Array(clueCount).fill(false);
    const order = rng.shuffle(items.map(function (_, index) { return index; }));

    function codeStaysUniqueWithout(index) {
      const remaining = [];
      for (let i = 0; i < items.length; i += 1) {
        if (i === index || removed[i]) continue;
        if (items[i].name === 'code') remaining.push(items[i].clue);
      }
      return countMatchesInContexts(allContexts, remaining, 2).length === 1;
    }

    for (let k = 0; k < order.length; k += 1) {
      const index = order[k];
      const name = items[index].name;
      if (removed[index] || counts[name] <= MIN_CLUES_PER_PUZZLE) continue;

      const failing = failures[index];
      let necessary = false;
      for (let f = 0; f < failing.length; f += 1) {
        if (failCount[failing[f]] === 1) {
          necessary = true;
          break;
        }
      }
      if (necessary) continue;

      // El candado numérico nunca debe perder su solución única propia.
      if (name === 'code' && !codeStaysUniqueWithout(index)) continue;

      removed[index] = true;
      counts[name] -= 1;
      for (let f = 0; f < failing.length; f += 1) {
        failCount[failing[f]] -= 1;
      }
    }

    const removedClues = new Set();
    items.forEach(function (item, index) {
      if (removed[index]) removedClues.add(item.clue);
    });

    names.forEach(function (name) {
      selections[name] = selections[name].filter(function (clue) {
        return !removedClues.has(clue);
      });
    });
  }

  function selectClues(rng, pools, key) {
    const order = ['code', 'colors', 'frequency'];
    const state = {
      code: { tiers: splitTiers(pools.code), selected: [] },
      colors: { tiers: splitTiers(pools.colors), selected: [] },
      frequency: { tiers: splitTiers(pools.frequency), selected: [] }
    };

    order.forEach(function (name) {
      [1, 2, 3].forEach(function (tier) {
        state[name].tiers[tier] = rng.shuffle(state[name].tiers[tier]);
      });
    });

    const info = { colors: COLOR_INFO_CLUE, frequency: FREQUENCY_INFO_CLUE };

    // Los candidatos se van filtrando de forma incremental: cada pista nueva
    // solo se evalúa contra los códigos que aún encajan.
    const allContexts = buildAllContexts(key);
    let candidates = allContexts;

    let cursor = 0;
    function addNext(tier) {
      for (let attempt = 0; attempt < order.length; attempt += 1) {
        const name = order[cursor % order.length];
        cursor += 1;
        const bucket = state[name].tiers[tier];
        if (bucket.length) {
          const clue = bucket.shift();
          state[name].selected.push(clue);
          candidates = candidates.filter(function (ctx) {
            return evaluateClue(clue, ctx);
          });
          return true;
        }
      }
      return false;
    }

    // Dos rondas de pistas invariantes (una por cerradura en cada ronda) para
    // fijar el multiconjunto de dígitos.
    for (let round = 0; round < 2 && candidates.length > 1; round += 1) {
      for (let i = 0; i < order.length && candidates.length > 1; i += 1) {
        addNext(1);
      }
    }

    // Después, pistas de orden; luego el resto de invariantes y, por último,
    // posicionales (que garantizan la unicidad si hiciera falta).
    const tierPlan = [2, 1, 3];
    for (let t = 0; t < tierPlan.length && candidates.length > 1; t += 1) {
      while (candidates.length > 1) {
        if (!addNext(tierPlan[t])) break;
      }
    }

    if (candidates.length !== 1) {
      throw new Error('puzzleGen: no se pudo generar un conjunto de pistas con solución única.');
    }

    // Mínimo de pistas por cerradura (añadir pistas ciertas no rompe la unicidad).
    order.forEach(function (name) {
      while (state[name].selected.length < MIN_SELECTED[name]) {
        let bucket = null;
        if (state[name].tiers[1].length) bucket = state[name].tiers[1];
        else if (state[name].tiers[2].length) bucket = state[name].tiers[2];
        if (!bucket) break;
        state[name].selected.push(bucket.shift());
      }
    });

    // El candado numérico debe resolverse solo con sus propias pistas; los otros
    // paneles quedan como apoyo y verificación.
    ensureCodeUnique(state, allContexts);

    const selections = {
      code: state.code.selected,
      colors: [info.colors].concat(state.colors.selected),
      frequency: [info.frequency].concat(state.frequency.selected)
    };

    pruneClues(rng, selections, allContexts);

    return selections;
  }

  function finalizeClues(prefix, clues) {
    return clues.map(function (clue, index) {
      return {
        id: prefix + '-' + (index + 1),
        kind: clue.kind,
        text: clue.text,
        data: clue.data || {}
      };
    });
  }

  // ---------------------------------------------------------------------------
  // API pública
  // ---------------------------------------------------------------------------

  /**
   * Genera una partida completa a partir de una semilla.
   * @param {number|string} [seed] Semilla; si se omite, se elige una aleatoria.
   * @returns {object} Partida serializable a JSON.
   */
  function generateGame(seed) {
    const resolvedSeed = (seed === undefined || seed === null)
      ? ((Date.now() ^ Math.floor(Math.random() * 0x100000000)) >>> 0)
      : hashSeed(seed);
    const rng = makeRng(resolvedSeed);
    const secret = generateSecret(rng);
    const key = generateKey(rng);
    const ctx = contextFor(secret.code, key);

    const pools = {
      code: buildCodeCluePool(rng, secret, ctx.counts),
      colors: buildColorCluePool(rng, ctx, key),
      frequency: buildFrequencyCluePool(rng, ctx, ctx.counts)
    };
    const selected = selectClues(rng, pools, key);
    const uv = generateUV(rng);

    const game = {
      version: VERSION,
      seed: resolvedSeed,
      code: {
        title: 'Candado de 4 dígitos',
        prompt: 'Abre el candado introduciendo los cuatro dígitos, de izquierda a derecha.',
        solution: secret.code,
        clues: finalizeClues('code', selected.code)
      },
      colors: {
        title: 'Secuencia de colores',
        prompt: 'Coloca los colores en el orden correcto. La llave cromática traduce dígitos a colores.',
        solution: ctx.colors.slice(),
        key: key,
        clues: finalizeClues('color', selected.colors)
      },
      frequency: {
        title: 'Frecuencia numérica',
        prompt: 'Indica qué dígitos aparecen en el código y cuántas veces aparece cada uno.',
        solution: frequencySolution(ctx.counts),
        clues: finalizeClues('freq', selected.frequency)
      },
      uv: {
        title: uv.title,
        prompt: uv.prompt,
        solution: uv.solution,
        symbols: uv.symbols,
        clues: finalizeClues('uv', uv.clues)
      },
      meta: {
        note: 'El candado, los colores y la frecuencia se derivan del mismo código; el emblema UV es un acertijo visual independiente. Todas las pistas son ciertas.'
      }
    };

    const report = validateGame(game);
    if (!report.ok) {
      throw new Error('puzzleGen: partida inconsistente (semilla ' + resolvedSeed + '): ' +
        report.errors.join(' | '));
    }
    return game;
  }

  /**
   * Comprueba estructura, veracidad de pistas, coherencia entre cerraduras y
   * unicidad de la solución conjunta.
   * @param {object} game
   * @returns {{ok: boolean, errors: string[], stats: object}}
   */
  function validateGame(game) {
    const errors = [];
    const stats = {
      clues: 0,
      uvClues: 0,
      codeSolutions: null,
      codeMatched: null,
      jointSolutions: null,
      matched: null
    };

    if (!game || typeof game !== 'object') {
      return { ok: false, errors: ['El juego no es un objeto.'], stats: stats };
    }

    const code = game.code && game.code.solution;
    const codeOk = typeof code === 'string' && /^\d{4}$/.test(code);
    if (!codeOk) {
      errors.push('code.solution debe ser una cadena de exactamente 4 dígitos.');
    }

    const key = game.colors && game.colors.key;
    let keyOk = Array.isArray(key) && key.length === 10;
    if (!keyOk) {
      errors.push('colors.key debe ser un arreglo de 10 entradas (una por color).');
    } else {
      const seenColors = new Set();
      const seenDigits = new Set();
      for (let i = 0; i < key.length; i += 1) {
        const entry = key[i];
        if (!entry || typeof entry.color !== 'string' || !COLOR_BY_ID.has(entry.color)) {
          errors.push('colors.key contiene un color desconocido.');
          keyOk = false;
          continue;
        }
        if (!Number.isInteger(entry.digit) || entry.digit < 0 || entry.digit > 9) {
          errors.push('colors.key asigna un dígito inválido a ' + entry.color + '.');
          keyOk = false;
          continue;
        }
        if (seenColors.has(entry.color)) {
          errors.push('El color ' + entry.color + ' aparece dos veces en la llave.');
          keyOk = false;
        }
        if (seenDigits.has(entry.digit)) {
          errors.push('El dígito ' + entry.digit + ' aparece dos veces en la llave.');
          keyOk = false;
        }
        seenColors.add(entry.color);
        seenDigits.add(entry.digit);
      }
      if (seenColors.size !== 10 || seenDigits.size !== 10) {
        errors.push('La llave cromática debe cubrir los 10 colores y los 10 dígitos una sola vez.');
        keyOk = false;
      }
    }

    if (!codeOk || !keyOk || errors.length) {
      return { ok: false, errors: errors, stats: stats };
    }

    const ctx = contextFor(code, key);

    // Solución de colores = traducción del código.
    if (!Array.isArray(game.colors.solution) || game.colors.solution.length !== CODE_LENGTH) {
      errors.push('colors.solution debe ser una secuencia de 4 colores.');
    } else {
      const expectedColors = translateCode(code, key);
      for (let i = 0; i < CODE_LENGTH; i += 1) {
        if (game.colors.solution[i] !== expectedColors[i]) {
          errors.push('colors.solution[' + i + '] no coincide con el color del dígito ' +
            (i + 1) + ' del código.');
        }
      }
    }

    // Solución de frecuencias = apariciones reales en el código.
    const expectedFrequency = frequencySolution(ctx.counts);
    if (!Array.isArray(game.frequency.solution)) {
      errors.push('frequency.solution debe ser un arreglo de {digit, count}.');
    } else {
      const actual = game.frequency.solution
        .map(function (entry) {
          return { digit: entry && entry.digit, count: entry && entry.count };
        })
        .sort(function (a, b) { return a.digit - b.digit; });
      if (JSON.stringify(actual) !== JSON.stringify(expectedFrequency)) {
        errors.push('frequency.solution no coincide con las frecuencias reales del código.');
      }
    }

    // Pistas: tipo, texto, id y veracidad.
    const specs = [
      ['code', 'code', game.code],
      ['colors', 'color', game.colors],
      ['frequency', 'freq', game.frequency]
    ];
    const allClues = [];
    for (let s = 0; s < specs.length; s += 1) {
      const name = specs[s][0];
      const prefix = specs[s][1];
      const puzzle = specs[s][2];
      if (!puzzle || !Array.isArray(puzzle.clues)) {
        errors.push(name + '.clues debe ser un arreglo.');
        continue;
      }
      if (puzzle.clues.length < MIN_CLUES_PER_PUZZLE) {
        errors.push(name + '.clues debe contener al menos ' + MIN_CLUES_PER_PUZZLE + ' pistas.');
      }
      const ids = new Set();
      for (let c = 0; c < puzzle.clues.length; c += 1) {
        const clue = puzzle.clues[c];
        if (!clue || typeof clue !== 'object') {
          errors.push(name + ': se encontró una pista que no es un objeto.');
          continue;
        }
        if (typeof clue.kind !== 'string' || clue.kind.indexOf(prefix + '.') !== 0) {
          errors.push(name + ': la pista ' + (clue.id || '(sin id)') +
            ' tiene un tipo incompatible (' + clue.kind + ').');
        }
        if (typeof clue.text !== 'string' || !clue.text.trim()) {
          errors.push(name + ': la pista ' + (clue.id || '(sin id)') + ' no tiene texto.');
        }
        if (typeof clue.id !== 'string' || ids.has(clue.id)) {
          errors.push(name + ': id de pista duplicado o inválido (' + clue.id + ').');
        } else {
          ids.add(clue.id);
        }
        if (!evaluateClue(clue, ctx)) {
          errors.push(name + ': la pista ' + (clue.id || '(sin id)') + ' (' + clue.kind +
            ') es falsa para la solución.');
        }
        allClues.push(clue);
      }
    }

    // Acertijo visual UV: es independiente del código, pero sus datos y pistas
    // deben ser coherentes.
    const uv = game.uv;
    let uvClueCount = 0;
    if (!uv || typeof uv !== 'object') {
      errors.push('uv debe existir.');
    } else {
      const validSymbols = new Set(UV_SYMBOLS.map(function (symbol) { return symbol.id; }));
      if (!Array.isArray(uv.symbols) || uv.symbols.length !== UV_SYMBOLS.length) {
        errors.push('uv.symbols debe contener los ' + UV_SYMBOLS.length + ' sigilos.');
      } else {
        uv.symbols.forEach(function (symbol) {
          if (!symbol || !validSymbols.has(symbol.id) ||
              typeof symbol.name !== 'string' ||
              typeof symbol.svg !== 'string' || !symbol.svg.trim()) {
            errors.push('uv.symbols contiene un sigilo inválido.');
          }
        });
      }

      const uvSolutionOk = Array.isArray(uv.solution) &&
        uv.solution.length === 4 &&
        new Set(uv.solution).size === 4 &&
        uv.solution.every(function (id) { return validSymbols.has(id); });
      if (!uvSolutionOk) {
        errors.push('uv.solution debe ser una secuencia de 4 sigilos distintos y válidos.');
      }

      if (!Array.isArray(uv.clues) || uv.clues.length < MIN_CLUES_PER_PUZZLE) {
        errors.push('uv.clues debe contener al menos ' + MIN_CLUES_PER_PUZZLE + ' pistas.');
      } else {
        uvClueCount = uv.clues.length;
        const uvIds = new Set();
        uv.clues.forEach(function (clue) {
          if (!clue || typeof clue.kind !== 'string' || clue.kind.indexOf('uv.') !== 0) {
            errors.push('uv: pista con tipo incompatible.');
            return;
          }
          if (typeof clue.text !== 'string' || !clue.text.trim()) {
            errors.push('uv: la pista ' + (clue.id || '(sin id)') + ' no tiene texto.');
          }
          if (typeof clue.id !== 'string' || uvIds.has(clue.id)) {
            errors.push('uv: id de pista duplicado o inválido (' + clue.id + ').');
          } else {
            uvIds.add(clue.id);
          }

          if (clue.kind === 'uv.order') {
            const data = clue.data || {};
            const order = data.order;
            if (!Number.isInteger(order) || order < 1 || order > 4 ||
                !uvSolutionOk || uv.solution[order - 1] !== data.symbol) {
              errors.push('uv: la pista ' + (clue.id || '(sin id)') +
                ' no coincide con la solución.');
            }
          } else if (clue.kind !== 'uv.rule') {
            errors.push('uv: tipo de pista desconocido (' + clue.kind + ').');
          }
        });
      }
    }

    stats.clues = allClues.length + uvClueCount;
    stats.uvClues = uvClueCount;

    if (errors.length) {
      return { ok: false, errors: errors, stats: stats };
    }

    const contexts = buildAllContexts(key);

    // El candado numérico, por sí solo, debe determinar un único código.
    const codeMatches = countMatchesInContexts(contexts, game.code.clues, 2);
    stats.codeSolutions = codeMatches.length;
    stats.codeMatched = codeMatches[0] || null;

    if (codeMatches.length !== 1) {
      errors.push(codeMatches.length === 0
        ? 'Las pistas del candado numérico no admiten ninguna solución.'
        : 'Las pistas del candado numérico admiten más de una solución.');
    } else if (codeMatches[0] !== code) {
      errors.push('La única solución del candado numérico (' + codeMatches[0] +
        ') no es el código secreto (' + code + ').');
    }

    // Unicidad conjunta sobre los 10 000 códigos posibles.
    const matches = countMatchesInContexts(contexts, allClues, 2);
    stats.jointSolutions = matches.length;
    stats.matched = matches[0] || null;

    if (matches.length !== 1) {
      errors.push(matches.length === 0
        ? 'Las pistas no admiten ninguna solución conjunta.'
        : 'Las pistas admiten más de una solución conjunta.');
    } else if (matches[0] !== code) {
      errors.push('La única solución conjunta (' + matches[0] + ') no es el código secreto (' +
        code + ').');
    }

    return { ok: errors.length === 0, errors: errors, stats: stats };
  }

  return Object.freeze({
    VERSION: VERSION,
    COLORS: COLORS,
    UV_SYMBOLS: UV_SYMBOLS,
    generateGame: generateGame,
    validateGame: validateGame,
    translateCode: translateCode,
    countDigits: countDigits
  });
});
