import { useId, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, CircleCheck, ImageOff, LoaderCircle, MapPin, Send, X } from 'lucide-react';
import type { LngLat, RoadEdge } from '../../types/domain';
import { createLazyDefaultAdapter, submitReportWithFallback, type TriajeCloudAdapter } from './awsTriajeAdapter';
import { CHICLAYO_KNOWN_LOCATIONS } from './chiclayoLocations';
import { getEdgesWithinRadius } from './edgeMatcher';
import { ImageProcessingError, compressImage, formatBytes, type CompressedImage } from './imageUtils';
import { classifyLocally } from './localClassifier';
import { getTriajeStore, useTriajeStore, type TriajeStore } from './triajeStore';
import { INCIDENT_TYPES, INCIDENT_TYPE_LABELS, type IncidentType } from './types';
import { SourceBadge, SuggestionPreview } from './ui';
import { BUTTON_GHOST, BUTTON_PRIMARY, FIELD_CLASS, PANEL_CLASS, formatCoords } from './uiTokens';

export interface CitizenReportFormProps {
  /** Punto elegido en el mapa [lng, lat]. Si es null se usa el selector de intersecciones. */
  selectedCoords?: [number, number] | null;
  /** Aristas del grafo vial para calcular las afectadas a ≤25 m. Opcional. */
  edges?: readonly RoadEdge[];
  store?: TriajeStore;
  adapter?: TriajeCloudAdapter;
  /** Se llama cuando el reporte se crea localmente (estado PENDIENTE). */
  onSubmitted?: (reportId: string) => void;
  /** Descarta el punto del mapa y vuelve al selector de intersecciones. */
  onClearCoords?: () => void;
  className?: string;
  /** Dentro del panel lateral: sin fondo propio y con el botón de envío fijo al pie. */
  embedded?: boolean;
}

type PhotoState =
  | { status: 'vacia' }
  | { status: 'procesando' }
  | { status: 'lista'; image: CompressedImage }
  | { status: 'error'; message: string };

export function CitizenReportForm({
  selectedCoords = null,
  edges,
  store = getTriajeStore(),
  adapter,
  onSubmitted,
  onClearCoords,
  className = '',
  embedded = false,
}: CitizenReportFormProps) {
  const ids = useId();
  const [cloudAdapter] = useState<TriajeCloudAdapter>(() => adapter ?? createLazyDefaultAdapter());
  const { reports } = useTriajeStore(store);

  const [incidentType, setIncidentType] = useState<IncidentType>('aniego_no_registrado');
  const [description, setDescription] = useState('');
  const [locationId, setLocationId] = useState(CHICLAYO_KNOWN_LOCATIONS[0].id);
  const [photo, setPhoto] = useState<PhotoState>({ status: 'vacia' });
  const [fileInputKey, setFileInputKey] = useState(0);
  const [lastReportId, setLastReportId] = useState<string | null>(null);
  const [cloudNote, setCloudNote] = useState<string | null>(null);

  const preset = CHICLAYO_KNOWN_LOCATIONS.find((l) => l.id === locationId) ?? CHICLAYO_KNOWN_LOCATIONS[0];
  const usingMap = selectedCoords !== null;
  const position: LngLat = selectedCoords ? [selectedCoords[0], selectedCoords[1]] : preset.position;
  const locationLabel = usingMap ? 'Punto seleccionado en el mapa' : preset.label;
  // Cálculo barato (decenas de aristas cercanas); no necesita memo.
  const affectedEdgeIds = getEdgesWithinRadius(position, edges, 25, usingMap ? [] : preset.edgeIds);

  const suggestion = classifyLocally({ incidentType, description, locationLabel });

  const lastReport = lastReportId ? reports.find((r) => r.id === lastReportId) : undefined;

  async function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhoto({ status: 'procesando' });
    try {
      setPhoto({ status: 'lista', image: await compressImage(file) });
    } catch (error) {
      const message = error instanceof ImageProcessingError ? error.message : 'No se pudo procesar la foto.';
      setPhoto({ status: 'error', message });
    }
  }

  function clearPhoto() {
    setPhoto({ status: 'vacia' });
    setFileInputKey((k) => k + 1);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (photo.status === 'procesando') return;
    const image = photo.status === 'lista' ? photo.image : undefined;
    const { report, cloud } = submitReportWithFallback(store, cloudAdapter, {
      position,
      incidentType,
      description,
      locationLabel,
      affectedEdgeIds,
      photoDataUrl: image?.dataUrl,
      photoBlob: image?.blob,
    });
    setLastReportId(report.id);
    setCloudNote(null);
    onSubmitted?.(report.id);
    void cloud.then((result) =>
      setCloudNote(
        result.synced
          ? result.suggestionSource === 'AI_BEDROCK'
            ? 'Sincronizado. La IA de Bedrock actualizó la sugerencia.'
            : 'Sincronizado. La sugerencia de IA llegará en segundo plano.'
          : 'Guardado en este dispositivo (modo local).',
      ),
    );
    setDescription('');
    clearPhoto();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={`${embedded ? 'text-slate-200' : `${PANEL_CLASS} max-w-md p-4`} flex w-full flex-col gap-4 ${className}`}
    >
      <header className="flex items-center gap-2">
        <Camera className="h-5 w-5 text-[#06B6D4]" aria-hidden="true" />
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Reportar aniego o bloqueo</h2>
          <p className="text-xs text-slate-400">Un operador del COER valida cada reporte</p>
        </div>
      </header>

      <fieldset className="space-y-2">
        <legend className="text-xs font-medium uppercase tracking-wider text-slate-400">Tipo de incidente</legend>
        <div className="grid gap-2">
          {INCIDENT_TYPES.map((type) => (
            <label
              key={type}
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                incidentType === type ? 'border-[#06B6D4]/70 bg-[#06B6D4]/10 text-slate-100' : 'border-slate-800 bg-slate-900/50 text-slate-300'
              }`}
            >
              <input
                type="radio"
                name={`${ids}-tipo`}
                value={type}
                checked={incidentType === type}
                onChange={() => setIncidentType(type)}
                className="accent-[#06B6D4]"
              />
              {INCIDENT_TYPE_LABELS[type]}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-2">
        <span className="flex items-center gap-1 text-xs font-medium uppercase tracking-wider text-slate-400">
          <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> Ubicación
        </span>
        {usingMap ? (
          <div className="flex items-center gap-2 rounded-lg border border-[#06B6D4]/40 bg-[#06B6D4]/10 px-3 py-2 text-sm text-slate-200">
            <span className="flex-1 tabular-nums">Punto del mapa: {formatCoords(position)}</span>
            {onClearCoords && (
              <button type="button" className={`${BUTTON_GHOST} px-2 py-1 text-xs`} onClick={onClearCoords}>
                Usar intersección
              </button>
            )}
          </div>
        ) : (
          <>
            <select
              aria-label="Intersección conocida"
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              className={FIELD_CLASS}
            >
              {CHICLAYO_KNOWN_LOCATIONS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-cyan-300">o toca el mapa para fijar el punto exacto</p>
          </>
        )}
        <p className="text-xs text-slate-500 tabular-nums">
          Tramos viales afectados estimados: {affectedEdgeIds.length}
        </p>
      </div>

      <div className="space-y-2">
        <label htmlFor={`${ids}-foto`} className="text-xs font-medium uppercase tracking-wider text-slate-400">
          Foto (cámara o galería)
        </label>
        {/* Sin capture: el usuario elige cámara o galería. */}
        <input
          key={fileInputKey}
          id={`${ids}-foto`}
          type="file"
          accept="image/*"
          onChange={(e) => void handlePhoto(e)}
          className="block w-full text-xs text-slate-400 file:mr-3 file:min-h-11 file:rounded-md file:border file:border-slate-700 file:bg-slate-900 file:px-3 file:py-2 file:text-slate-200"
        />
        {photo.status === 'procesando' && (
          <p className="flex items-center gap-2 text-xs text-slate-400">
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Comprimiendo foto...
          </p>
        )}
        {photo.status === 'error' && (
          <p className="flex items-center gap-2 text-xs text-[#FCA5A5]" role="alert">
            <ImageOff className="h-3.5 w-3.5" aria-hidden="true" /> {photo.message}
          </p>
        )}
        {photo.status === 'lista' && (
          <div className="relative overflow-hidden rounded-lg border border-slate-800">
            <img src={photo.image.dataUrl} alt="Vista previa comprimida" className="max-h-48 w-full object-cover" />
            <button type="button" onClick={clearPhoto} className="absolute right-2 top-2 rounded-md bg-slate-950/80 p-1 text-slate-300" aria-label="Quitar foto">
              <X className="h-4 w-4" />
            </button>
            <p className="bg-slate-950/80 px-3 py-1.5 text-xs text-slate-400 tabular-nums">
              {formatBytes(photo.image.originalBytes)} → {formatBytes(photo.image.compressedBytes)} · {photo.image.width}×{photo.image.height} px
            </p>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <label htmlFor={`${ids}-desc`} className="text-xs font-medium uppercase tracking-wider text-slate-400">
          Descripción (opcional)
        </label>
        <textarea
          id={`${ids}-desc`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={400}
          rows={2}
          placeholder="Ej.: el agua cubre la pista y los autos no pasan"
          className={FIELD_CLASS}
        />
      </div>

      <SuggestionPreview suggestion={suggestion} />

      <div className={embedded ? 'sticky bottom-0 -mx-1 bg-slate-950/95 px-1 py-2 backdrop-blur' : ''}>
        <button type="submit" className={`${BUTTON_PRIMARY} w-full`} disabled={photo.status === 'procesando'}>
          <Send className="h-4 w-4" aria-hidden="true" /> Enviar reporte
        </button>
      </div>

      {lastReport && (
        <div className="space-y-1 rounded-lg border border-[#10B981]/40 bg-[#10B981]/10 p-3 text-xs text-slate-200" role="status">
          <p className="flex items-center gap-2 font-medium">
            <CircleCheck className="h-4 w-4 text-[#10B981]" aria-hidden="true" /> Reporte recibido · estado PENDIENTE
          </p>
          <p className="text-slate-400">Un operador del COER lo revisará. La sugerencia no es una decisión final.</p>
          {lastReport.suggestion && (
            <p className="flex items-center gap-2 text-slate-400">
              Sugerencia actual: <SourceBadge source={lastReport.suggestion.source} />
            </p>
          )}
          {cloudNote && <p className="text-slate-500">{cloudNote}</p>}
          <button type="button" className={`${BUTTON_GHOST} mt-1 px-2 py-1 text-xs`} onClick={() => setLastReportId(null)}>
            Cerrar
          </button>
        </div>
      )}
    </form>
  );
}
