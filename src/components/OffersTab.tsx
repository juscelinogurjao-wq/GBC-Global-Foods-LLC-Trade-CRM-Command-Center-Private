import { useState } from 'react';
import { Check, Copy, Edit3, FileText, Plus, RotateCcw, Users } from 'lucide-react';
import type { ActiveOffer, Lead, MessageLang } from '../types/trade';
import {
  analyzePipelineMatchesForOffer,
  computeOffersSummary,
  computeOfferTotalRevenue,
  computeOfferTotalVolume,
  formatNumberPt,
  formatUsd,
  generateOffersBroadcastText,
} from '../utils/tradeLogic';
import { OfferFormModal } from './OfferFormModal';

interface OffersTabProps {
  offers: ActiveOffer[];
  leads: Lead[];
  onUpdateOffer: (offerId: string, patch: Partial<ActiveOffer>) => void;
  onSaveOffer: (offer: ActiveOffer) => void;
  onDeleteOffer: (offerId: string) => void;
  onResetOffers: () => void;
  onSelectLead: (lead: Lead) => void;
}

export function OffersTab({
  offers,
  leads,
  onUpdateOffer,
  onSaveOffer,
  onDeleteOffer,
  onResetOffers,
  onSelectLead,
}: OffersTabProps) {
  const [broadcastLang, setBroadcastLang] = useState<MessageLang>('en');
  const [showTextBox, setShowTextBox] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [isOfferModalOpen, setIsOfferModalOpen] = useState(false);
  const [editingOffer, setEditingOffer] = useState<ActiveOffer | null>(null);
  const [expandedMatchOffers, setExpandedMatchOffers] = useState<Record<string, boolean>>({});

  const summary = computeOffersSummary(offers);
  const formattedText = generateOffersBroadcastText(offers, broadcastLang);

  const buyerPoolCount = leads.filter(
    (l) => l.stage !== 'Stand-by' && l.leadType !== 'Fornecedor'
  ).length;
  const offerMatchesMap = new Map(
    offers.map((offer) => [offer.id, analyzePipelineMatchesForOffer(offer, leads)])
  );
  const uniqueMatchedLeadIds = new Set<string>();
  let totalMatchLinks = 0;
  for (const matches of offerMatchesMap.values()) {
    totalMatchLinks += matches.length;
    for (const m of matches) {
      uniqueMatchedLeadIds.add(m.lead.id);
    }
  }

  function toggleExpandMatches(offerId: string) {
    setExpandedMatchOffers((prev) => ({ ...prev, [offerId]: !prev[offerId] }));
  }

  async function handleCopyBroadcast() {
    try {
      await navigator.clipboard.writeText(formattedText);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = formattedText;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedText(true);
    window.setTimeout(() => setCopiedText(false), 2000);
  }

  return (
    <div className="space-y-6">
      {/* Real-time Simulator Summary Strip */}
      <section aria-label="Resumo do Simulador de Receita Dez/Jan" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Total de Contêineres (Dez/Jan)</div>
          <div className="mt-1.5 text-2xl font-bold text-[#1F3864] font-mono tabular-nums" data-testid="offers-total-fcls">
            {summary.totalFcls} FCLs
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Capacidade alocada</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Volume Total Programado</div>
          <div className="mt-1.5 text-2xl font-bold text-[#1F3864] font-mono tabular-nums" data-testid="offers-total-volume">
            {formatNumberPt(summary.totalVolumeTons, 0)} t
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Toneladas métricas líquidas</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Preço Médio Ponderado CFR</div>
          <div className="mt-1.5 text-2xl font-bold text-[#2F5597] font-mono tabular-nums" data-testid="offers-weighted-price">
            {formatUsd(summary.weightedAvgPriceUsdPerTon)}/t
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Média ponderada por tonelagem</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500">Receita Total Estimada (CFR)</div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-700 font-mono tabular-nums" data-testid="offers-total-revenue">
            {formatUsd(summary.totalRevenueUsd)}
          </div>
          <div className="text-xs text-slate-500 mt-0.5">Base 30/70 ou 40/60 T/T</div>
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl p-4">
        <div>
          <h2 className="text-base font-bold text-[#1F3864]">
            Simulador de Cargas Ativas — Janela Dezembro / Janeiro
          </h2>
          <p className="text-xs text-slate-500">
            Edite Qtd FCL, Peso/FCL ou Preço CFR (USD/t) para recalcular o faturamento e o preço médio ponderado em tempo real.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setEditingOffer(null);
              setIsOfferModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2F5597] hover:bg-[#1F3864] rounded-lg transition-colors whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Nova Oferta
          </button>
          <button
            type="button"
            onClick={onResetOffers}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Restaurar Tabela Base
          </button>
          <button
            type="button"
            onClick={() => setShowTextBox((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1F3864] hover:bg-[#2F5597] rounded-lg transition-colors whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            {showTextBox ? 'Ocultar Texto WhatsApp / E-mail' : 'Gerar Texto WhatsApp / E-mail'}
          </button>
        </div>
      </div>

      {/* Pipeline Categoria & Demanda Match Strip */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-700"
        aria-label="Cruzamento com Pipeline de Leads e CRM"
      >
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-[#2F5597] shrink-0" aria-hidden="true" />
          <span>
            <strong className="text-[#1F3864]">Cruzamento Pipeline &amp; CRM (Categoria &amp; Demanda):</strong>{' '}
            {uniqueMatchedLeadIds.size} de {buyerPoolCount} compradores ativos compatíveis com as ofertas atuais ({totalMatchLinks} combinações).
          </span>
        </div>
        <span className="text-[11px] text-slate-500">
          Clique no lead compatível para abrir a ficha e disparar a proposta.
        </span>
      </div>

      {/* WhatsApp / Email Broadcast Panel */}
      {showTextBox && (
        <section className="bg-white border border-[#2F5597]/30 rounded-xl p-5 space-y-3" aria-label="Texto formatado de ofertas">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h3 className="text-sm font-bold text-[#1F3864]">Lista Formatada para Envio</h3>
              <div className="inline-flex items-center rounded-lg bg-slate-100 p-1">
                {(['en', 'es', 'pt'] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setBroadcastLang(lang)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                      broadcastLang === lang
                        ? 'bg-[#1F3864] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lang.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleCopyBroadcast}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
                copiedText
                  ? 'bg-emerald-700 text-white'
                  : 'bg-[#1F3864] text-white hover:bg-[#2F5597]'
              }`}
            >
              {copiedText ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Tabela Copiada!
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copiar Texto Completo
                </>
              )}
            </button>
          </div>
          <pre className="p-4 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed overflow-x-auto">
            {formattedText}
          </pre>
        </section>
      )}

      {/* Desktop Editable Table */}
      <div className="hidden lg:block bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Produto &amp; SIFs / Marcas</th>
                <th className="py-3 px-3">Embalagem</th>
                <th className="py-3 px-3 text-right">Qtd FCL</th>
                <th className="py-3 px-3 text-right">Peso/FCL (t)</th>
                <th className="py-3 px-3 text-right">Volume Total (t)</th>
                <th className="py-3 px-3 text-right">Preço CFR (USD/t)</th>
                <th className="py-3 px-3 text-right">Receita Total (USD)</th>
                <th className="py-3 px-4">Leads Compatíveis (Categoria &amp; Demanda)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {offers.map((offer) => {
                const vol = computeOfferTotalVolume(offer);
                const rev = computeOfferTotalRevenue(offer);
                const compatibleMatches = offerMatchesMap.get(offer.id) || [];
                const isExpanded = Boolean(expandedMatchOffers[offer.id]);
                const visibleMatches = isExpanded ? compatibleMatches : compatibleMatches.slice(0, 3);

                return (
                  <tr key={offer.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 align-top space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#1F3864]">{offer.product}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingOffer(offer);
                            setIsOfferModalOpen(true);
                          }}
                          aria-label={`Editar oferta ${offer.product}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-[#2F5597] hover:text-[#1F3864] hover:bg-slate-100 rounded transition-colors shrink-0"
                        >
                          <Edit3 className="h-3 w-3" aria-hidden="true" />
                          Editar
                        </button>
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {offer.category} · {offer.sifCodes.join(' / ')}
                      </div>
                      {offer.brands && offer.brands.length > 0 && (
                        <div className="text-[11px] text-slate-600">
                          <span className="font-semibold text-slate-700">Marcas:</span>{' '}
                          {offer.brands.join(', ')}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 align-top text-xs text-slate-600 max-w-[180px]">
                      {offer.packaging}
                    </td>
                    <td className="py-3 px-3 align-top text-right">
                      <label htmlFor={`fcl-${offer.id}`} className="sr-only">
                        Qtd FCL para {offer.product}
                      </label>
                      <input
                        id={`fcl-${offer.id}`}
                        type="number"
                        min="0"
                        step="1"
                        value={offer.fclCount}
                        onChange={(e) =>
                          onUpdateOffer(offer.id, {
                            fclCount: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-20 px-2 py-1 text-right font-mono tabular-nums text-xs font-semibold bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2F5597] focus:bg-white"
                      />
                    </td>
                    <td className="py-3 px-3 align-top text-right">
                      <label htmlFor={`weight-${offer.id}`} className="sr-only">
                        Peso por FCL para {offer.product}
                      </label>
                      <input
                        id={`weight-${offer.id}`}
                        type="number"
                        min="1"
                        step="0.5"
                        value={offer.weightPerFclTons}
                        onChange={(e) =>
                          onUpdateOffer(offer.id, {
                            weightPerFclTons: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        className="w-20 px-2 py-1 text-right font-mono tabular-nums text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2F5597] focus:bg-white"
                      />
                    </td>
                    <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-xs font-medium text-slate-700 pt-4">
                      {formatNumberPt(vol, 0)} t
                    </td>
                    <td className="py-3 px-3 align-top text-right">
                      <label htmlFor={`price-${offer.id}`} className="sr-only">
                        Preço CFR USD por tonelada para {offer.product}
                      </label>
                      <input
                        id={`price-${offer.id}`}
                        type="number"
                        min="0"
                        step="10"
                        value={offer.priceCfrUsdPerTon}
                        onChange={(e) =>
                          onUpdateOffer(offer.id, {
                            priceCfrUsdPerTon: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="w-24 px-2 py-1 text-right font-mono tabular-nums text-xs font-semibold bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#2F5597] focus:bg-white"
                      />
                    </td>
                    <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-xs font-bold text-[#1F3864] pt-4">
                      {formatUsd(rev)}
                    </td>
                    <td className="py-3 px-4 align-top">
                      {compatibleMatches.length === 0 ? (
                        <span className="text-[11px] text-slate-400 italic">
                          Sem match ativo no Pipeline
                        </span>
                      ) : (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {visibleMatches.map(({ lead, matchType }) => (
                              <button
                                key={lead.id}
                                type="button"
                                onClick={() => onSelectLead(lead)}
                                title={`${lead.name} (${lead.company}) · ${matchType}: ${lead.category} · ${lead.productsInDemand.join(', ')}`}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#2F5597] hover:text-[#1F3864] hover:underline text-left"
                              >
                                <span>
                                  {lead.name.split(' ')[0]} ({lead.ports[0]})
                                </span>
                                <span
                                  className={`px-1 py-0.2 rounded text-[9px] font-semibold ${
                                    matchType === 'Categoria & Demanda'
                                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                      : matchType === 'Demanda'
                                        ? 'bg-blue-50 text-blue-800 border border-blue-200'
                                        : 'bg-slate-100 text-slate-700 border border-slate-200'
                                  }`}
                                >
                                  {matchType === 'Categoria & Demanda'
                                    ? 'Cat+Dem'
                                    : matchType === 'Demanda'
                                      ? 'Demanda'
                                      : 'Cat.'}
                                </span>
                              </button>
                            ))}
                            {compatibleMatches.length > 3 && (
                              <button
                                type="button"
                                onClick={() => toggleExpandMatches(offer.id)}
                                className="text-[11px] text-[#1F3864] hover:underline font-mono font-semibold"
                              >
                                {isExpanded
                                  ? 'Mostrar menos'
                                  : `+${compatibleMatches.length - 3} ver todos`}
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 border-t border-slate-200 font-mono tabular-nums text-xs font-bold text-[#1F3864]">
                <td className="py-3 px-4 font-sans">TOTAIS &amp; MÉDIA PONDERADA</td>
                <td className="py-3 px-3" />
                <td className="py-3 px-3 text-right">{summary.totalFcls} FCLs</td>
                <td className="py-3 px-3 text-right">—</td>
                <td className="py-3 px-3 text-right">{formatNumberPt(summary.totalVolumeTons, 0)} t</td>
                <td className="py-3 px-3 text-right">{formatUsd(summary.weightedAvgPriceUsdPerTon)}/t</td>
                <td className="py-3 px-3 text-right text-emerald-700">{formatUsd(summary.totalRevenueUsd)}</td>
                <td className="py-3 px-4" />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Mobile / Tablet Editable Cards */}
      <div className="lg:hidden space-y-3">
        {offers.map((offer) => {
          const vol = computeOfferTotalVolume(offer);
          const rev = computeOfferTotalRevenue(offer);
          const compatibleMatches = offerMatchesMap.get(offer.id) || [];
          return (
            <article key={offer.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-sm text-[#1F3864]">{offer.product}</h3>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingOffer(offer);
                        setIsOfferModalOpen(true);
                      }}
                      className="text-[11px] font-semibold text-[#2F5597] hover:underline"
                    >
                      Editar
                    </button>
                  </div>
                  <p className="text-xs text-slate-500">{offer.packaging}</p>
                  <p className="text-[11px] font-mono text-slate-500">
                    {offer.sifCodes.join(' / ')}
                    {offer.brands && offer.brands.length > 0
                      ? ` · Marcas: ${offer.brands.join(', ')}`
                      : ''}
                  </p>
                </div>
                <span className="font-mono tabular-nums text-xs font-bold text-[#1F3864]">
                  {formatUsd(rev)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor={`m-fcl-${offer.id}`} className="block text-[11px] text-slate-500 mb-1">
                    Qtd FCL
                  </label>
                  <input
                    id={`m-fcl-${offer.id}`}
                    type="number"
                    min="0"
                    value={offer.fclCount}
                    onChange={(e) =>
                      onUpdateOffer(offer.id, {
                        fclCount: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-2 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor={`m-weight-${offer.id}`} className="block text-[11px] text-slate-500 mb-1">
                    Peso/FCL (t)
                  </label>
                  <input
                    id={`m-weight-${offer.id}`}
                    type="number"
                    min="1"
                    value={offer.weightPerFclTons}
                    onChange={(e) =>
                      onUpdateOffer(offer.id, {
                        weightPerFclTons: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className="w-full px-2 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                  />
                </div>
                <div>
                  <label htmlFor={`m-price-${offer.id}`} className="block text-[11px] text-slate-500 mb-1">
                    CFR (USD/t)
                  </label>
                  <input
                    id={`m-price-${offer.id}`}
                    type="number"
                    min="0"
                    step="10"
                    value={offer.priceCfrUsdPerTon}
                    onChange={(e) =>
                      onUpdateOffer(offer.id, {
                        priceCfrUsdPerTon: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full px-2 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-2 border-t border-slate-100">
                <span className="font-mono tabular-nums">Volume: {formatNumberPt(vol, 0)} t</span>
                <div className="flex flex-wrap gap-2">
                  {compatibleMatches.slice(0, 3).map(({ lead, matchType }) => (
                    <button
                      key={lead.id}
                      type="button"
                      onClick={() => onSelectLead(lead)}
                      className="text-xs font-semibold text-[#2F5597] hover:underline"
                    >
                      {lead.name.split(' ')[0]} ({matchType === 'Categoria' ? 'Cat.' : 'Dem.'})
                    </button>
                  ))}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <OfferFormModal
        isOpen={isOfferModalOpen}
        editingOffer={editingOffer}
        onClose={() => {
          setIsOfferModalOpen(false);
          setEditingOffer(null);
        }}
        onSave={(saved) => {
          onSaveOffer(saved);
          setIsOfferModalOpen(false);
          setEditingOffer(null);
        }}
        onDelete={(offerId) => {
          onDeleteOffer(offerId);
          setIsOfferModalOpen(false);
          setEditingOffer(null);
        }}
      />
    </div>
  );
}
