# Spec — R4: sección de cortes dentro del iframe del ERP

Versión 0.3 · 07/12/2026 · Estado: **v0.2 aprobada por el equipo el 04/12/2026** (con las tres correcciones del §14); la v0.3 suma **D-R4-5, decisión del equipo del 07/12**, y las enmiendas de texto de la revisión de R4-A y R4-B (§14); el 10/12, las enmiendas del §6.5 de la sesión R4-F (decisiones del equipo y precisiones, §14). El estado del código está en el §10. Sobre la v0.1 (01/12) aplica **D-R4-1 a D-R4-4, decisiones del equipo confirmadas el 04/12** (§3), los 9 puntos abiertos de la revisión (§2.1) y los menores. Cambios en el §14.
Rama: `r4-seccion-de-cortes` (desde `main`, `d29a7b1`). Sin push.
Antecedentes: `docs/spec-esquema-pdf.md` §9 (supuesto provisorio de R4), `docs/spec-integracion-erp-minima.md` (v0.3 en esta rama; §12 e IE-I19 a IE-I22 solo en la rama local `test/svgplacas-tolerancia`, commit `5566d2a`, borrador v0.4), `docs/spec-s2-base-de-datos.md`, `docs/modelo-de-datos.md` (entidad 13 y regla 5), `docs/spec-importador-csv-envio.md`, spike `proto-csv-opencutlist` (`src/proto-csv/svg.ts`, `PlacaView.tsx`, `docs/spec-proto-csv-ocl.md` §4.4), fixture del gabinete `tests/fixtures/csv-ocl/gabinete/`.
Maqueta: la describe el pedido del 01/12 (§1.2). El archivo no está en el repo (`docs/maquetas/` está vacía).

> Regla de lectura: lo que no está confirmado por Casa Mueble se marca **ASUMIDO** (reversible) o **ABIERTO** (pregunta). **D-R4-1 a D-R4-4 (04/12) y D-R4-5 (07/12) son decisiones del equipo, no supuestos**; de ellas solo queda ASUMIDO lo que depende de Casa Mueble: qué significa «vertical» (consulta 61) y si el taller marca el refilado y con qué ancho (R4-Q8 y R4-Q4). Ningún número de esta spec sale de un mueble real salvo las medidas finales de C01 (980 × 550 mm, Blanco Nature 18 mm) y de C07 (gola 404 × 36 mm). Todo lo demás es del gabinete de prueba del equipo o del fixture sintético, y se dice cuál.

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

### 2.1 Verificaciones de la v0.2 (04/12)
Leídas en el repo (`b1dd08b`) y medidas con un script descartable, fuera del repo, que aplica las reglas de §5.2 a §5.4.

| # | Pregunta | Qué se encontró | Consecuencia |
|---|---|---|---|
| V1 | ¿El grupo de piezas se busca por `id` exacto o por prefijo? | **Exacto.** El contenedor es `<g id="OCL_PART">`, hijo directo de `<svg>` (`tests/fixtures/csv-ocl/gabinete/diagrama-blanco18.svg:8`; `diagrama-canto.svg:8`). `OCL_PART___X` es el `id` de **cada pieza**, y hay dos formas: (a) `<g id="OCL_PART___A">` con un `<path id="OCL_PART____0_000Z">` y un `<text>` adentro (`diagrama-blanco18.svg:9-12`); (b) `<rect id="OCL_PART___A">` y su `<text>` **sueltos y hermanos**, hijos directos de `OCL_PART`, sin `<g>` por pieza (`diagrama-canto.svg:9-10`). Los `id` se repiten (`diagrama-blanco18.svg:17` y `:21`). | §5.5: `id` exacto. Un prefijo tomaría también cada pieza. El fixture de la v0.1 (`<g>` con `<rect>` adentro) no existe en ningún SVG de OpenCutList visto: se corrige (§9), con una placa de cada forma. |
| V2 | ¿Los cortes salen partidos en tramos colineales? | **En el gabinete, no.** Hay un solo par colineal: las verticales en x = 709,7, de y 815,2 a 1214,9 (`diagrama-blanco18.svg:34`) y de 1217,9 a 1617,6 (`:35`). Entre las dos hay **3,0 mm** de hueco y pasa la horizontal y = 1214,9 (`:32`): son dos cortes reales, uno por pieza C. No hay tramos que se toquen a ±0,1 mm ni que se superpongan. | No se unifican tramos. Con la tolerancia de 3,5 mm (A-11) se unirían por error esos dos cortes: cualquier unificación futura usa `toleranciaPiezaMm`. Se detecta y se avisa (A-24, R4-19). |
| V3 | ¿La cookie de sesión viaja a `/api/erp/…`? | **Sí.** El servidor manda `ucp_sesion` **dos veces**, con `Path=/erp` y con `Path=/api/erp` (`src/server/integracion/http.ts:8` y `:11-14`; prueba en `tests/erp/sesion.test.ts:29`). `/listado` autentica con esa cookie: `getListado` → `trabajoConModelo` → `exigirSesion` → `leerSesion` (`src/server/integracion/api.ts:202-203`, `:164-175`, `:121-124`; `sesion.ts:76-81`). | No hay nada que cambiar: las rutas nuevas cuelgan de `/api/erp` (§5.6). El registro del Estado que decía solo `Path=/erp` está incompleto. |
| V4 | ¿`leerZip` corta al descomprimir? | **Sí.** Antes de inflar cada entrada suma el tamaño declarado y corta si pasa `maxBytes` (`src/server/erp/zip.ts:101-102`), e infla con `maxOutputLength` = tamaño declarado (`:113`), así que una entrada que miente falla. Con prueba (`tests/erp/simulado.test.ts:55-58`). | La memoria queda acotada por `ERP_SVG_MAX_BYTES`, que es a la vez tope del zip y de **todo** lo descomprimido. El tope de 2 MB por `.svg` se aplica después de inflar, pero ya dentro de esa cota: limita el parseo, no la memoria (A-09). `zip.ts` no se toca. |
| V5 | Números del gabinete y A-12 | 10 cortes, 11,3171 m, niveles 3 / 4 / 3, **iguales con y sin** apoyo en el borde. En el fixture sintético el apoyo en el borde sí es necesario: sin él, los cortes de nivel 2 y 3 quedan en `null`. Las tablas del §9 (niveles, orden y cortes por pieza) coinciden con el cálculo. | A-12 se mantiene. |
| V6 | ¿De dónde sale el conjunto de códigos del qrId? | El visor lo calcula con todas las filas del listado del trabajo (`src/lib/erp/defErp.ts:133-136` y `:139`); sin listado, con todos los códigos del .dae (`:62-64`). | `todosLosCodigos` = todos los códigos del listado, no los de la placa (§5.5, TR4-17). |
| V7 | ¿El check por corte sale solo de la maqueta? | No: el resumen de las notas del 15/10 ya dice «marca un check **por corte realizado**» y «puede hacerse desde la optimización o desde el listado» (`docs/contexto-casa-mueble-pdf.md:61-65`). | D-02 se apoya también en ese dato. |

---

## 3. Contradicciones resueltas

### 3.1 Orden de cortes (D-01, corregida por D-R4-1)
- **Dato de Casa Mueble** (notas del 15/10; R4 confirmada el 20/10): «se hacen primero los cortes verticales que cruzan toda la placa». No es una hipótesis del equipo, como decía la v0.1.
- **Lo no confirmado es qué significa «vertical»**: puede ser la posición de la placa en la sierra o la dirección en el dibujo. Según la revisión del equipo, en los PDF del segundo fixture los cortes que cruzan toda la placa son **horizontales en el dibujo** (dato de la revisión; no se volvió a medir en esta sesión). Con una sierra vertical, «vertical» probablemente es de la máquina. Tampoco están confirmados el resto del orden, quién lo define, el espesor de sierra ni el refilado (consultas 61 y 62).
- El Documento funcional (externo al repo, citado por el equipo) dice que el prototipo muestra los cortes como lectura geométrica sin presentarlos como orden de corte.
- **Decisión del equipo (D-R4-1, 04/12).** Queda ASUMIDO solo que «los que cruzan toda la placa» valga para las dos direcciones del dibujo, hasta saber qué significa «vertical» (consulta 61):
  1. El orden usa lo confirmado: **primero los cortes que cruzan toda la placa** (nivel 1), en cualquiera de las dos direcciones; después, por nivel. La dirección en el dibujo **no es criterio**: dentro de un nivel se desempata por coordenada y `corteId` (§5.3), sin significado de taller.
  2. Es una función pura y reemplazable, `ordenarCortes()` (R4-20 a R4-24), con versión (`ORDEN_VERSION = "orden-propuesto/1"`). Cambiarla no toca el parser, la base ni la API.
  3. La UI lo rotula siempre **«Orden propuesto»** y **nunca dice «vertical» ni «horizontal»** (R4-44). Un corte se nombra por su posición en el dibujo (§6.5).
  4. El check **registra** lo que se cortó; no impone la secuencia: se puede marcar cualquier corte en cualquier orden (R4-41). «El siguiente» es una sugerencia visual.
  5. El identificador de un corte sale de su geometría (`corteId`, §5.1), no de su posición en el orden: cambiar `ordenarCortes()` nunca invalida los checks guardados (R4-24).
- **Alternativa a evaluar, sin implementar:** recorrido por franjas (terminar una franja antes de pasar a la siguiente), más parecido al trabajo real. Sería otra `EstrategiaOrden`. No se implementa sin respuesta a la consulta 61.

### 3.2 Unidad del check (D-02)
- Antes (modelo de datos, RP10, S6-D12): un check por pieza física por tablero, sin orden.
- Maqueta y notas del 15/10 («un check por corte realizado», V7): un check por **corte** (línea de `OCL_CUT`); la pieza queda «cortada» cuando lo están todos los cortes que la delimitan, salvo los de borde (D-R4-5, §3.7 y §5.4).
- **Resolución (ASUMIDO, reversible):** un check por corte. Lo que sigue sin confirmar es que cada línea del SVG sea un corte para el taller. La pieza cortada se **deriva** de los cortes; no se guarda aparte. Si Casa Mueble responde que quieren el check por pieza (consulta 37, CA-15), se cambia la UI: los eventos por corte siguen sirviendo.

### 3.3 Pedidos del 15/10 que faltaban (D-R4-2, decisión del equipo, 04/12)
- **Medidas a la vista:** «que se vean las medidas de las piezas» (notas del 15/10, citadas en la revisión). Cada pieza muestra sus medidas en la placa, no solo en la mini-ficha (A-23, R4-55).
- **Check desde el diagrama o desde el listado:** tocar una línea de corte la marca o la desmarca; tocar una pieza abre la mini-ficha (A-25, R4-56).
- **«Usar toda la pantalla de ser posible»** (ídem): en celular la placa ocupa el ancho completo y la lista va debajo (R4-57).

A-23 (qué medida se escribe) y A-25 (cómo se reparte el toque entre corte y pieza) son precisiones de esta spec, no parte de la decisión: **a revisar**.

### 3.4 Uso simultáneo (D-R4-3, decisión del equipo, 04/12)
`marcar` y `desmarcar` son por corte y no se pisan entre cortes distintos: no exigen `base`. `deshacer` y `reiniciar` dependen del estado completo y sí la exigen (A-16, §5.6). Dos personas marcando cortes distintos a la vez nunca ven un error. Si una marca y otra desmarca **el mismo** corte, vale la última que llegó al servidor; las dos acciones quedan en el registro.

### 3.5 Identidad de la placa (D-R4-4, decisión del equipo, 04/12)
- `placaId` = `<sha256 del .svg>-<posición>`: sha256 en hexadecimal minúscula de los bytes del `.svg` (no del zip) y posición 1-based entre los `.svg` del zip, en orden binario de nombres (la ruta completa dentro del zip). Un `.svg` suelto es la posición 1.
- Dos `.svg` idénticos son **dos placas**, cada una con sus checks.
- En la base van en dos columnas, `sheet_sha256` y `sheet_position`, y el único de `cut_event` es (`tenant_id`, `job_id`, `sheet_sha256`, `sheet_position`, `seq`) (§6.4).
- La lectura de un SVG se memoiza por sha256 (§5.6): dos placas idénticas se leen una sola vez.

### 3.6 Enlace a la ficha (D-07)
El pedido dice «enlace a la ficha existente `/p/<qrId>`». Por H3 y H4, dentro del iframe el enlace va a `/erp/proyectos/{uuid}/visor/<qrId>`, que muestra la misma ficha. **ASUMIDO.** Alternativa descartada: abrir `/p/<qrId>` en otra pestaña (con un mueble del ERP da 404).

### 3.7 Corte de borde (D-R4-5, decisión del equipo, 07/12)
- Un corte paralelo a un borde de la placa es **de borde** (refilado) si ninguna pieza cae entre él y ese borde **y** está a no más de `holguraNivel1Mm` de ese borde (§5.4).
- Se puede marcar, entra en el orden propuesto y cuenta en «N de M cortes», pero **no cuenta para que una pieza quede «cortada»**. En la lista se lee «Corte `<n>` · junto al borde» (§6.5).
- Motivo: en el gabinete, `v:7.0` y `h:7.0` delimitan todas las piezas que dan a esos bordes; sin la regla, ninguna se tilda si no marcan el refilado.
- **Solo el refilado.** El corte que separa el sobrante sigue contando: sin la condición de los `holguraNivel1Mm`, `v:809.5` del gabinete (a su derecha solo hay sobrante) sería de borde y la pieza A quedaría «cortada» sin haber hecho el corte que le da el ancho. El equipo eligió esta regla el 07/12 al detectarse la contradicción.
- Regla geométrica sin números nuevos: usa `toleranciaContactoMm` y `holguraNivel1Mm` (A-11).
- **ASUMIDO** hasta R4-Q8 y R4-Q4: que el taller no siempre marca el refilado y que el refilado no pasa de 30 mm.

---

## 4. Decisiones ASUMIDAS y preguntas abiertas

Las filas que citan D-R4-1 a D-R4-5 aplican una decisión del equipo; el resto es ASUMIDO.

| Id | Tema | Decisión (ASUMIDO salvo D-R4-x, reversible) | Alternativa | Se confirma con |
|---|---|---|---|---|
| A-01 | Forma de `svgPlacas` | Campo de primer nivel del cuerpo de `POST /api/trabajos`. Se aceptan: ausente o `null` (sin SVG); **string** con una URL; **objeto** `{url, nombre?, version?, sha256?}` como `modelo` y `csv`. Otra forma: el envío sigue, SVG en `error` (`forma-no-reconocida`) | Exigir la forma de objeto y responder 400 si no | Consulta 76 (sin enviar) |
| A-02 | Contenido | La URL apunta a un **zip** con un `.svg` por placa (lo informado el 24/11). También se acepta un `.svg` suelto (bytes que empiezan con `<?xml` o `<svg`, tras un BOM opcional). Del zip se toman las entradas que terminan en `.svg` (sin distinguir mayúsculas), ordenadas por nombre en orden binario; el resto se ignora. Formato de cada SVG: el de OpenCutList 7.1.0 (H1) | Nombres fijos por placa (`placa-1.svg`…) | Consulta 76 |
| A-03 | Nombre del archivo | Solo se muestra («Placa 1 · `<nombre sin .svg>`»). No se interpreta: el material sale de la geometría (A-04) | Material en el nombre del archivo | Consulta 76 |
| A-04 | Material de cada placa | El SVG no dice su material (H1). Se **infiere**: es el único material del CSV en el que cada letra de la placa tiene una fila con esa letra cuyas crudas (o finales, si faltan) coinciden con la caja de la pieza ±0,1 mm en alguna de las dos orientaciones. Ninguno o más de uno: material `null`, piezas rotuladas con su letra y aviso | Pedir el material en el nombre o en el objeto | Consulta 76 |
| A-05 | `version` | Se guarda si viene (entero ≥ 1); no se usa para nada más | — | Consulta 76 |
| A-06 | Integridad | Con `sha256`, se verifica. Con string (sin `sha256`), se calcula y se guarda; se anota «sin verificar» en el mensaje del SVG | Rechazar el string | Consulta 76 |
| A-07 | El SVG nunca hace fallar el envío | Descarga, sha256, zip o tamaño mal: el trabajo sigue `success` si el modelo y el CSV están bien; el SVG queda `error` con la causa, que se ve solo en la sección Cortes y **termina siempre con «Volvé a enviar el proyecto desde el ERP.»**: repetir el mismo `envioUuid` de un `success` no lo baja (idempotencia, IE-I15); hace falta un envío nuevo. Una falla de red o 5xx del SVG **no** da 503 | 503 (reintentable) ante red caída; 422 ante sha256 malo | Decisión del equipo |
| A-08 | URL fuera de `ERP_BLOB_ORIGENES` o `http` | No se descarga (evita SSRF) y el SVG queda `error` (`url-rechazada`); el envío sigue 201 | 400 `url-rechazada` para todo el envío, como TIE-15 | Decisión del equipo |
| A-09 | Topes | `ERP_SVG_MAX_BYTES` (nueva variable; por defecto 5 MB): vale para el archivo descargado (zip o SVG suelto) **y** para la suma de todo lo que el zip descomprime, incluidas las entradas que no son `.svg` (así funciona `leerZip`, V4). Además: hasta 50 placas por envío, hasta 2 MB por `.svg` descomprimido y hasta 20.000 elementos XML por SVG. Mismo `ERP_TIMEOUT_MS`. Referencia: el SVG del gabinete pesa 3,3 KB | Un tope aparte para lo descomprimido (cambiaría `zip.ts`) | U-erp-real |
| A-10 | Orden propuesto (D-R4-1) | Por nivel geométrico: primero los cortes que cruzan toda la placa (dato del 15/10). Dentro del nivel, desempate neutral por coordenada y `corteId` (§5.3). La dirección no es criterio | Recorrido por franjas (§3.1); por orden de documento; sin orden | Consultas 61 y 62 |
| A-11 | Tolerancias geométricas | `toleranciaContactoMm = 3,5` y `holguraNivel1Mm = 30`, del spike (H2), medidas en la configuración de OpenCutList del gabinete del equipo. **No son el espesor de sierra ni el refilado de Casa Mueble**; son parámetros con valor por defecto | Calibrar con un SVG de Casa Mueble | Consultas 58 y 62 |
| A-12 | Borde de la placa | El borde cuenta como apoyo de nivel 0 para los niveles (§5.2): un corte sin refilado que nace en el borde tiene nivel. En el gabinete no cambia nada (niveles 3 / 4 / 3, verificado: V5) | Sin apoyo en el borde (el spike) | Consulta 62 |
| A-13 | A quién pertenecen los checks | Al **trabajo** (`job`) y a la **placa**, identificada por el sha256 del `.svg` y su posición en el zip (`placaId` = `<sha256>-<posición>`, D-R4-4). Dos `.svg` idénticos del mismo envío no comparten checks. Un envío nuevo arranca de cero; los checks del anterior quedan en la base y en el registro, sin mostrarse | Heredarlos si el sha256 de la placa coincide | Consulta 37 |
| A-14 | Quién cortó | Se guarda siempre el `sub` de la sesión del ERP (sale de la cookie, nunca del cuerpo). Además, un **nombre visible opcional** que escribe quien marca («¿Quién corta?»), guardado en el navegador (`localStorage`, clave `ucp:cortes:nombre`) y enviado con cada evento (≤ 60 caracteres). Sin nombre se muestra «Usuario del ERP ···`<últimos 4 del sub>`» | Selección de una lista de operarios (no existe la lista; S6, CA-4); pedir el nombre al ERP en `erp:sesion` (no está en el contrato) | Consulta 37 |
| A-15 | Dónde se guardan los checks | En la base, como **eventos que se agregan** (regla 5 del modelo de datos): tabla `cut_event`, migración nueva `0003_cortes`. Sin `DATABASE_URL`, en memoria (como el resto de la integración) | `localStorage` (no es compartido); Blob (sin transacciones) | Decisión del equipo |
| A-16 | Uso simultáneo (D-R4-3) | `marcar` y `desmarcar` no llevan `base`: el servidor lee los eventos, agrega el suyo con la `seq` siguiente y, si otro se adelantó (`cut_event_seq_uq`), relee y reintenta (hasta 5 veces). Idempotentes: si el corte ya está como se pide, 200 sin evento. `deshacer` y `reiniciar` exigen `base` (la `seq` que vio el cliente): si no coincide, 409 con el estado nuevo. La pantalla se actualiza con cada respuesta, al volver a tener foco y con «Actualizar». Sin sondeo periódico | `base` en todas las acciones (v0.1: daba 409 a dos personas marcando cortes distintos); sondeo cada 15 s; SSE | Consulta 37 |
| A-17 | «Deshacer» | Revierte el último corte marcado que siga hecho en esa placa, lo haya marcado quien lo haya marcado; el evento nuevo registra quién deshizo. No deshace un «Reiniciar» | Solo los propios | Consulta 37 |
| A-18 | «Reiniciar» | Pide confirmación y agrega un evento `reinicio`: todos los cortes de la placa quedan sin hacer. El registro conserva todo | Borrar los eventos (prohibido por la regla 5) | — |
| A-19 | Celular | `< 640 px` (corte `sm` de Tailwind): rótulo `Cxx`; `≥ 640 px`: código completo. Se resuelve con clases CSS, sin leer el ancho en JS | — | — |
| A-20 | Cómo se lee el SVG | Lector de XML acotado, escrito a mano, puro, en `src/lib/cortes/` (§6.3, opción 2). Corre en el servidor | Ver §6.3 | Decisión del equipo |
| A-21 | Planilla por placa o por material | Una pestaña por placa (como el SVG), con un total por envío arriba | Agrupar por material | Consulta 36 |
| A-22 | Formato para Gabriel | El de la maqueta; no hay versión impresa | Planilla imprimible | Consulta 35 |
| A-23 | Medidas sobre la placa (D-R4-2) | Las **finales** del CSV, L × A, sin reordenar («se usa Finales», 20/10), las mismas de la ficha. Sin código: la caja del SVG con un decimal. La mini-ficha suma «En la placa: …» con la caja del SVG, que es la medida de corte (cruda: descuenta el canto; en el gabinete, C03 mide 800 final y 799,56 en la placa). Con la pieza **rotada** en la placa (`rotada: true`) se sigue mostrando L × A tal como dice el CSV, sin invertirlas para que coincidan con el dibujo: es la misma medida de la ficha y de la etiqueta | Mostrar la medida de corte en el dibujo | R4-Q10 |
| A-24 | Cortes partidos en tramos | No se unifican: no pasa en el gabinete (V2). Si dos tramos colineales se tocan o se superponen a ±`toleranciaPiezaMm` y ningún corte perpendicular pasa de lado a lado por la unión, la placa lleva un aviso; siguen siendo dos checks | Unificarlos en un solo corte | Primer SVG de Casa Mueble (consulta 58) |
| A-25 | Tocar el diagrama (D-R4-2) | Corte más cercano a ≤ 22 px del toque (zona de 44 px). Dentro de una pieza esa distancia baja a ¼ de su lado menor en pantalla si es menos de 22 px: sin ese límite, en un celular las zonas de los cortes taparían las piezas (en el gabinete a 360 px, una pieza de 400 mm mide 51 px de alto). Regla en §6.5 | Prioridad total del corte (piezas chicas imposibles de tocar); un botón de modo «marcar / ver pieza» | Prueba en celular (R4-G) |
| A-26 | Dos `.svg` idénticos en el zip (D-R4-4) | Dos placas con checks propios (§3.5). Precisión ASUMIDA: si el zip trae dos entradas con el mismo nombre, se desempata por su orden en el zip | Rechazar el duplicado con aviso (descartada: perdería una placa a cortar) | R4-Q9 |
| A-27 | SVG que no es una placa | Un SVG **sin `OCL_CUT` y con alto ≤ 100 mm** (`ALTO_MAX_CANTO_MM`) es un diagrama de tira de canto (el del gabinete mide 75000 × 22): se muestra como «Diagrama de canto: no es una placa», sin dibujo, checks ni mini-ficha, y **no cuenta en el total** del envío (ni placas ni cortes). Un SVG sin `OCL_CUT` y más alto sigue siendo una placa con el aviso de «mostrar cortes» | Mostrarlo como placa sin cortes; descartarlo sin aviso | R4-Q1 |
| A-28 | Corte de borde (D-R4-5) | De borde = paralelo a un borde, sin piezas entre él y ese borde y a ≤ `holguraNivel1Mm` de ese borde (§5.4). No cuenta para dar una pieza por cortada. ASUMIDO: «entre él y ese borde» mira toda la placa de ese lado, no solo el tramo del corte; una pieza delimitada únicamente por cortes de borde no queda «cortada» | Que todo corte cuente; que también sea de borde el que separa el sobrante (descartada, §3.7) | R4-Q8 y R4-Q4 |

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

/** Una placa dentro de un envío (D-R4-4). */
export interface RefPlaca {
  /** sha256 de los bytes del .svg: 64 caracteres hexadecimales en minúsculas. */
  sha256: string;
  /** 1-based, en el orden binario de nombres del zip; 1 si el .svg vino suelto. */
  posicion: number;
}

export interface EventoCorte {
  placa: RefPlaca;
  /** 1, 2, 3… por (trabajo, placa.sha256, placa.posicion), sin huecos. */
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
  /** corteId → quién y cuándo lo marcó: el PRIMER `hecho` desde que el corte quedó sin hacer (§5.4). */
  hechos: Record<string, MarcaCorte>;
}

/** Una estrategia de orden: recibe los cortes y devuelve sus corteId, todos, sin repetir. */
export type EstrategiaOrden = (cortes: readonly CortePlaca[]) => string[];
```

**`PiezaPlaca.indice`** cuenta **solo las piezas legibles**: 0, 1, 2… en orden de documento. Una forma ilegible (`piezasIlegibles`) no ocupa número.

**`placaIdDe(ref)`** y **`leerPlacaId(texto): RefPlaca | null`** (en `placa.ts`, puras): `<sha256>-<posición>` y su inversa, que solo acepta `/^[0-9a-f]{64}-([1-9]|[1-4][0-9]|50)$/` (hasta 50 placas, A-09).

**`corteIdDe(c)`** (en `placa.ts`): con `f(n) = n.toFixed(1)` (redondeo a 0,1 mm, como el SVG):
- vertical: `v:<f(x medio)>:<f(min y)>-<f(max y)>` → `v:982.0:0.0-1200.0`;
- horizontal: `h:<f(y medio)>:<f(min x)>-<f(max x)>`;
- oblicua: `o:<f(xa)>,<f(ya)>-<f(xb)>,<f(yb)>`, con (xa, ya) el extremo menor por (x, y).
Dos líneas con el mismo `corteId` son el mismo corte (se unifican y se cuentan en `cortesUnificados`). Dos tramos colineales distintos **no** se unifican (A-24).

### 5.2 Niveles (lectura geométrica, ASUMIDO A-11 y A-12)
- Eje: horizontal si |y1 − y2| ≤ `toleranciaPiezaMm`; vertical si |x1 − x2| ≤ `toleranciaPiezaMm`; si no, oblicua (nivel `null`).
- Nivel 1: el largo es ≥ la medida de la placa en su eje − `holguraNivel1Mm`.
- Un extremo **se apoya** en: (a) un corte perpendicular ya leído, si está a ≤ `toleranciaContactoMm` de su línea y dentro de su extensión ± esa tolerancia; o (b) el borde de la placa perpendicular a él (x ≤ t o x ≥ W − t para una horizontal; y ≤ t o y ≥ H − t para una vertical), con nivel 0.
- Por pasadas: un corte sin nivel cuyos **dos** extremos se apoyan toma `1 + max(apoyo de menor nivel de cada extremo)`. Los apoyos de una pasada son los cortes que ya tenían nivel **al empezar** esa pasada (foto fija: así el resultado no depende del orden del documento). Se repite hasta que una pasada no cambie nada. Lo que queda sin apoyo: `null`.

### 5.3 Orden propuesto (`src/lib/cortes/orden.ts`)
```ts
export const ORDEN_VERSION = "orden-propuesto/1";
export const ordenPorNiveles: EstrategiaOrden;
/** La estrategia vigente. Cambiarla = reemplazar esta línea y subir ORDEN_VERSION. */
export const ordenarCortes: EstrategiaOrden = ordenPorNiveles;
```
Claves, en este orden: nivel ascendente (`null` al final); coordenada fija ascendente (x de una vertical, y de una horizontal; en una oblicua, `xa`), **sin distinguir el eje**; inicio ascendente (min y de una vertical, min x de una horizontal; en una oblicua, `ya`); `corteId` en orden binario. Total y determinista. «Vertical» y «horizontal» son acá direcciones del dibujo: nombres internos del código, que la pantalla no muestra.

Gabinete (el único dato que distingue esta regla de «verticales primero», porque tiene cortes de nivel 1 en las dos direcciones): `v:7.0:0.0-2070.0`, `h:7.0:10.0-2800.0`, `v:809.5:10.0-2070.0`, `h:409.5:10.0-809.5`, `h:812.2:10.0-809.5`, `h:1214.9:10.0-809.5`, `h:1617.6:10.0-809.5`, `v:709.7:815.2-1214.9`, `v:709.7:1217.9-1617.6`, `v:773.7:412.5-812.2`.

### 5.4 Pieza ↔ cortes y estado (`src/lib/cortes/estado.ts`)
```ts
/** Cortes que delimitan la pieza: corren a lo largo de uno de sus 4 lados. */
export function cortesDePieza(p: PiezaPlaca, cortes: readonly CortePlaca[], tol: number): string[];
export function plegarEventos(eventos: readonly EventoCorte[]): EstadoPlaca;
export function siguienteCorte(orden: readonly string[], estado: EstadoPlaca): string | null;
/** Cortes de borde (D-R4-5): el refilado. `piezas` son todas las de la placa. */
export function cortesDeBorde(piezas: readonly PiezaPlaca[], cortes: readonly CortePlaca[], placa: { anchoMm: number; altoMm: number }, p: ParametrosPlaca): string[];
/** Índices de las piezas con al menos un corte que las delimita y no es de borde, y todos esos hechos. */
export function piezasCortadas(piezas: readonly PiezaPlaca[], cortes: readonly CortePlaca[], estado: EstadoPlaca, placa: { anchoMm: number; altoMm: number }, p: ParametrosPlaca): number[];
/** El corteId que revierte «Deshacer» (A-17); null si no hay ninguno. */
export function objetivoDeshacer(eventos: readonly EventoCorte[]): string | null;
```
- En `cortesDePieza`, `tol` = `toleranciaContactoMm` (A-11). Un corte vertical delimita la pieza si su x está a ≤ `tol` de `p.x` o de `p.x + p.ancho` y su tramo en y cubre al menos la mitad del alto de la pieza (horizontal: lo mismo con y, `p.alto` y el ancho). Oblicuas: nunca. **ASUMIDO.**
- `plegarEventos`: en orden de `seq`. `hecho` marca el corte si está sin hacer; **si ya estaba hecho se ignora y queda la primera marca** (quien lo cortó de verdad). `deshecho` desmarca (si no estaba hecho, se ignora). `reinicio` vacía. Después de un `deshecho` o un `reinicio`, el próximo `hecho` es una marca nueva. La API no guarda repetidos (§5.6); la regla hace que la función esté definida igual. Recibe los eventos de **una** placa: lanza `SecuenciaDeEventosInvalidaError` si las `seq` no son 1..n o si hay eventos de más de una `placa`.
- Una pieza sin cortes que la delimiten nunca queda «cortada» (se muestra «sin cortes asociados» en la mini-ficha).
- **Cortes de borde (D-R4-5, A-28):** `cortesDeBorde` devuelve los `corteId` de borde de una placa. Con `t` = `toleranciaContactoMm`, `h` = `holguraNivel1Mm` y una placa de `W` × `H`, un corte vertical en x = c es de borde si (c ≤ `h` y ninguna pieza tiene `p.x` < c − `t`) o (`W` − c ≤ `h` y ninguna tiene `p.x + p.ancho` > c + `t`). Uno horizontal, lo mismo con y, `p.alto` y `H`. Los límites son inclusivos. Oblicuas: nunca. Necesita **todas** las piezas de la placa.
- `piezasCortadas` **excluye los cortes de borde**: una pieza queda «cortada» cuando tiene al menos un corte que la delimita y no es de borde, y todos esos están hechos. `cortesDePieza`, `siguienteCorte`, `objetivoDeshacer` y el contador no cambian.
- En el gabinete son de borde `v:7.0:0.0-2070.0` y `h:7.0:10.0-2800.0`, y ningún otro (`v:809.5` y `h:1617.6` separan el sobrante, lejos del borde).
- `objetivoDeshacer`: entre los cortes hechos en el estado plegado, el de la marca vigente con mayor `seq`. Un `hecho` repetido no cuenta: con V1 (1), H1 (2), V1 repetido (3), deshace H1.

### 5.5 Lector de XML y parser (`src/lib/cortes/xml.ts`, `placa.ts`, `codigos.ts`)
```ts
export interface NodoXml { nombre: string; atributos: Record<string, string>; hijos: NodoXml[]; texto: string }
export type LecturaXml = { ok: true; raiz: NodoXml } | { ok: false; motivo: "svg-ilegible" | "xml-no-soportado" | "demasiado-grande" };
export function leerXmlAcotado(texto: string, topes?: { maxElementos: number; maxProfundidad: number }): LecturaXml; // 20000, 64

export const PERFIL_OCL_7_1 = { piezas: "OCL_PART", cortes: "OCL_CUT" } as const; // un SVG de Casa Mueble distinto = otro perfil
export function leerPlaca(bytes: Uint8Array, p?: ParametrosPlaca, perfil?: typeof PERFIL_OCL_7_1): LecturaPlaca;

export function asignarCodigos(lectura: Extract<LecturaPlaca, { ok: true }>, filas: readonly FilaParaPlaca[], tol: number): AsignacionPlaca;
export function filasParaPlaca(piezas: readonly CsvPiece[]): FilaParaPlaca[]; // de src/lib/csv-ocl/parse.ts
/** Diagrama de tira de canto, no una placa (A-27): sin OCL_CUT y alto ≤ ALTO_MAX_CANTO_MM. En placa.ts. */
export const ALTO_MAX_CANTO_MM = 100;
export function esDiagramaCanto(lectura: Extract<LecturaPlaca, { ok: true }>): boolean;
/** Pares de tramos colineales que podrían ser un solo corte partido (A-24). En placa.ts; no cambia los cortes. */
export function tramosContiguos(cortes: readonly CortePlaca[], tol: number): [string, string][];
```
**Dónde están las piezas (V1):** el contenedor es el `<g>` hijo directo de `<svg>` cuyo `id` es **exactamente** `perfil.piezas`; el de los cortes, igual con `perfil.cortes`. No se busca por prefijo. Adentro se toman, en orden de documento y a cualquier profundidad, todos los `<path>` y `<rect>` (cada uno es una pieza) y todos los `<text>`. La letra va con la pieza **por coordenadas** (el `x`, `y` del `<text>` cae en la caja), no por anidamiento ni por `id`: así valen las dos formas de OpenCutList, `<g>` con `<path>` y `<text>` adentro, y `<rect>` y `<text>` hermanos.

`codigos.ts` también exporta `qrIdErp(trabajoUuid: string, codigo: string, todosLosCodigos: readonly string[]): string`, la regla de qrId de `defDesdeListadoErp` (`erp-<claveErp>-<sufijo>`, sufijo = último segmento en minúsculas, o el código completo en minúsculas si dos códigos terminan igual). **`todosLosCodigos` son todos los códigos del listado del trabajo** (`listado.piezas` de `leerCsvDelEnvio`, el mismo arreglo que sirve `/listado`), de todos los materiales y placas, no los de la placa: si no, el enlace de la mini-ficha no coincidiría con el qrId del visor (V6). `defErp.ts` pasa a usarla (refactor sin cambio de salida, R4-62).

### 5.6 API

**Autenticación (V3):** la misma de `/api/erp/proyectos/{uuid}/listado`. La cookie `ucp_sesion` se emite con `Path=/erp` y con `Path=/api/erp`, así que el navegador la manda a las rutas nuevas. Cada función de `cortes.ts` empieza con `trabajoConModelo(request, deps, uuid)` (`src/server/integracion/api.ts`, hoy privada: R4-E la exporta), que resuelve sesión → carpintería → proyecto → último trabajo `success`. El `tenantId` sale siempre de la sesión. Los `POST` exigen además `mismoOrigen(request)`.

**`GET /api/erp/proyectos/{uuid}/cortes`** — del último trabajo `success` del proyecto (`trabajoConModelo`). 401 sin sesión; 404 igual que `/listado` (otra carpintería o sin enviar).
```json
{
  "trabajoUuid": "…",
  "ordenVersion": "orden-propuesto/1",
  "svg": { "estado": "ausente" } ,
  "placas": []
}
```
`svg.estado`: `"ausente"` (sin `svgPlacas`, o trabajo anterior a `0003`), `"error"` (con `mensaje` legible) o `"guardado"`. Con `"guardado"`, `placas` trae una entrada por `.svg`:
```json
{
  "placaId": "<sha256 hex del .svg>-1", "posicion": 1, "nombre": "placa-1",
  "lectura": "ok", "anchoMm": 2000, "altoMm": 1200, "material": "Blanco Nature 18", "cortesHechos": 0,
  "piezas": [{ "indice": 0, "letra": "A", "codigo": "0001-01-M01-C01", "nombre": "…", "qrId": "erp-…-c01",
               "finalesMm": [980, 550, 18], "x": 0, "y": 0, "ancho": 980, "alto": 550, "rotada": false, "cortes": ["v:982.0:0.0-1200.0", "h:552.0:0.0-982.0"] }],
  "cortes": [{ "corteId": "v:982.0:0.0-1200.0", "x1": 982, "y1": 0, "x2": 982, "y2": 1200, "eje": "vertical", "nivel": 1, "largoMm": 1200 }],
  "orden": ["v:982.0:0.0-1200.0"],
  "avisos": []
}
```
Una placa ilegible: `{ placaId, posicion, nombre, lectura: "ilegible", mensaje }`. Un diagrama de canto (A-27): `{ placaId, posicion, nombre, lectura: "canto", anchoMm, altoMm, mensaje: "Diagrama de canto: no es una placa" }`, sin piezas, cortes, orden ni `cortesHechos`; el total del envío (placas y cortes) no lo cuenta, y su `placaId` en `GET …/cortes/{placaId}` o en el `POST` da 404 `no-es-placa`. Sin `OCL_CUT`: `cortes: null`, `orden: []` y el aviso «El SVG no trae las líneas de corte: exportalo con "mostrar cortes"». Con `tramosContiguos` no vacío, el aviso «Hay cortes alineados que se tocan: podrían ser un solo corte dibujado en partes» (A-24). Con `piezasIlegibles` > 0, «1 pieza del diagrama no se pudo leer y no se muestra» o «N piezas del diagrama no se pudieron leer y no se muestran»; con `cortesUnificados` > 0, «1 línea repetida se contó como un solo corte» o «N líneas repetidas se contaron como un solo corte» (N es esa cantidad). `finalesMm` es [L, A, E] del CSV, o `null` sin código (A-23). `cortesHechos` permite el total del envío sin pedir el estado de cada placa. Solo números y textos: **el SVG crudo nunca se sirve ni se incrusta**.

Si el trabajo dice `guardado` pero el archivo no está en el almacén (p. ej. se cambió `FILE_STORE`), `svg` es `error` con «El diagrama de placas no está guardado. Volvé a enviar el proyecto desde el ERP.».

**Lectura memoizada (D-R4-4):** el resultado de `leerPlaca` se memoiza por proceso con clave **sha256 del `.svg`**, hasta 100 entradas, con descarte de la menos usada. `leerPlaca` es pura: el mismo sha256 da siempre lo mismo, así que no hace falta invalidar, y también se guarda el resultado de una placa ilegible. El archivo del envío se lee **siempre** del almacén de la carpintería de la sesión y de ahí salen los sha256: la memoria no da acceso a nada que la carpintería no tenga guardado. No se memoizan el archivo, el listado, los códigos ni los checks. El GET de placas y cada GET o POST de una placa usan esta lectura.

**`GET /api/erp/proyectos/{uuid}/cortes/{placaId}`** — estado y registro:
```json
{ "trabajoUuid": "…", "placaId": "…", "seq": 3,
  "hechos": [{ "corteId": "…", "usuario": "Ana", "en": "2026-12-01T14:05:00Z" }],
  "registro": [{ "seq": 3, "tipo": "hecho", "corteId": "…", "usuario": "Ana", "en": "…" }] }
```
`usuario` = el nombre visible, o «Usuario del ERP ···abcd». El `sub` completo no sale de la API. `registro`: más nuevo primero, hasta 200.

**`POST /api/erp/proyectos/{uuid}/cortes/{placaId}/eventos`** — solo `Origin` propio (403 si no), cuerpo ≤ 4 KB:
```json
{ "accion": "marcar" | "desmarcar" | "deshacer" | "reiniciar", "trabajoUuid": "…", "corteId": "…", "base": 2, "nombre": "Ana" }
```
| Campo | `marcar` | `desmarcar` | `deshacer` | `reiniciar` |
|---|---|---|---|---|
| `trabajoUuid` | obligatorio | obligatorio | obligatorio | obligatorio |
| `corteId` | obligatorio | obligatorio | se ignora | se ignora |
| `base` | se ignora | se ignora | **obligatorio** | **obligatorio** |
| `nombre` | opcional | opcional | opcional | opcional |

- 200 con el estado (forma del GET). `marcar` un corte hecho, `desmarcar` uno sin hacer o `reiniciar` una placa sin cortes hechos: 200 sin evento nuevo.
- `marcar` y `desmarcar`: leer eventos → plegar → si ya está como se pide, 200 → `append` con `esperado` = última `seq` → con `SecuenciaDeCortesDesactualizadaError`, volver a leer (hasta 5 intentos en total). Agotados: 503 `{ "error": "ocupado" }` (reintentable; la pantalla ofrece «Reintentar»).
- `deshacer` y `reiniciar`: un solo `append` con `esperado` = `base`.
- 400: acción desconocida, `trabajoUuid` que no es un UUID, `corteId` ausente en `marcar`/`desmarcar`, `corteId` que no es de la placa, `base` ausente o que no es un entero ≥ 0 en `deshacer`/`reiniciar`, `nombre` de más de 60 caracteres (se recorta el espacio y se quitan los caracteres de control antes de medir).
- 404 `{ "error": "envio-nuevo" }`: `trabajoUuid` ya no es el último trabajo `success` del proyecto. Se comprueba **antes** que la placa. Hace falta el campo: un envío nuevo puede traer el mismo `.svg` y el `placaId` sería igual, con lo que un check hecho mirando el envío viejo caería en el nuevo sin aviso.
- 404 `{ "error": "no-encontrado" }`: la placa no está en ese trabajo, o `leerPlacaId` da `null`. La placa existe si el `.svg` de esa **posición** tiene ese sha256: un sha256 correcto con otra posición da 404, salvo que en esa posición haya un `.svg` idéntico.
- 404 `{ "error": "no-es-placa" }`: el `.svg` de esa posición es un diagrama de canto (A-27). Lo mismo en `GET …/cortes/{placaId}`.
- 409 `{ "error": "desactualizado", "estado": … }` si `base` ≠ `seq` actual (solo `deshacer` y `reiniciar`); 409 `{ "error": "nada-que-deshacer", "estado": … }`. Se comprueba primero `desactualizado`.
- El `sub` sale de la sesión; un `erpUsuario` en el cuerpo se ignora.

---

## 6. Diseño técnico

### 6.1 Recepción (enmienda de IE-I20 a IE-I22, §7)
`parsearEnvio` suma `svgPlacas` (A-01): `{ tipo: "ausente" } | { tipo: "url"; url; nombre; version: number | null; sha256: string | null } | { tipo: "invalido" }`. Después de verificar modelo y CSV y **antes** de `settle`: si hay URL, se valida con `motivoUrlRechazada` (A-08), se descarga con el mismo `descargar` y el tope `ERP_SVG_MAX_BYTES`, se verifica el sha256 si vino (A-06), se abre (zip con al menos un `.svg`, o SVG suelto; topes A-09) y se guarda en el almacén con la clase `svg`. El resultado va a `jobs.setSvg`, que se llama **siempre**, también con `ausente` (en el reintento de un `failed` pisa lo que hubiera). El SVG se descarga después del modelo y del CSV: suma como mucho un `ERP_TIMEOUT_MS`, y la espera de abandono es de cuatro (`ESPERA_ABANDONADO_VECES_TIMEOUT`, `trabajos.ts:29`). Nada de eso cambia el estado ni el mensaje del trabajo (A-07). La recepción **no** parsea el SVG: eso pasa al leer la sección (como `/listado` con el CSV).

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
- `NodoXml`: `nombre` y las claves de `atributos` van con su prefijo tal cual (`serif:id`, `xmlns:serif`). `texto` es la concatenación de los nodos de texto **hijos directos**, en orden, con las referencias resueltas y `\r\n` o `\r` → `\n`. El orden entre texto y elementos hijos (contenido mixto) no se conserva.
- En el valor de un atributo, un tabulador o un salto de línea literal pasa a ser un espacio (regla de XML; jsdom hace lo mismo).
- Prueba de equivalencia contra `DOMParser` de jsdom (que ya está en las pruebas) sobre los SVG del gabinete y del fixture sintético (TR4-11). **Normalización de la comparación**, igual en los dos lados:
  1. solo elementos: se descartan declaración, DOCTYPE y comentarios;
  2. nombre: `nodeName`; atributos: `name` → `value`, sin importar el orden, con los `xmlns` incluidos;
  3. texto: concatenación de los nodos de texto hijos directos (un comentario en el medio no lo corta) y `trim()`; un texto de solo espacios queda en `""`;
  4. contenido mixto: se compara esa concatenación, no la posición del texto respecto de los hijos. Los dos SVG del gabinete no tienen (27 y 24 elementos; el texto junto a elementos es siempre indentación); un caso escrito en la prueba lo cubre.

### 6.4 Persistencia (migración `0003_cortes`, nueva; ninguna aplicada se edita)
- `job` suma columnas **nulables**: `svg_status` (`varchar(40)`: `ausente`, `guardado`, `error`; `NULL` = trabajo anterior a `0003`, se lee como `ausente`), `svg_sha256` (`varchar(80)`), `svg_name` (`varchar(200)`), `svg_version` (`integer`), `svg_message` (`varchar(2000)`, acotado como el mensaje del trabajo, IC-I7). Nunca se guarda la URL ni su query (IE-15). `CHECK` `job_svg_status_ck`: `svg_status is null or svg_status in ('ausente', 'guardado', 'error')`; `CHECK` `job_svg_guardado_ck`: con `guardado`, `svg_sha256` y `svg_name` no son nulos (revisión de la parada U-esquema-cortes, 07/12).
- Tabla `cut_event`: `tenant_id` (no nulo), `id` (`varchar(64)`), `job_id`, `sheet_sha256` (`varchar(80)`, no nulo), `sheet_position` (`integer`, **no nulo**, 1-based; D-R4-4), `seq` (`integer`), `kind` (`varchar(40)`: `hecho`, `deshecho`, `reinicio`), `cut_id` (`varchar(80)`, nulo solo con `reinicio`), `erp_user_id` (`varchar(200)`), `display_name` (`varchar(60)`, nulo), `occurred_at` (fecha del motor). PK (`tenant_id`, `id`); FK `tenant_id` → `tenant`; FK (`tenant_id`, `job_id`) → `job` (`tenant_id`, `id`); único `cut_event_seq_uq` (`tenant_id`, `job_id`, `sheet_sha256`, `sheet_position`, `seq`); `CHECK` `cut_event_kind_ck`: `kind in ('hecho', 'deshecho', 'reinicio')` (el primero del esquema, con `addCheckConstraint` de Kysely); `CHECK` `cut_event_cut_id_ck`: `(kind = 'reinicio' and cut_id is null) or (kind <> 'reinicio' and cut_id is not null)` (sin comparar booleanos, así vale también en SQL Server; revisión U-esquema-cortes), así un `hecho` o un `deshecho` sin corte no entra y un `reinicio` con corte tampoco. La FK a `job` va **sin `on delete`**: `jobs.abandon` no borra un trabajo con eventos de corte y lanza `TrabajoConEventosDeCorteError` (ASUMIDO y reversible: se revisa con el flujo de abandono acordado con Casa Mueble cuando esté integrado al ERP). Mismas reglas que `0001` y `0002` (B2: `tenant_id` en toda tabla y FK). `down` borra la tabla, los dos `CHECK` de `job` y las columnas.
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
  export type NuevoEventoCorte = Omit<EventoCorte, "seq" | "placa" | "en">; // `en` = deps.now() (revisión U-esquema-cortes)
  export interface CutEventRepository {
    list(tenantId: string, jobId: string, placa: RefPlaca): Promise<EventoCorte[]>; // por seq
    /** Agrega con seq = esperado + 1, atómico. Lanza SecuenciaDeCortesDesactualizadaError(actual) si el último seq no es `esperado`. */
    append(tenantId: string, jobId: string, placa: RefPlaca, esperado: number, ev: NuevoEventoCorte): Promise<EventoCorte>;
  }
  // Errores: EventoDeCorteInvalidoError(restriccion) — kind o cut_id fuera de los CHECK (la memoria valida; el SQL
  // traduce la violación); TrabajoConEventosDeCorteError(jobId) — abandon de un trabajo con eventos.
  // Persistence suma `cutEvents: CutEventRepository`.
  ```
  `append` no reintenta: el reintento de `marcar`/`desmarcar` es del caso de uso (§5.6), porque cada vuelta tiene que volver a plegar los eventos para seguir siendo idempotente.
  `Job` **no cambia** (así las pruebas que comparan trabajos enteros siguen igual).
- Almacén, guardar: `guardar(…, clase?: "modelo" | "csv" | "svg")`. Con `svg`: clase de archivo `zip` si empieza con «PK»; si no, una clase nueva `svg` en `src/files/rules.ts` (`image/svg+xml`, texto sin bytes nulos, ≤ 5 MB). Hoy `claseDe` (`src/files/almacen.ts:23-26`) trataría como CSV cualquier clase que no sea `modelo`: hay que cambiarla. `LimitesAlmacen` suma `svgMaxBytes` (= `ERP_SVG_MAX_BYTES`), que vale para las dos formas, para no rechazar al guardar lo que ya se aceptó (S3-I7).
- Almacén, **leer**: `almacen.leer(tenantId, svg_sha256)`, igual que `/modelo` y `/listado` con sus sha256 (`src/server/integracion/api.ts:183` y `:206`). `tenantId` es el de la sesión y `svg_sha256` sale de `jobs.getSvg(tenantId, jobId)`: sha256 en hexadecimal minúscula (64 caracteres, sin prefijo) de los bytes **descargados** (el zip entero o el SVG suelto), no de cada `.svg` de adentro. Según `FILE_STORE`:
  - vacía: fila de `file_content` con clave primaria (`tenant_id`, `sha256`) (`0002_integracion_erp.ts:57`);
  - `blob` o `local`: fila de `stored_file` por (`tenant_id`, `sha256`) y bytes en la clave `t/<tenantId>/archivos/<sha256>` (`fileKey`, `src/files/keys.ts`).

  Con los bytes: si empiezan con «PK», `leerZip(bytes, { maxBytes: config.svgMaxBytes })`, entradas `.svg` en el orden de A-02 y sha256 de cada una para su `placaId`; si no, el SVG suelto. `null` → §5.6.

### 6.5 Pantalla
- Ruta `/erp/proyectos/[uuid]/cortes` (page dentro del layout del proyecto: `MarcoErp` ya maneja sesión, tema y `ucp:alto`). En `ProyectoErp`, debajo de «Modelo 3D», una sección «Cortes» con el botón «Ver cortes» (naranja, como «Ver en 3D»), visible si hay modelo.
- Componentes en `src/components/erp/cortes/`: `SeccionCortes.tsx` (cliente: pedidos y estado), `PlacaDibujo.tsx` (presentación), `ListaCortes.tsx`, `MiniFicha.tsx`, `RegistroCortes.tsx`. Lógica de vista pura en `src/lib/cortes/vista.ts` (rótulos, clases por estado).
- Estructura (celular primero; D-R4-2, «toda la pantalla»):
  ```
  main.mx-auto.max-w-7xl.p-4
    a «← Volver al proyecto»
    header: «Proyecto <codigo>» · h1 «Cortes» · total «n de m cortes» del envío
    p.aviso «Orden propuesto: primero los cortes que cruzan toda la placa. El resto es una lectura geométrica del diagrama, no confirmada con Casa Mueble.»
    nav.pestañas «Placa 1 · <material o "material sin identificar">» …
    section.tarjeta (bg-white rounded-xl ring-1 ring-slate-200)
      «N de M cortes» · «¿Quién corta?» [input, ≤ 60] 
      div.grid (1 col; lg: 2fr 1fr)
        PlacaDibujo (svg viewBox 0 0 W H, w-full; en < sm ocupa el ancho completo de la pantalla: -mx-4, sin relleno ni borde)
        ListaCortes (checks en orden propuesto) + «Deshacer» + «Reiniciar» + «Actualizar» (en < lg, debajo de la placa)
      RegistroCortes (details/summary «Registro»)
    MiniFicha (en el flujo, arriba de la lista de cortes; R4-F, 10/12: dentro del iframe, que crece con `ucp:alto`, una hoja fija quedaría al pie de todo)
  ```
- Texto de un corte (`textoCorte`, en `vista.ts`), sin «vertical» ni «horizontal» (D-R4-1): «Corte `<n>` · a `<x>` mm del borde izquierdo · largo `<l>` mm» (o «del borde superior» con la y); una oblicua, «Corte `<n>` · inclinado · largo `<l>` mm». Si es de nivel 1, suma «cruza toda la placa». `<n>` es la posición en el orden propuesto. Los bordes son los del dibujo. Un corte de borde (D-R4-5) se lee solo «Corte `<n>` · junto al borde», sin distancia, largo ni «cruza toda la placa».
- Colores (sin azul ni `sky`; R4-45): placa `fill-white stroke-slate-300`; pieza `fill-slate-100 stroke-slate-400`; pieza cortada `opacity-40` + tilde `✓` `fill-slate-600`; corte pendiente `stroke-slate-700`; **siguiente** `stroke-orange-500` más grueso; hecho `stroke-slate-500` punteado (el `slate-300` de la v0.3 no se veía sobre el borde de las piezas: parada U-pantalla, 10/12); check `accent-orange-600`; botones primarios `bg-orange-500 hover:bg-orange-600 text-white`; «Reiniciar» con borde `slate`. Con `tema` oscuro (IE-5): tarjeta `bg-slate-800 ring-slate-700`, texto `slate-100`, mismos acentos.
- Rótulos: código completo en `≥ sm`, `shortCode` en `< sm` (dos `<text>` con `hidden sm:inline` / `sm:hidden`). Debajo del código, las **medidas** «980 × 550» (L × A finales, A-23; coma decimal si no son enteras). Sin código: la letra y la caja del SVG.
- Tamaño de los rótulos, en mm del viewBox, con `c` = cantidad de caracteres:
  - con las dos líneas: código = min(0,35 × alto, ancho / (0,6 × c)); medidas = min(0,25 × alto, ancho / (0,6 × c));
  - mínimo, el mismo para las dos: **3 % del ancho de la placa** en `< sm` (unos 10 px a 360 px de pantalla) y **1,5 %** en `≥ sm` (el 1,5 % del lado mayor de la v0.1 daba unos 5 px en un celular);
  - si las medidas no llegan al mínimo, va solo el código con min(0,5 × alto, ancho / (0,6 × c)); si tampoco llega, sin rótulo. Las medidas están siempre en la mini-ficha y la pieza se puede tocar igual.
- Tocar el diagrama (A-25): un solo manejador de `click` en el `<svg>` decide con una función pura de `vista.ts`:
  ```ts
  export const RADIO_TOQUE_PX = 22; // 44 px de ancho
  export function objetivoDelToque(
    punto: { x: number; y: number }, // mm de la placa
    piezas: readonly PiezaPlaca[], cortes: readonly CortePlaca[], pxPorMm: number,
  ): { tipo: "corte"; corteId: string } | { tipo: "pieza"; indice: number } | null;
  ```
  `d` = distancia en px al segmento más cercano (empate: `corteId` en orden binario). Dentro de una pieza, límite = min(22, ¼ de su lado menor en px); fuera, 22. Si `d` ≤ límite, el corte; si no, la pieza que contiene el punto; si no hay, nada. `pxPorMm` = ancho del `<svg>` en pantalla / `anchoMm`, medido al tocar. Un corte marca o desmarca (los dos, sin confirmación: es reversible); una pieza abre la mini-ficha. Con un pedido en curso para ese corte, otro toque se ignora.
- Accesibilidad: cada pieza es un `<g role="button" tabIndex={0}>` con `aria-label` («Pieza C01, 980 por 550, cortada»); Enter y Espacio abren la mini-ficha. «Reintentar» es un botón de 44 × 44 px como mínimo. Los checks son `<input type="checkbox">` con `<label>`, área táctil ≥ 44 px siempre: la lista es la vía garantizada cuando en el dibujo los cortes quedan muy juntos, y la de teclado (las líneas del dibujo no entran en el orden de tabulación). El dibujo tiene `role="group"` (no `img`, que ocultaría las piezas a un lector de pantalla) y un `aria-label` con material, piezas y cortes.
- Mini-ficha: código, nombre, L × A × E (finales del CSV), «En la placa: 799,6 × 399,6 mm» (caja del SVG), material, piezas de ese código en esta placa, «Cortes de la pieza: N de M» **sin los cortes de borde** (D-R4-5; o «sin cortes asociados»); debajo, solo si la pieza tiene un corte de borde, «Refilado junto al borde: hecho» o «sin hacer» (con dos o más, «Refilado junto al borde: 1 de 2»; decisión del equipo del 10/12); y «Ver ficha» → `/erp/proyectos/{uuid}/visor/{qrId}` (D-07). Sin código: «Esta pieza no tiene código: no hay ficha».
- Hora: `toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Argentina/Buenos_Aires" })` (sin `hourCycle`, Node y los navegadores dan «11:05 a. m.»; R4-F, 10/12).
- Nombre: una pieza con `nombre: ""` se muestra como en el visor, «Pieza C04» (decisión del equipo, 10/12; la API no cambia).
- Avisos (`queHacerConError` y `mensajeDeCarga` en `vista.ts`; ningún código técnico queda a la vista):
  - Un check no se da por hecho hasta que la API responde. Sin conexión, con 503 `ocupado` o con otro error: debajo del corte, «No se guardó: sin conexión» / «el sistema está ocupado» / «probá de nuevo», con «Reintentar», que vuelve a mandar lo mismo. En «Deshacer» y «Reiniciar», el mismo texto arriba de la placa, con «Reintentar».
  - 409 `desactualizado` → toma el `estado` de la respuesta y avisa «Otra persona cambió los cortes: se actualizó la lista. Revisá y volvé a intentar.» (solo puede pasar con «Deshacer» o «Reiniciar»). 409 `nada-que-deshacer` → toma el `estado` y avisa «No había nada para deshacer: se actualizó la lista.»
  - **Envío nuevo (decisión del equipo, 10/12; reemplaza la recarga automática de la v0.3):** 404 `envio-nuevo`, o un GET con otro `trabajoUuid` que el que muestra la pantalla → la pantalla se reemplaza por «Llegó una versión nueva del proyecto desde el ERP» y «Recargá para ver los cortes del envío nuevo.» (con «El corte que marcaste no se guardó.» delante si venía de un check) y el botón «Recargar», que descarta lo mostrado y vuelve a pedir `…/cortes`. El check pedido no se repite solo en el envío nuevo.
  - 401 → «La sesión venció» / «Volvé a abrir desde el ERP.» (como el resto de `/erp`). 403 → «No se pudo guardar desde esta página. Volvé a abrir la pantalla desde el ERP.» 404 `no-encontrado` o `no-es-placa` en un POST → «Esta placa ya no está en el envío. Tocá «Actualizar».»
  - Al abrir: 404 `no-encontrado` → «Este proyecto todavía no tiene un envío para cortar. Envialo desde el ERP.»; 404 `sin-listado` → «El envío no trae un listado de piezas que se pueda leer. Volvé a enviar el proyecto desde el ERP.»; sin conexión → «Sin conexión. Revisá la red y tocá «Actualizar».». Si ya había algo a la vista, queda, con «No se pudo actualizar: sin conexión.»
  - `svg` en `ausente` → «Este envío no trae el diagrama de placas (SVG). El resto del proyecto funciona igual.»; en `error` → el `mensaje` de la API, que ya termina en «Volvé a enviar el proyecto desde el ERP.».
- Caso sintético (D-R4-9): con el código de proyecto `SINTETICO` (el del ERP simulado), el encabezado suma «Caso sintético — no es dato real» (ASUMIDO, §14: no hay otro dato que lo distinga).

---

## 7. Enmienda a `docs/spec-integracion-erp-minima.md` (se cierra en la v0.4)

La v0.4 sigue en borrador (solo en `5566d2a`): todo lo pendiente se cierra ahí, **sin pasar a v0.5**. R4-D la deja como v0.4 con: IE-I19 a IE-I22 y TIE-23 de abajo, y estas correcciones de texto, sin cambio de código:
- **«recibido» contra `success`:** IE-7 (línea 62 del archivo en esta rama), TIE-12 (línea 92) y el riesgo de la línea 118 todavía dicen `recibido`. Mandan las respuestas del 20/11 (`docs/casa-mueble/respuestas-20-11-contrato-ucp.md:15`) e IE-I1: los estados son `pending | inProgress | success | failed` y un envío válido responde `success`. El contrato (`contrato-ucp-v1.md:37`) es de Casa Mueble y no se edita.
- **`/ingresar`:** IE-11 (línea 68) incorpora lo que hoy está solo en IE-I11 (línea 145): la página es `/ingresar` y el `POST` es `/api/erp/ingresar`, con 404 si `ERP_LOGIN_DIRECTO` no está habilitado (`src/server/integracion/api.ts:92`).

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
| String con URL fuera de `ERP_BLOB_ORIGENES` | 201, sin descargar | 201, sin descargar (**igual**); **nuevo:** `getSvg` = `error` con «url-rechazada» y sin la URL, y el mensaje pide volver a enviar el proyecto desde el ERP |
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
| TIE-23m | Zip con una entrada que declara menos de lo que descomprime, y zip cuya suma declarada pasa `ERP_SVG_MAX_BYTES` | 201; `error`; nada guardado con la clase `svg` (V4) |
| TIE-23n | Mensaje de todo `error` (casos f, g, h, i, m, sha256 malo y URL ajena) | termina con «Volvé a enviar el proyecto desde el ERP.» (A-07) |

---

## 8. Otras enmiendas (se aplican al aprobar esta spec)
Las tres se aplicaron el 11/12 en el commit `24ac140`.

- **Aplicada (11/12).** `docs/spec-esquema-pdf.md` §9 y RP10: R4 deja de depender del PDF; la unidad del check es el corte del SVG (D-02). El supuesto de «una casilla por pieza física por tablero» queda reemplazado.
- **Aplicada (11/12).** `docs/modelo-de-datos.md` entidad 13: `board_sheet` y `cut_check` se reemplazan, para el flujo del ERP, por `cut_event` ligado a `job` y a la placa (A-13, A-15). La relación con `physical_piece` (S6) queda para cuando exista la versión de diseño del ERP.
- **Aplicada (11/12).** `docs/spec-s6-experiencia-operario.md` S6-D12: el check de cortes sale de S6 y lo cubre esta spec.

**Contradicciones del resto de esos documentos: resueltas el 11/12** (enmiendas aprobadas por el equipo), en el commit siguiente a `24ac140`.

| # | Dónde | Cómo se resolvió |
|---|---|---|
| E-1 | `spec-esquema-pdf.md` §1 | Se quitó el punto 4; R4 no sale del PDF |
| E-2 | `spec-esquema-pdf.md` §10 | La fila «RP10 R4» ya no traza a TP-08, TP-09 ni TP-70 |
| E-3 | `spec-esquema-pdf.md` §11 | Se quitaron la inconsistencia y la pregunta de R4; las consultas 35 a 37 remiten al §12 de esta spec |
| E-4 | `modelo-de-datos.md` §3 | El diagrama tiene `project` → `job` → `cut_event` en lugar de `board_sheet` y `cut_check` |
| E-5 | `modelo-de-datos.md` §4.3 | El check de cortes no usa la pieza física |
| E-6 | `modelo-de-datos.md` §2 | «Autor» vale para 15 y 16; la entidad 13 guarda `erp_user_id` y `display_name` |
| E-7 | `modelo-de-datos.md` §2 | Nota: `job` no es una de las 17 entidades; lo define la spec de la integración |
| E-8 | `spec-s6` §1, §3, §5, §7 y §8 | S6 ya no incluye el check de cortes (se quitó PO-14; los demás números de prueba no cambian) |
| E-9 | `spec-s6` S6-D9 y `modelo-de-datos.md` §4.5 | **Decisión del equipo (11/12):** `corte-marcado` sale del catálogo; `cut_event` ya registra hora y autor |
| E-10 | `spec-s6` S6-D12 y `modelo-de-datos.md` entidad 7 | **Decisión del equipo (11/12):** S6 no crea `physical_piece` por ahora; queda para cuando exista la versión de diseño del ERP |

La consulta CA-15 (`consultas-casa-mueble-arquitectura.md`) quedó marcada como reemplazada por las R4-Q del §12.

**TP-70 queda sin requisito que la respalde.** Probaba las casillas por pieza física por tablero, reemplazadas. Sigue como `it.todo` en `tests/pdf.todo.test.ts` y en la tabla de `test-plan-esquema-pdf.md`, con el supuesto viejo. No se borró.

---

## 9. Fixture sintético (FIXTURE SINTÉTICO — NO ES DATO REAL)

Carpeta `tests/fixtures/cortes/` con un `README.md` que lo declara sintético. Reglas: las únicas medidas reales son las finales de C01 (980 × 550) y de C07 (404 × 36); la medida de las placas, la separación de dibujo de 4 mm, las piezas `9999-…`, las cantidades, los nombres, el material «SINTÉTICO 18» y los 18 mm de C07 son inventados. **La separación de 4 mm no es el espesor de sierra y no hay refilado** (consulta 62). Crudas = finales (el fixture no supone canto). Formato copiado de los SVG del gabinete (H1, V1): mismo encabezado (declaración, DOCTYPE, comentario del generador y los cuatro `xmlns`), `OCL_BIN` con su `<rect>`, `<g id="OCL_PART">` y `<g id="OCL_CUT">` con `<line … stroke-dasharray="5,5" />`. Una placa usa cada forma de pieza:
- **placa 1, como `diagrama-blanco18.svg:9-12`:** `<g id="OCL_PART___A" serif:id=… inkscape:label=…>` con `<path … id="OCL_PART____0_000Z" … d="M x+w,y L x,y L x,y+h L x+w,y+hZ" />` (la `Z` pegada al último número) y el `<text>` adentro;
- **placa 2, como `diagrama-canto.svg:9-18`:** `<rect x y width height … id="OCL_PART___A" … />` y su `<text>` **hermanos**, hijos directos de `OCL_PART`, con el `id` repetido en las dos piezas A.

**`sintetico-placa-1.svg`** — 2000 × 1200 mm, piezas `<path>`. Material esperado (inferido): Blanco Nature 18.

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

Orden propuesto esperado: V1, H3, H1, H2, V2, V3, V4 (recalculado con la regla de la v0.2: no cambia; el caso que distingue las dos reglas es el gabinete, §5.3). Cortes por pieza: A = {V1, H1}; B = {H1, H2, V2}; C = {H1, H2, V2, V3}; D = {V1, H3, V4}.

**`sintetico-placa-2.svg`** — 1000 × 500 mm, piezas `<rect>`. Material esperado: SINTÉTICO 18.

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

**Cortes de borde (D-R4-5):** ninguna de las dos placas tiene. Los cortes sin piezas de un lado (H2 y V4 en la placa 1; H2 y V1 en la placa 2) quedan a más de 30 mm de ese borde: separan el sobrante.

**`sintetico-listado.csv`** — encabezado y formato del CSV del gabinete (`;`, UTF-8, «mm» con coma decimal). Filas: Blanco Nature 18: A C01 (980 × 550 × 18, cant. 1), B C90 (600 × 300 × 18, 1), C C91 (300 × 300 × 18, 1), D C92 (500 × 400 × 18, 1); SINTÉTICO 18: A C07 (404 × 36 × 18, cant. 2). Nombres «SINTÉTICO C01», etc. Sin canto.

**`sintetico-placas.zip`** — no se commitea: lo arma la prueba con `crearZip` (`erp-simulado/zip.ts`) a partir de los dos SVG (como el zip del Olmo en el simulado). Para D-R4-4, otra prueba arma un zip con la placa 1 dos veces (`placa-1.svg` y `placa-2.svg`, mismos bytes).

---

## 10. Requisitos, pruebas y estado de evidencia

**Estados (criterio estricto):**
- **Planificado:** está en esta spec; no hay código.
- **En curso:** hay código en la rama, pero su prueba no existe o no pasa.
- **Implementado:** código y prueba automática en verde en un worktree limpio, con `typecheck`, `lint` y `npm test` en verde (y la batería con `TEST_DATABASE_URL` si toca la base).
- **Demostrado:** Implementado **y** evidencia manual guardada (captura con fecha) en un navegador o celular, contra el ERP simulado **declarado como simulado** o contra QA con aprobación. Para el parser, «Demostrado» exige además un SVG de **Casa Mueble** (hoy no hay: máximo Implementado).

Al 07/12/2026, **R4-09 a R4-26 y R4-62 están Implementados** (R4-A: R4-09 a R4-19 y R4-62; R4-B: R4-20 a R4-26, con D-R4-5 sumada el mismo día). Ninguno está Demostrado: no hay SVG de Casa Mueble. **R4-30 a R4-35 están Implementados** (R4-C, 07/12: memoria y PostgreSQL local descartable). Al 10/12, **R4-01 a R4-05 están Implementados** (R4-D: sin base y con PostgreSQL local descartable). **R4-36 a R4-38 y R4-40 a R4-43 están Implementados** (R4-E, 10/12: sin base y con PostgreSQL local descartable). **R4-44 a R4-52, R4-55 a R4-58, R4-60, R4-61 y R4-63 están Implementados** (R4-F, 10/12: sin base y con PostgreSQL local descartable; las capturas de la sesión no son la evidencia de R4-G). Falta R4-53 y R4-54, que demuestra una persona en R4-G.

**Numeración:** los números saltados (R4-06 a R4-08, R4-27 a R4-29, R4-39 y R4-59) no están asignados a ningún requisito. R4-36 a R4-38 no son de la sesión R4-C aunque sigan a R4-35: están en la tabla E y se hicieron en R4-E.

### A. Recepción de `svgPlacas` (sesión R4-D)
| Id | Requisito | Prueba | Estado |
|---|---|---|---|
| R4-01 | `parsearEnvio` lee `svgPlacas` según A-01, sin cambiar la lectura de lo demás | TR4-01: cada forma de A-01 y las inválidas; TIE-1 a TIE-21 siguen en verde | Implementado |
| R4-02 | Descarga, sha256, tope, zip/SVG suelto y guardado según §6.1; el envío nunca falla por el SVG (A-07, A-08) | TIE-23 enmendada y TIE-23f a TIE-23k, TIE-23m y TIE-23n (§7) | Implementado |
| R4-03 | `ERP_SVG_MAX_BYTES` se valida al arrancar como las otras (entero > 0; por defecto 5 MB) y figura en `.env.example` | TR4-02 | Implementado |
| R4-04 | El ERP simulado manda `svgPlacas` (objeto, con el zip sintético y su sha256) solo en «Enviar caso sintético de cortes», con `sintetico-listado.csv` y `sintetico-paneles.dae` (D-R4-9); «Enviar a UCP» manda el Olmo, sin SVG | TR4-03 en `tests/erp/simulado.test.ts` | Implementado |
| R4-05 | Logs sin URL del SVG, query ni nombre visible | TIE-23l | Implementado |

### B. Parser (sesión R4-A)
| Id | Requisito | Prueba | Estado |
|---|---|---|---|
| R4-10 | `leerXmlAcotado` acepta el subconjunto de §6.3 y rechaza lo demás con su motivo | TR4-10: DOCTYPE con `[`, `<!ENTITY`, `&foo;`, CDATA, `<?php`, etiquetas sin cerrar, atributo repetido, profundidad 65, 20.001 elementos | Implementado |
| R4-11 | Mismo árbol que `DOMParser` de jsdom en los SVG del gabinete y del fixture | TR4-11: nombres, atributos y texto, nodo por nodo, con la normalización de §6.3; más un caso escrito en la prueba con contenido mixto, un comentario en medio del texto, `\r\n` y un salto de línea dentro de un atributo | Implementado |
| R4-12 | `leerPlaca` en el gabinete: 2800 × 2070; 4 piezas con letras A, B, C, C; 10 cortes; suma 11,317 m ± 0,001; niveles 3 / 4 / 3 (V5). `diagrama-canto.svg`: 75000 × 22, 10 piezas `<rect>` con su letra y `cortes: null`; `esDiagramaCanto` (A-27): `true` en `diagrama-canto.svg`, `false` en el gabinete, y en SVG escritos en la prueba `true` con alto 100 y `false` con alto 100,1 o con `OCL_CUT` | TR4-12 | Implementado |
| R4-13 | `leerPlaca` en el fixture: medidas, piezas, `corteId` y niveles de las tablas del §9 | TR4-13 | Implementado |
| R4-14 | Rechazos: escala distinta, sin `OCL_PART` exacto (un SVG que solo tiene `OCL_PART___A` da `sin-piezas`), `transform`, curvas (pieza ilegible), sin `OCL_CUT` (`cortes: null`) | TR4-14 (SVG escritos en la prueba, que lo dice) | Implementado |
| R4-15 | Líneas repetidas se unifican (`cortesUnificados`) | TR4-15 | Implementado |
| R4-16 | `asignarCodigos` infiere el material (A-04): placa 1 → Blanco Nature 18, placa 2 → SINTÉTICO 18; pieza rotada → `rotada`; letra sin fila, medida que no coincide o dos materiales posibles → material `null` y aviso. Gabinete: «Blanco 18» | TR4-16 | Implementado |
| R4-17 | `qrIdErp` da el mismo qrId que `defDesdeListadoErp`, con todos los códigos del listado | TR4-17: códigos del fixture; dos códigos que terminan igual en la misma placa; y un código de la placa 1 que termina igual que otro que está **solo en la placa 2** (`0001-01-M01-C01` y `9999-01-M01-C01`): los dos usan el código completo, y pasar solo los códigos de la placa daría otro qrId | Implementado |
| R4-18 | `src/lib/cortes/` es puro: sin `react`, `three`, `next`, `node:*`, `DOMParser` ni `src/server/` | TR4-18 (prueba estática de imports, como PB-13) | Implementado |
| R4-19 | `tramosContiguos` según A-24; nunca cambia los cortes | TR4-19: gabinete → `[]` (las dos verticales en x = 709,7 siguen siendo dos cortes; con tolerancia 3,5 también, porque una horizontal pasa por la unión); fixture → `[]`; escritos en la prueba: dos tramos que se tocan → 1 par, superpuestos → 1 par, que se tocan con un corte perpendicular que pasa de lado a lado → `[]` | Implementado |
| R4-09 | `placaIdDe` y `leerPlacaId` según §5.1 (D-R4-4) | TR4-09: ida y vuelta; `null` para posición 0, 51, `01`, sin posición, mayúsculas y 63 caracteres | Implementado |

### C. Orden y estado (sesión R4-B)
| Id | Requisito | Prueba | Estado |
|---|---|---|---|
| R4-20 | `ordenarCortes` según §5.3: por nivel y sin criterio de dirección (D-R4-1) | TR4-20: orden esperado del §9 en las dos placas y del gabinete en §5.3 (`h:7.0` va antes que `v:809.5`); con la placa 1 traspuesta (x ↔ y), el orden es el traspuesto | Implementado |
| R4-21 | Determinista: cualquier permutación de la entrada da la misma salida | TR4-21 (20 permutaciones) | Implementado |
| R4-22 | Devuelve todos los `corteId`, sin repetir | TR4-22 | Implementado |
| R4-23 | Se reemplaza en un solo lugar y tiene versión | TR4-23: `ordenarCortes === ordenPorNiveles` y `ORDEN_VERSION === "orden-propuesto/1"` | Implementado |
| R4-24 | Cambiar la estrategia no cambia ningún `corteId` ni el estado plegado | TR4-24: con una estrategia inversa, mismos `corteId` y mismo `plegarEventos` | Implementado |
| R4-25 | `cortesDePieza` y `cortesDeBorde` según §5.4 (D-R4-5) | TR4-25: conjuntos del §9; cortes de borde: `v:7.0` y `h:7.0` en el gabinete (`v:809.5` y `h:1617.6` no), ninguno en las placas sintéticas; casos escritos: los cuatro bordes, 30 y 30,1 mm, pieza entre el corte y el borde, oblicua | Implementado |
| R4-26 | `plegarEventos`, `siguienteCorte`, `piezasCortadas`, `objetivoDeshacer` según §5.4 | TR4-26: marcar V1 y H1 en la placa 1 → A cortada; deshacer → H1; reinicio → vacío; seq con hueco → error; `hecho` de Ana y `hecho` repetido de Bruno → queda Ana con su hora; hecho, deshecho y hecho → queda la segunda marca; V1, H1 y V1 repetido → deshacer da H1; D-R4-5: en el gabinete, con los cortes que no son de borde de una pieza hechos queda cortada sin marcar el refilado; una pieza delimitada solo por cortes de borde no queda cortada | Implementado |

### D. Persistencia (sesión R4-C)
| Id | Requisito | Prueba | Estado |
|---|---|---|---|
| R4-30 | Migración `0003_cortes` según §6.4; PB-1 y PB-2 la incluyen | `migraciones.test.ts` enmendada (con base); además, sin base, la lista de migraciones y el DDL que compila Kysely para PostgreSQL | Implementado |
| R4-31 | `cutEvents.append` atómico; dos `append` con el mismo `esperado` → uno solo pasa y el otro lanza `SecuenciaDeCortesDesactualizadaError` con la `seq` actual; el mismo `sheet_sha256` con `sheet_position` 1 y 2 lleva dos secuencias independientes (las dos empiezan en `seq` 1) y `list` de una no trae la otra (D-R4-4) | TR4-31 en `contractErp.ts` (memoria y PostgreSQL) | Implementado |
| R4-32 | Aislamiento por carpintería: listar con otra carpintería no trae nada; FK con otro `tenant_id` falla | TR4-32 | Implementado |
| R4-33 | `setSvg` / `getSvg` ida y vuelta; trabajo anterior → `ausente`; `Job` sin cambios | TR4-33 | Implementado |
| R4-34 | Clase de almacén `svg` (zip o `image/svg+xml`), con `svgMaxBytes`, y lectura por (`tenantId`, `svg_sha256`) (§6.4) | TR4-34 en `contractFiles.ts`: ida y vuelta en las dos formas; con otra carpintería, `null` | Implementado (el valor de `ERP_SVG_MAX_BYTES` lo conecta R4-D) |
| R4-35 | `cut_event.kind` solo admite `hecho`, `deshecho` y `reinicio`; `cut_id` es nulo solo en `reinicio` | TR4-35 en `migraciones.test.ts` (con base): un `insert` con otro valor falla por `cut_event_kind_ck`; uno sin `sheet_position` falla por no nulo; un `hecho` sin `cut_id` y un `reinicio` con `cut_id` fallan por `cut_event_cut_id_ck`; `svg_status` fuera de los tres valores falla por `job_svg_status_ck` y `guardado` sin `svg_sha256` o sin `svg_name` por `job_svg_guardado_ck`; un trabajo con eventos no se borra (FK sin `on delete`, `abandon` → `TrabajoConEventosDeCorteError`) | Implementado |

### E. API (sesión R4-E)
| Id | Requisito | Prueba | Estado |
|---|---|---|---|
| R4-40 | `GET …/cortes` según §5.6 (ausente, error, guardado; archivo que no está en el almacén; placa ilegible; sin `OCL_CUT`; aviso de tramos) | TR4-40; con la placa 1 dos veces en el zip, dos placas con `placaId` `…-1` y `…-2` y checks independientes; el orden de posiciones es el binario de nombres aunque el zip los traiga en otro; `.svg` suelto → `…-1`; A-27: con el gabinete y `diagrama-canto.svg` en el zip, el canto sale con `lectura: "canto"` y su mensaje, el total del envío cuenta 1 placa y 10 cortes, y su `placaId` da 404 `no-es-placa` en el GET de la placa y en el `POST` | Implementado |
| R4-41 | `GET …/cortes/{placaId}` y `POST …/eventos` según §5.6, con todos los códigos de error; se puede marcar cualquier corte en cualquier orden | TR4-41; `base` ausente: 200 en `marcar` y `desmarcar`, 400 en `deshacer` y `reiniciar` | Implementado |
| R4-42 | 401 sin sesión; 404 de otra carpintería igual que «sin enviar»; 403 `Origin` ajeno en el POST | TR4-42 | Implementado |
| R4-43 | El `sub` sale de la sesión; el de un cuerpo se ignora; el `sub` completo no sale en ninguna respuesta | TR4-43 | Implementado |
| R4-36 | Concurrencia según A-16 (D-R4-3) | TR4-36 (memoria y, con `TEST_DATABASE_URL`, PostgreSQL): dos `marcar` simultáneos de cortes distintos → 200 los dos y `seq` 1 y 2; dos del mismo corte → 200 los dos y un solo evento; `deshacer` y `reiniciar` con `base` vieja → 409 con el estado; un repositorio que siempre choca → 503 `ocupado` después de 5 intentos | Implementado |
| R4-37 | Envío nuevo mientras se corta | TR4-37: `POST` con el `trabajoUuid` anterior → 404 `envio-nuevo` y ningún evento, también si el envío nuevo trae el mismo `.svg` | Implementado |
| R4-38 | Lectura memoizada por sha256 según §5.6 (D-R4-4) | TR4-38 (con `leerPlaca` inyectada y contada): dos GET y un POST leen cada SVG una vez; dos placas idénticas, una sola lectura; una placa ilegible no se vuelve a leer; con el archivo ausente del almacén, `error` aunque el SVG esté en memoria | Implementado |

### F. Pantalla (sesión R4-F)
| Id | Requisito | Prueba | Estado |
|---|---|---|---|
| R4-44 | Rótulo «Orden propuesto» con la aclaración de §6.5 siempre visible; la pantalla no dice «vertical» ni «horizontal» | TR4-44 (render; el texto completo no contiene `/vertical\|horizontal/i`) | Implementado |
| R4-45 | Sin clases `blue-*` ni `sky-*` en `src/components/erp/cortes/` ni en `src/lib/cortes/vista.ts` | TR4-45 (estática) | Implementado |
| R4-46 | El SVG crudo nunca se incrusta (sin `dangerouslySetInnerHTML`, sin `<img src>` ni `<object>` del SVG) | TR4-46 (estática) | Implementado |
| R4-47 | Rótulo completo / `Cxx` / letra / sin rótulo según §6.5, con el mínimo de cada ancho | TR4-47 (puras de `vista.ts`) | Implementado |
| R4-48 | Marcar atenúa el corte y resalta el siguiente; pieza cortada atenuada con tilde; contador «N de M». Los cortes de borde cuentan en «N de M», se leen «junto al borde» y no hacen falta para el tilde (D-R4-5) | TR4-48 (render con datos del fixture y, para D-R4-5, con los del gabinete: `v:809.5` y `h:409.5` marcados → A con tilde y contador «2 de 10») | Implementado |
| R4-49 | Mini-ficha con «Ver ficha» → `/erp/proyectos/{uuid}/visor/{qrId}`; sin código, sin enlace | TR4-49 | Implementado |
| R4-50 | «Sin SVG de placa»: con `ausente`, «Este envío no trae el diagrama de placas (SVG). El resto del proyecto funciona igual.»; con `error`, el mensaje; placa ilegible en su pestaña; el resto de `/erp` igual | TR4-50 | Implementado |
| R4-51 | 409 (solo «Deshacer» y «Reiniciar») → la pantalla se actualiza y avisa según §6.5; 503 `ocupado` → «Reintentar» | TR4-51 | Implementado |
| R4-52 | «Reiniciar» pide confirmación | TR4-52 | Implementado |
| R4-53 | Desde 360 px sin desborde horizontal; tema claro y oscuro | TR4-53 manual con captura (sesión R4-G) | Planificado |
| R4-54 | Flujo completo en el celular contra el ERP simulado | TR4-54 manual con capturas (sesión R4-G) | Planificado |
| R4-55 | Medidas de cada pieza en la placa según §6.5 (D-R4-2, A-23) | TR4-55 (puras y render): C01, «980 × 550» en los dos anchos; C91 (300 × 300), medidas en `≥ sm` y no en `< sm`; C07 (gola), nunca en la placa; las tres en la mini-ficha | Implementado |
| R4-56 | Tocar un corte en el dibujo lo marca o lo desmarca; tocar una pieza abre la mini-ficha (D-R4-2, A-25) | TR4-56: `objetivoDelToque` (sobre la línea, a 21 y a 23 px fuera de una pieza, dentro de una pieza chica, en el centro, en el vacío, empate) y render con `fetch` simulado: un toque en V1 manda `marcar`, otro `desmarcar`, y en el centro de A abre la mini-ficha sin mandar nada | Implementado |
| R4-57 | En `< sm` la placa ocupa el ancho completo y la lista va debajo (D-R4-2) | TR4-57 (render: orden en el documento y clases) y captura en TR4-53 | Implementado |
| R4-58 | Envío nuevo mientras se corta: aviso y recarga según §6.5 | TR4-58: con 404 `envio-nuevo` y con un GET de otro `trabajoUuid` | Implementado |

### G. No regresión
| Id | Requisito | Prueba | Estado |
|---|---|---|---|
| R4-60 | `/p/<qrId>` no cambia | S2A PB-14 y PB-15 en verde; `git diff main -- src/app/p` vacío | Implementado |
| R4-61 | Visor 3D e importador no cambian | Pruebas existentes en verde; `git diff main` vacío en `src/app/importar`, `src/app/prueba`, `src/importer`, `src/model`, `src/components/QrSheets.tsx` y en los componentes del visor | Implementado |
| R4-62 | `defDesdeModeloErp` y `defDesdeListadoErp` dan la misma salida después del refactor de `qrIdErp` | Pruebas existentes de `tests/erp/visor.test.ts` e `importador-csv.visor.test.ts` sin cambios, en verde | Implementado |
| R4-63 | Sin dependencias nuevas | R5 de `tests/eval/runner.test.ts` sin cambios; `git diff main -- package.json package-lock.json` vacío | Implementado |

### Trazabilidad
| Fuente | Requisitos |
|---|---|
| Maqueta 1 (placa con códigos) | R4-12, R4-13, R4-16, R4-47 |
| Maqueta 2 (check por corte) | R4-20 a R4-26, R4-48 |
| Maqueta 3 (contador, quién, registro, deshacer, reiniciar) | R4-31, R4-41, R4-48, R4-52 |
| Maqueta 4 (mini-ficha) | R4-17, R4-49, R4-62 |
| Maqueta 5 (sin SVG) | R4-02, R4-50 |
| Maqueta 6 (estilo) | R4-45, R4-53 |
| Notas del 15/10: orden (D-01, D-R4-1) | R4-20 a R4-24, R4-44 |
| Notas del 15/10: medidas, check en el diagrama, toda la pantalla (D-R4-2) | R4-55, R4-56, R4-57 |
| Uso simultáneo (D-R4-3) | R4-31, R4-36, R4-51 |
| Identidad de la placa (D-R4-4) | R4-09, R4-31, R4-35, R4-38, R4-40 |
| Corte de borde (D-R4-5) | R4-25, R4-26, R4-48 |
| Puntos 1 a 9 de la revisión | 1: R4-12 a R4-14 · 2: R4-17 · 3: R4-31, R4-40 · 4: R4-19 · 5: R4-26 · 6: R4-42 · 7: TIE-23m · 8: R4-34 · 9: R4-11 |
| Menores de la revisión | TIE-23n, R4-35, R4-37, R4-38, R4-58 |
| Enmienda IE-I19 a IE-I22 | R4-01 a R4-05, TIE-23 |
| Límites de alcance (`CLAUDE.md`) | R4-60 a R4-63 |

---

## 11. Plan de la Fase 2

Modelo por sesión: **R4-A, R4-B y R4-E con Sonnet; R4-C, R4-D y R4-F con Fable.** R4-G la hace una persona.

Reglas para todas las sesiones:
- Rama `r4-seccion-de-cortes`. Commits locales, sin push. Español rioplatense en código comentado y docs.
- Antes de escribir código: leer `CLAUDE.md`, `AGENTS.md`, **esta spec entera** y, si la sesión toca `src/app/`, `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md` y `05-server-and-client-components.md`.
- Todo lo que la sesión necesita está en esta spec: **no depende de la conversación de otra sesión.** Puede depender del **código** de una sesión anterior; si falta, se detiene y lo dice.
- Prueba primero (TDD): escribir la prueba del requisito, verla fallar, implementar.
- No tocar `src/engine/`, `src/pdf/`, `/p`, el visor ni el importador (R4-60 a R4-62). Sin dependencias nuevas.
- Al cerrar: `npm run typecheck`, `npm run lint`, `npm test` en verde (y con `TEST_DATABASE_URL` si toca la base); actualizar el estado de sus requisitos en el §10 con el criterio estricto, sumar una línea al §14 y un párrafo a `CLAUDE.md`.
- `src/lib/cortes/tipos.ts` es copia literal del §5.1. La crea la primera sesión que la necesite; si ya existe, tiene que ser idéntica.

Orden: A, B y C son independientes entre sí (en cualquier orden). D necesita C. E necesita A, B y C. F necesita E. G necesita F.

### Sesión R4-A (Sonnet) — Lector de XML y parser de placa
- **Objetivo:** R4-09 a R4-19.
- **Crear:** `src/lib/cortes/tipos.ts`, `xml.ts`, `placa.ts`, `codigos.ts`; `tests/fixtures/cortes/` (`README.md`, `sintetico-placa-1.svg`, `sintetico-placa-2.svg`, `sintetico-listado.csv`, del §9); `tests/cortes/xml.test.ts`, `placa.test.ts`, `codigos.test.ts`, `puro.test.ts`.
- **Tocar:** `src/lib/erp/defErp.ts` (usar `qrIdErp`, sin cambiar la salida).
- **Leer como referencia** (sin mergear ni copiar el archivo): `git show proto-csv-opencutlist:src/proto-csv/svg.ts` y los SVG del gabinete.
- **Terminado:** TR4-09 a TR4-19 en verde; R4-62 en verde (`tests/erp/visor.test.ts` e `importador-csv.visor.test.ts` sin editar).

### Sesión R4-B (Sonnet) — Orden propuesto y estado de los checks
- **Objetivo:** R4-20 a R4-26.
- **Crear:** `src/lib/cortes/orden.ts`, `estado.ts` (y `tipos.ts` si falta); `tests/cortes/orden.test.ts`, `estado.test.ts`.
- **Datos de prueba:** las tablas del §9 y los 10 cortes del gabinete (§5.3) escritos como objetos `CortePlaca`/`PiezaPlaca` en la prueba (no necesita el parser).
- **Terminado:** TR4-20 a TR4-26 en verde; `estado.ts` y `orden.ts` entran en la prueba de pureza (TR4-18) si ya existe.

### Sesión R4-C (Fable) — Persistencia
- **Objetivo:** R4-30 a R4-35.
- **Crear:** `db/migrations/0003_cortes.ts`.
- **Tocar:** `db/migrations/index.ts` (lista y `CUT_TABLES`/`ALL_TABLES`), `src/persistence/ports.ts` (`JobSvg`, `CutEventRepository`, `SecuenciaDeCortesDesactualizadaError`, `Persistence.cutEvents`, `JobRepository.setSvg/getSvg`), `src/persistence/rows.ts`, `mappersErp.ts`, `memory/`, `sql/`, `src/files/rules.ts` y `almacen.ts` (clase `svg`, `svgMaxBytes`), `tests/persistence/contractErp.ts`, `contractFiles.ts`, `migraciones.test.ts`.
- **Reglas:** toda DDL de una prueba con base va dentro de `conDdlSerializado` (`tests/persistence/postgres.ts`). `0001` y `0002` no se editan.
- **Parada U-esquema-cortes:** antes de escribir el repositorio SQL, el equipo lee `0003_cortes` contra el §6.4.
- **Terminado:** TR4-31 a TR4-35 en verde contra memoria y contra PostgreSQL local descartable; PB-1 y PB-2 con `cut_event`.

### Sesión R4-D (Fable) — Recepción de `svgPlacas`
- **Objetivo:** R4-01 a R4-05 y la enmienda del §7.
- **Antes:** decidir con el equipo cómo traer `5566d2a` (`test/svgplacas-tolerancia`). Recomendado: `git cherry-pick 5566d2a` al empezar la sesión y después enmendar TIE-23 como dice el §7. Si no se trae, se escriben TIE-23 y TIE-23f a TIE-23n desde cero con el §7.
- **Tocar:** `src/server/integracion/envio.ts`, `trabajos.ts`, `src/server/erp/config.ts` (`ERP_SVG_MAX_BYTES` → `svgMaxBytes`), `src/server/integracion/deps.ts` (pasar `svgMaxBytes` al almacén), `.env.example`, `erp-simulado/` (blob del zip sintético, botón «Enviar sin SVG»), `tests/erp/trabajos.test.ts`, `tests/erp/simulado.test.ts`, `tests/helpers/erp.ts`; `docs/spec-integracion-erp-minima.md` (cerrar la v0.4 con todo el §7). `src/server/erp/zip.ts` no se toca (V4). La función que abre el archivo (zip o SVG suelto → lista ordenada de `.svg` con su `placaId`) va en `src/server/integracion/svgPlacas.ts`; R4-E la reusa.
- **Terminado:** TIE-1 a TIE-23n en verde; ningún cambio en `GET /api/trabajos/{uuid}`.

### Sesión R4-E (Sonnet) — API de cortes
- **Objetivo:** R4-36 a R4-38 y R4-40 a R4-43.
- **Antes:** la autenticación está resuelta (V3, §5.6): no se toca la cookie. Se exporta `trabajoConModelo` de `api.ts`, sin otro cambio.
- **Crear:** `src/server/integracion/cortes.ts` (funciones de `Request` a `Response` con dependencias inyectadas, como `api.ts`); rutas `src/app/api/erp/proyectos/[uuid]/cortes/route.ts`, `…/cortes/[placaId]/route.ts`, `…/cortes/[placaId]/eventos/route.ts`; `tests/erp/cortes.test.ts`.
- **Datos:** el trabajo y el zip sintético se cargan directo con los repositorios (`jobs`, `almacen.guardar(…, "svg")`, `jobs.setSvg`), sin pasar por la recepción.
- **Terminado:** TR4-36 a TR4-38 y TR4-40 a TR4-43 en verde (TR4-36 también con `TEST_DATABASE_URL`); TIE-11 (cabeceras) sigue en verde para las rutas nuevas.

### Sesión R4-F (Fable) — Pantalla
- **Objetivo:** R4-44 a R4-52 y R4-55 a R4-58.
- **Crear:** `src/app/erp/proyectos/[uuid]/cortes/page.tsx`; `src/components/erp/cortes/*` (§6.5); `src/lib/cortes/vista.ts`; `tests/erp/cortes.pantalla.test.ts` (render con el patrón de `tests/erp/importador-csv.gate.test.ts` y `fetch` simulado con las respuestas del §5.6 armadas con el fixture).
- **Tocar:** `src/components/erp/ProyectoErp.tsx` (sección «Cortes» con «Ver cortes»).
- **Terminado:** TR4-44 a TR4-52 y TR4-55 a TR4-58 en verde; R4-60 a R4-63 en verde.

### Sesión R4-G — Demostración (la hace una persona, no Claude Code)
- `npm run erp:simulado` y `ERP_MODO=simulado ERP_WEB_ORIGEN=http://localhost:4010 npm run dev`; anfitrión por `localhost` y, para el celular, por la red local (`dev:lan`).
- Recorrido con capturas fechadas: «Enviar caso sintético de cortes» → «Ver cortes» → placa 1 y 2 → medidas visibles en las piezas, también en una pieza rotada (dice L × A del CSV aunque el dibujo esté girado, A-23) → marcar V1 desde la lista y H1 tocando la línea en la placa (A atenuada con tilde) → tocar la pieza: mini-ficha → «Ver ficha» → volver → «Deshacer» → «Reiniciar» → dos pestañas marcando cortes distintos (quedan los dos, sin error) → «Deshacer» en la pestaña desactualizada (409 y aviso) → enviar de nuevo con la pantalla abierta y marcar («Llegó un envío nuevo») → «Enviar a UCP», que no trae SVG (mensaje) → tema oscuro → 360 px.
- **Qué mirar del toque (A-25):** con el dedo, en un celular de 360 px, si los cortes se aciertan y las piezas se pueden abrir. Si no, se ajusta `RADIO_TOQUE_PX` o la fracción de ¼.
- **Terminado:** R4-53 y R4-54 pasan a Demostrado (contra el ERP simulado, **declarado como simulado**).

---

## 12. Preguntas para Casa Mueble
Se suman a las consultas abiertas; numeración provisoria.

| Id | Pregunta | Afecta |
|---|---|---|
| R4-Q1 (76) | El campo `svgPlacas` del envío: ¿va al mismo nivel que `modelo` y `csv`? ¿Es solo la URL o un objeto con `url`, `nombre`, `version` y `sha256`? ¿Cómo se llaman los `.svg` dentro del zip? ¿El nombre dice el material? ¿El zip trae también los diagramas de las tiras de canto? | A-01 a A-06, A-27 |
| R4-Q2 (58) | ¿Nos pueden mandar el CSV y el SVG de una placa real (de cualquiera de los dos muebles que ya nos mandaron) exportados con «mostrar cortes» activado? | A-02, A-11, A-24, «Demostrado» del parser |
| R4-Q3 (61, ampliada) | Cuando dicen «primero los cortes verticales que cruzan toda la placa»: ¿«vertical» es como queda la placa en la sierra o como se ve en el dibujo de OpenCutList? Después de esos, ¿terminan una franja antes de pasar a la siguiente? ¿Quién define el orden? | D-01, D-R4-1, A-10 |
| R4-Q4 (62) | ¿Qué espesor de sierra y qué refilado usan, y están configurados en OpenCutList? | A-11, A-12, A-28 |
| R4-Q5 (37) | ¿Desde qué dispositivo se marca? ¿Pueden marcar dos personas a la vez? ¿Hace falta saber quién fue? ¿El que corta tiene usuario del ERP? | A-14, A-16, A-17, A-25 |
| R4-Q6 (35) | ¿Qué formato quiere Gabriel? ¿Hace falta imprimirlo? | A-22 |
| R4-Q7 (36) | ¿Planilla por placa o por material? | A-21 |
| R4-Q8 | Pidieron «un check por corte realizado»: ¿cada línea del diagrama es un corte para ustedes, incluido el refilado de los bordes? ¿Marcan el refilado de los bordes? ¿Cuenta para dar una pieza por cortada? | D-02, D-R4-5 |
| R4-Q9 (nueva) | Si dos placas salen iguales, ¿OpenCutList manda un SVG por cada una o uno solo? | A-26 |
| R4-Q10 (nueva) | Las medidas escritas sobre la placa, ¿las quieren finales (con el canto puesto) o las de corte (sin el canto)? Si la pieza está girada en la placa, ¿se escribe igual largo × ancho del listado o como se ve en el dibujo? | A-23 |

---

## 13. Riesgos
- **El SVG de Casa Mueble puede no ser como el del gabinete** (A-02): el perfil (`PERFIL_OCL_7_1`) y el lector acotado lo absorben si cambian los nombres de grupo; si cambia la estructura, hay que tocar `placa.ts`. Mitigación: R4-Q2.
- **Lector de XML propio:** superficie de parseo. Mitigación: subconjunto cerrado, topes, prueba de equivalencia con jsdom y rechazo de todo lo que no es el subconjunto (§6.3).
- **Material no inferible** (dos materiales con las mismas letras y medidas): la placa se ve igual, sin códigos ni enlaces a fichas. Mitigación: R4-Q1.
- **Cookie de terceros en el iframe:** riesgo ya conocido de la integración (spec del ERP §9); R4 no lo agrava.
- **Checks perdidos en un envío nuevo** (A-13): un reenvío arranca de cero. Mitigación: R4-Q5; la alternativa de heredar por sha256 de la placa es barata.
- **Un SVG para varias placas iguales** (R4-Q9): si OpenCutList o el ERP mandan uno solo, la segunda placa física no tendría checks propios. El SVG no trae cantidad; no se puede detectar sin la respuesta.
- **Diagramas de canto en el zip:** OpenCutList también exporta un SVG por tira de canto (`diagrama-canto.svg`, 75000 × 22 mm, sin `OCL_CUT`). Si el ERP los incluye, se muestran como «Diagrama de canto: no es una placa» y no cuentan en el total (A-27, ASUMIDO por el alto ≤ 100 mm); se confirma con R4-Q1. Riesgo que queda: una placa real sin `OCL_CUT` y de ≤ 100 mm de alto (no existe en los tableros de 18 mm) se tomaría como canto.
- **Toques equivocados en el diagrama** (A-25): en celular las zonas de corte y de pieza compiten. Mitigación: marcar es reversible, la lista tiene siempre 44 px y R4-G lo prueba con el dedo.
- **Textos de medidas dentro del SVG:** la letra es «el único `<text>` dentro de la caja» y cualquier `transform` rechaza la placa. El gabinete se exportó sin medidas sobre las piezas y los PDF de Casa Mueble sí las muestran (algunas en vertical). Si el SVG real las trae, las piezas quedarían sin letra y la placa podría quedar `transform-no-soportado`. **Verificación (la hace el equipo, sin Casa Mueble):** reexportar el gabinete desde OpenCutList con las medidas visibles y pasarlo por `leerPlaca`. **Si falla, propuesta ASUMIDA:** un `transform` en un `<text>` no rechaza la placa (ese texto se ignora); con varios textos en una pieza, la letra es el único que no termina en «mm» ni es solo un número; sumar ese SVG al fixture. No bloquea.

## 14. Historial
- **11/12/2026, E-1 a E-10** (solo documentos): resueltas las contradicciones del §8, con dos decisiones del equipo (E-9 y E-10); CA-15 reemplazada por las R4-Q; TP-70 anotada como `it.todo` sin requisito.
- **11/12/2026, enmiendas del §8** (solo documentos): aplicadas en `spec-esquema-pdf.md` (§9, RP10), `modelo-de-datos.md` (entidad 13) y `spec-s6-experiencia-operario.md` (S6-D12). Las contradicciones que quedan en el resto de esos documentos están en el §8 (E-1 a E-10), sin resolver.
- **10/12/2026, sesión R4-F** (rama `r4-seccion-de-cortes`): la pantalla `/erp/proyectos/{uuid}/cortes` (`src/app/erp/proyectos/[uuid]/cortes/page.tsx`; `src/components/erp/cortes/`: `SeccionCortes`, `PlacaDibujo`, `ListaCortes`, `MiniFicha`, `RegistroCortes` y `pedidos.ts`; `src/lib/cortes/vista.ts`, puro) y «Ver cortes» en `ProyectoErp`. R4-44 a R4-52, R4-55 a R4-58, R4-60, R4-61 y R4-63 pasan a Implementado. Pruebas: `tests/cortes/vista.test.ts` y `tests/erp/cortes.pantalla.test.ts`, que monta la pantalla con un `fetch` que llama a las funciones reales de la API sobre la persistencia en memoria. La API y las migraciones no cambiaron. Parada U-pantalla aprobada por el equipo el 10/12.
  - **Decisiones del equipo (10/12), en el §6.5:** la mini-ficha cuenta «Cortes de la pieza: N de M» sin los de borde y suma «Refilado junto al borde: hecho / sin hacer» solo si la pieza tiene uno; `nombre: ""` se muestra «Pieza C04»; el envío nuevo **avisa y ofrece «Recargar»** en lugar de recargar solo; 503 deja reintentar; 401, 403 y 404 con mensajes claros, sin códigos; el caso sintético se rotula.
  - **Cambios de la parada U-pantalla (aprobados por el equipo):** línea de corte hecho en `slate-500` (la `slate-300` no se veía) y «Reintentar» como botón de 44 px.
  - **A revisar (la spec no lo fijaba):** `hourCycle: "h23"` en la hora; la mini-ficha va en el flujo y no fija (iframe); el caso sintético se reconoce por el código `SINTETICO` (ASUMIDO); con dos o más refilados, «1 de 2»; las dos líneas del rótulo van solo si las dos llegan al mínimo; sin código ni letra, el rótulo es «?»; medidas sin separador de miles; los textos de los avisos de error (§6.5), la recarga al volver el foco escucha `visibilitychange` y `focus` sin límite de frecuencia; si al actualizar falla la red, lo que se veía queda con «No se pudo actualizar: sin conexión.»; un estado de otro trabajo que llega tarde se descarta.
  - **Observado en las capturas, a revisar:** en `≥ sm` el código completo de C01 («0001-01-M01-C01») llena la pieza; es lo que da la fórmula de rótulos del §6.5.
  - **Propuestas para el visor y la ficha (no se tocaron):** ninguna surgió de esta sesión.
- **10/12/2026, sesión R4-E** (rama `r4-seccion-de-cortes`): la API de cortes en `src/server/integracion/cortes.ts` y sus tres rutas bajo `src/app/api/erp/proyectos/[uuid]/cortes/`; `trabajoConModelo` exportada de `api.ts`, sin otro cambio de lógica; `tests/erp/cortes.test.ts`. R4-36 a R4-38 y R4-40 a R4-43 pasan a Implementado. Sin cambios de esquema ni dependencias.
  - **Decisiones del equipo (10/12):** (1) se registran eventos solo sobre trabajos `success`, con las respuestas que ya fija el §5.6; (2) los dos avisos del §5.6 llevan forma singular; (3) `qrIdErp` recibe el mismo arreglo que arma `defErp.ts` (`codigosDelListado`, en `codigos.ts`); (4) **D-R4-9, ajustada:** en el ERP simulado «Enviar a UCP» manda el Olmo coherente, sin SVG, y un botón aparte, «Enviar caso sintético de cortes», manda las placas sintéticas con `sintetico-listado.csv` a un proyecto nombrado como caso sintético. «Enviar sin SVG» se quitó porque quedaba igual a «Enviar a UCP».
  - **Modelo del caso sintético:** como ningún modelo del repo coincide con ese listado, `tests/fixtures/cortes/sintetico-paneles.dae` lo genera `scripts/paneles-sinteticos.ts` (`npx vite-node -c vitest.config.ts scripts/paneles-sinteticos.ts`): un panel plano por pieza, con los códigos y medidas del listado, separados en fila; no representa un mueble. El visor del ERP lo agrupa, como a todo modelo del ERP, bajo su módulo «Modelo del ERP» (IE-5), que no se cambió.
  - **Riesgo registrado, sin cambios en esta sesión (decisión del equipo):** la respuesta de `POST /api/trabajos` no tiene tope garantizado (pool de `pg` y guardados sin timeout). Las descargas sí lo tienen (`ERP_TIMEOUT_MS`, también la de `svgPlacas`).
  - **A revisar (la spec no lo fijaba):** el `nombre` de una placa es el del archivo sin carpeta ni `.svg`; una pieza con código y sin nombre en el CSV sale con `nombre: ""`; con el diagrama guardado, un CSV ausente o no publicable responde como `/listado` (404 `no-encontrado` o `sin-listado`), y con `ausente` o `error` el CSV no se mira; un diagrama guardado que ya no se puede abrir (p. ej. se bajó `ERP_SVG_MAX_BYTES`) es `svg: error` con «El diagrama de placas guardado no se puede abrir (<motivo>). Volvé a enviar el proyecto desde el ERP.»; los avisos van primero los de geometría y después los de códigos; en el `POST` se comprueba, en este orden, `Origin` → sesión y proyecto → cuerpo → `envio-nuevo` → placa → `corteId`; el 400 es `{ "error": "pedido-invalido" }` y el 403 `{ "error": "origen" }`, también para un cuerpo que no es JSON o pasa los 4 KB; `nombre` se mide en caracteres (no en unidades UTF-16), vacío es sin nombre, uno que no es texto es 400 y se valida en las cuatro acciones; `deshacer` y `reiniciar` que pierden la carrera dan 409 `desactualizado` con el estado nuevo; una placa ilegible tiene estado, pero `marcar` y `desmarcar` dan 400; `GET …/cortes` hace una consulta de eventos por placa (hasta 50).
- **10/12/2026, sesión R4-D** (rama `r4-seccion-de-cortes`, con `5566d2a` traído por cherry-pick, D-R4-8): recepción de `svgPlacas` en `src/server/integracion/svgPlacas.ts` (`abrirSvgPlacas`, que R4-E reusa, y `recibirSvgPlacas`), `parsearSvgPlacas` en `envio.ts`, `ERP_SVG_MAX_BYTES` (`svgMaxBytes`, también al almacén), el ERP simulado con el zip sintético y «Enviar sin SVG», TIE-23 enmendada y TIE-23f a TIE-23n; la v0.4 de la spec del ERP queda completa con el §7. R4-01 a R4-05 pasan a Implementado; sin cambios de esquema. Además, pedido de la sesión: el almacén rechaza un sha256 que no sea de 64 hexadecimales en minúsculas (`Sha256InvalidoError`) y `createSqlPersistence` rechaza una transacción de Kysely (`TransaccionNoAdmitidaError`). Precisiones de la sesión, **a revisar**: un trabajo `failed` no recibe el SVG y queda `ausente` (el §6.1 no lo dice; como el modelo y el CSV, los archivos se guardan solo con `success`); `cuerpoEnvio` del simulado manda `svgPlacas` solo con `conSvg: true` (así TIE-1 a TIE-21 no cambian) y «Enviar a UCP» siempre, salvo «sin-svg»; el registro suma `svg` y `motivoSvg` solo si el envío trae `svgPlacas` (TIE-19 sin cambios); el nombre sin `nombre` es el último segmento de la ruta decodificado, o «placas», recortado a 200; más de 50 `.svg` es `error` («el zip trae más de 50 placas»), y un archivo que no es zip ni SVG, o un SVG suelto con un byte nulo, también es `error`; el mensaje de `url-rechazada` y de `forma-no-reconocida` lleva ese código entre paréntesis; `DescargaFallida.archivo` suma `svg`. **Para R4-E y R4-G:** el simulado manda las placas sintéticas junto con el CSV del Olmo, y con ese CSV `asignarCodigos` no infiere el material de ninguna de las dos (verificado el 10/12: material `null`, sin códigos y un aviso por placa). Para la demostración hace falta que el simulado mande el `sintetico-listado.csv` o placas armadas con el listado del Olmo: lo decide la sesión que lo necesite. Verificado: sin base 1349 pasan, 40 salteadas, 4 `todo`; con PostgreSQL 17 local descartable, tres corridas de 1488 pasan, 21 salteadas, 4 `todo`; 0 fallas.
- **10/12/2026, revisión antes de cerrar R4-C** (solo pruebas): la prueba de dos `append` en paralelo del contrato no llegaba a chocar contra `cut_event_seq_uq` (pasaba también sin traducir su violación). Se suma en `sql.test.ts` una TR4-31 solo de PostgreSQL que fuerza el choque. Con base: 1423 pasan, 21 salteadas, 4 `todo`, tres corridas. Visto en esa revisión, ajeno a R4: TIE-2 («firma alterada», `tests/erp/token.test.ts`) falla cerca del 0,4% de las veces porque su alteración a veces no cambia ningún byte de la firma; sin corregir.
- **07/12/2026, sesión R4-C, cierre** (rama `r4-seccion-de-cortes`): repositorio SQL de `cutEvents` (`append` lee la última `seq` e inserta `esperado + 1`; lo atómico lo pone `cut_event_seq_uq`, y su violación se informa como `SecuenciaDeCortesDesactualizadaError` con la `seq` que quedó; las de los `CHECK` como `EventoDeCorteInvalidoError`), `jobs.setSvg` y `jobs.getSvg` en SQL; `CutEventRow` y `JobSvgColumns` en `rows.ts`; `toJobSvg`, `toJobSvgColumns`, `toEventoCorte` y `toCutEventRow` en `mappersErp.ts` (los usan memoria y SQL; la memoria ya no guarda el SVG aparte). Almacén: clase `svg` en `src/files/rules.ts` (`image/svg+xml`, sin bytes nulos en todo el archivo, ≤ 5 MB), `claseDe` con `svg` (zip si empieza con «PK», si no SVG suelto; el tope es `svgMaxBytes` en las dos formas) y `svgMaxBytes` en `LimitesAlmacen`. TR4-31 a TR4-35 en verde contra memoria y PostgreSQL 17 local descartable; PB-1 y PB-2 con `cut_event`. R4-30 a R4-35 pasan a Implementado. Precisiones de la sesión, **a revisar**: `CutEventFila` pasó a `rows.ts` como `CutEventRow` (convención del archivo); `getSvg` de una fila que la base admite pero el dominio no (`error` sin `svg_message`, `svg_status` desconocido) lanza `DocumentoInvalidoError`; un `ERP_SVG_MAX_BYTES` en la configuración no existe todavía (lo conecta R4-D: sin él, 5 MB el SVG suelto y 50 MB el zip); el almacén de la base (`file_content`) busca el sha256 tal cual (el §6.4 lo fija en minúscula).
- **07/12/2026, revisión de la parada U-esquema-cortes (`0003_cortes` aprobada con cambios por el equipo)** (rama `r4-seccion-de-cortes`): `CHECK` `job_svg_status_ck` y `job_svg_guardado_ck`; `cut_event_cut_id_ck` sin comparar booleanos; FK `cut_event_job_fk` sin `on delete` y `jobs.abandon` lanza `TrabajoConEventosDeCorteError` (en memoria y en SQL; **ASUMIDO y reversible**, se revisa con el flujo de abandono acordado con Casa Mueble cuando esté integrado al ERP); `append` toma `occurred_at` de `deps.now()` (`NuevoEventoCorte` sin `en`); `EventoDeCorteInvalidoError(restriccion)` en lugar de un `Error` simple. El `down` borra también los dos `CHECK` de `job`. Nota: el `alterTable` con varios `addColumn`/`dropColumn` genera SQL de PostgreSQL; en SQL Server, sin probar (ADR-002). Con esto `0003_cortes` queda cerrada. §6.4 actualizado.
- **07/12/2026, sesión R4-C, primera parte (hasta la parada U-esquema-cortes)** (rama `r4-seccion-de-cortes`): migración `0003_cortes` y su lugar en `db/migrations/index.ts` (`CUT_TABLES`, `ALL_TABLES`); `JobSvg`, `CutEventRepository`, `SecuenciaDeCortesDesactualizadaError`, `Persistence.cutEvents`, `jobs.setSvg` y `jobs.getSvg` en los puertos; implementación en memoria; TR4-31 a TR4-33 en verde contra memoria; R4-30 y TR4-35 escritas para correr con base. R4-30 a R4-33 y R4-35 pasan a En curso. Sin base. Precisiones de la sesión, a revisar en la parada: `setSvg` y `getSvg` de un trabajo ajeno o inexistente lanzan `ReferenciaDeOtroTenantError`; `cutEvents.list` de un trabajo ajeno devuelve `[]` y `append`, `ReferenciaDeOtroTenantError`; el `jobId` se busca en minúsculas (IE-I17); `append` guarda el `en` que recibe; la FK `cut_event_job_fk` no lleva `on delete`.
- **07/12/2026, D-R4-5 en código:** `cortesDeBorde` y `piezasCortadas` sin los cortes de borde (`src/lib/cortes/estado.ts`). Cambia la firma de `piezasCortadas`: en lugar de `tol` recibe las medidas de la placa y `ParametrosPlaca` (§5.4). R4-25 y R4-26 vuelven a Implementado. Sin base.
- **07/12/2026, v0.3** (solo este documento). **D-R4-5, decisión del equipo:** el corte de borde (refilado) no cuenta para dar una pieza por cortada (§3.7, §5.4, §6.5, §9, A-28, R4-25, R4-26, R4-48, R4-Q8). Al escribirla se vio que «sin piezas entre el corte y el borde» también tomaba `v:809.5` del gabinete; el equipo sumó la condición de estar a ≤ `holguraNivel1Mm` del borde. Además: `indice` cuenta solo las piezas legibles (§5.1); textos de aviso de piezas ilegibles y de cortes unificados (§5.6); `CHECK` `cut_event_cut_id_ck` (§6.4, R4-35); R4-62 pasa a Implementado; riesgo de los textos de medidas (§13). Las tres correcciones de la v0.2 ya estaban en el texto.
- **07/12/2026, sesión R4-A** (rama `r4-a`, desde `r4-seccion-de-cortes`): R4-09 a R4-19 pasan a Implementado (`src/lib/cortes/`, `tests/cortes/`, `tests/fixtures/cortes/`); R4-62 en verde sin editar sus pruebas. Sin cambios de texto en los requisitos ni en los contratos; sin base.
- **07/12/2026, sesión R4-B** (rama `r4-b`, desde `r4-seccion-de-cortes`): R4-20 a R4-26 pasan a Implementado (`src/lib/cortes/orden.ts` y `estado.ts`, `tests/cortes/`). El orden del gabinete del §5.3 se verificó a mano desde su SVG: coincide. Sin cambios de texto en los requisitos ni en los contratos; sin base.
- **04/12/2026, v0.2 aprobada por el equipo**, con tres correcciones de texto: (1) §6.4 sin «SQL común a PostgreSQL y SQL Server»; (2) A-27, ASUMIDO, el SVG de canto (sin `OCL_CUT`, alto ≤ 100 mm) se muestra como «Diagrama de canto: no es una placa» y no cuenta en el total, con `esDiagramaCanto` (§5.5), la forma `lectura: "canto"` (§5.6) y sus pruebas en R4-12 y R4-40; (3) A-23 aclara que con la pieza rotada se sigue mostrando L × A, sumado a R4-G y a R4-Q10.
- **04/12/2026, v0.2:** revisión del equipo sobre la v0.1. Solo este documento.
  - **Decisiones del equipo (04/12):** D-R4-1, orden por nivel sin criterio de dirección, `orden-propuesto/1` (§3.1, §5.3, A-10); D-R4-2, medidas en la placa, check desde el diagrama y ancho completo (§3.3, §6.5, A-23, A-25); D-R4-3, `base` solo en `deshacer` y `reiniciar` (§3.4, §5.6, A-16); D-R4-4, `placaId` con sha256 y posición, `sheet_sha256` y `sheet_position` en `cut_event`, lectura memoizada por sha256 (§3.5, §5.1, §5.6, §6.4, A-13). ASUMIDO solo lo que depende de Casa Mueble: qué significa «vertical» (consulta 61).
  - **Ambigüedades:** verificaciones con archivo y línea (§2.1); grupo por `id` exacto; `todosLosCodigos` del listado entero; `.svg` idénticos resueltos por D-R4-4; tramos colineales sin unificar y con aviso (A-24); queda el primer `hecho`; cookie confirmada; zip confirmado; clave de lectura del SVG (§6.4); normalización de TR4-11 (§6.3).
  - **Menores:** mensajes que piden reenviar desde el ERP; aviso de envío nuevo; `CHECK` en `kind`; todo en la v0.4 de la spec del ERP; modelo por sesión.
  - **Agregado al revisar, fuera de lo pedido:** `trabajoUuid` en el `POST` (un envío nuevo con el mismo `.svg` tendría el mismo `placaId`); `finalesMm` y `cortesHechos` en el GET (la mini-ficha y el total del envío no tenían de dónde salir); mínimo de rótulo por ancho de pantalla; `role="group"` en el dibujo; `svgMaxBytes` en el almacén; R4-Q9 y R4-Q10.
- **01/12/2026, v0.1:** Fase 1, solo spec. Relevamiento (§2), contradicciones (§3), decisiones (§4), contratos (§5), diseño (§6), enmienda de IE-I19 a IE-I22 y TIE-23 (§7), fixture sintético (§9), requisitos con estado (§10, todos Planificados) y plan de la Fase 2 (§11).
