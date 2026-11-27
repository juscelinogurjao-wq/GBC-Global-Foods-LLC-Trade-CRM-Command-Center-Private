import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { FunnelStage, LeadType, RiskLevel, UrgencyLevel } from '../types/trade';

export function RiskIndicator({ level }: { level: RiskLevel }) {
  if (level === 'Alto') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700 border border-red-200 whitespace-nowrap shrink-0">
        <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Risco Alto
      </span>
    );
  }
  if (level === 'Médio') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-800 border border-amber-200 whitespace-nowrap shrink-0">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Risco Médio
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800 border border-emerald-200 whitespace-nowrap shrink-0">
      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Risco Baixo
    </span>
  );
}

export function LeadTypeBadge({ leadType }: { leadType?: LeadType }) {
  const resolved: LeadType = leadType === 'Fornecedor' ? 'Fornecedor' : 'Comprador';
  const classes =
    resolved === 'Fornecedor'
      ? 'bg-violet-50 text-violet-800 border-violet-200'
      : 'bg-slate-100 text-[#1F3864] border-slate-200';
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap shrink-0 ${classes}`}
    >
      {resolved}
    </span>
  );
}

export function StageBadge({ stage }: { stage: FunnelStage }) {
  const styles: Record<FunnelStage, string> = {
    Prospecção: 'bg-slate-100 text-slate-700 border-slate-200',
    Qualificação: 'bg-sky-50 text-sky-800 border-sky-200',
    'Oferta Enviada': 'bg-indigo-50 text-indigo-800 border-indigo-200',
    'Contra-Proposta': 'bg-amber-50 text-amber-800 border-amber-200',
    Fechamento: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    Embarcado: 'bg-[#1F3864] text-white border-[#1F3864]',
    'Stand-by': 'bg-slate-100 text-slate-500 border-slate-200',
  };

  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold whitespace-nowrap shrink-0 ${styles[stage]}`}
    >
      {stage}
    </span>
  );
}

export function UrgencyLabel({ urgency }: { urgency: UrgencyLevel }) {
  const colorMap: Record<UrgencyLevel, string> = {
    Crítica: 'text-red-700 font-semibold',
    Alta: 'text-amber-700 font-semibold',
    Média: 'text-[#2F5597] font-medium',
    Baixa: 'text-slate-500 font-medium',
  };

  return (
    <span className={`text-xs whitespace-nowrap shrink-0 ${colorMap[urgency]}`}>
      Urgência {urgency}
    </span>
  );
}
