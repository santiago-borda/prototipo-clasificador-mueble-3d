// D-R4-9 (docs/spec-r4-seccion-de-cortes.md §14): modelo 3D del caso sintético de cortes. DATO SINTÉTICO, NO ES DATO
// REAL. No es código de la app: lo usan el ERP simulado y las pruebas.
//
// Son paneles planos sueltos, uno por instancia del listado, con su código y sus medidas, apoyados en una fila. Nada
// más: no es un mueble armado ni tiene módulos ni grupos. La estructura es la de un export de SketchUp (componentes
// `_<código>` en library_nodes, una instancia por pieza física), que es lo que lee el visor. Pura y determinista.

import { leerCsvDelEnvio } from "@/lib/csv-ocl/envio";

const SEPARACION_MM = 100;

// Esquinas de la caja unidad y dos triángulos por cara, hacia afuera.
const ESQUINAS = [
  [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
  [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1],
] as const;
const TRIANGULOS = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];

/** Caja de largo × espesor × ancho (Y arriba: el panel queda acostado), en milímetros. */
function geometria(id: string, x: number, y: number, z: number): string {
  const posiciones = ESQUINAS.flatMap(([a, b, c]) => [a * x, b * y, c * z]).join(" ");
  return `<geometry id="${id}"><mesh>
<source id="${id}-pos"><float_array id="${id}-arr" count="24">${posiciones}</float_array>
<technique_common><accessor count="8" source="#${id}-arr" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source>
<vertices id="${id}-vtx"><input semantic="POSITION" source="#${id}-pos"/></vertices>
<triangles count="12" material="Placa"><input offset="0" semantic="VERTEX" source="#${id}-vtx"/><p>${TRIANGULOS.join(" ")}</p></triangles>
</mesh></geometry>`;
}

/** El .dae (texto UTF-8, saltos `\n`) del listado: `csv` son los bytes de sintetico-listado.csv. */
export function panelesSinteticos(csv: Uint8Array): string {
  const lectura = leerCsvDelEnvio(csv);
  if (!lectura.ok) throw new Error(lectura.mensaje);

  const geometrias: string[] = [];
  const componentes: string[] = [];
  const instancias: string[] = [];
  let x = 0;
  lectura.listado.piezas.forEach((pieza, i) => {
    geometrias.push(geometria(`GEO-${i}`, pieza.largoMm, pieza.espesorMm, pieza.anchoMm));
    componentes.push(
      `<node id="COMP-${i}" name="_${pieza.codigo}"><instance_geometry url="#GEO-${i}"><bind_material><technique_common><instance_material symbol="Placa" target="#MAT"/></technique_common></bind_material></instance_geometry></node>`,
    );
    for (let n = 1; n <= pieza.cantidad; n++) {
      instancias.push(`<node id="INST-${i}-${n}" name="instance_${instancias.length}"><matrix>1 0 0 ${x} 0 1 0 0 0 0 1 0 0 0 0 1</matrix><instance_node url="#COMP-${i}"/></node>`);
      x += pieza.largoMm + SEPARACION_MM;
    }
  });

  return `<?xml version="1.0" encoding="utf-8"?>
<!-- FIXTURE SINTÉTICO: NO ES DATO REAL. Paneles planos con los códigos y medidas de sintetico-listado.csv; no es un mueble armado. Lo genera scripts/paneles-sinteticos.ts: no editar a mano. -->
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
<asset><unit meter="0.001" name="millimeter"/><up_axis>Y_UP</up_axis></asset>
<library_visual_scenes><visual_scene id="ESCENA">
${instancias.join("\n")}
</visual_scene></library_visual_scenes>
<library_nodes>
${componentes.join("\n")}
</library_nodes>
<library_geometries>
${geometrias.join("\n")}
</library_geometries>
<library_materials><material id="MAT" name="Panel_sintetico"><instance_effect url="#FX"/></material></library_materials>
<library_effects><effect id="FX"><profile_COMMON><technique sid="COMMON"><lambert><diffuse><color>1 1 1 1</color></diffuse></lambert></technique></profile_COMMON></effect></library_effects>
<scene><instance_visual_scene url="#ESCENA"/></scene>
</COLLADA>
`;
}
