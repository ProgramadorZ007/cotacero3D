import { useMemo } from "react";
import { projectBlockedEdges } from "../../data/engine/network";
import type { RoadNetwork } from "../../data/engine/types";
import { blockedEdgeIds, useTriajeStore } from "../../features/triaje/triajeStore";
import type { EdgeId } from "../../types/domain";

/**
 * Tramos bloqueados por reportes CONFIRMADOS en Nivel 3 (aristas a ≤ 25 m), derivados
 * del almacén de triaje. Como el almacén se persiste en localStorage, los bloqueos
 * valen desde el primer render y tras recargar la página.
 * La referencia solo cambia si cambia el contenido, para no recalcular el motor de más.
 */
export function useReportBlockedEdges(network: RoadNetwork): readonly EdgeId[] {
  const { reports } = useTriajeStore();
  // Los ids de tramo no contienen comas: la firma identifica el contenido.
  const signature = useMemo(
    () => projectBlockedEdges(blockedEdgeIds(reports, network.edges), network).join(","),
    [reports, network],
  );
  return useMemo(() => (signature === "" ? [] : signature.split(",")), [signature]);
}
