# Scaperoom

Juego de escape room para navegador, hecho con **HTML, CSS y JavaScript vanilla** (sin
dependencias ni backend). Cada partida se genera a partir de una semilla y combina un
**código secreto de cuatro dígitos** con un **acertijo visual de sigilos UV**.

## Estado actual

El juego está completo y se puede jugar en el navegador:

- `index.html` — pantalla de presentación, habitación SVG interactiva, HUD, inventario,
  modales de las cuatro cerraduras y pantallas de victoria/derrota.
- `css/styles.css` — estética oscura, animaciones de apertura, efecto de linterna UV,
  modales, cuaderno y diseño responsivo.
- `js/puzzleGen.js` — generador y validador de acertijos (compatible con navegador y Node).
- `js/gameState.js` — reloj, pistas descubiertas, inventario, UV, intentos y fin de partida.
- `js/main.js` — conexión entre los datos del generador, la habitación y la interfaz.
- `test/puzzleGen.test.js` — prueba ejecutable en Node que verifica que no haya
  contradicciones.

## Estructura del proyecto

```
scaperoom/
├── README.md
├── index.html              escenario SVG, HUD, modales y pantalla final
├── css/
│   └── styles.css          estilos, animaciones y responsive
├── js/
│   ├── puzzleGen.js        generación y validación de acertijos
│   ├── gameState.js        estado, reloj, pistas e inventario
│   └── main.js             interfaz, modales y control del juego
└── test/
    └── puzzleGen.test.js   prueba de consistencia en Node
```

## Cómo jugar

No hay dependencias, instalación ni compilación. Abre `index.html` en el navegador o sirve
la carpeta con un servidor estático:

```bash
cd scaperoom
python3 -m http.server 8000
# http://localhost:8000
```

Al cargar la página aparece una **pantalla de presentación** con la descripción del
proyecto, el equipo y el botón **Comenzar la partida**. El reloj no empieza a correr hasta
que se pulsa ese botón.

La partida se genera en ese momento. La semilla aparece en el pie de página y en la URL
(`?seed=12345`), de modo que se puede repetir la misma habitación.

### Objetivo

Abrir las **cuatro cerraduras** de la habitación antes de que se agote el tiempo:

1. **Candado numérico** de la caja fuerte.
2. **Secuencia de colores** del vitral.
3. **Sintonizador de frecuencias** de la radio.
4. **Sigilos ultravioleta** del emblema de la puerta.

Cuando las cuatro están abiertas, la puerta brilla y se puede escapar haciendo clic en ella.

### Controles

- Haz clic (o toca) los objetos de la habitación. También hay chips de acceso rápido bajo la
  escena para móvil y teclado.
- Los objetos inspeccionables pueden entregar **objetos de inventario** y **pistas**.
- La **linterna UV** se enciende y apaga desde el inventario. Revela marcas ocultas y cuatro
  **sigilos** repartidos por la habitación. Toca cada sigilo para anotarlo; después abre el
  emblema de la puerta para introducirlos.
- El **cuaderno** reúne las pistas descubiertas, la llave cromática, los sigilos anotados y
  una ruta sugerida paso a paso.
- El código que abre la caja fuerte queda visible en su display; los paneles de colores y
  frecuencia no lo repiten, para que tengas que traducirlo y contarlo tú.
- Cada modal tiene su propio botón de pista. La pista global del HUD también cuesta
  **10 segundos** y revela la siguiente pista disponible.
- En el candado numérico se puede usar el teclado físico: dígitos, `Backspace`, `Delete` y
  `Enter`. `Escape` cierra cualquier modal.
- El botón **Reiniciar** pide confirmación y genera una partida nueva.

### Tiempo y resultado

- La cuenta regresiva empieza en **07:00** al pulsar **Comenzar** y sigue corriendo
  mientras se abren los modales.
- Al llegar a cero se muestra la pantalla de **derrota**.
- Al abrir la puerta se muestra la de **victoria**, con tiempo restante, tiempo empleado,
  pistas usadas, intentos y número de cerraduras abiertas (4).
- La pantalla final permite jugar otra vez con una semilla nueva o repetir la misma semilla.

## Mecánicas principales

### Una partida, un código secreto

`generateGame(seed)` produce una partida completa y reproducible. Toda la sala deriva de un
código secreto de cuatro dígitos (se permiten ceros a la izquierda, p. ej. `"0724"`). El
código tiene siempre un patrón de repetición, elegido al azar entre:

- una pareja y dos dígitos distintos (`a a b c`),
- dos parejas (`a a b b`),
- un trío y un dígito distinto (`a a a b`).

La posición de los dígitos se baraja, y a veces se elige una disposición reconocible
(ascendente, descendente, máximo al final, mínimo al inicio o repeticiones agrupadas). Esas
propiedades se usan como pistas cuando resulta natural.

### Las cuatro cerraduras

Cada partida combina tres acertijos derivados de un mismo código con un acertijo visual
independiente:

1. **Candado de 4 dígitos.** La solución es el código secreto. Sus pistas hablan de sumas,
   dígitos presentes/ausentes, paridad, repeticiones y posiciones. **Este panel se puede
   resolver por sí solo**: el generador añade la información necesaria hasta que sus pistas
   determinan un único código.
2. **Secuencia de 4 colores.** La sala muestra una **llave cromática**: una biyección entre
   los diez dígitos y diez colores (Rojo, Azul, Verde, etc.). La solución se obtiene
   traduciendo el código dígito a dígito con esa llave. Las pistas describen posiciones,
   repeticiones y colores ausentes de la secuencia, e incluyen el dígito equivalente
   (p. ej., «Marrón (dígito 8)») para que la traducción sea inmediata.
3. **Frecuencia numérica.** La solución es la tabla de apariciones de cada dígito del código
   (qué dígitos aparecen y cuántas veces). Las pistas describen el patrón de frecuencias
   (dos pares, un trío, etc.), modas, ceros y sumas de frecuencias.
4. **Sigilos ultravioleta.** La linterna UV revela cuatro sigilos ocultos repartidos por la
   pared y el suelo. Cada uno muestra un número de orden; al tocarlo se anota en el
   emblema. El emblema de la puerta pide la secuencia de sigilos del 1 al 4. Este acertijo
   es visual e independiente del código: se genera con sus propias pistas y su propia
   solución.

El candado numérico es el punto de partida: una vez resuelto, la secuencia de colores se
obtiene traduciendo el código y la frecuencia se obtiene contando sus dígitos. El código
abierto queda visible en el **display de la caja fuerte**, pero no se copia a los paneles de
colores o frecuencia: allí tienes que usarlo tú. Las pistas de colores incluyen el dígito
equivalente para facilitar la traducción. Los paneles de colores y frecuencia también
aportan pistas propias que ayudan a resolver el candado. Al abrir una cerradura por primera
vez se revelan pistas grabadas (dos en el candado numérico, una en los demás). El cuaderno
incluye una **ruta sugerida** paso a paso.

### Consistencia garantizada

Para cada partida, el generador:

1. crea el código y la llave cromática;
2. deriva la secuencia de colores y la tabla de frecuencias;
3. construye un conjunto de pistas **todas verdaderas** para el candado, los colores y la
   frecuencia, repartiendo información entre paneles;
4. genera los cuatro sigilos UV y sus pistas de orden, coherentes con las posiciones de la
   habitación;
5. comprueba que las pistas del candado numérico, **por sí solas**, dejen un único código;
6. comprueba por fuerza bruta que, entre los 10 000 códigos posibles, **solo uno** satisface
   todas las pistas del código, los colores y la frecuencia a la vez.

`validateGame(game)` devuelve `stats.codeSolutions` (soluciones del candado aislado) y
`stats.jointSolutions` (soluciones del sistema derivado del código). Ambos deben valer 1.
También valida que los sigilos UV, sus símbolos y sus pistas de orden sean coherentes y que
cada pista del acertijo visual sea cierta (`stats.uvClues`). `generateGame` valida
internamente antes de devolver la partida, de modo que no puede entregar un acertijo
contradictorio.

### Flujo de juego

1. El jugador aparece en una habitación cerrada con la puerta sellada y cuatro cerraduras.
2. Al inspeccionar objetos aparecen pistas y objetos de inventario. La primera vez que se
   abre cada cerradura se revelan una o dos pistas grabadas en ella (dos en el candado
   numérico).
3. La linterna UV permite alternar la visión ultravioleta, encontrar marcas ocultas y tocar
   los cuatro sigilos para anotarlos.
4. Cada cerradura valida su respuesta (dígitos, colores, diez contadores de frecuencia o
   cuatro sigilos) y muestra retroalimentación; los errores solo hacen temblar el panel, sin
   bloquear.
5. Las cuatro cerraduras abiertas habilitan la puerta final.
6. La partida termina con victoria (puerta abierta) o derrota (reloj a cero).

## Uso del generador

### En el navegador

```html
<script src="js/puzzleGen.js"></script>
<script>
  const game = PuzzleGen.generateGame("partida-1");
  console.log(game.code.solution);      // p. ej. "0724"
  console.log(game.colors.solution);    // p. ej. ["azul", "rojo", ...]
  console.log(game.frequency.solution); // [{ digit: 2, count: 2 }, ...]
  console.log(game.uv.solution);        // p. ej. ["luna", "rombo", ...]
</script>
```

### En Node

```js
const { generateGame, validateGame } = require("./js/puzzleGen.js");

const game = generateGame(12345); // misma semilla => misma partida
const report = validateGame(game);

console.log(report.ok, report.errors, report.stats);
// true [] { clues: 15, uvClues: 5, codeSolutions: 1, codeMatched: "...",
//            jointSolutions: 1, matched: "..." }
```

### API

- `generateGame(seed?)` → objeto de partida. Acepta un número o una cadena como semilla.
  Sin argumento usa una semilla aleatoria (y la devuelve en `game.seed`). La salida es
  serializable a JSON.
- `validateGame(game)` → `{ ok, errors, stats }`. `stats.codeSolutions` es 1 si el candado
  numérico se resuelve con sus propias pistas; `stats.jointSolutions` es 1 si el conjunto
  completo determina un único código. `stats.codeMatched` y `stats.matched` contienen esos
  códigos.
- `translateCode(code, key)` → secuencia de ids de colores que corresponde al código.
- `countDigits(code)` → mapa `{ dígito: apariciones }`.
- `COLORS` → paleta inmutable con `id`, `name` y `hex` de cada color.
- `UV_SYMBOLS` → los ocho sigilos disponibles para el acertijo UV.
- `VERSION` → versión del formato de partida.

### Forma de una partida

```js
{
  version: 2,
  seed: 12345,
  code: {
    title: "Candado de 4 dígitos",
    prompt: "...",
    solution: "0724",
    clues: [{ id: "code-1", kind: "code.sum", text: "...", data: { sum: 13 } }]
  },
  colors: {
    title: "Secuencia de colores",
    prompt: "...",
    solution: ["rojo", "azul", "amarillo", "rojo"],
    key: [{ color: "rojo", name: "Rojo", hex: "#E63946", digit: 0 }, ...],
    clues: [{ id: "color-1", kind: "color.sameAsCode", text: "...", data: {} }]
  },
  frequency: {
    title: "Frecuencia numérica",
    prompt: "...",
    solution: [{ digit: 0, count: 1 }, ...],
    clues: [{ id: "freq-1", kind: "freq.sameAsCode", text: "...", data: {} }]
  },
  uv: {
    title: "Sigilos ultravioleta",
    prompt: "...",
    solution: ["luna", "rombo", "espiral", "estrella"],
    symbols: [{ id: "luna", name: "Luna", svg: "<path .../>" }, ...],
    clues: [{ id: "uv-1", kind: "uv.rule", text: "...", data: {} }]
  },
  meta: { note: "..." }
}
```

Cada pista guarda sus datos de forma estructurada (`kind` + `data`) además de su `text`.
Así la interfaz puede renderizar las pistas y el validador puede comprobarlas sin interpretar
lenguaje natural.

## Arquitectura de la interfaz

La interfaz separa datos, estado y presentación:

- **`puzzleGen.js`** genera una partida completa a partir de la semilla y expone las
  soluciones y pistas de las cuatro cerraduras. No conoce el DOM.
- **`gameState.js`** envuelve esa partida con reloj, pistas descubiertas, inventario, modo UV,
  sigilos anotados, intentos, victoria y derrota. Tampoco toca el DOM, así que se puede
  probar en Node.
- **`main.js`** renderiza la habitación y los modales, traduce los clics en llamadas a
  `GameState` y se encarga del foco, los avisos y las animaciones.

`GameState` ofrece, entre otras funciones: `newGame(seed)`, `timeLeftSeconds(state)`,
`hint(state, preferredKey)`, `inspect(state, source)`, `openPuzzle(state, key)`,
`attempt(state, key, answer)`, `toggleUV(state)`, `seeUVSigil(state, order)`,
`openDoor(state)`, `getPuzzleClues(state, key)`, `clueTotals(state)` y `stats(state)`.

La habitación es un SVG dibujado a mano con objetos con `data-object`; no usa imágenes
externas. Los colores están definidos en la paleta de `puzzleGen.js` y la llave cromática se
renderiza con sus valores hex.

## Prueba de consistencia

```bash
node test/puzzleGen.test.js
# opcional: SEEDS=300 node test/puzzleGen.test.js
```

La prueba, para cada semilla:

- genera la partida y valida su estructura;
- comprueba que la secuencia de colores sea exactamente la traducción del código con la
  llave cromática;
- comprueba que la tabla de frecuencias coincida con las apariciones reales del código;
- evalúa **todas las pistas** del candado, los colores, la frecuencia y los sigilos UV
  contra la solución real;
- confirma que las pistas del candado numérico, **por sí solas**, determinan un único código;
- enumera los 10 000 códigos posibles y confirma que **solo el código secreto** satisface
  todas las pistas del sistema derivado a la vez;
- valida que los sigilos UV sean cuatro, distintos, válidos y coherentes con sus pistas de
  orden;
- verifica determinismo (misma semilla ⇒ misma partida serializada) y variedad entre
  semillas distintas.

## Decisiones de diseño

- **Sin dependencias y sin módulos ES**: `puzzleGen.js` usa un patrón UMD mínimo para poder
  cargarse con `<script>` o con `require` en Node.
- **Datos serializables**: las pistas exponen `kind`/`data`; no contienen funciones, mapas ni
  referencias internas, de forma que una partida se puede guardar o reenviar como JSON.
- **Consistencia verificada, no supuesta**: el generador escoge pistas de un banco de
  afirmaciones verdaderas y valida por fuerza bruta que el sistema derivado del código tenga
  solución única. El acertijo UV se valida aparte y la prueba repite esa verificación de
  forma independiente.
- **Menos copia, más deducción**: el código se muestra solo en el display de la caja fuerte;
  los paneles de colores y frecuencia obligan a traducirlo y contarlo, y el acertijo UV
  obliga a observar la habitación con la linterna.
- **Aleatoriedad reproducible**: un PRNG sembrado (mulberry32) permite repetir una partida,
  depurarla o compartir una semilla.

## Equipo

- Monica Itzel López Rojas
- César Caleb Herrera Orozco
- Christopher Mondragon Solorzano
