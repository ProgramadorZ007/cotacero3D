import { useEffect, useState } from 'react';
import { Check, ChevronDown, ImageOff, ListChecks, RotateCcw, ShieldAlert, Trash2 } from 'lucide-react';
import type { EdgeId, FloodLevel, RoadEdge } from '../../types/domain';
import { createLazyDefaultAdapter, type TriajeCloudAdapter } from './awsTriajeAdapter';
import { getTriajeStore, useTriajeStore, type TriajeStore } from './triajeStore';
import { INCIDENT_TYPE_LABELS, type TriageReport } from './types';
import { LevelBadge, SourceBadge } from './ui';
import {
  BUTTON_GHOST,
  BUTTON_PRIMARY,
  FIELD_CLASS,
  LEVEL_STYLES,
  PANEL_CLASS,
  URGENCY_LABELS,
  formatConfidence,
  formatCoords,
} from './uiTokens';

export interface OperatorTriageQueueProps {
  store?: TriajeStore;
  /** Aristas del grafo: si se pasan, el bloqueo incluye todas las aristas a ≤25 m. */
  edges?: readonly RoadEdge[];
  /**
   * Se llama tras confirmar un reporte o restaurar la demo con TODAS las aristas
   * bloqueadas por reportes CONFIRMADOS en Nivel 3, para que el mapa recalcule rutas.
   */
  onReportsChanged?: (blockedEdgeIds: EdgeId[]) => void;
  /** Adaptador cloud para recibir reportes remotos. Por defecto, Amplify si está configurado. */
  adapter?: TriajeCloudAdapter;
  className?: string;
  /** Dentro del panel lateral: sin fondo propio ni scroll interno. */
  embedded?: boolean;
}

const LEVELS: readonly FloodLevel[] = [1, 2, 3];

function formatTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' });
}

function PhotoBox({ report }: { report: TriageReport }) {
  if (report.photoDataUrl) {
    // object-contain: la foto se ve completa, sin recortes.
    return (
      <img
        src={report.photoDataUrl}
        alt={`Foto del reporte en ${report.locationLabel ?? 'ubicación'}`}
        className="max-h-56 w-full rounded-md bg-slate-950 object-contain"
      />
    );
  }
  return (
    <div className="flex h-20 w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-slate-700 bg-slate-900/60 text-xs text-slate-500">
      <ImageOff className="h-4 w-4" aria-hidden="true" />
      {report.photoEvicted ? 'Foto compactada para liberar espacio local' : report.s3Key ? 'Foto en la nube' : 'Sin foto'}
    </div>
  );
}

function TriageCard({ report, onConfirm, onDiscard }: { report: TriageReport; onConfirm: (level: FloodLevel, note: string) => void; onDiscard: (note: string) => void }) {
  const suggested = report.suggestion?.severity ?? report.reportedLevel;
  const [level, setLevel] = useState<FloodLevel>(suggested);
  const [note, setNote] = useState('');

  return (
    <li className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/50 p-3">
      <div className="flex flex-col gap-2">
        <PhotoBox report={report} />
        <div className="min-w-0 space-y-1 text-xs">
          <p className="truncate text-sm font-medium text-slate-100">{report.locationLabel ?? 'Ubicación sin nombre'}</p>
          <p className="text-slate-400">{INCIDENT_TYPE_LABELS[report.incidentType]}</p>
          <p className="text-slate-500 tabular-nums">{formatCoords(report.position)}</p>
          <p className="text-slate-500 tabular-nums">{formatTime(report.reportedAt)}</p>
          <p className="text-slate-500 tabular-nums">Tramos afectados estimados: {report.affectedEdgeIds.length}</p>
        </div>
      </div>

      {report.description && <p className="text-xs italic text-slate-400">"{report.description}"</p>}

      {report.suggestion ? (
        <div className="space-y-1.5 rounded-md border border-slate-800 bg-slate-950/60 p-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Sugerido</span>
            <LevelBadge level={report.suggestion.severity} compact />
            <SourceBadge source={report.suggestion.source} />
            <span className="text-xs text-slate-400 tabular-nums">{URGENCY_LABELS[report.suggestion.urgency]}</span>
            <span className="text-xs text-slate-500 tabular-nums">Confianza {formatConfidence(report.suggestion.confidence)}</span>
          </div>
          <p className="text-xs text-slate-300">{report.suggestion.justification}</p>
        </div>
      ) : (
        <p className="text-xs text-slate-500">Sin sugerencia todavía.</p>
      )}

      <div className="space-y-2">
        <div className="flex gap-1" role="radiogroup" aria-label="Nivel final">
          {LEVELS.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={level === l}
              onClick={() => setLevel(l)}
              className={`min-h-11 flex-1 rounded-md border px-2 py-1.5 text-xs ${level === l ? `${LEVEL_STYLES[l].badge} ring-1 ${LEVEL_STYLES[l].ring}` : 'border-slate-800 bg-slate-900 text-slate-400'}`}
            >
              {LEVEL_STYLES[l].label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-slate-500">{LEVEL_STYLES[level].name} · {LEVEL_STYLES[level].range}</p>
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={200}
          placeholder="Nota del operador (opcional)"
          className={FIELD_CLASS}
        />
        <div className="flex gap-2">
          <button type="button" className={`${BUTTON_PRIMARY} flex-1`} onClick={() => onConfirm(level, note)}>
            <Check className="h-4 w-4" aria-hidden="true" /> Confirmar
          </button>
          <button type="button" className={`${BUTTON_GHOST} flex-1`} onClick={() => onDiscard(note)}>
            <Trash2 className="h-4 w-4" aria-hidden="true" /> Descartar
          </button>
        </div>
      </div>
    </li>
  );
}

export function OperatorTriageQueue({ store = getTriajeStore(), edges, onReportsChanged, adapter, className = '', embedded = false }: OperatorTriageQueueProps) {
  const { pending, processed, persistenceError, lastEvictedPhotos } = useTriajeStore(store);
  const [cloudAdapter] = useState<TriajeCloudAdapter>(() => adapter ?? createLazyDefaultAdapter());
  const [showProcessed, setShowProcessed] = useState(false);

  // Reportes de otros dispositivos. Con el adaptador local no hace nada.
  useEffect(() => cloudAdapter.subscribeToReports((snapshots) => store.mergeRemoteReports(snapshots)), [cloudAdapter, store]);

  const notifyBlocked = () => onReportsChanged?.(store.getBlockedEdgeIdsByReports(edges));

  return (
    <section
      className={`${embedded ? 'text-slate-200' : `${PANEL_CLASS} max-w-md p-4`} flex w-full flex-col gap-3 ${className}`}
      aria-label="Cola de triaje COER"
    >
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-5 w-5 text-[#06B6D4]" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Cola de triaje</h2>
            <p className="text-xs text-slate-400">Vista Operador COER</p>
          </div>
        </div>
        <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 text-xs text-slate-300 tabular-nums">
          {pending.length} pendientes
        </span>
      </header>

      {(persistenceError || lastEvictedPhotos > 0) && (
        <p className="rounded-md border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-3 py-2 text-xs text-[#FCD34D]" role="status">
          {persistenceError
            ? 'El almacenamiento local está lleno: los cambios siguen en memoria.'
            : `Se compactaron ${lastEvictedPhotos} foto(s) antiguas para liberar espacio local.`}
        </p>
      )}

      {pending.length === 0 ? (
        <p className="rounded-lg border border-slate-800 bg-slate-900/40 p-4 text-center text-xs text-slate-500">No hay reportes pendientes.</p>
      ) : (
        <ul className={`flex flex-col gap-3 ${embedded ? '' : 'max-h-[60vh] overflow-y-auto pr-1'}`}>
          {pending.map((r) => (
            <TriageCard
              // Si llega una sugerencia nueva (p. ej. de Bedrock), la tarjeta se reinicia con ese nivel.
              key={`${r.id}:${r.suggestion?.suggestedAt ?? ''}`}
              report={r}
              onConfirm={(level, note) => {
                store.confirmReport(r.id, level, note);
                notifyBlocked();
              }}
              onDiscard={(note) => store.discardReport(r.id, note)}
            />
          ))}
        </ul>
      )}

      <div className="rounded-lg border border-slate-800">
        <button
          type="button"
          onClick={() => setShowProcessed((v) => !v)}
          aria-expanded={showProcessed}
          className="flex min-h-11 w-full items-center justify-between px-3 py-2 text-xs text-slate-300"
        >
          <span className="flex items-center gap-2">
            <ListChecks className="h-4 w-4" aria-hidden="true" /> Procesados ({processed.length})
          </span>
          <ChevronDown className={`h-4 w-4 transition-transform ${showProcessed ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {showProcessed && (
          <ul className="space-y-2 border-t border-slate-800 p-3">
            {processed.length === 0 && <li className="text-xs text-slate-500">Todavía no hay reportes procesados.</li>}
            {processed.map((r) => (
              <li key={r.id} className="flex items-start justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="truncate text-slate-200">{r.locationLabel ?? formatCoords(r.position)}</p>
                  <p className="text-slate-500">
                    {INCIDENT_TYPE_LABELS[r.incidentType]}
                    {r.operatorNote ? ` · ${r.operatorNote}` : ''}
                  </p>
                </div>
                {r.triageStatus === 'CONFIRMADO' && r.finalLevel ? (
                  <LevelBadge level={r.finalLevel} compact />
                ) : (
                  <span className="rounded-md border border-slate-700 px-2 py-0.5 text-slate-400">Descartado</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <button
        type="button"
        className={BUTTON_GHOST}
        onClick={() => {
          store.resetDemoData();
          notifyBlocked();
        }}
      >
        <RotateCcw className="h-4 w-4" aria-hidden="true" /> Restaurar demo
      </button>
    </section>
  );
}
