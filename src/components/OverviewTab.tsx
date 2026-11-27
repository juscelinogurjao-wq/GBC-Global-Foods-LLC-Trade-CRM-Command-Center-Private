import { useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie,
} from 'recharts';
import {
  Check,
  Copy,
  ArrowUpRight,
  ShieldAlert,
  Clock,
  TrendingUp,
  Handshake,
  Users,
} from 'lucide-react';
import type {
  ActiveOffer,
  FunnelStage,
  Lead,
  MessageLang,
} from '../types/trade';
import { FUNNEL_STAGES, PRODUCT_CATEGORIES } from '../types/trade';
import {
  buildDefaultSupplierQuoteMessages,
  computeDashboardKPIs,
  formatUsd,
  getPriorityQueue,
} from '../utils/tradeLogic';
import { RiskIndicator, StageBadge, UrgencyLabel } from './StatusText';

interface OverviewTabProps {
  leads: Lead[];
  offers: ActiveOffer[];
  onSelectLead: (lead: Lead) => void;
  onNavigateToPipelineWithStage: (stage: FunnelStage) => void;
}

const CHART_COLORS = ['#1F3864', '#2F5597', '#4472C4', '#638CE0', '#0F766E', '#D97706'];

export function OverviewTab({
  leads,
  offers,
  onSelectLead,
  onNavigateToPipelineWithStage,
}: OverviewTabProps) {
  const [globalLang, setGlobalLang] = useState<MessageLang>('en');
  const [copiedLeadId, setCopiedLeadId] = useState<string | null>(null);

  const kpis = computeDashboardKPIs(leads, offers);
  const priorityQueue = getPriorityQueue(leads);

  const stageChartData = FUNNEL_STAGES.map((stage) => {
    const count = leads.filter((l) => l.stage === stage).length;
    return {
      stage,
      leads: count,
      shortStage: stage === 'Contra-Proposta' ? 'Contra-Prop.' : stage,
    };
  }).filter((d) => d.leads > 0 || d.stage !== 'Stand-by');

  const productChartData = PRODUCT_CATEGORIES.map((category) => {
    const matching = leads.filter((l) => l.category === category);
    const revenue = matching.reduce((sum, l) => sum + l.estimatedRevenueUsd, 0);
    return {
      name: category,
      leads: matching.length,
      revenue,
    };
  }).filter((d) => d.leads > 0);

  async function handleCopyFollowUp(lead: Lead) {
    const text =
      lead.leadType === 'Fornecedor'
        ? lead.supplierQuoteMessages?.[globalLang] ||
          buildDefaultSupplierQuoteMessages(lead)[globalLang]
        : lead.nextMessages[globalLang] ||
          lead.nextMessages[lead.preferredLang] ||
          lead.nextMessages.en;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedLeadId(lead.id);
    window.setTimeout(() => {
      setCopiedLeadId((prev) => (prev === lead.id ? null : prev));
    }, 2000);
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section aria-label="Indicadores Principais" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Leads Ativos</span>
            <Users className="h-4 w-4 text-[#2F5597]" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-[#1F3864] font-mono tabular-nums" data-testid="kpi-active-leads">
              {kpis.activeLeadsCount}
            </span>
            <span className="text-xs text-slate-500">Em carteira</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Fechamento / Contra-Prop.</span>
            <Handshake className="h-4 w-4 text-[#2F5597]" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-[#1F3864] font-mono tabular-nums" data-testid="kpi-closing-leads">
              {kpis.closingOrCounterCount}
            </span>
            <span className="text-xs text-emerald-700 font-medium">Alta tração</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Follow-ups Urgentes</span>
            <Clock className="h-4 w-4 text-amber-600" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-amber-700 font-mono tabular-nums" data-testid="kpi-urgent-leads">
              {kpis.urgentFollowUpsCount}
            </span>
            <span className="text-xs text-slate-500">Crítica + Alta</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
            <span>Receita Cargas Dez/Jan</span>
            <TrendingUp className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="text-xl xl:text-2xl font-bold text-[#1F3864] font-mono tabular-nums truncate" data-testid="kpi-revenue">
              {formatUsd(kpis.estimatedProgrammedRevenueUsd)}
            </span>
          </div>
        </div>

        <div className="bg-white border border-red-200 rounded-xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-red-700 text-xs font-semibold">
            <span>Alertas de Compliance</span>
            <ShieldAlert className="h-4 w-4 text-red-600" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold text-red-700 font-mono tabular-nums" data-testid="kpi-compliance">
              {kpis.complianceAlertsCount}
            </span>
            <span className="text-xs text-red-600 font-medium">
              {leads.filter((l) => l.riskLevel === 'Alto').length} Alto ·{' '}
              {Math.max(0, kpis.complianceAlertsCount - leads.filter((l) => l.riskLevel === 'Alto').length)} Atenção
            </span>
          </div>
        </div>
      </section>

      {/* Interactive Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6" aria-label="Análise Gráfica do Funil e Portfólio">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#1F3864]">Distribuição por Estágio do Funil</h2>
              <p className="text-xs text-slate-500">Clique em uma barra para filtrar o pipeline comercial</p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stageChartData} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="shortStage"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#F1F5F9' }}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                  formatter={(value) => [`${value} leads`, 'Quantidade']}
                />
                <Bar
                  dataKey="leads"
                  radius={[6, 6, 0, 0]}
                  className="cursor-pointer"
                  onClick={(data) => {
                    const payload = (data as unknown as { payload?: { stage?: FunnelStage } })?.payload;
                    if (payload?.stage) {
                      onNavigateToPipelineWithStage(payload.stage);
                    }
                  }}
                >
                  {stageChartData.map((entry, idx) => (
                    <Cell
                      key={entry.stage}
                      fill={
                        entry.stage === 'Fechamento'
                          ? '#16A34A'
                          : entry.stage === 'Contra-Proposta'
                            ? '#D97706'
                            : idx % 2 === 0
                              ? '#1F3864'
                              : '#2F5597'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#1F3864]">Distribuição por Linha de Produto</h2>
              <p className="text-xs text-slate-500">Leads ativos e potencial em USD por categoria</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={productChartData}
                    dataKey="leads"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {productChartData.map((entry, index) => (
                      <Cell key={entry.name} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      borderRadius: '8px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                    formatter={(value, _name, item) => [
                      `${value} leads (${formatUsd(item?.payload?.revenue || 0)})`,
                      item?.payload?.name || '',
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2.5">
              {productChartData.map((item, idx) => (
                <div key={item.name} className="flex items-center justify-between text-xs border-b border-slate-100 pb-1.5 last:border-b-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="h-2.5 w-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-slate-700 truncate">{item.name}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                    <span className="text-slate-500">
                      {item.leads} {item.leads === 1 ? 'lead' : 'leads'}
                    </span>
                    <span className="font-semibold text-[#1F3864]">{formatUsd(item.revenue)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Priority Follow-up Queue */}
      <section aria-label="Fila de Ação Prioritária do Dia" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#1F3864]">Fila de Ação Prioritária do Dia</h2>
            <p className="text-xs text-slate-500">
              Ordenada por urgência, nível de risco e valor potencial em USD — pronta para disparo imediato
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Idioma das mensagens:</span>
            <div className="inline-flex items-center rounded-lg bg-slate-200/70 p-1" role="group" aria-label="Idioma das mensagens de follow-up">
              {(['en', 'es', 'pt'] as const).map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => setGlobalLang(lang)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    globalLang === lang
                      ? 'bg-[#1F3864] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lang.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {priorityQueue.map((lead) => {
            const isCopied = copiedLeadId === lead.id;
            const hasAlert = lead.riskLevel === 'Alto' || Boolean(lead.complianceAlert);

            return (
              <article
                key={lead.id}
                className={`bg-white rounded-xl p-5 border transition-colors flex flex-col justify-between gap-4 ${
                  lead.riskLevel === 'Alto' ? 'border-red-300' : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-[#1F3864] truncate">{lead.name}</h3>
                      <p className="text-xs text-slate-500 truncate">
                        {lead.company} · {lead.ports.join(', ')} ({lead.country})
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StageBadge stage={lead.stage} />
                      <RiskIndicator level={lead.riskLevel} />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                    <UrgencyLabel urgency={lead.urgency} />
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums font-medium text-slate-800">
                      {lead.estimatedFcls} FCLs ({formatUsd(lead.estimatedRevenueUsd)})
                    </span>
                    {lead.targetBidUsdPerTon && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Bid: {formatUsd(lead.targetBidUsdPerTon)}/t
                        </span>
                      </>
                    )}
                  </div>

                  <div className={`rounded-lg p-3 text-xs leading-relaxed ${
                    hasAlert && lead.riskLevel === 'Alto'
                      ? 'bg-red-50 text-red-900 border border-red-200'
                      : 'bg-slate-50 text-slate-700 border border-slate-200/80'
                  }`}>
                    <span className="font-semibold">Gargalo: </span>
                    {lead.bottleneck}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => onSelectLead(lead)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2F5597] hover:text-[#1F3864] py-1.5 px-2.5 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
                  >
                    Abrir Ficha Completa
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopyFollowUp(lead)}
                    aria-label={`Copiar Mensagem de Follow-up para ${lead.name}`}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isCopied
                        ? 'bg-emerald-700 text-white'
                        : 'bg-[#1F3864] text-white hover:bg-[#2F5597]'
                    }`}
                  >
                    {isCopied ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Copiado ({globalLang.toUpperCase()})!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        {lead.leadType === 'Fornecedor'
                          ? 'Copiar Cotação p/ Fornecedor'
                          : 'Copiar Mensagem de Follow-up'}
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
