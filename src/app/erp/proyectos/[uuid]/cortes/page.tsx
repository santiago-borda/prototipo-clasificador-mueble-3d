import { SeccionCortes } from "@/components/erp/cortes/SeccionCortes";

// R4-F (docs/spec-r4-seccion-de-cortes.md §6.5): la sección de cortes del último envío. Vive dentro del layout del
// proyecto: MarcoErp ya maneja la sesión, el tema y `ucp:alto`.
export default async function CortesErpPagina({ params }: { params: Promise<{ uuid: string }> }) {
  const { uuid } = await params;
  return <SeccionCortes proyectoUuid={uuid} />;
}
