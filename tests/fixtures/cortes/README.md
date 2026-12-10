# FIXTURE SINTÉTICO: NO ES DATO REAL

Placas y listado escritos para las pruebas de la sección de cortes (`docs/spec-r4-seccion-de-cortes.md` §9). No los
generó OpenCutList: copian el formato de los SVG del gabinete de prueba del equipo (`../csv-ocl/gabinete/`).

- `sintetico-placa-1.svg`: 2000 × 1200 mm, piezas como `<g>` con `<path>` y `<text>`.
- `sintetico-placa-2.svg`: 1000 × 500 mm, piezas como `<rect>` y `<text>` hermanos.
- `sintetico-listado.csv`: el listado de las dos placas.
- `sintetico-paneles.dae`: el modelo 3D de ese listado para el ERP simulado (D-R4-9): paneles planos sueltos, con sus
  códigos y medidas. **No es un mueble armado ni tiene módulos.** No se edita a mano: lo genera
  `npx vite-node -c vitest.config.ts scripts/paneles-sinteticos.ts`.

**Las únicas medidas reales son las finales de C01 (980 × 550 mm) y de C07 (404 × 36 mm).** Todo lo demás es
inventado: las placas, las piezas `9999-…`, las cantidades, los nombres, el material «SINTÉTICO 18», los 18 mm de C07 y
la separación de dibujo de 4 mm, que **no es el espesor de sierra**. No hay refilado. Crudas = finales: no supone canto.
