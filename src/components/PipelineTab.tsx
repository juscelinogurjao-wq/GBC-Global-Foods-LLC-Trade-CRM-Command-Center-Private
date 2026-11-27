import { Plus, Search, X, ChevronRight } from 'lucide-react';
import type {
  FunnelStage,
  Lead,
  LeadType,
  ProductCategory,
  RiskLevel,
} from '../types/trade';
import {
  FUNNEL_STAGES,
  LEAD_TYPES,
  PRODUCT_CATEGORIES,
  RISK_LEVELS,
} from '../types/trade';
import { filterLeads, formatUsd } from '../utils/tradeLogic';
import { LeadTypeBadge, RiskIndicator, StageBadge } from './StatusText';

interface PipelineTabProps {
  leads: Lead[];
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  stageFilter: FunnelStage | 'Todos';
  onStageFilterChange: (s: FunnelStage | 'Todos') => void;
  categoryFilter: ProductCategory | 'Todas';
  onCategoryFilterChange: (c: ProductCategory | 'Todas') => void;
  riskFilter: RiskLevel | 'Todos';
  onRiskFilterChange: (r: RiskLevel | 'Todos') => void;
  leadTypeFilter: LeadType | 'Todos';
  onLeadTypeFilterChange: (t: LeadType | 'Todos') => void;
  onQuickStageChange: (leadId: string, nextStage: FunnelStage) => void;
  onSelectLead: (lead: Lead) => void;
  onOpenNewLeadModal: () => void;
}

export function PipelineTab({
  leads,
  searchQuery,
  onSearchQueryChange,
  stageFilter,
  onStageFilterChange,
  categoryFilter,
  onCategoryFilterChange,
  riskFilter,
  onRiskFilterChange,
  leadTypeFilter,
  onLeadTypeFilterChange,
  onQuickStageChange,
  onSelectLead,
  onOpenNewLeadModal,
}: PipelineTabProps) {
  const filteredLeads = filterLeads(leads, {
    query: searchQuery,
    stage: stageFilter,
    category: categoryFilter,
    riskLevel: riskFilter,
    leadType: leadTypeFilter,
  });

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    stageFilter !== 'Todos' ||
    categoryFilter !== 'Todas' ||
    riskFilter !== 'Todos' ||
    leadTypeFilter !== 'Todos';

  function resetFilters() {
    onSearchQueryChange('');
    onStageFilterChange('Todos');
    onCategoryFilterChange('Todas');
    onRiskFilterChange('Todos');
    onLeadTypeFilterChange('Todos');
  }

  return (
    <div className="space-y-5">
      {/* Search & Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="relative flex-1">
            <Search
              className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="crm-search" className="sr-only">
              Buscar leads por nome, empresa, porto de destino, SIF ou produto
            </label>
            <input
              id="crm-search"
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Buscar por nome, empresa, porto, SIF ou produto..."
              className="w-full pl-9 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2F5597] focus:bg-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 lg:w-auto">
            <div>
              <label htmlFor="filter-lead-type" className="sr-only">Categoria de Lead</label>
              <select
                id="filter-lead-type"
                value={leadTypeFilter}
                onChange={(e) => onLeadTypeFilterChange(e.target.value as LeadType | 'Todos')}
                className="w-full py-2 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              >
                <option value="Todos">Lead: Todos</option>
                {LEAD_TYPES.map((typeOption) => (
                  <option key={typeOption} value={typeOption}>
                    {typeOption}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="filter-stage" className="sr-only">Estágio do Funil</label>
              <select
                id="filter-stage"
                value={stageFilter}
                onChange={(e) => onStageFilterChange(e.target.value as FunnelStage | 'Todos')}
                className="w-full py-2 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              >
                <option value="Todos">Estágio: Todos</option>
                {FUNNEL_STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {stage}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="filter-category" className="sr-only">Categoria de Produto</label>
              <select
                id="filter-category"
                value={categoryFilter}
                onChange={(e) => onCategoryFilterChange(e.target.value as ProductCategory | 'Todas')}
                className="w-full py-2 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              >
                <option value="Todas">Produto: Todos</option>
                {PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="filter-risk" className="sr-only">Nível de Risco</label>
              <select
                id="filter-risk"
                value={riskFilter}
                onChange={(e) => onRiskFilterChange(e.target.value as RiskLevel | 'Todos')}
                className="w-full py-2 px-3 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              >
                <option value="Todos">Risco: Todos</option>
                {RISK_LEVELS.map((risk) => (
                  <option key={risk} value={risk}>
                    Risco {risk}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenNewLeadModal}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1F3864] hover:bg-[#2F5597] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Adicionar Novo Lead
          </button>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500">
          <span className="font-mono tabular-nums" data-testid="pipeline-results-count">
            Exibindo {filteredLeads.length} de {leads.length} leads
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#2F5597] hover:text-[#1F3864]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Limpar filtros
            </button>
          )}
        </div>
      </div>

      {/* Empty State */}
      {filteredLeads.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800">
            Nenhum lead encontrado para os critérios selecionados.
          </p>
          <p className="text-xs text-slate-500">
            Ajuste os filtros de busca, estágio ou risco, ou cadastre um novo comprador internacional.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Limpar filtros
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewLeadModal}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1F3864] hover:bg-[#2F5597] rounded-lg transition-colors"
            >
              + Adicionar Novo Lead
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-3 px-4">Contato &amp; Empresa</th>
                    <th className="py-3 px-3">Portos / País</th>
                    <th className="py-3 px-3">Categoria &amp; Demanda</th>
                    <th className="py-3 px-3 text-right">FCLs / Receita</th>
                    <th className="py-3 px-3">Risco</th>
                    <th className="py-3 px-3">Estágio Rápido</th>
                    <th className="py-3 px-4 text-right">Ficha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredLeads.map((lead) => (
                    <tr
                      key={lead.id}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-4 align-top">
                        <button
                          type="button"
                          onClick={() => onSelectLead(lead)}
                          className="text-left group focus:outline-none space-y-1"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[#1F3864] group-hover:text-[#2F5597] group-hover:underline">
                              {lead.name}
                            </span>
                            <LeadTypeBadge leadType={lead.leadType} />
                          </div>
                          <div className="text-xs text-slate-500">
                            {lead.company} · {lead.role}
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-3 align-top text-xs text-slate-700">
                        <div className="font-medium text-slate-900">{lead.ports.join(', ')}</div>
                        <div className="text-slate-500">{lead.country}</div>
                      </td>
                      <td className="py-3 px-3 align-top text-xs text-slate-700 max-w-xs">
                        <div className="font-semibold text-slate-900">{lead.category}</div>
                        <div className="text-slate-500 truncate">
                          {lead.productsInDemand.join(' · ')}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-xs">
                        <div className="font-semibold text-[#1F3864]">
                          {formatUsd(lead.estimatedRevenueUsd)}
                        </div>
                        <div className="text-slate-500">{lead.estimatedFcls} FCLs</div>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <RiskIndicator level={lead.riskLevel} />
                      </td>
                      <td className="py-3 px-3 align-top">
                        <label htmlFor={`stage-select-${lead.id}`} className="sr-only">
                          Alterar estágio de {lead.name}
                        </label>
                        <select
                          id={`stage-select-${lead.id}`}
                          value={lead.stage}
                          onChange={(e) =>
                            onQuickStageChange(lead.id, e.target.value as FunnelStage)
                          }
                          className="py-1.5 px-2.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
                        >
                          {FUNNEL_STAGES.map((stage) => (
                            <option key={stage} value={stage}>
                              {stage}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 align-top text-right">
                        <button
                          type="button"
                          onClick={() => onSelectLead(lead)}
                          aria-label={`Abrir detalhes de ${lead.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#2F5597] hover:text-[#1F3864] hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
                        >
                          Detalhes
                          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filteredLeads.map((lead) => (
              <article
                key={lead.id}
                className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSelectLead(lead)}
                        className="text-left font-bold text-sm text-[#1F3864] hover:underline"
                      >
                        {lead.name}
                      </button>
                      <LeadTypeBadge leadType={lead.leadType} />
                    </div>
                    <p className="text-xs text-slate-500">
                      {lead.company} · {lead.ports.join(', ')}
                    </p>
                  </div>
                  <RiskIndicator level={lead.riskLevel} />
                </div>

                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>{lead.category} · {lead.productsInDemand[0]}</span>
                  <span className="font-mono tabular-nums font-semibold text-[#1F3864]">
                    {lead.estimatedFcls} FCL · {formatUsd(lead.estimatedRevenueUsd)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <StageBadge stage={lead.stage} />
                    <label htmlFor={`mobile-stage-${lead.id}`} className="sr-only">
                      Estágio de {lead.name}
                    </label>
                    <select
                      id={`mobile-stage-${lead.id}`}
                      value={lead.stage}
                      onChange={(e) =>
                        onQuickStageChange(lead.id, e.target.value as FunnelStage)
                      }
                      className="py-1 px-2 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-800"
                    >
                      {FUNNEL_STAGES.map((stage) => (
                        <option key={stage} value={stage}>
                          {stage}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectLead(lead)}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1F3864] rounded-lg"
                  >
                    Abrir Ficha
                  </button>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
