# Spec — R4: sección de cortes dentro del iframe del ERP

Versión 0.1 · 01/12/2026 · Estado: **propuesta, a aprobar por el equipo**. Fase 1 (solo spec): no hay código, migraciones ni dependencias nuevas.
Rama: `r4-seccion-de-cortes` (desde `main`, `d29a7b1`). Sin push.
Antecedentes: `docs/spec-esquema-pdf.md` §9 (supuesto provisorio de R4), `docs/spec-integracion-erp-minima.md` (v0.3 en esta rama; §12 e IE-I19 a IE-I22 solo en la rama local `test/svgplacas-tolerancia`, commit `5566d2a`, borrador v0.4), `docs/spec-s2-base-de-datos.md`, `docs/modelo-de-datos.md` (entidad 13 y regla 5), `docs/spec-importador-csv-envio.md`, spike `proto-csv-opencutlist` (`src/proto-csv/svg.ts`, `PlacaView.tsx`, `docs/spec-proto-csv-ocl.md` §4.4), fixture del gabinete `tests/fixtures/csv-ocl/gabinete/`.
Maqueta: la describe el pedido del 01/12 (§1.2). El archivo no está en el repo (`docs/maquetas/` está vacía).

> Regla de lectura: lo que no está confirmado por Casa Mueble se marca **ASUMIDO** (reversible) o **ABIERTO** (pregunta). Ningún número de esta spec sale de un mueble real salvo las medidas finales de C01 (980 × 550 mm, Blanco Nature 18 mm) y de C07 (gola 404 × 36 mm). Todo lo demás es del gabinete de prueba del equipo o del fixture sintético, y se dice cuál.

---

## 1. Objetivo y alcance

### 1.1 Objetivo
Dentro del iframe del ERP (`/erp/proyectos/{uuid}`), una sección «Cortes» que muestra cada placa del último envío dibujada a partir del SVG de OpenCutList, la lista de sus cortes con un check por corte, quién marcó y cuándo, y que deja ir de una pieza a su ficha. Mobile-first (desde 360 px, como IE-5).

### 1.2 Qué fija la maqueta
1. Placa dibujada en SVG con las piezas rotuladas con su código `0001-01-M01-Cxx`; en celular, `Cxx`.
2. Lista de cortes con un check por corte. Al marcar, el corte se atenúa en la placa y se resalta el siguiente; una pieza con todos sus cortes hechos queda atenuada y con tilde.
3. Contador «N de M cortes», quién cortó y a qué hora, registro, «Deshacer» y «Reiniciar».
4. Tocar una pieza abre una mini-ficha con enlace a la ficha existente (ver D-07: no puede ser `/p/<qrId>` dentro del iframe).
5. Estado «sin SVG de placa»: mensaje claro, y el resto de la app igual.
6. Estilo de la app: Tailwind, paleta `slate`, acento naranja (`orange-500`/`orange-600`), tarjetas blancas con `ring-1 ring-slate-200`, Geist (ya cargada en `src/app/layout.tsx`). **Sin azul**: en la app el azul significa canto.

### 1.3 No es objetivo
- Cambiar `/p/<qrId>`, el visor 3D (`/erp/proyectos/{uuid}/visor`, `/p`), `/importar` → `/prueba/<id>` ni la ficha (`QrSheets`). Ver R4-60 a R4-62.
- Cambiar el contrato con el ERP: `GET /api/trabajos/{uuid}` no suma campos y no se escribe nada en el ERP.
- Definir el orden real de corte del taller, el espesor de sierra o el refilado (consultas 61 y 62).
- Imprimir planillas (consulta 35), trabajar sin conexión, permisos propios por usuario.
- Leer el PDF de optimización: la fuente de R4 es el SVG.

---

## 2. Hallazgos del relevamiento (01/12)

| # | Hallazgo | Consecuencia |
|---|---|---|
| H1 | **Sí hay un SVG real de OpenCutList con cortes, pero es del equipo, no de Casa Mueble:** `tests/fixtures/csv-ocl/gabinete/diagrama-blanco18.svg` (OpenCutList 7.1.0, exportado por Santiago el 16/11 con «mostrar cortes»). Trae `OCL_BIN`, `OCL_PART` (piezas `<path>` con la letra de `No.` en un `<text>`, `id` repetidos) y `OCL_CUT` (10 `<line>`, coordenadas redondeadas a 0,1 mm, 1 unidad = 1 mm). | Lo que dice el pedido («no hay SVG real con cortes», consulta 58) vale para **Casa Mueble**. El formato de OpenCutList sí se conoce por este archivo: el parser se escribe contra él y contra el fixture sintético (§9). Que el SVG de Casa Mueble sea igual es ASUMIDO (A-02). |
| H2 | El spike (`proto-csv-opencutlist`, sin mergear) ya tiene `parsePlacaSvg` y `comparePlaca`: piezas por coordenadas, letra → código por material, niveles geométricos, «no es un orden de corte». Usa `DOMParser`. | Se porta la lógica (no el archivo: usa `DOMParser`), con las reglas que esta spec cambia (§6.2). |
| H3 | `/p/*` responde `frame-ancestors 'none'` (IE-6, TIE-11). Además, los qrId de un mueble del ERP (`erp-<clave>-cxx`) no existen en `/p`: ahí solo resuelven las versiones publicadas de la base. | Un enlace a `/p/<qrId>` dentro del iframe no carga y, con un mueble del ERP, daría 404. Ver D-07. |
| H4 | La ficha de una pieza del ERP ya existe: `/erp/proyectos/{uuid}/visor/<qrId>` (`FichaErp`, con `QrSheets`, la misma ficha de `/p`). | La mini-ficha enlaza ahí. No se modifica. |
| H5 | IE-I19 a IE-I22 y TIE-23 están solo en `test/svgplacas-tolerancia` (`5566d2a`): `svgPlacas` se acepta y se ignora. En esta rama, `parsearEnvio` no lo menciona y un campo de más ya se ignora. | La enmienda (§7) se escribe completa acá. La sesión R4-D decide cómo traer `5566d2a` (§11). |
| H6 | `docs/modelo-de-datos.md` (entidad 13), `spec-esquema-pdf.md` §9 (RP10) y `spec-s6-experiencia-operario.md` (S6-D12) dicen «un check por pieza física por tablero, sin orden». La maqueta dice **un check por corte**. | Contradicción resuelta en D-02. Esos tres documentos se enmiendan al aprobar esta spec (§8). |
| H7 | El token del ERP trae `sub` y `tenant_id`, sin nombre (guía de QA). La sesión guarda `erpUserId` (= `sub`). | «Quién cortó» no puede mostrar un nombre del ERP. Ver D-05. |
| H8 | Ya existen sin dependencias nuevas: lector de zip (`src/server/erp/zip.ts`, `node:zlib`), escritor de zip para el simulado (`erp-simulado/zip.ts`), parser del CSV de OpenCutList con la letra `No.` y las crudas (`src/lib/csv-ocl/parse.ts`, `CsvPiece.letter`, `rawLA`). | El servidor puede abrir el zip de SVG y cruzar letras con códigos sin nada nuevo. |
| H9 | `ProyectoErp` usa `sky` para el estado `inProgress`. | Fuera de alcance; se anota como propuesta (no cambia en R4). |

---

## 3. Contradicciones resueltas

### 3.1 Orden de cortes (D-01)
- La maqueta y R4 dicen «verticales primero». Es **hipótesis del equipo**: no está confirmado si el taller corta como se lee el SVG, quién define el orden, el espesor de sierra ni el refilado (consultas 61 y 62).
- El Documento funcional (externo al repo, citado por el equipo) dice que el prototipo muestra los cortes como lectura geométrica sin presentarlos como orden de corte.
- **Resolución:**
  1. El orden es una función pura y reemplazable, `ordenarCortes()` (§5.3, R4-20 a R4-24), con versión (`ORDEN_VERSION = "orden-propuesto/0"`). Cambiarla no toca el parser, la base ni la API.
  2. La UI lo rotula siempre **«Orden propuesto»**, con la aclaración «Lectura geométrica del diagrama, no confirmada con Casa Mueble» (R4-44).
  3. El check **registra** lo que se cortó; no impone la secuencia: se puede marcar cualquier corte en cualquier orden (R4-31). «El siguiente» es una sugerencia visual.
  4. El identificador de un corte sale de su geometría (`corteId`, §5.1), no de su posición en el orden: cambiar `ordenarCortes()` nunca invalida los checks guardados (R4-24).

### 3.2 Unidad del check (D-02)
- Antes (modelo de datos, RP10, S6-D12): un check por pieza física por tablero, sin orden.
- Maqueta: un check por **corte** (línea de `OCL_CUT`); la pieza queda «cortada» cuando lo están todos los cortes que la delimitan (§5.4).
- **Resolución (ASUMIDO, reversible):** manda la maqueta. La pieza cortada se **deriva** de los cortes; no se guarda aparte. Si Casa Mueble responde que quieren el check por pieza (consulta 37, CA-15), se cambia la UI: los eventos por corte siguen sirviendo.

### 3.3 Enlace a la ficha (D-07)
El pedido dice «enlace a la ficha existente `/p/<qrId>`». Por H3 y H4, dentro del iframe el enlace va a `/erp/proyectos/{uuid}/visor/<qrId>`, que muestra la misma ficha. **ASUMIDO.** Alternativa descartada: abrir `/p/<qrId>` en otra pestaña (con un mueble del ERP da 404).

---

## 4. Decisiones ASUMIDAS y preguntas abiertas

| Id | Tema | Decisión (ASUMIDO, reversible) | Alternativa | Se confirma con |
|---|---|---|---|---|
| A-01 | Forma de `svgPlacas` | Campo de primer nivel del cuerpo de `POST /api/trabajos`. Se aceptan: ausente o `null` (sin SVG); **string** con una URL; **objeto** `{url, nombre?, version?, sha256?}` como `modelo` y `csv`. Otra forma: el envío sigue, SVG en `error` (`forma-no-reconocida`) | Exigir la forma de objeto y responder 400 si no | Consulta 76 (sin enviar) |
| A-02 | Contenido | La URL apunta a un **zip** con un `.svg` por placa (lo informado el 24/11). También se acepta un `.svg` suelto (bytes que empiezan con `<?xml` o `<svg`, tras un BOM opcional). Del zip se toman las entradas que terminan en `.svg` (sin distinguir mayúsculas), ordenadas por nombre en orden binario; el resto se ignora. Formato de cada SVG: el de OpenCutList 7.1.0 (H1) | Nombres fijos por placa (`placa-1.svg`…) | Consulta 76 |
| A-03 | Nombre del archivo | Solo se muestra («Placa 1 · `<nombre sin .svg>`»). No se interpreta: el material sale de la geometría (A-04) | Material en el nombre del archivo | Consulta 76 |
| A-04 | Material de cada placa | El SVG no dice su material (H1). Se **infiere**: es el único material del CSV en el que cada letra de la placa tiene una fila con esa letra cuyas crudas (o finales, si faltan) coinciden con la caja de la pieza ±0,1 mm en alguna de las dos orientaciones. Ninguno o más de uno: material `null`, piezas rotuladas con su letra y aviso | Pedir el material en el nombre o en el objeto | Consulta 76 |
| A-05 | `version` | Se guarda si viene (entero ≥ 1); no se usa para nada más | — | Consulta 76 |
| A-06 | Integridad | Con `sha256`, se verifica. Con string (sin `sha256`), se calcula y se guarda; se anota «sin verificar» en el mensaje del SVG | Rechazar el string | Consulta 76 |
| A-07 | El SVG nunca hace fallar el envío | Descarga, sha256, zip o tamaño mal: el trabajo sigue `success` si el modelo y el CSV están bien; el SVG queda `error` con la causa, que se ve solo en la sección Cortes. Una falla de red o 5xx del SVG **no** da 503 | 503 (reintentable) ante red caída; 422 ante sha256 malo | Decisión del equipo |
| A-08 | URL fuera de `ERP_BLOB_ORIGENES` o `http` | No se descarga (evita SSRF) y el SVG queda `error` (`url-rechazada`); el envío sigue 201 | 400 `url-rechazada` para todo el envío, como TIE-15 | Decisión del equipo |
| A-09 | Topes | `ERP_SVG_MAX_BYTES` (nueva variable; por defecto 5 MB, zip o SVG suelto), hasta 50 placas por envío, hasta 2 MB por `.svg` descomprimido, hasta 20.000 elementos XML por SVG. Mismo `ERP_TIMEOUT_MS` | — | U-erp-real |
| A-10 | Orden propuesto | Por nivel geométrico; dentro del nivel, verticales antes que horizontales; después por coordenada (§5.3). «Vertical» es en el dibujo del SVG, no en la máquina | Por orden de documento; sin orden | Consultas 61 y 62 |
| A-11 | Tolerancias geométricas | `toleranciaContactoMm = 3,5` y `holguraNivel1Mm = 30`, del spike (H2), medidas en la configuración de OpenCutList del gabinete del equipo. **No son el espesor de sierra ni el refilado de Casa Mueble**; son parámetros con valor por defecto | Calibrar con un SVG de Casa Mueble | Consultas 58 y 62 |
| A-12 | Borde de la placa | El borde cuenta como apoyo de nivel 0 para los niveles (§5.2): un corte sin refilado que nace en el borde tiene nivel. En el gabinete no cambia nada (niveles 3 / 4 / 3) | Sin apoyo en el borde (el spike) | Consulta 62 |
| A-13 | A quién pertenecen los checks | Al **trabajo** (`job`) y a la **placa** (sha256 del `.svg`). Un envío nuevo arranca de cero; los checks del anterior quedan en la base y en el registro, sin mostrarse | Heredarlos si el sha256 de la placa coincide | Consulta 37 |
| A-14 | Quién cortó | Se guarda siempre el `sub` de la sesión del ERP (sale de la cookie, nunca del cuerpo). Además, un **nombre visible opcional** que escribe quien marca («¿Quién corta?»), guardado en el navegador (`localStorage`, clave `ucp:cortes:nombre`) y enviado con cada evento (≤ 60 caracteres). Sin nombre se muestra «Usuario del ERP ···`<últimos 4 del sub>`» | Selección de una lista de operarios (no existe la lista; S6, CA-4); pedir el nombre al ERP en `erp:sesion` (no está en el contrato) | Consulta 37 |
| A-15 | Dónde se guardan los checks | En la base, como **eventos que se agregan** (regla 5 del modelo de datos): tabla `cut_event`, migración nueva `0003_cortes`. Sin `DATABASE_URL`, en memoria (como el resto de la integración) | `localStorage` (no es compartido); Blob (sin transacciones) | Decisión del equipo |
| A-16 | Uso simultáneo | Concurrencia optimista: cada evento lleva la secuencia que vio el cliente (`base`); si otro marcó antes, 409 con el estado nuevo y la pantalla se actualiza. La pantalla relee al volver a tener foco, después de cada acción y con «Actualizar». Sin sondeo periódico | Sondeo cada 15 s; SSE | Consulta 37 |
| A-17 | «Deshacer» | Revierte el último corte marcado que siga hecho en esa placa, lo haya marcado quien lo haya marcado; el evento nuevo registra quién deshizo. No deshace un «Reiniciar» | Solo los propios | Consulta 37 |
| A-18 | «Reiniciar» | Pide confirmación y agrega un evento `reinicio`: todos los cortes de la placa quedan sin hacer. El registro conserva todo | Borrar los eventos (prohibido por la regla 5) | — |
| A-19 | Celular | `< 640 px` (corte `sm` de Tailwind): rótulo `Cxx`; `≥ 640 px`: código completo. Se resuelve con clases CSS, sin leer el ancho en JS | — | — |
| A-20 | Cómo se lee el SVG | Lector de XML acotado, escrito a mano, puro, en `src/lib/cortes/` (§6.3, opción 2). Corre en el servidor | Ver §6.3 | Decisión del equipo |
| A-21 | Planilla por placa o por material | Una pestaña por placa (como el SVG), con un total por envío arriba | Agrupar por material | Consulta 36 |
| A-22 | Formato para Gabriel | El de la maqueta; no hay versión impresa | Planilla imprimible | Consulta 35 |

Preguntas para Casa Mueble: §12.

---

## 5. Contratos

### 5.1 Tipos (literales; `src/lib/cortes/tipos.ts`, puro, sin imports)

```ts
// src/lib/cortes/tipos.ts — R4 (docs/spec-r4-seccion-de-cortes.md §5.1). Copia literal de la spec.

export type EjeCorte = "vertical" | "horizontal" | "oblicua";

/** Una pieza de OCL_PART: caja en mm, ejes del SVG (y crece hacia abajo). */
export interface PiezaPlaca {
  /** Orden en el documento, 0-based. */
  indice: number;
  /** El único <text> no vacío que cae dentro de la caja; null si hay cero o más de uno. */
  letra: string | null;
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/** Una línea de OCL_CUT, unificada si se repite. */
export interface CortePlaca {
  /** Identificador estable que sale de la geometría (ver `corteIdDe`). */
  corteId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  largoMm: number;
  eje: EjeCorte;
  /** Lectura geométrica (§5.2): 1 cruza la placa; null si no se pudo leer. */
  nivel: number | null;
}

export type MotivoPlacaIlegible =
  | "svg-ilegible"          // no es XML bien formado o la raíz no es <svg>
  | "xml-no-soportado"      // DOCTYPE con subconjunto interno, entidades propias, CDATA o instrucciones de proceso
  | "demasiado-grande"      // más bytes o elementos que el tope
  | "escala-no-soportada"   // width/height en mm distintos del viewBox 0 0 W H
  | "sin-piezas"            // no hay <g id="OCL_PART">
  | "transform-no-soportado";

export type LecturaPlaca =
  | { ok: false; motivo: MotivoPlacaIlegible; mensaje: string }
  | {
      ok: true;
      anchoMm: number;
      altoMm: number;
      piezas: PiezaPlaca[];
      /** Formas de OCL_PART que no se pudieron leer (curvas, relativas): se avisan, no se dibujan. */
      piezasIlegibles: number;
      /** null: el SVG no trae OCL_CUT (se exportó sin «mostrar cortes»). */
      cortes: CortePlaca[] | null;
      /** Líneas repetidas que se unificaron en un solo corte. */
      cortesUnificados: number;
    };

export interface ParametrosPlaca {
  toleranciaContactoMm: number; // 3.5 (A-11)
  holguraNivel1Mm: number;      // 30 (A-11)
  toleranciaPiezaMm: number;    // 0.1 (el CSV redondea a 0,1 mm)
}

export const PARAMETROS_POR_DEFECTO: ParametrosPlaca = { toleranciaContactoMm: 3.5, holguraNivel1Mm: 30, toleranciaPiezaMm: 0.1 };

/** Fila del CSV que sirve para asignar códigos (sale de `CsvPiece`). */
export interface FilaParaPlaca {
  letra: string;
  codigo: string;
  nombre: string;
  material: string;
  /** Crudas (L, A); si faltan, las finales. */
  medidasLA: [number, number];
  cantidad: number;
}

export interface PiezaConCodigo extends PiezaPlaca {
  codigo: string | null;
  /** La caja coincide como A × L en lugar de L × A. */
  rotada: boolean;
}

export interface AsignacionPlaca {
  /** null: no se pudo saber (A-04). */
  material: string | null;
  piezas: PiezaConCodigo[];
  avisos: string[];
}

export type TipoEvento = "hecho" | "deshecho" | "reinicio";

export interface EventoCorte {
  /** 1, 2, 3… por (trabajo, placa), sin huecos. */
  seq: number;
  tipo: TipoEvento;
  /** null solo en `reinicio`. */
  corteId: string | null;
  erpUsuario: string;
  nombre: string | null;
  /** ISO 8601 UTC, hora del servidor. */
  en: string;
}

export interface MarcaCorte {
  erpUsuario: string;
  nombre: string | null;
  en: string;
}

export interface EstadoPlaca {
  /** seq del último evento (0 sin eventos). */
  seq: number;
  /** corteId → quién y cuándo lo marcó (último `hecho` vigente). */
  hechos: Record<string, MarcaCorte>;
}

/** Una estrategia de orden: recibe los cortes y devuelve sus corteId, todos, sin repetir. */
export type EstrategiaOrden = (cortes: readonly CortePlaca[]) => string[];
```

**`corteIdDe(c)`** (en `placa.ts`): con `f(n) = n.toFixed(1)` (redondeo a 0,1 mm, como el SVG):
- vertical: `v:<f(x medio)>:<f(min y)>-<f(max y)>` → `v:982.0:0.0-1200.0`;
- horizontal: `h:<f(y medio)>:<f(min x)>-<f(max x)>`;
- oblicua: `o:<f(xa)>,<f(ya)>-<f(xb)>,<f(yb)>`, con (xa, ya) el extremo menor por (x, y).
Dos líneas con el mismo `corteId` son el mismo corte (se unifican y se cuentan en `cortesUnificados`).

### 5.2 Niveles (lectura geométrica, ASUMIDO A-11 y A-12)
- Eje: horizontal si |y1 − y2| ≤ `toleranciaPiezaMm`; vertical si |x1 − x2| ≤ `toleranciaPiezaMm`; si no, oblicua (nivel `null`).
- Nivel 1: el largo es ≥ la medida de la placa en su eje − `holguraNivel1Mm`.
- Un extremo **se apoya** en: (a) un corte perpendicular ya leído, si está a ≤ `toleranciaContactoMm` de su línea y dentro de su extensión ± esa tolerancia; o (b) el borde de la placa perpendicular a él (x ≤ t o x ≥ W − t para una horizontal; y ≤ t o y ≥ H − t para una vertical), con nivel 0.
- Por pasadas: un corte sin nivel cuyos **dos** extremos se apoyan toma `1 + max(apoyo de menor nivel de cada extremo)`. Los apoyos de una pasada son los cortes que ya tenían nivel **al empezar** esa pasada (foto fija: así el resultado no depende del orden del documento). Se repite hasta que una pasada no cambie nada. Lo que queda sin apoyo: `null`.

### 5.3 Orden propuesto (`src/lib/cortes/orden.ts`)
```ts
export const ORDEN_VERSION = "orden-propuesto/0";
export const ordenPorNivelesVerticalesPrimero: EstrategiaOrden;
/** La estrategia vigente. Cambiarla = reemplazar esta línea y subir ORDEN_VERSION. */
export const ordenarCortes: EstrategiaOrden = ordenPorNivelesVerticalesPrimero;
```
Claves, en este orden: nivel ascendente (`null` al final); eje (`vertical` < `horizontal` < `oblicua`); coordenada fija ascendente (x de una vertical, y de una horizontal; en una oblicua, `xa`); inicio ascendente (min y de una vertical, min x de una horizontal); `corteId` en orden binario. Total y determinista.

### 5.4 Pieza ↔ cortes y estado (`src/lib/cortes/estado.ts`)
```ts
/** Cortes que delimitan la pieza: corren a lo largo de uno de sus 4 lados. */
export function cortesDePieza(p: PiezaPlaca, cortes: readonly CortePlaca[], tol: number): string[];
export function plegarEventos(eventos: readonly EventoCorte[]): EstadoPlaca;
export function siguienteCorte(orden: readonly string[], estado: EstadoPlaca): string | null;
/** Índices de las piezas con al menos un corte que las delimita y todos hechos. */
export function piezasCortadas(piezas: readonly PiezaPlaca[], cortes: readonly CortePlaca[], estado: EstadoPlaca, tol: number): number[];
/** El corteId que revierte «Deshacer» (A-17); null si no hay ninguno. */
export function objetivoDeshacer(eventos: readonly EventoCorte[]): string | null;
```
- `tol` = `toleranciaContactoMm` (A-11). Un corte vertical delimita la pieza si su x está a ≤ `tol` de `p.x` o de `p.x + p.ancho` y su tramo en y cubre al menos la mitad del alto de la pieza (horizontal: lo mismo con y, `p.alto` y el ancho). Oblicuas: nunca. **ASUMIDO.**
- `plegarEventos`: en orden de `seq`; `hecho` marca (si ya estaba, se ignora), `deshecho` desmarca, `reinicio` vacía. Lanza `SecuenciaDeEventosInvalidaError` si las `seq` no son 1..n.
- Una pieza sin cortes que la delimiten nunca queda «cortada» (se muestra «sin cortes asociados» en la mini-ficha).
- `objetivoDeshacer`: el corte del último evento `hecho` posterior al último `reinicio` que siga hecho en el estado plegado.

### 5.5 Lector de XML y parser (`src/lib/cortes/xml.ts`, `placa.ts`, `codigos.ts`)
```ts
export interface NodoXml { nombre: string; atributos: Record<string, string>; hijos: NodoXml[]; texto: string }
export type LecturaXml = { ok: true; raiz: NodoXml } | { ok: false; motivo: "svg-ilegible" | "xml-no-soportado" | "demasiado-grande" };
export function leerXmlAcotado(texto: string, topes?: { maxElementos: number; maxProfundidad: number }): LecturaXml; // 20000, 64

export const PERFIL_OCL_7_1 = { piezas: "OCL_PART", cortes: "OCL_CUT" } as const; // un SVG de Casa Mueble distinto = otro perfil
export function leerPlaca(bytes: Uint8Array, p?: ParametrosPlaca, perfil?: typeof PERFIL_OCL_7_1): LecturaPlaca;

export function asignarCodigos(lectura: Extract<LecturaPlaca, { ok: true }>, filas: readonly FilaParaPlaca[], tol: number): AsignacionPlaca;
export function filasParaPlaca(piezas: readonly CsvPiece[]): FilaParaPlaca[]; // de src/lib/csv-ocl/parse.ts
```
`codigos.ts` también exporta `qrIdErp(trabajoUuid: string, codigo: string, todosLosCodigos: readonly string[]): string`, la regla de qrId de `defDesdeListadoErp` (`erp-<claveErp>-<sufijo>`, sufijo = último segmento en minúsculas, o el código completo si dos códigos terminan igual). `defErp.ts` pasa a usarla (refactor sin cambio de salida, R4-62).

### 5.6 API (cookie de sesión, como `/api/erp/proyectos/{uuid}/listado`)

**`GET /api/erp/proyectos/{uuid}/cortes`** — del último trabajo `success` del proyecto (`trabajoConModelo`). 401 sin sesión; 404 igual que `/listado` (otra carpintería o sin enviar).
```json
{
  "trabajoUuid": "…",
  "ordenVersion": "orden-propuesto/0",
  "svg": { "estado": "ausente" } ,
  "placas": []
}
```
`svg.estado`: `"ausente"` (sin `svgPlacas`, o trabajo anterior a `0003`), `"error"` (con `mensaje` legible) o `"guardado"`. Con `"guardado"`, `placas` trae una entrada por `.svg`:
```json
{
  "placaId": "<sha256 hex del .svg>", "posicion": 1, "nombre": "placa-1",
  "lectura": "ok", "anchoMm": 2000, "altoMm": 1200, "material": "Blanco Nature 18",
  "piezas": [{ "indice": 0, "letra": "A", "codigo": "0001-01-M01-C01", "nombre": "…", "qrId": "erp-…-c01",
               "x": 0, "y": 0, "ancho": 980, "alto": 550, "rotada": false, "cortes": ["v:982.0:0.0-1200.0", "h:552.0:0.0-982.0"] }],
  "cortes": [{ "corteId": "v:982.0:0.0-1200.0", "x1": 982, "y1": 0, "x2": 982, "y2": 1200, "eje": "vertical", "nivel": 1, "largoMm": 1200 }],
  "orden": ["v:982.0:0.0-1200.0"],
  "avisos": []
}
```
Una placa ilegible: `{ placaId, posicion, nombre, lectura: "ilegible", mensaje }`. Sin `OCL_CUT`: `cortes: null`, `orden: []` y el aviso «El SVG no trae las líneas de corte: exportalo con "mostrar cortes"». Solo números y textos: **el SVG crudo nunca se sirve ni se incrusta**.

**`GET /api/erp/proyectos/{uuid}/cortes/{placaId}`** — estado y registro:
```json
{ "placaId": "…", "seq": 3,
  "hechos": [{ "corteId": "…", "usuario": "Ana", "en": "2026-12-01T14:05:00Z" }],
  "registro": [{ "seq": 3, "tipo": "hecho", "corteId": "…", "usuario": "Ana", "en": "…" }] }
```
`usuario` = el nombre visible, o «Usuario del ERP ···abcd». El `sub` completo no sale de la API. `registro`: más nuevo primero, hasta 200.

**`POST /api/erp/proyectos/{uuid}/cortes/{placaId}/eventos`** — solo `Origin` propio (403 si no), cuerpo ≤ 4 KB:
```json
{ "accion": "marcar" | "desmarcar" | "deshacer" | "reiniciar", "corteId": "…", "base": 2, "nombre": "Ana" }
```
- 200 con el estado (forma del GET). `marcar` un corte hecho o `desmarcar` uno sin hacer: 200 sin evento nuevo (idempotente).
- 400: acción desconocida, `corteId` ausente en `marcar`/`desmarcar`, `corteId` que no es de la placa, `base` no entera, `nombre` de más de 60 caracteres (se recorta el espacio y se quitan los caracteres de control antes de medir).
- 404: la placa no está en el último trabajo `success` del proyecto.
- 409 `{ "error": "desactualizado", "estado": … }` si `base` ≠ `seq` actual; 409 `{ "error": "nada-que-deshacer", "estado": … }`.
- El `sub` sale de la sesión; un `erpUsuario` en el cuerpo se ignora.

---

## 6. Diseño técnico

### 6.1 Recepción (enmienda de IE-I20 a IE-I22, §7)
`parsearEnvio` suma `svgPlacas` (A-01): `{ tipo: "ausente" } | { tipo: "url"; url; nombre; version: number | null; sha256: string | null } | { tipo: "invalido" }`. Después de verificar modelo y CSV y **antes** de `settle`: si hay URL, se valida con `motivoUrlRechazada` (A-08), se descarga con el mismo `descargar` y el tope `ERP_SVG_MAX_BYTES`, se verifica el sha256 si vino (A-06), se abre (zip con al menos un `.svg`, o SVG suelto; topes A-09) y se guarda en el almacén con la clase `svg`. Resultado en `jobs.setSvg`. Nada de eso cambia el estado ni el mensaje del trabajo (A-07). La recepción **no** parsea el SVG: eso pasa al leer la sección (como `/listado` con el CSV).

### 6.2 Cambios respecto del spike (`src/proto-csv/svg.ts`)
Se conservan: escala 1 unidad = 1 mm con `viewBox` `0 0 W H`; piezas `<path>` (solo `M`, `L`, `H`, `V`, `Z` absolutos) o `<rect>`; letra por coordenadas (los `id` no se usan); sin `transform`; comparación ±0,1 mm en dos orientaciones. Cambian: el lector (sin `DOMParser`, §6.3), `corteId` y unificación de repetidos, apoyo en el borde (A-12), material inferido en lugar de elegido al subir (A-04), varias placas por envío, y la vista (esta spec).

### 6.3 Cómo se lee el SVG sin dependencia nueva (A-20)

| # | Opción | A favor | En contra |
|---|---|---|---|
| 1 | Leer en el navegador con `DOMParser` (como el spike y el .dae del visor) | Cero código de XML; ya probado | El servidor no conoce los `corteId`: no puede validar un `POST` de evento (tendría que confiar en el cliente); cada celular repite el trabajo |
| **2** | **Lector acotado escrito a mano, puro, en el servidor** | Sin dependencias; misma función en servidor, pruebas y navegador; el servidor valida cada `corteId`; mismo criterio que `zip.ts` (sin dependencias) y que el tokenizador del CSV | Código de parseo propio: hay que acotarlo y probarlo bien |
| 3 | `jsdom` como dependencia de producción | `DOMParser` completo | Pesado; dependencia nueva para producción (aprobación del equipo) |
| 4 | Una librería chica de XML (p. ej. `fast-xml-parser`, `saxes`) | Probada por otros | Dependencia nueva (aprobación del equipo) |

**Recomendación: opción 2.** El SVG de OpenCutList es un subconjunto chico y regular (H1). El lector acepta solo eso y rechaza lo demás:
- UTF-8, con BOM opcional. Bytes y elementos hasta los topes (A-09).
- Prólogo: declaración `<?xml …?>` opcional, comentarios, y un `<!DOCTYPE svg PUBLIC "…" "…">` **sin** subconjunto interno (`[`). Otra instrucción de proceso, `<!ENTITY`, `<![CDATA[` o un DOCTYPE con `[`: `xml-no-soportado`.
- Referencias: `&lt;` `&gt;` `&amp;` `&quot;` `&apos;` `&#n;` `&#xh;`. Otra: `xml-no-soportado`.
- Etiquetas balanceadas, atributos con comillas simples o dobles, sin atributos repetidos; profundidad ≤ 64. Si no: `svg-ilegible`.
- No ejecuta ni resuelve nada (sin red, sin entidades externas). Elementos como `<script>` o atributos `on*` se leen como cualquier otro y se ignoran: el SVG no se dibuja tal cual (R4-46).
- Prueba de equivalencia contra `DOMParser` de jsdom (que ya está en las pruebas) sobre los SVG del gabinete y del fixture sintético (TR4-11).

### 6.4 Persistencia (migración `0003_cortes`, nueva; ninguna aplicada se edita)
- `job` suma columnas **nulables**: `svg_status` (`varchar(40)`: `ausente`, `guardado`, `error`; `NULL` = trabajo anterior a `0003`, se lee como `ausente`), `svg_sha256` (`varchar(80)`), `svg_name` (`varchar(200)`), `svg_version` (`integer`), `svg_message` (`varchar(2000)`). Nunca se guarda la URL ni su query (IE-15).
- Tabla `cut_event`: `tenant_id` (no nulo), `id` (`varchar(64)`), `job_id`, `sheet_sha256` (`varchar(80)`), `seq` (`integer`), `kind` (`varchar(40)`: `hecho`, `deshecho`, `reinicio`), `cut_id` (`varchar(80)`, nulo solo con `reinicio`), `erp_user_id` (`varchar(200)`), `display_name` (`varchar(60)`, nulo), `occurred_at` (fecha del motor). PK (`tenant_id`, `id`); FK `tenant_id` → `tenant`; FK (`tenant_id`, `job_id`) → `job` (`tenant_id`, `id`); único `cut_event_seq_uq` (`tenant_id`, `job_id`, `sheet_sha256`, `seq`). Mismas reglas que `0001` y `0002` (B2: `tenant_id` en toda tabla y FK). `down` borra la tabla y las columnas.
- `ALL_TABLES` suma `cut_event` (`CUT_TABLES = ["cut_event"]`).
- Puertos (`src/persistence/ports.ts`):
  ```ts
  export type JobSvg =
    | { estado: "ausente" }
    | { estado: "guardado"; sha256: string; nombre: string; version: number | null; mensaje: string | null }
    | { estado: "error"; mensaje: string; sha256: string | null; nombre: string | null; version: number | null };
  // JobRepository suma:
  setSvg(tenantId: string, jobId: string, svg: JobSvg): Promise<void>;
  getSvg(tenantId: string, jobId: string): Promise<JobSvg>; // job sin columnas → { estado: "ausente" }
  export interface CutEventRepository {
    list(tenantId: string, jobId: string, sheetSha256: string): Promise<EventoCorte[]>; // por seq
    /** Agrega con seq = esperado + 1, atómico. Lanza SecuenciaDeCortesDesactualizadaError(actual) si el último seq no es `esperado`. */
    append(tenantId: string, jobId: string, sheetSha256: string, esperado: number, ev: Omit<EventoCorte, "seq">): Promise<EventoCorte>;
  }
  // Persistence suma `cutEvents: CutEventRepository`.
  ```
  `Job` **no cambia** (así las pruebas que comparan trabajos enteros siguen igual).
- Almacén: `guardar(…, clase?: "modelo" | "csv" | "svg")`. Con `svg`: clase de archivo `zip` si empieza con «PK»; si no, una clase nueva `svg` en `src/files/rules.ts` (`image/svg+xml`, texto sin bytes nulos, ≤ 5 MB).

### 6.5 Pantalla
- Ruta `/erp/proyectos/[uuid]/cortes` (page dentro del layout del proyecto: `MarcoErp` ya maneja sesión, tema y `ucp:alto`). En `ProyectoErp`, debajo de «Modelo 3D», una sección «Cortes» con el botón «Ver cortes» (naranja, como «Ver en 3D»), visible si hay modelo.
- Componentes en `src/components/erp/cortes/`: `SeccionCortes.tsx` (cliente: pedidos y estado), `PlacaDibujo.tsx` (presentación), `ListaCortes.tsx`, `MiniFicha.tsx`, `RegistroCortes.tsx`. Lógica de vista pura en `src/lib/cortes/vista.ts` (rótulos, clases por estado).
- Estructura (celular primero):
  ```
  main.mx-auto.max-w-5xl.p-4
    a «← Volver al proyecto»
    header: «Proyecto <codigo>» · h1 «Cortes» · total «n de m cortes» del envío
    p.aviso «Orden propuesto: lectura geométrica del diagrama, no confirmada con Casa Mueble»
    nav.pestañas «Placa 1 · <material o "material sin identificar">» …
    section.tarjeta (bg-white rounded-xl ring-1 ring-slate-200)
      «N de M cortes» · «¿Quién corta?» [input, ≤ 60] 
      div.grid (1 col; md:2 col)
        PlacaDibujo (svg viewBox 0 0 W H, w-full)
        ListaCortes (checks en orden propuesto) + «Deshacer» + «Reiniciar» + «Actualizar»
      RegistroCortes (details/summary «Registro»)
    MiniFicha (hoja inferior en celular, tarjeta flotante en md+)
  ```
- Colores (sin azul ni `sky`; R4-45): placa `fill-white stroke-slate-300`; pieza `fill-slate-100 stroke-slate-400`; pieza cortada `opacity-40` + tilde `✓` `fill-slate-600`; corte pendiente `stroke-slate-700`; **siguiente** `stroke-orange-500` más grueso; hecho `stroke-slate-300` punteado; check `accent-orange-600`; botones primarios `bg-orange-500 hover:bg-orange-600 text-white`; «Reiniciar» con borde `slate`. Con `tema` oscuro (IE-5): tarjeta `bg-slate-800 ring-slate-700`, texto `slate-100`, mismos acentos.
- Rótulos: código completo en `≥ sm`, `shortCode` en `< sm` (dos `<text>` con `hidden sm:inline` / `sm:hidden`). Tamaño = min(0,5 × alto de la pieza, ancho / (0,6 × caracteres)), en mm del viewBox; si queda por debajo de 1,5 % del lado mayor de la placa, sin rótulo (la pieza se puede tocar igual). Sin código: la letra.
- Accesibilidad: cada pieza es un `<g role="button" tabIndex={0}>` con `aria-label` («Pieza C01, cortada»); Enter y Espacio abren la mini-ficha. Los checks son `<input type="checkbox">` con `<label>`, área táctil ≥ 44 px. El dibujo tiene `role="img"` y un `aria-label` con material, piezas y cortes.
- Mini-ficha: código, nombre, L × A × E (finales del CSV), material, piezas de ese código en esta placa, cortes de la pieza hechos / total (o «sin cortes asociados»), y «Ver ficha» → `/erp/proyectos/{uuid}/visor/{qrId}` (D-07). Sin código: «Esta pieza no tiene código: no hay ficha».
- Hora: `toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Argentina/Buenos_Aires" })`.

---

## 7. Enmienda a `docs/spec-integracion-erp-minima.md` (v0.4 borrador → v0.5)

`svgPlacas` deja de ignorarse. IE-I19 sigue vigente y se amplía; IE-I20, IE-I21 e IE-I22 cambian:

- **IE-I19 (vigente, ampliada).** Con `svgPlacas` ausente, `null`, string, objeto o **cualquier otro valor**, `POST /api/trabajos` responde lo mismo que sin el campo: 201 `{trabajoUuid, estado: "success"}` en un envío nuevo válido y 200 al reenviar el mismo `envioUuid`. Ningún problema del SVG cambia el código ni el cuerpo de la respuesta (A-07).
- **IE-I20 (enmendada).** ~~`svgPlacas` no se descarga.~~ Si `svgPlacas` trae una URL `https` de `ERP_BLOB_ORIGENES`, se descarga después del modelo y del CSV, con tope `ERP_SVG_MAX_BYTES` y el mismo timeout; se verifica su `sha256` si vino. Un reenvío idempotente (`success` o `inProgress`) no lo descarga; el reintento de un `failed` sí (IE-I15).
- **IE-I21 (enmendada).** ~~`svgPlacas` no se guarda.~~ Los bytes van al almacén (clase `svg`) y el trabajo guarda `svg_status`, `svg_sha256`, `svg_name`, `svg_version` y `svg_message` (migración `0003_cortes`). Nunca la URL ni su query. `GET /api/trabajos/{uuid}` no cambia.
- **IE-I22 (enmendada).** ~~No se valida porque no se usa.~~ Una URL de `svgPlacas` ajena a `ERP_BLOB_ORIGENES`, o `http`, **no se descarga** y deja el SVG en `error` (`url-rechazada`); el envío sigue 201 (A-08). No da 400.

**TIE-23: qué cambia** (los casos de `5566d2a`, `tests/erp/trabajos.test.ts`):

| Caso de `5566d2a` | Antes | Después |
|---|---|---|
| Línea base, sin `svgPlacas` | 201; descarga = modelo + CSV | **Igual**; además `getSvg` = `ausente` |
| `null` | igual a la línea base, sin descargar ni guardar | **Igual**; `getSvg` = `ausente` |
| String con URL del blob permitido | sin descargar; el trabajo no contiene la marca | **Cambia:** descarga = modelo + CSV + SVG; `getSvg` = `guardado` con el sha256 calculado y `nombre` = último segmento de la ruta (contiene la marca); `mensaje` dice «sin verificar». El trabajo serializado (`jobs.get`) sigue sin la URL ni `?sig=` |
| Objeto `{url, nombre, version, sha256}` | sin descargar ni guardar | **Cambia:** el blob del simulado tiene que servir un zip real y el `sha256` tiene que ser el suyo; `getSvg` = `guardado` con `version` 7. Con el `sha256` falso de `5566d2a` (`"ab"×32`) el resultado es `error` («no coincide con su sha256») y la respuesta sigue 201 |
| String con URL fuera de `ERP_BLOB_ORIGENES` | 201, sin descargar | 201, sin descargar (**igual**); **nuevo:** `getSvg` = `error` con «url-rechazada» y sin la URL |
| Reenvío del mismo `envioUuid` | 200, sin descargar | **Igual** |

Casos nuevos de TIE-23 (todos responden 201 o 200 como la línea base):

| Id | Caso | Esperado |
|---|---|---|
| TIE-23f | Zip sin ningún `.svg` | `error` («el zip no trae ningún .svg») |
| TIE-23g | Descarga del SVG con 5xx o red caída | 201 (no 503); `error` («no se pudo descargar») |
| TIE-23h | Forma no reconocida (número, array, objeto sin `url`) | `error` (`forma-no-reconocida`), sin descargar |
| TIE-23i | SVG más grande que `ERP_SVG_MAX_BYTES` | `error` («más grande que el máximo») |
| TIE-23j | SVG suelto (no zip) válido | `guardado` |
| TIE-23k | Reintento de un `failed` con `svgPlacas` | descarga el SVG de nuevo y actualiza `getSvg` |
| TIE-23l | Logs del flujo | ninguno trae la URL del SVG, su query ni el nombre visible (IE-15) |

---

## 8. Otras enmiendas (se aplican al aprobar esta spec)
- `docs/spec-esquema-pdf.md` §9 y RP10: R4 deja de depender del PDF; la unidad del check es el corte del SVG (D-02). El supuesto de «una casilla por pieza física por tablero» queda reemplazado.
- `docs/modelo-de-datos.md` entidad 13: `board_sheet` y `cut_check` se reemplazan, para el flujo del ERP, por `cut_event` ligado a `job` y a la placa (A-13, A-15). La relación con `physical_piece` (S6) queda para cuando exista la versión de diseño del ERP.
- `docs/spec-s6-experiencia-operario.md` S6-D12: el check de cortes sale de S6 y lo cubre esta spec.

---

## 9. Fixture sintético (FIXTURE SINTÉTICO — NO ES DATO REAL)

Carpeta `tests/fixtures/cortes/` con un `README.md` que lo declara sintético. Reglas: las únicas medidas reales son las finales de C01 (980 × 550) y de C07 (404 × 36); la medida de las placas, la separación de dibujo de 4 mm, las piezas `9999-…`, las cantidades, los nombres, el material «SINTÉTICO 18» y los 18 mm de C07 son inventados. **La separación de 4 mm no es el espesor de sierra y no hay refilado** (consulta 62). Crudas = finales (el fixture no supone canto). Formato copiado del SVG del gabinete (H1): mismo encabezado, `OCL_BIN`, piezas como `<g id="OCL_PART___X">` con un `<rect>` y un `<text>` centrado, `OCL_CUT` con `<line>`.

**`sintetico-placa-1.svg`** — 2000 × 1200 mm. Material esperado (inferido): Blanco Nature 18.

| Letra | Código | x | y | ancho | alto |
|---|---|---|---|---|---|
| A | `0001-01-M01-C01` | 0 | 0 | 980 | 550 |
| B | `9999-01-M01-C90` | 0 | 554 | 600 | 300 |
| C | `9999-01-M01-C91` | 604 | 554 | 300 | 300 |
| D | `9999-01-M01-C92` | 984 | 0 | 500 | 400 |

| Corte | Línea | `corteId` | Nivel |
|---|---|---|---|
| V1 | (982, 0) → (982, 1200) | `v:982.0:0.0-1200.0` | 1 |
| H1 | (0, 552) → (982, 552) | `h:552.0:0.0-982.0` | 2 |
| H2 | (0, 856) → (982, 856) | `h:856.0:0.0-982.0` | 2 |
| H3 | (982, 402) → (2000, 402) | `h:402.0:982.0-2000.0` | 2 |
| V2 | (602, 552) → (602, 856) | `v:602.0:552.0-856.0` | 3 |
| V3 | (906, 552) → (906, 856) | `v:906.0:552.0-856.0` | 3 |
| V4 | (1486, 0) → (1486, 402) | `v:1486.0:0.0-402.0` | 3 |

Orden propuesto esperado: V1, H3, H1, H2, V2, V3, V4. Cortes por pieza: A = {V1, H1}; B = {H1, H2, V2}; C = {H1, H2, V2, V3}; D = {V1, H3, V4}.

**`sintetico-placa-2.svg`** — 1000 × 500 mm. Material esperado: SINTÉTICO 18.

| Letra | Código | x | y | ancho | alto |
|---|---|---|---|---|---|
| A | `0001-01-M01-C07` | 0 | 0 | 404 | 36 |
| A | `0001-01-M01-C07` | 0 | 40 | 404 | 36 |

| Corte | Línea | `corteId` | Nivel |
|---|---|---|---|
| H1 | (0, 38) → (406, 38) | `h:38.0:0.0-406.0` | 3 |
| H2 | (0, 78) → (1000, 78) | `h:78.0:0.0-1000.0` | 1 |
| V1 | (406, 0) → (406, 78) | `v:406.0:0.0-78.0` | 2 |

Orden esperado: H2, V1, H1. Cortes por pieza: índice 0 = {H1, V1}; índice 1 = {H1, H2, V1}. Sirve además para el rótulo de una pieza angosta (gola).

**`sintetico-listado.csv`** — encabezado y formato del CSV del gabinete (`;`, UTF-8, «mm» con coma decimal). Filas: Blanco Nature 18: A C01 (980 × 550 × 18, cant. 1), B C90 (600 × 300 × 18, 1), C C91 (300 × 300 × 18, 1), D C92 (500 × 400 × 18, 1); SINTÉTICO 18: A C07 (404 × 36 × 18, cant. 2). Nombres «SINTÉTICO C01», etc. Sin canto.

**`sintetico-placas.zip`** — no se commitea: lo arma la prueba con `crearZip` (`erp-simulado/zip.ts`) a partir de los dos SVG (como el zip del Olmo en el simulado).

---

## 10. Requisitos, pruebas y estado de evidencia

**Estados (criterio estricto):**
- **Planificado:** está en esta spec; no hay código.
- **En curso:** hay código en la rama, pero su prueba no existe o no pasa.
- **Implementado:** código y prueba automática en verde en un worktree limpio, con `typecheck`, `lint` y `npm test` en verde (y la batería con `TEST_DATABASE_URL` si toca la base).
- **Demostrado:** Implementado **y** evidencia manual guardada (captura con fecha) en un navegador o celular, contra el ERP simulado **declarado como simulado** o contra QA con aprobación. Para el parser, «Demostrado» exige además un SVG de **Casa Mueble** (hoy no hay: máximo Implementado).

Al 01/12/2026 **todos los requisitos están Planificados.**

### A. Recepción de `svgPlacas` (sesión R4-D)
| Id | Requisito | Prueba | Estado |
|---|---|---|---|
| R4-01 | `parsearEnvio` lee `svgPlacas` según A-01, sin cambiar la lectura de lo demás | TR4-01: cada forma de A-01 y las inválidas; TIE-1 a TIE-21 siguen en verde | Planificado |
| R4-02 | Descarga, sha256, tope, zip/SVG suelto y guardado según §6.1; el envío nunca falla por el SVG (A-07, A-08) | TIE-23 enmendada y TIE-23f a TIE-23k (§7) | Planificado |
| R4-03 | `ERP_SVG_MAX_BYTES` se valida al arrancar como las otras (entero > 0; por defecto 5 MB) y figura en `.env.example` | TR4-02 | Planificado |
| R4-04 | El ERP simulado manda `svgPlacas` (objeto, con el zip sintético y su sha256) en «Enviar a UCP» y suma «Enviar sin SVG» | TR4-03 en `tests/erp/simulado.test.ts` | Planificado |
| R4-05 | Logs sin URL del SVG, query ni nombre visible | TIE-23l | Planificado |

### B. Parser (sesión R4-A)
| Id | Requisito | Prueba | Estado |
|---|---|---|---|
| R4-10 | `leerXmlAcotado` acepta el subconjunto de §6.3 y rechaza lo demás con su motivo | TR4-10: DOCTYPE con `[`, `<!ENTITY`, `&foo;`, CDATA, `<?php`, etiquetas sin cerrar, atributo repetido, profundidad 65, 20.001 elementos | Planificado |
| R4-11 | Mismo árbol que `DOMParser` de jsdom en los SVG del gabinete y del fixture | TR4-11: nombres, atributos y texto, nodo por nodo | Planificado |
| R4-12 | `leerPlaca` en el gabinete: 2800 × 2070; 4 piezas con letras A, B, C, C; 10 cortes; suma 11,317 m ± 0,001; niveles 3 / 4 / 3 | TR4-12 | Planificado |
| R4-13 | `leerPlaca` en el fixture: medidas, piezas, `corteId` y niveles de las tablas del §9 | TR4-13 | Planificado |
| R4-14 | Rechazos: escala distinta, sin `OCL_PART`, `transform`, curvas (pieza ilegible), sin `OCL_CUT` (`cortes: null`) | TR4-14 (SVG escritos en la prueba, que lo dice) | Planificado |
| R4-15 | Líneas repetidas se unifican (`cortesUnificados`) | TR4-15 | Planificado |
| R4-16 | `asignarCodigos` infiere el material (A-04): placa 1 → Blanco Nature 18, placa 2 → SINTÉTICO 18; pieza rotada → `rotada`; letra sin fila, medida que no coincide o dos materiales posibles → material `null` y aviso | TR4-16 | Planificado |
| R4-17 | `qrIdErp` da el mismo qrId que `defDesdeListadoErp` | TR4-17 (también con dos códigos que terminan igual) | Planificado |
| R4-18 | `src/lib/cortes/` es puro: sin `react`, `three`, `next`, `node:*`, `DOMParser` ni `src/server/` | TR4-18 (prueba estática de imports, como PB-13) | Planificado |

### C. Orden y estado (sesión R4-B)
| Id | Requisito | Prueba | Estado |
|---|---|---|---|
| R4-20 | `ordenarCortes` según §5.3 | TR4-20: orden esperado del §9 en las dos placas | Planificado |
| R4-21 | Determinista: cualquier permutación de la entrada da la misma salida | TR4-21 (20 permutaciones) | Planificado |
| R4-22 | Devuelve todos los `corteId`, sin repetir | TR4-22 | Planificado |
| R4-23 | Se reemplaza en un solo lugar y tiene versión | TR4-23: `ordenarCortes === ordenPorNivelesVerticalesPrimero` y `ORDEN_VERSION` | Planificado |
| R4-24 | Cambiar la estrategia no cambia ningún `corteId` ni el estado plegado | TR4-24: con una estrategia inversa, mismos `corteId` y mismo `plegarEventos` | Planificado |
| R4-25 | `cortesDePieza` según §5.4 | TR4-25: conjuntos del §9 | Planificado |
| R4-26 | `plegarEventos`, `siguienteCorte`, `piezasCortadas`, `objetivoDeshacer` según §5.4 | TR4-26: marcar V1 y H1 en la placa 1 → A cortada; deshacer → H1; reinicio → vacío; seq con hueco → error | Planificado |

### D. Persistencia (sesión R4-C)
| Id | Requisito | Prueba | Estado |
|---|---|---|---|
| R4-30 | Migración `0003_cortes` según §6.4; PB-1 y PB-2 la incluyen | `migraciones.test.ts` enmendada (con base) | Planificado |
| R4-31 | `cutEvents.append` atómico; dos `append` con el mismo `esperado` → uno solo pasa | TR4-31 en `contractErp.ts` (memoria y PostgreSQL) | Planificado |
| R4-32 | Aislamiento por carpintería: listar con otra carpintería no trae nada; FK con otro `tenant_id` falla | TR4-32 | Planificado |
| R4-33 | `setSvg` / `getSvg` ida y vuelta; trabajo anterior → `ausente`; `Job` sin cambios | TR4-33 | Planificado |
| R4-34 | Clase de almacén `svg` (zip o `image/svg+xml`) | TR4-34 en `contractFiles.ts` | Planificado |

### E. API (sesión R4-E)
| Id | Requisito | Prueba | Estado |
|---|---|---|---|
| R4-40 | `GET …/cortes` según §5.6 (ausente, error, guardado; placa ilegible; sin `OCL_CUT`) | TR4-40 | Planificado |
| R4-41 | `GET …/cortes/{placaId}` y `POST …/eventos` según §5.6, con todos los códigos de error | TR4-41 | Planificado |
| R4-42 | 401 sin sesión; 404 de otra carpintería igual que «sin enviar»; 403 `Origin` ajeno en el POST | TR4-42 | Planificado |
| R4-43 | El `sub` sale de la sesión; el de un cuerpo se ignora; el `sub` completo no sale en ninguna respuesta | TR4-43 | Planificado |

### F. Pantalla (sesión R4-F)
| Id | Requisito | Prueba | Estado |
|---|---|---|---|
| R4-44 | Rótulo «Orden propuesto» con la aclaración de §3.1 siempre visible | TR4-44 (render) | Planificado |
| R4-45 | Sin clases `blue-*` ni `sky-*` en `src/components/erp/cortes/` ni en `src/lib/cortes/vista.ts` | TR4-45 (estática) | Planificado |
| R4-46 | El SVG crudo nunca se incrusta (sin `dangerouslySetInnerHTML`, sin `<img src>` ni `<object>` del SVG) | TR4-46 (estática) | Planificado |
| R4-47 | Rótulo completo / `Cxx` / letra / sin rótulo según §6.5 | TR4-47 (puras de `vista.ts`) | Planificado |
| R4-48 | Marcar atenúa el corte y resalta el siguiente; pieza cortada atenuada con tilde; contador «N de M» | TR4-48 (render con datos del fixture) | Planificado |
| R4-49 | Mini-ficha con «Ver ficha» → `/erp/proyectos/{uuid}/visor/{qrId}`; sin código, sin enlace | TR4-49 | Planificado |
| R4-50 | «Sin SVG de placa»: con `ausente`, «Este envío no trae el diagrama de placas (SVG). El resto del proyecto funciona igual.»; con `error`, el mensaje; placa ilegible en su pestaña; el resto de `/erp` igual | TR4-50 | Planificado |
| R4-51 | 409 → la pantalla se actualiza y avisa «Otra persona marcó un corte: se actualizó la lista» | TR4-51 | Planificado |
| R4-52 | «Reiniciar» pide confirmación | TR4-52 | Planificado |
| R4-53 | Desde 360 px sin desborde horizontal; tema claro y oscuro | TR4-53 manual con captura (sesión R4-G) | Planificado |
| R4-54 | Flujo completo en el celular contra el ERP simulado | TR4-54 manual con capturas (sesión R4-G) | Planificado |

### G. No regresión
| Id | Requisito | Prueba | Estado |
|---|---|---|---|
| R4-60 | `/p/<qrId>` no cambia | S2A PB-14 y PB-15 en verde; `git diff main -- src/app/p` vacío | Planificado |
| R4-61 | Visor 3D e importador no cambian | Pruebas existentes en verde; `git diff main` vacío en `src/app/importar`, `src/app/prueba`, `src/importer`, `src/model`, `src/components/QrSheets.tsx` y en los componentes del visor | Planificado |
| R4-62 | `defDesdeModeloErp` y `defDesdeListadoErp` dan la misma salida después del refactor de `qrIdErp` | Pruebas existentes de `tests/erp/visor.test.ts` e `importador-csv.visor.test.ts` sin cambios, en verde | Planificado |
| R4-63 | Sin dependencias nuevas | R5 de `tests/eval/runner.test.ts` sin cambios; `git diff main -- package.json package-lock.json` vacío | Planificado |

### Trazabilidad
| Fuente | Requisitos |
|---|---|
| Maqueta 1 (placa con códigos) | R4-12, R4-13, R4-16, R4-47 |
| Maqueta 2 (check por corte) | R4-20 a R4-26, R4-48 |
| Maqueta 3 (contador, quién, registro, deshacer, reiniciar) | R4-31, R4-41, R4-48, R4-52 |
| Maqueta 4 (mini-ficha) | R4-17, R4-49, R4-62 |
| Maqueta 5 (sin SVG) | R4-02, R4-50 |
| Maqueta 6 (estilo) | R4-45, R4-53 |
| D-01 (orden) | R4-20 a R4-24, R4-44 |
| Enmienda IE-I19 a IE-I22 | R4-01 a R4-05, TIE-23 |
| Límites de alcance (`CLAUDE.md`) | R4-60 a R4-63 |

---

## 11. Plan de la Fase 2 (sesiones para Sonnet)

Reglas para todas las sesiones:
- Rama `r4-seccion-de-cortes`. Commits locales, sin push. Español rioplatense en código comentado y docs.
- Antes de escribir código: leer `CLAUDE.md`, `AGENTS.md`, **esta spec entera** y, si la sesión toca `src/app/`, `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md` y `05-server-and-client-components.md`.
- Todo lo que la sesión necesita está en esta spec: **no depende de la conversación de otra sesión.** Puede depender del **código** de una sesión anterior; si falta, se detiene y lo dice.
- Prueba primero (TDD): escribir la prueba del requisito, verla fallar, implementar.
- No tocar `src/engine/`, `src/pdf/`, `/p`, el visor ni el importador (R4-60 a R4-62). Sin dependencias nuevas.
- Al cerrar: `npm run typecheck`, `npm run lint`, `npm test` en verde (y con `TEST_DATABASE_URL` si toca la base); actualizar el estado de sus requisitos en el §10 con el criterio estricto, sumar una línea al §13 y un párrafo a `CLAUDE.md`.
- `src/lib/cortes/tipos.ts` es copia literal del §5.1. La crea la primera sesión que la necesite; si ya existe, tiene que ser idéntica.

Orden: A, B y C son independientes entre sí (en cualquier orden). D necesita C. E necesita A, B y C. F necesita E. G necesita F.

### Sesión R4-A — Lector de XML y parser de placa
- **Objetivo:** R4-10 a R4-18.
- **Crear:** `src/lib/cortes/tipos.ts`, `xml.ts`, `placa.ts`, `codigos.ts`; `tests/fixtures/cortes/` (`README.md`, `sintetico-placa-1.svg`, `sintetico-placa-2.svg`, `sintetico-listado.csv`, del §9); `tests/cortes/xml.test.ts`, `placa.test.ts`, `codigos.test.ts`, `puro.test.ts`.
- **Tocar:** `src/lib/erp/defErp.ts` (usar `qrIdErp`, sin cambiar la salida).
- **Leer como referencia** (sin mergear ni copiar el archivo): `git show proto-csv-opencutlist:src/proto-csv/svg.ts` y los SVG del gabinete.
- **Terminado:** TR4-10 a TR4-18 en verde; R4-62 en verde (`tests/erp/visor.test.ts` e `importador-csv.visor.test.ts` sin editar).

### Sesión R4-B — Orden propuesto y estado de los checks
- **Objetivo:** R4-20 a R4-26.
- **Crear:** `src/lib/cortes/orden.ts`, `estado.ts` (y `tipos.ts` si falta); `tests/cortes/orden.test.ts`, `estado.test.ts`.
- **Datos de prueba:** las tablas del §9 escritas como objetos `CortePlaca`/`PiezaPlaca` en la prueba (no necesita el parser).
- **Terminado:** TR4-20 a TR4-26 en verde; `estado.ts` y `orden.ts` entran en la prueba de pureza (TR4-18) si ya existe.

### Sesión R4-C — Persistencia
- **Objetivo:** R4-30 a R4-34.
- **Crear:** `db/migrations/0003_cortes.ts`.
- **Tocar:** `db/migrations/index.ts` (lista y `CUT_TABLES`/`ALL_TABLES`), `src/persistence/ports.ts` (`JobSvg`, `CutEventRepository`, `SecuenciaDeCortesDesactualizadaError`, `Persistence.cutEvents`, `JobRepository.setSvg/getSvg`), `src/persistence/rows.ts`, `mappersErp.ts`, `memory/`, `sql/`, `src/files/rules.ts` y `almacen.ts` (clase `svg`), `tests/persistence/contractErp.ts`, `contractFiles.ts`, `migraciones.test.ts`.
- **Reglas:** toda DDL de una prueba con base va dentro de `conDdlSerializado` (`tests/persistence/postgres.ts`). `0001` y `0002` no se editan.
- **Parada U-esquema-cortes:** antes de escribir el repositorio SQL, el equipo lee `0003_cortes` contra el §6.4.
- **Terminado:** TR4-31 a TR4-34 en verde contra memoria y contra PostgreSQL local descartable; PB-1 y PB-2 con `cut_event`.

### Sesión R4-D — Recepción de `svgPlacas`
- **Objetivo:** R4-01 a R4-05 y la enmienda del §7.
- **Antes:** decidir con el equipo cómo traer `5566d2a` (`test/svgplacas-tolerancia`). Recomendado: `git cherry-pick 5566d2a` al empezar la sesión y después enmendar TIE-23 como dice el §7. Si no se trae, se escriben TIE-23 y TIE-23f a TIE-23l desde cero con el §7.
- **Tocar:** `src/server/integracion/envio.ts`, `trabajos.ts`, `src/server/erp/config.ts` (`ERP_SVG_MAX_BYTES`), `src/server/erp/zip.ts` (solo si hace falta una función para listar `.svg`; `leerZip` ya alcanza), `.env.example`, `erp-simulado/` (blob del zip sintético, botón «Enviar sin SVG»), `tests/erp/trabajos.test.ts`, `tests/erp/simulado.test.ts`, `tests/helpers/erp.ts`; `docs/spec-integracion-erp-minima.md` (copiar el §7 como IE-I19 a IE-I22 v0.5).
- **Terminado:** TIE-1 a TIE-23l en verde; ningún cambio en `GET /api/trabajos/{uuid}`.

### Sesión R4-E — API de cortes
- **Objetivo:** R4-40 a R4-43.
- **Crear:** `src/server/integracion/cortes.ts` (funciones de `Request` a `Response` con dependencias inyectadas, como `api.ts`); rutas `src/app/api/erp/proyectos/[uuid]/cortes/route.ts`, `…/cortes/[placaId]/route.ts`, `…/cortes/[placaId]/eventos/route.ts`; `tests/erp/cortes.test.ts`.
- **Datos:** el trabajo y el zip sintético se cargan directo con los repositorios (`jobs`, `almacen.guardar(…, "svg")`, `jobs.setSvg`), sin pasar por la recepción.
- **Terminado:** TR4-40 a TR4-43 en verde; TIE-11 (cabeceras) sigue en verde para las rutas nuevas.

### Sesión R4-F — Pantalla
- **Objetivo:** R4-44 a R4-52.
- **Crear:** `src/app/erp/proyectos/[uuid]/cortes/page.tsx`; `src/components/erp/cortes/*` (§6.5); `src/lib/cortes/vista.ts`; `tests/erp/cortes.pantalla.test.ts` (render con el patrón de `tests/erp/importador-csv.gate.test.ts` y `fetch` simulado con las respuestas del §5.6 armadas con el fixture).
- **Tocar:** `src/components/erp/ProyectoErp.tsx` (sección «Cortes» con «Ver cortes»).
- **Terminado:** TR4-44 a TR4-52 en verde; R4-60 a R4-63 en verde.

### Sesión R4-G — Demostración (la hace una persona, no Claude Code)
- `npm run erp:simulado` y `ERP_MODO=simulado ERP_WEB_ORIGEN=http://localhost:4010 npm run dev`; anfitrión por `localhost` y, para el celular, por la red local (`dev:lan`).
- Recorrido con capturas fechadas: enviar con SVG → «Ver cortes» → placa 1 y 2 → marcar V1 y H1 (A atenuada con tilde) → mini-ficha → «Ver ficha» → volver → «Deshacer» → «Reiniciar» → dos pestañas marcando a la vez (409) → «Enviar sin SVG» (mensaje) → tema oscuro → 360 px.
- **Terminado:** R4-53 y R4-54 pasan a Demostrado (contra el ERP simulado, **declarado como simulado**).

---

## 12. Preguntas para Casa Mueble
Se suman a las consultas abiertas; numeración provisoria.

| Id | Pregunta | Afecta |
|---|---|---|
| R4-Q1 (76) | ¿Dónde va `svgPlacas` en el cuerpo, es string u objeto, trae `sha256` y `version`, y cómo se llaman los `.svg` del zip? ¿El nombre dice el material? | A-01 a A-06 |
| R4-Q2 (58) | ¿Nos pueden mandar un SVG de una placa real exportado con «mostrar cortes»? | A-02, A-11, «Demostrado» del parser |
| R4-Q3 (61) | ¿Cortan en el orden que se lee en el diagrama? ¿Quién define el orden? ¿Verticales primero? | D-01, A-10 |
| R4-Q4 (62) | ¿Qué espesor de sierra y qué refilado usan, y están configurados en OpenCutList? | A-11, A-12 |
| R4-Q5 (37) | ¿Quién marca los cortes, desde qué dispositivo, pueden marcar dos personas a la vez y hace falta saber quién fue? ¿El que corta tiene usuario del ERP? | A-14, A-16, A-17 |
| R4-Q6 (35) | ¿Qué formato quiere Gabriel? ¿Hace falta imprimirlo? | A-22 |
| R4-Q7 (36) | ¿Planilla por placa o por material? | A-21 |
| R4-Q8 | ¿Les sirve el check por corte, o prefieren marcar piezas? | D-02 |

---

## 13. Riesgos
- **El SVG de Casa Mueble puede no ser como el del gabinete** (A-02): el perfil (`PERFIL_OCL_7_1`) y el lector acotado lo absorben si cambian los nombres de grupo; si cambia la estructura, hay que tocar `placa.ts`. Mitigación: R4-Q2.
- **Lector de XML propio:** superficie de parseo. Mitigación: subconjunto cerrado, topes, prueba de equivalencia con jsdom y rechazo de todo lo que no es el subconjunto (§6.3).
- **Material no inferible** (dos materiales con las mismas letras y medidas): la placa se ve igual, sin códigos ni enlaces a fichas. Mitigación: R4-Q1.
- **Cookie de terceros en el iframe:** riesgo ya conocido de la integración (spec del ERP §9); R4 no lo agrava.
- **Checks perdidos en un envío nuevo** (A-13): un reenvío arranca de cero. Mitigación: R4-Q5; la alternativa de heredar por sha256 de la placa es barata.

## 14. Historial
- **01/12/2026, v0.1:** Fase 1, solo spec. Relevamiento (§2), contradicciones (§3), decisiones (§4), contratos (§5), diseño (§6), enmienda de IE-I19 a IE-I22 y TIE-23 (§7), fixture sintético (§9), requisitos con estado (§10, todos Planificados) y plan de la Fase 2 (§11).
