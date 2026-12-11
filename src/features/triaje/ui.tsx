import { Bot, Cpu } from 'lucide-react';
import type { FloodLevel } from '../../types/domain';
import type { SuggestionSource, TriageSuggestion } from './types';
import { LEVEL_STYLES, SOURCE_LABELS, URGENCY_LABELS, formatConfidence } from './uiTokens';

export function LevelBadge({ level, compact = false }: { level: FloodLevel; compact?: boolean }) {
  const style = LEVEL_STYLES[level];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${style.badge}`}>
      <span className={`h-2 w-2 rounded-full ${style.dot}`} aria-hidden="true" />
      {style.label}
      {!compact && <span className="font-normal opacity-80">· {style.range}</span>}
    </span>
  );
}

export function SourceBadge({ source }: { source: SuggestionSource }) {
  const isAi = source === 'AI_BEDROCK';
  const Icon = isAi ? Bot : Cpu;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs ${
        isAi ? 'border-[#06B6D4]/50 bg-[#06B6D4]/10 text-[#67E8F9]' : 'border-slate-600 bg-slate-800/70 text-slate-300'
      }`}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {SOURCE_LABELS[source]}
    </span>
  );
}

export function SuggestionPreview({ suggestion }: { suggestion: TriageSuggestion }) {
  return (
    <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/60 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Sugerido
        </span>
        <LevelBadge level={suggestion.severity} />
        <SourceBadge source={suggestion.source} />
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400 tabular-nums">
        <span>{URGENCY_LABELS[suggestion.urgency]}</span>
        <span>Confianza {formatConfidence(suggestion.confidence)}</span>
      </div>
      <p className="text-xs leading-relaxed text-slate-300">{suggestion.justification}</p>
    </div>
  );
}
