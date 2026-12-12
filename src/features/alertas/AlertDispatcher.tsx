import { useMemo, useState } from 'react';
import { Copy, FileText, LoaderCircle, Megaphone, MessageSquare, Share2 } from 'lucide-react';
import { getTriajeStore, useTriajeStore, type TriajeStore } from '../triaje/triajeStore';
import type { TriageReport } from '../triaje/types';
import { LevelBadge } from '../triaje/ui';
import { BUTTON_GHOST, BUTTON_PRIMARY, PANEL_CLASS } from '../triaje/uiTokens';
import {
  buildBulletin,
  generateExecutiveSummary,
  type AlertChannel,
  type AlternateRoute,
  type ExecutiveSummary,
  type ExecutiveSummaryOptions,
} from './alertTemplates';
import { copyTextToClipboard, shareText } from './shareUtils';

export interface AlertDispatcherProps {
  /** Reportes a difundir. Por defecto, los CONFIRMADOS del store de triaje. */
  reports?: readonly TriageReport[];
  store?: TriajeStore;
  /** Rutas alternas calculadas por el motor de ruteo (M2). */
  alternateRoutes?: readonly AlternateRoute[];
  areaName?: string;
  /**
   * Conector opcional a Bedrock para el resumen ejecutivo. No hay backend para él: sin invocador,
   * la UI rotula el resultado como "Plantilla determinista COER" y no sugiere IA.
   */
  executiveSummaryInvoker?: ExecutiveSummaryOptions['invoke'];
  className?: string;
  /** Dentro del panel lateral: sin fondo propio. */
  embedded?: boolean;
}

const CHANNELS: readonly { id: AlertChannel; label: string; icon: typeof MessageSquare }[] = [
  { id: 'SMS_WHATSAPP', label: 'Breve (SMS / WhatsApp)', icon: MessageSquare },
  { id: 'COMUNICADO_COER', label: 'Comunicado COER', icon: FileText },
];

/** Hora del boletín: la última confirmación (así el texto no cambia en cada render). */
function bulletinTime(reports: readonly TriageReport[], fallback: Date): Date {
  const times = reports.map((r) => Date.parse(r.processedAt ?? r.reportedAt)).filter((t) => !Number.isNaN(t));
  return times.length > 0 ? new Date(Math.max(...times)) : fallback;
}

export function AlertDispatcher({
  reports,
  store = getTriajeStore(),
  alternateRoutes,
  areaName = 'Chiclayo',
  executiveSummaryInvoker,
  className = '',
  embedded = false,
}: AlertDispatcherProps) {
  const { confirmed } = useTriajeStore(store);
  const source = reports ?? confirmed;
  const [channel, setChannel] = useState<AlertChannel>('SMS_WHATSAPP');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [summary, setSummary] = useState<ExecutiveSummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [mountedAt] = useState(() => new Date());

  const input = useMemo(
    () => ({ reports: source, generatedAt: bulletinTime(source, mountedAt), alternateRoutes, areaName }),
    [source, alternateRoutes, areaName, mountedAt],
  );
  const bulletin = useMemo(() => buildBulletin(channel, input), [channel, input]);
  const hasData = source.length > 0;

  async function handleCopy() {
    const ok = await copyTextToClipboard(bulletin.text);
    setFeedback(ok ? 'Alerta copiada al portapapeles.' : 'No se pudo copiar. Selecciona el texto y cópialo manualmente.');
  }

  async function handleShare() {
    const outcome = await shareText(bulletin.text);
    setFeedback(
      outcome === 'compartido'
        ? 'Alerta compartida.'
        : outcome === 'cancelado'
          ? 'Compartir cancelado.'
          : outcome === 'whatsapp'
            ? 'Se abrió WhatsApp con la alerta.'
            : 'No se pudo compartir en este dispositivo.',
    );
  }

  async function handleSummary() {
    setSummaryLoading(true);
    setSummary(await generateExecutiveSummary(input, { invoke: executiveSummaryInvoker }));
    setSummaryLoading(false);
  }

  return (
    <section className={`${embedded ? 'text-slate-200' : `${PANEL_CLASS} max-w-md p-4`} flex w-full flex-col gap-3 ${className}`} aria-label="Difusión de alertas">
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Megaphone className="h-5 w-5 text-[#06B6D4]" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-semibold text-slate-100">Difusión de alertas</h2>
            <p className="text-xs text-slate-400">Boletín hiperlocal · niveles estimados</p>
          </div>
        </div>
        <LevelBadge level={bulletin.overallLevel} compact />
      </header>

      <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-800 bg-slate-900/60 p-1" role="tablist" aria-label="Canal">
        {CHANNELS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={channel === id}
            onClick={() => setChannel(id)}
            className={`flex min-h-11 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs ${
              channel === id ? 'bg-[#06B6D4]/15 text-[#67E8F9]' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" /> {label}
          </button>
        ))}
      </div>

      <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-800 bg-slate-950/70 p-3 font-sans text-xs leading-relaxed text-slate-200">
        {bulletin.text}
      </pre>
      <p className="text-[11px] text-slate-500 tabular-nums">
        {bulletin.confirmedCount} reporte(s) confirmado(s) · {bulletin.text.length} caracteres
      </p>

      <div className="flex gap-2">
        <button type="button" className={`${BUTTON_PRIMARY} flex-1`} onClick={() => void handleCopy()}>
          <Copy className="h-4 w-4" aria-hidden="true" /> Copiar
        </button>
        <button type="button" className={`${BUTTON_GHOST} flex-1`} onClick={() => void handleShare()}>
          <Share2 className="h-4 w-4" aria-hidden="true" /> Compartir WhatsApp
        </button>
      </div>
      {feedback && (
        <p className="text-xs text-slate-400" role="status">
          {feedback}
        </p>
      )}

      <div className="space-y-2 border-t border-slate-800 pt-3">
        <button type="button" className={`${BUTTON_GHOST} w-full`} onClick={() => void handleSummary()} disabled={summaryLoading || !hasData}>
          {summaryLoading ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileText className="h-4 w-4" aria-hidden="true" />}
          {executiveSummaryInvoker ? 'Resumen ejecutivo' : 'Resumen ejecutivo · Plantilla determinista COER'}
        </button>
        {summary && (
          <div className="space-y-1 rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs">
            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-slate-400">
              {summary.source === 'AI_BEDROCK' ? 'IA Bedrock' : 'Plantilla determinista COER'}
            </span>
            <p className="leading-relaxed text-slate-300">{summary.text}</p>
          </div>
        )}
      </div>
    </section>
  );
}
