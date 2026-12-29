# CIMU: Clasificador e Identificador de Muebles en 3D

Aplicación web para talleres de muebles a medida. Cada tipo de pieza tiene un código QR: al escanearlo se abre su ficha (medidas, material y canteado) con el mueble en 3D y la pieza resaltada. Los datos salen de las exportaciones de SketchUp y OpenCutList, y la aplicación se puede embeber en el ERP de Casa Mueble.

Es el Proyecto Integrador Final de Santiago Borda y Lautaro Salina para Ingeniería en Sistemas de Información, Universidad de la Cuenca del Plata (2026). El nombre completo del proyecto es *Clasificador e Identificador de Muebles en 3D*; CIMU es su nombre comercial propuesto y `prototipo-clasificador-mueble-3d` es el nombre de este repositorio.

## Estado de cada parte

| Parte | Dónde | Estado en `main` |
|---|---|---|
| Ficha de pieza y visor 3D | `/p/<qrId>` | Funciona. Lee de PostgreSQL o, sin base, de los datos de ejemplo en memoria |
| Lista de piezas, escáner y hoja de QR | `/`, `/escanear`, `/qr` | Funcionan. Todavía generan QR de mueble y de módulo, que el criterio vigente (solo piezas) elimina |
| Integración con el ERP | `/api/trabajos`, `/api/erp/*`, `/erp/*` | Implementada: recibe el modelo y el CSV, los verifica y muestra el proyecto embebido. Probada con un ERP simulado; falta probar el envío y el iframe con el ERP real. El webhook del contrato no está implementado |
| Lectura del CSV de OpenCutList | `src/lib/csv-ocl` | Implementada para el CSV que envía el ERP. La carga manual de CSV y SVG con revisión humana está en la rama `proto-csv-opencutlist`, sin integrar |
| Importador de prueba | `/importar`, `/prueba/<id>` | Funciona y es descartable. Necesita Vercel Blob |
| Motor de asociación | `src/engine` | Primera pasada implementada. No interviene en las pantallas: se ejecuta con el Eval Harness |
| Eval Harness | `eval` | Versión mínima. G3 y G4 aprueban, G2 falla hasta que existan los resultados esperados revisados a mano, y G1 y G5 no se ejecutan |
| Lectura del PDF por OCR | `src/pdf`, `scripts/ocr-real.ts` | Script manual, sin conexión con la aplicación. Se conserva sin seguir invirtiendo |
| Sección de cortes y guía de armado | | Sin integrar |

## Requisitos

- Node.js 22 o superior y npm.
- Docker, solo para la base de datos local. Sin Docker, la aplicación funciona igual con los datos de ejemplo en memoria.

## Instalación

```bash
git clone https://github.com/santiago-borda/prototipo-clasificador-mueble-3d.git
cd prototipo-clasificador-mueble-3d
npm ci
npm run dev
```

Abrir <http://localhost:3000>. No hace falta ninguna variable de entorno: aparece el Escritorio Olmo, el mueble de ejemplo, con 21 tipos de pieza y 33 piezas. Una ficha para probar: <http://localhost:3000/p/olmo-c04>.

### Con base de datos

La base es PostgreSQL 17 en un contenedor que solo escucha en `127.0.0.1`.

1. Crear en la raíz un archivo `.env` (git lo ignora) con una clave a elección, en letras y números. Docker Compose la lee de ahí:

   ```
   PFG_DB_PASSWORD=unaClaveLocal
   ```

2. Levantar la base:

   ```bash
   npm run db:up
   ```

3. Definir la conexión **en la terminal**, porque los scripts de base no leen los archivos `.env`.

   En bash:

   ```bash
   export DATABASE_URL="postgres://pfg:unaClaveLocal@127.0.0.1:5432/pfg"
   ```

   En PowerShell:

   ```powershell
   $env:DATABASE_URL = "postgres://pfg:unaClaveLocal@127.0.0.1:5432/pfg"
   ```

4. Crear las tablas, cargar los datos de ejemplo e iniciar la aplicación en esa misma terminal:

   ```bash
   npm run db:migrate
   npm run db:seed
   npm run dev
   ```

`db:migrate` y `db:seed` se pueden repetir sin duplicar datos y se niegan a correr contra una base que no sea local. `npm run db:down` detiene la base y conserva los datos. Para una base remota (Neon), ver [docs/spec-s2b-base-remota-neon.md](docs/spec-s2b-base-remota-neon.md).

### Con el ERP simulado

Reproduce el envío de un proyecto y la pantalla embebida sin llamar a ningún servicio externo.

1. Crear `.env.local` con estas dos líneas:

   ```
   ERP_MODO=simulado
   ERP_WEB_ORIGEN=http://localhost:4010
   ```

2. En una terminal, `npm run dev`. En otra, `npm run erp:simulado`.
3. Abrir <http://localhost:4010/anfitrion> (con `localhost`, no con `127.0.0.1`) y tocar **Enviar a UCP**.

Estas variables son solo para desarrollo: con ellas, `npm run build` y `npm start` se detienen a propósito. Por eso no conviene copiar `.env.example` entero como `.env.local`.

## Variables de entorno

Todas son opcionales. [.env.example](.env.example) las explica una por una; ninguna clave va al repositorio.

| Variable | Para qué sirve |
|---|---|
| `PFG_DB_PASSWORD`, `PFG_DB_PORT` | Clave y puerto (5432) de la base local en Docker |
| `DATABASE_URL` | Conexión a PostgreSQL. Vacía: datos de ejemplo en memoria |
| `TEST_DATABASE_URL` | Conexión para las pruebas con base. Vacía: esas pruebas se saltean |
| `DB_REMOTA_HOST` | Confirma el host al migrar una base remota |
| `NEXT_PUBLIC_BASE_URL` | Dirección pública a la que apuntan los QR. Se fija en el build |
| `ERP_WEB_ORIGEN` | Origen del ERP que puede embeber la aplicación. Vacía: la integración está apagada y responde 404 |
| `ERP_MODO` | `real` (valor si falta) o `simulado` |
| `ERP_ISSUER`, `ERP_API_URL`, `ERP_BLOB_ORIGENES` | Emisor de los tokens, API y origen de los archivos del ERP real |
| `ERP_LOGIN_DIRECTO` | `habilitado` activa `/ingresar`, solo en desarrollo |
| `ERP_TIMEOUT_MS`, `ERP_ZIP_MAX_BYTES`, `ERP_CSV_MAX_BYTES` | Límites de las descargas |
| `FILE_STORE` | Dónde se guardan los archivos del ERP: en la base (vacía), `blob` o `local` |
| `BLOB_READ_WRITE_TOKEN`, `IMPORT_UPLOAD_KEY`, `IMPORT_STORE` | Importador de prueba |
| `GOOGLE_APPLICATION_CREDENTIALS` | Ruta de la clave de Cloud Vision, solo para `npm run ocr:real` |

## Pruebas y calidad

```bash
npm test             # suite completa; sin TEST_DATABASE_URL saltea las pruebas con base
npm run lint
npm run typecheck
npm run build
npm run eval         # Eval Harness del motor de asociación
```

Para sumar las pruebas contra PostgreSQL, con la base levantada:

```bash
TEST_DATABASE_URL="postgres://pfg:unaClaveLocal@127.0.0.1:5432/pfg" npm test
```

En PowerShell, definir antes `$env:TEST_DATABASE_URL` y después correr `npm test`.

La suite no accede a la red. Veinte pruebas usan un segundo mueble que no se publica por ser de una clienta de Casa Mueble: sin sus archivos se saltean. `npm run eval` termina con código 1 mientras falten los resultados esperados de G2; es el comportamiento previsto.

El workflow [CI](.github/workflows/ci.yml) corre todo esto en cada solicitud de integración y en cada cambio de `main`. La salida de las pruebas, con su fecha y su commit, queda en la pestaña **Actions**.

## Probar en el celular

La cámara del escáner exige https o `localhost`. Con el celular en la misma red, `npm run dev:lan` permite ver las fichas en `http://<IP de la PC>:3000`, pero no usar la cámara; para eso hace falta la versión publicada.

## Estructura

| Carpeta | Contenido |
|---|---|
| `src/app` | Pantallas y rutas de la API |
| `src/components`, `src/store` | Interfaz, visor 3D y estado de la pantalla |
| `src/model` | Lectura del modelo COLLADA (`.dae`) |
| `src/engine` | Motor de asociación |
| `src/pdf` | Esquema, lectura y validación del PDF de corte |
| `src/importer` | Importador de prueba |
| `src/lib` | Lectura del CSV, protocolo con el ERP y búsqueda de piezas |
| `src/server` | Integración con el ERP del lado del servidor |
| `src/persistence`, `src/files` | Acceso a datos (memoria y SQL) y a archivos |
| `src/data` | Datos del mueble de ejemplo |
| `db` | Migraciones y datos de ejemplo |
| `erp-simulado` | ERP simulado y página anfitriona |
| `eval` | Eval Harness |
| `scripts` | PDF sintéticos y corridas manuales de OCR |
| `tests` | Pruebas |
| `docs` | Especificaciones, decisiones de arquitectura (`docs/adr`) y modelo de datos |
| `public` | Modelo 3D y texturas del mueble de ejemplo |

## Documentación

- [Decisiones de arquitectura](docs/adr/README.md) y [modelo de datos](docs/modelo-de-datos.md).
- [Integración con el ERP](docs/spec-integracion-erp-minima.md) e [importador del CSV](docs/spec-importador-csv-envio.md).
- [Motor de asociación](docs/spec-motor-asociacion.md) y [Eval Harness](docs/spec-t11-harness-minimo.md).
- [ESTADO.md](ESTADO.md) es una foto del 5 de noviembre de 2026. El estado vigente es el de este archivo.

El desarrollo usa Claude Code con las reglas de [CLAUDE.md](CLAUDE.md). El uso de inteligencia artificial se declara en el Anexo IV del documento del proyecto.
