import { useEffect, useMemo, useRef } from "react";
import { projectBlockedEdges } from "../../data/engine/network";
import { blockedEdgeIds, useTriajeStore } from "../../features/triaje/triajeStore";
import type { EdgeId } from "../../types/domain";
import { useViewer } from "./ViewerProvider";

function sameContent(a: readonly EdgeId[], b: readonly EdgeId[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/**
 * Mantiene `reportBlockedEdgeIds` del visor sincronizado con el almacén de triaje:
 * incluye los reportes ya guardados al montar y solo escribe si el contenido cambió.
 */
export function useReportBlockedEdges(): void {
  const { reports } = useTriajeStore();
  const { network, setReportBlockedEdgeIds } = useViewer();
  const lastRef = useRef<readonly EdgeId[] | null>(null);

  const projected = useMemo(
    () => projectBlockedEdges(blockedEdgeIds(reports, network.edges), network),
    [reports, network],
  );

  useEffect(() => {
    const last = lastRef.current;
    if (last !== null && sameContent(last, projected)) return;
    // Primer paso: el valor inicial del visor es [], no se escribe si no hay nada.
    if (last === null && projected.length === 0) {
      lastRef.current = projected;
      return;
    }
    lastRef.current = projected;
    setReportBlockedEdgeIds(projected);
  }, [projected, setReportBlockedEdgeIds]);
}
