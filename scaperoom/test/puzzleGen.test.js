'use strict';

/*
 * Prueba de consistencia de puzzleGen.js
 *
 * Ejecutar con:  node test/puzzleGen.test.js
 * Opcional:      SEEDS=300 node test/puzzleGen.test.js
 *
 * Para cada semilla comprueba que:
 *   1. las tres soluciones derivan del mismo código,
 *   2. todas las pistas son verdaderas para la solución,
 *   3. entre los 10 000 códigos posibles solo el código secreto satisface
 *      todas las pistas a la vez (sin contradicciones ni ambigüedad),
 *   4. la generación es determinista y varía entre semillas.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const GEN_PATH = path.join(__dirname, '..', 'js', 'puzzleGen.js');
const {
  generateGame,
  validateGame,
  translateCode,
  countDigits,
  COLORS
} = require(GEN_PATH);

const SEED_COUNT = Number(process.env.SEEDS || 100);
const startedAt = Date.now();

function expandFrequency(solution) {
  const digits = [];
  for (const entry of solution) {
    for (let i = 0; i < entry.count; i += 1) digits.push(entry.digit);
  }
  return digits.sort((a, b) => a - b);
}

function expandCounts(counts) {
  const digits = [];
  for (const key of Object.keys(counts)) {
    for (let i = 0; i < counts[key]; i += 1) digits.push(Number(key));
  }
  return digits.sort((a, b) => a - b);
}

// ---------------------------------------------------------------------------
// 1. Forma básica, derivaciones y determinismo
// ---------------------------------------------------------------------------

{
  const game = generateGame(4242);

  assert.equal(game.seed, 4242, 'la semilla numérica debe conservarse');
  assert.match(game.code.solution, /^\d{4}$/, 'el código debe tener 4 dígitos');

  const colorIds = new Set(COLORS.map((color) => color.id));
  assert.equal(game.colors.solution.length, 4, 'la solución de colores tiene 4 posiciones');
  for (const color of game.colors.solution) {
    assert.ok(colorIds.has(color), `color desconocido en la solución: ${color}`);
  }

  assert.deepEqual(
    game.colors.solution,
    translateCode(game.code.solution, game.colors.key),
    'los colores deben ser la traducción exacta del código'
  );

  assert.deepEqual(
    expandFrequency(game.frequency.solution),
    expandCounts(countDigits(game.code.solution)),
    'la tabla de frecuencias debe ser la del código'
  );

  assert.equal(
    game.frequency.solution.reduce((acc, entry) => acc + entry.count, 0),
    4,
    'las frecuencias deben sumar 4 apariciones'
  );

  assert.equal(game.uv.solution.length, 4, 'el acertijo UV debe tener 4 sigilos');
  assert.equal(new Set(game.uv.solution).size, 4, 'los sigilos UV deben ser distintos');
  assert.equal(game.uv.symbols.length, 8, 'deben existir 8 sigilos posibles');
  assert.ok(game.uv.clues.length >= 3, 'el acertijo UV debe tener pistas');

  const report = validateGame(game);
  assert.equal(report.ok, true, `partida de ejemplo inválida: ${report.errors.join(' | ')}`);
  assert.equal(report.stats.codeSolutions, 1,
    'el candado numérico debe resolverse solo con sus propias pistas');
  assert.equal(report.stats.codeMatched, game.code.solution);
  assert.equal(report.stats.jointSolutions, 1);
  assert.equal(report.stats.matched, game.code.solution);
}

{
  const first = generateGame(777);
  const second = generateGame(777);
  assert.deepEqual(first, second, 'la misma semilla debe producir la misma partida');

  const asString = generateGame('partida-fija');
  assert.deepEqual(generateGame('partida-fija'), asString,
    'las semillas de texto también deben ser deterministas');
  assert.equal(typeof asString.seed, 'number');
}

// ---------------------------------------------------------------------------
// 2. Validación de muchas semillas
// ---------------------------------------------------------------------------

const codes = new Set();

for (let seed = 1; seed <= SEED_COUNT; seed += 1) {
  const game = generateGame(seed);
  const report = validateGame(game);

  assert.equal(
    report.ok,
    true,
    `semilla ${seed}: ${report.errors.join(' | ')}`
  );
  assert.equal(report.stats.codeSolutions, 1,
    `semilla ${seed}: el candado numérico debe tener una única solución propia`);
  assert.equal(report.stats.codeMatched, game.code.solution,
    `semilla ${seed}: la solución del candado debe ser el código secreto`);
  assert.equal(report.stats.jointSolutions, 1,
    `semilla ${seed}: las pistas deben admitir una única solución conjunta`);
  assert.equal(report.stats.matched, game.code.solution,
    `semilla ${seed}: la solución conjunta debe ser el código secreto`);
  assert.ok(report.stats.clues >= 9,
    `semilla ${seed}: debe haber al menos 3 pistas por cerradura`);
  assert.ok(report.stats.uvClues >= 3,
    `semilla ${seed}: el acertijo UV debe tener al menos 3 pistas`);

  const ids = new Set();
  const puzzles = [
    ['code', game.code],
    ['colors', game.colors],
    ['frequency', game.frequency]
  ];
  for (const [name, puzzle] of puzzles) {
    assert.ok(puzzle.clues.length >= 3,
      `semilla ${seed}: ${name} necesita al menos 3 pistas`);
    for (const clue of puzzle.clues) {
      assert.equal(typeof clue.id, 'string', `semilla ${seed}: pista sin id`);
      assert.ok(!ids.has(clue.id),
        `semilla ${seed}: id de pista duplicado ${clue.id}`);
      ids.add(clue.id);
      assert.ok(clue.text && clue.text.trim().length > 0,
        `semilla ${seed}: pista ${clue.id} sin texto`);
      assert.ok(!/undefined|NaN/.test(clue.text),
        `semilla ${seed}: pista ${clue.id} con texto inválido: ${clue.text}`);
    }
  }

  codes.add(game.code.solution);
}

// ---------------------------------------------------------------------------
// 3. El validador detecta contradicciones introducidas a propósito
// ---------------------------------------------------------------------------

{
  const game = generateGame(2024);
  const tampered = JSON.parse(JSON.stringify(game));
  const trueSum = game.code.solution.split('').reduce((acc, d) => acc + Number(d), 0);
  tampered.code.clues.push({
    id: 'code-tampered',
    kind: 'code.sum',
    text: `La suma de los cuatro dígitos del código es ${trueSum + 1}.`,
    data: { sum: trueSum + 1 }
  });

  const report = validateGame(tampered);
  assert.equal(report.ok, false, 'una pista falsa debe ser rechazada');
  assert.ok(report.errors.some((error) => error.includes('es falsa')),
    `se esperaba un error de pista falsa, recibido: ${report.errors.join(' | ')}`);
}

{
  const game = generateGame(2025);
  const tampered = JSON.parse(JSON.stringify(game));
  const originalColor = tampered.colors.solution[0];
  tampered.colors.solution[0] = originalColor === 'rojo' ? 'azul' : 'rojo';

  const report = validateGame(tampered);
  assert.equal(report.ok, false, 'una secuencia de colores incorrecta debe ser rechazada');
}

// ---------------------------------------------------------------------------
// 4. Carga estilo navegador (UMD)
// ---------------------------------------------------------------------------

{
  const source = fs.readFileSync(GEN_PATH, 'utf8');
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);

  assert.ok(sandbox.PuzzleGen, 'puzzleGen.js debe exponer globalThis.PuzzleGen');
  assert.equal(typeof sandbox.PuzzleGen.generateGame, 'function');

  const game = sandbox.PuzzleGen.generateGame(99);
  assert.equal(sandbox.PuzzleGen.validateGame(game).ok, true,
    'el generador cargado como script debe producir partidas válidas');
}

// ---------------------------------------------------------------------------
// 5. Variedad entre semillas
// ---------------------------------------------------------------------------

assert.ok(codes.size >= Math.min(SEED_COUNT, 50),
  `se esperaban códigos variados; solo hay ${codes.size} distintos en ${SEED_COUNT} semillas`);

const elapsed = Date.now() - startedAt;
console.log(
  `puzzleGen: ${SEED_COUNT} partidas validadas, ${codes.size} códigos distintos, ` +
  `${elapsed} ms. Sin contradicciones.`
);
console.log(`Ejemplo (semilla 1): código ${generateGame(1).code.solution}`);
console.log('OK');
