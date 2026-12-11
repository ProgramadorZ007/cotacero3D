import { useRef } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import { FloatingPanel } from "../hud/FloatingPanel";
import { BuildingsLayer } from "./BuildingsLayer";
import { useMapLibre, type UseMapLibreResult } from "./useMapLibre";

export interface MapCanvasProps {
  /** Recibe el estado del mapa para que otras capas (p. ej. edificios) lo usen. */
  children?: (result: UseMapLibreResult) => React.ReactNode;
}

export function MapCanvas({ children }: MapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const result = useMapLibre(containerRef);

  return (
    <>
      <div
        ref={containerRef}
        className="fixed inset-0 h-screen w-screen"
        data-testid="map-container"
      />
      {result.error !== null && (
        <FloatingPanel
          role="alert"
          className="fixed left-1/2 top-1/2 z-50 max-w-sm -translate-x-1/2 -translate-y-1/2 p-4 text-sm text-slate-100"
        >
          <p className="font-semibold">
            {result.map === null
              ? "No se pudo iniciar el mapa 3D"
              : "No se pudo cargar el mapa base"}
          </p>
          <p className="mt-1 text-slate-300">Causa: {result.error}</p>
        </FloatingPanel>
      )}
      <BuildingsLayer {...result} />
      {children?.(result)}
    </>
  );
}
