import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Linkedin,
  Mail,
  MessageCircle,
  Package,
  Phone,
  Plus,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { ActiveOffer, Lead, MessageLang, OfferHistoryItem } from '../types/trade';
import {
  buildDefaultSupplierQuoteMessages,
  buildLeadChannelLinks,
  buildOfferMessageForLead,
  computeOfferTotalVolume,
  formatUsd,
} from '../utils/tradeLogic';
import { LeadTypeBadge, RiskIndicator, StageBadge, UrgencyLabel } from './StatusText';

interface LeadDrawerProps {
  lead: Lead | null;
  offers: ActiveOffer[];
  onClose: () => void;
  onUpdateLead: (updated: Lead) => void;
  onEditFullLead: (lead: Lead) => void;
  onDeleteLead: (leadId: string) => void;
}

export function LeadDrawer({
  lead,
  offers,
  onClose,
  onUpdateLead,
  onEditFullLead,
  onDeleteLead,
}: LeadDrawerProps) {
  useEffect(() => {
    if (!lead) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lead, onClose]);

  if (!lead) return null;

  return (
    <LeadDrawerInner
      key={lead.id}
      lead={lead}
      offers={offers}
      onClose={onClose}
      onUpdateLead={onUpdateLead}
      onEditFullLead={onEditFullLead}
      onDeleteLead={onDeleteLead}
    />
  );
}

function isOfferCompatibleWithLead(offer: ActiveOffer, lead: Lead): boolean {
  if (offer.category === lead.category || lead.category === 'Misto') return true;
  const offerName = offer.product.toLowerCase();
  return lead.productsInDemand.some((prod) => {
    const p = prod.toLowerCase();
    return offerName.includes(p) || p.includes(offerName);
  });
}

function LeadDrawerInner({
  lead,
  offers,
  onClose,
  onUpdateLead,
  onEditFullLead,
  onDeleteLead,
}: {
  lead: Lead;
  offers: ActiveOffer[];
  onClose: () => void;
  onUpdateLead: (updated: Lead) => void;
  onEditFullLead: (lead: Lead) => void;
  onDeleteLead: (leadId: string) => void;
}) {
  const isSupplierLead = lead.leadType === 'Fornecedor';
  const initialTarget: 'buyer' | 'supplier' | 'offer' = isSupplierLead ? 'supplier' : 'buyer';
  const initialLang: MessageLang = isSupplierLead ? 'pt' : lead.preferredLang || 'en';

  const [msgTarget, setMsgTarget] = useState<'buyer' | 'supplier' | 'offer'>(initialTarget);
  const [msgLang, setMsgLang] = useState<MessageLang>(initialLang);
  const [selectedOfferId, setSelectedOfferId] = useState<string>('');
  const [emailSubject, setEmailSubject] = useState<string>(
    `GBC Global Foods — ${lead.productsInDemand[0] || lead.category} (${lead.company})`
  );
  const [draftMessage, setDraftMessage] = useState<string>(() =>
    initialTarget === 'supplier'
      ? lead.supplierQuoteMessages?.[initialLang] || buildDefaultSupplierQuoteMessages(lead)[initialLang]
      : lead.nextMessages[initialLang] || ''
  );
  const [recordOfferOnSend, setRecordOfferOnSend] = useState(true);
  const [copied, setCopied] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [channelNotice, setChannelNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Add offer history inline form
  const [showAddOffer, setShowAddOffer] = useState(false);
  const [newOfferProduct, setNewOfferProduct] = useState(lead.productsInDemand[0] || '');
  const [newOfferPrice, setNewOfferPrice] = useState('');
  const [newOfferVolume, setNewOfferVolume] = useState('27');
  const [newOfferNotes, setNewOfferNotes] = useState('');

  const sortedOffers = [...offers].sort((a, b) => {
    const aCompat = isOfferCompatibleWithLead(a, lead) ? 1 : 0;
    const bCompat = isOfferCompatibleWithLead(b, lead) ? 1 : 0;
    return bCompat - aCompat;
  });

  const selectedOffer = offers.find((o) => o.id === selectedOfferId) || null;

  useEffect(() => {
    if (msgTarget === 'offer' && selectedOffer) {
      const built = buildOfferMessageForLead(selectedOffer, lead, msgLang);
      setEmailSubject(built.subject);
      setDraftMessage(built.body);
      return;
    }
    setEmailSubject(
      msgTarget === 'supplier'
        ? `GBC Global Foods — Cotação ${lead.productsInDemand[0] || lead.category}`
        : `GBC Global Foods — ${lead.productsInDemand[0] || lead.category} (${lead.company})`
    );
    if (msgTarget === 'supplier') {
      setDraftMessage(
        lead.supplierQuoteMessages?.[msgLang] || buildDefaultSupplierQuoteMessages(lead)[msgLang]
      );
    } else {
      setDraftMessage(lead.nextMessages[msgLang] || '');
    }
  }, [msgLang, msgTarget, selectedOffer, lead]);

  function handleSelectOffer(nextId: string) {
    setSelectedOfferId(nextId);
    if (!nextId) {
      setMsgTarget(isSupplierLead ? 'supplier' : 'buyer');
      return;
    }
    setMsgTarget('offer');
  }

  function handleSaveMessage() {
    const updated: Lead =
      msgTarget === 'supplier'
        ? {
            ...lead,
            supplierQuoteMessages: {
              ...buildDefaultSupplierQuoteMessages(lead),
              ...(lead.supplierQuoteMessages || {}),
              [msgLang]: draftMessage,
            },
          }
        : {
            ...lead,
            nextMessages: {
              ...lead.nextMessages,
              [msgLang]: draftMessage,
            },
          };
    onUpdateLead(updated);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  }

  function handleRegenerateSupplierQuote() {
    setDraftMessage(buildDefaultSupplierQuoteMessages(lead)[msgLang]);
  }

  async function copyToClipboard(text: string) {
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
  }

  async function handleCopyMessage() {
    await copyToClipboard(draftMessage);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  async function handleChannelSend(channel: 'email' | 'whatsapp' | 'linkedin') {
    await copyToClipboard(draftMessage);
    const today = new Date().toISOString().slice(0, 10);
    const channelLabel =
      channel === 'email' ? 'E-mail' : channel === 'whatsapp' ? 'WhatsApp' : 'LinkedIn';

    let nextHistory = lead.offerHistory;
    let nextStage = lead.stage;

    if (msgTarget === 'offer' && selectedOffer && recordOfferOnSend) {
      const entry: OfferHistoryItem = {
        date: today,
        product: selectedOffer.product,
        priceUsdPerTon: selectedOffer.priceCfrUsdPerTon,
        volumeTons: computeOfferTotalVolume(selectedOffer),
        notes: `Oferta enviada via ${channelLabel} (${selectedOffer.fclCount} FCLs · ${selectedOffer.shipmentWindow})`,
      };
      nextHistory = [entry, ...lead.offerHistory];
      if (lead.stage === 'Prospecção' || lead.stage === 'Qualificação') {
        nextStage = 'Oferta Enviada';
      }
    }

    onUpdateLead({
      ...lead,
      offerHistory: nextHistory,
      stage: nextStage,
      lastContactDate: today,
    });

    const notice =
      channel === 'linkedin'
        ? 'Texto copiado! Cole a mensagem no chat do LinkedIn aberto.'
        : channel === 'whatsapp'
          ? 'Abrindo WhatsApp com a mensagem preenchida (e copiada na área de transferência).'
          : 'Abrindo cliente de e-mail com assunto e proposta preenchidos.';

    setChannelNotice(notice);
    window.setTimeout(() => {
      setChannelNotice((prev) => (prev === notice ? null : prev));
    }, 4500);
  }

  const channelLinks = buildLeadChannelLinks(lead, emailSubject, draftMessage);

  function handleAddOfferHistory(e: React.FormEvent) {
    e.preventDefault();
    const price = Number(newOfferPrice);
    const vol = Number(newOfferVolume);
    if (!newOfferProduct.trim() || !Number.isFinite(price) || price <= 0) return;

    const entry: OfferHistoryItem = {
      date: new Date().toISOString().slice(0, 10),
      product: newOfferProduct.trim(),
      priceUsdPerTon: price,
      volumeTons: Number.isFinite(vol) && vol > 0 ? vol : 27,
      notes: newOfferNotes.trim() || undefined,
    };

    onUpdateLead({
      ...lead,
      offerHistory: [entry, ...lead.offerHistory],
      lastContactDate: entry.date,
    });
    setNewOfferPrice('');
    setNewOfferNotes('');
    setShowAddOffer(false);
  }

  const hasComplianceHighlight =
    lead.riskLevel === 'Alto' || Boolean(lead.complianceAlert && lead.complianceAlert.trim().length > 0);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-lead-title"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 w-full max-w-2xl bg-white h-full overflow-y-auto border-l border-slate-200 flex flex-col">
        {/* Drawer Header */}
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <LeadTypeBadge leadType={lead.leadType} />
              <StageBadge stage={lead.stage} />
              <RiskIndicator level={lead.riskLevel} />
              <UrgencyLabel urgency={lead.urgency} />
            </div>
            <h2 id="drawer-lead-title" className="text-xl font-bold text-[#1F3864] truncate">
              {lead.name}
            </h2>
            <p className="text-xs text-slate-500">
              {lead.role} · {lead.company}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onEditFullLead(lead)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1F3864] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              Editar
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar ficha do lead"
              className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div className="p-6 space-y-6 flex-1">
          {/* Red Compliance Alert */}
          {hasComplianceHighlight && (
            <div
              className="rounded-xl bg-red-50 border border-red-300 p-4 text-red-900 space-y-1"
              role="alert"
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-red-800">
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                Alerta de Risco &amp; Compliance
              </div>
              <p className="text-xs leading-relaxed">
                {lead.complianceAlert ||
                  'Lead classificado em Risco Alto. Validar KYC completo e exigir pagamento T/T antes de liberar reserva de contêiner.'}
              </p>
            </div>
          )}

          {/* Contact & Logistics Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs border-b border-slate-100 pb-5">
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Dados de Contato
              </div>
              <div className="flex items-center gap-2 text-slate-700">
                <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span className="truncate">{lead.email}</span>
              </div>
              <div className="flex items-center gap-2 text-slate-700 font-mono tabular-nums">
                <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span>{lead.phone}</span>
              </div>
              {channelLinks.hasDirectLinkedin && (
                <div className="flex items-center gap-2 text-slate-700">
                  <Linkedin className="h-3.5 w-3.5 text-[#0A66C2] shrink-0" aria-hidden="true" />
                  <a
                    href={channelLinks.linkedinHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#0A66C2] hover:underline truncate"
                  >
                    Perfil no LinkedIn
                  </a>
                </div>
              )}
              <div className="text-slate-600">
                <span className="font-semibold text-slate-800">País / Região: </span>
                {lead.country}
              </div>
              <div className="text-slate-600">
                <span className="font-semibold text-slate-800">Portos de Destino: </span>
                {lead.ports.join(', ')}
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Parâmetros Comerciais GBC
              </div>
              <div className="text-slate-600">
                <span className="font-semibold text-slate-800">Condição de Pagamento: </span>
                {lead.paymentTerms}
              </div>
              <div className="text-slate-600 font-mono tabular-nums">
                <span className="font-semibold text-slate-800 font-sans">Target / Bid: </span>
                {lead.targetBidUsdPerTon ? `${formatUsd(lead.targetBidUsdPerTon)}/t` : 'Não informado'}
              </div>
              <div className="text-slate-600 font-mono tabular-nums">
                <span className="font-semibold text-slate-800 font-sans">Volume Estimado: </span>
                {lead.estimatedFcls} FCLs · {formatUsd(lead.estimatedRevenueUsd)}
              </div>
              <div className="text-slate-600">
                <span className="font-semibold text-slate-800">Último Contato: </span>
                <span className="font-mono tabular-nums">{lead.lastContactDate}</span>
              </div>
            </div>
          </div>

          {/* Products & Certifications */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs border-b border-slate-100 pb-5">
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Produtos em Demanda ({lead.category})
              </div>
              <p className="text-sm font-medium text-slate-800">
                {lead.productsInDemand.join(' · ')}
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Certificações &amp; SIFs Exigidos
              </div>
              <p className="text-xs font-mono text-slate-700">
                {lead.certificationsSif.join(' · ')}
              </p>
            </div>
          </div>

          {/* Current Bottleneck */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Gargalo Atual
            </div>
            <p className="text-sm text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-3">
              {lead.bottleneck}
            </p>
          </div>

          {/* Offer History */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#1F3864]">
                Histórico de Ofertas &amp; Preços (USD/t)
              </h3>
              <button
                type="button"
                onClick={() => setShowAddOffer((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#2F5597] hover:text-[#1F3864]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Registrar Oferta
              </button>
            </div>

            {showAddOffer && (
              <form
                onSubmit={handleAddOfferHistory}
                className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label htmlFor="hist-prod" className="block text-[11px] font-medium text-slate-600 mb-1">
                      Produto
                    </label>
                    <input
                      id="hist-prod"
                      type="text"
                      required
                      value={newOfferProduct}
                      onChange={(e) => setNewOfferProduct(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                    />
                  </div>
                  <div>
                    <label htmlFor="hist-price" className="block text-[11px] font-medium text-slate-600 mb-1">
                      Preço (USD/t)
                    </label>
                    <input
                      id="hist-price"
                      type="number"
                      min="1"
                      required
                      value={newOfferPrice}
                      onChange={(e) => setNewOfferPrice(e.target.value)}
                      placeholder="2450"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="hist-vol" className="block text-[11px] font-medium text-slate-600 mb-1">
                      Volume (t)
                    </label>
                    <input
                      id="hist-vol"
                      type="number"
                      min="1"
                      value={newOfferVolume}
                      onChange={(e) => setNewOfferVolume(e.target.value)}
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md font-mono"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newOfferNotes}
                    onChange={(e) => setNewOfferNotes(e.target.value)}
                    placeholder="Observação (ex: CFR Poti Dezembro)"
                    aria-label="Observação da oferta"
                    className="flex-1 px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1F3864] hover:bg-[#2F5597] rounded-md"
                  >
                    Adicionar
                  </button>
                </div>
              </form>
            )}

            {lead.offerHistory.length === 0 ? (
              <p className="text-xs text-slate-500 italic">
                Nenhuma cotação formal registrada no histórico ainda.
              </p>
            ) : (
              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Data</th>
                      <th className="py-2 px-3">Produto</th>
                      <th className="py-2 px-3 text-right">Volume</th>
                      <th className="py-2 px-3 text-right">Preço CFR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lead.offerHistory.map((item, idx) => (
                      <tr key={`${item.date}-${idx}`}>
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                          {item.date}
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-medium text-slate-800">{item.product}</div>
                          {item.notes && <div className="text-[11px] text-slate-500">{item.notes}</div>}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {item.volumeTons} t
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#1F3864]">
                          {formatUsd(item.priceUsdPerTon)}/t
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Offer Selection & Next Message Editor */}
          <div className="space-y-3 border-t border-slate-200 pt-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#1F3864]">
                Enviar Oferta &amp; Editor da Próxima Mensagem
              </h3>
              <div className="inline-flex items-center rounded-lg bg-slate-100 p-1" role="group" aria-label="Idioma da mensagem">
                {(
                  [
                    { id: 'en', label: 'Inglês' },
                    { id: 'es', label: 'Espanhol' },
                    { id: 'pt', label: 'Português' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setMsgLang(item.id)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                      msgLang === item.id
                        ? 'bg-[#1F3864] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Select Active Offer to Send */}
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-2">
              <label
                htmlFor="drawer-offer-select"
                className="flex items-center gap-1.5 text-xs font-semibold text-[#1F3864]"
              >
                <Package className="h-3.5 w-3.5 text-[#2F5597]" aria-hidden="true" />
                Selecionar Oferta Ativa (Dez/Jan) para Enviar ao Lead
              </label>
              <select
                id="drawer-offer-select"
                value={selectedOfferId}
                onChange={(e) => handleSelectOffer(e.target.value)}
                className="w-full px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              >
                <option value="">— Usar mensagem padrão do lead (sem oferta anexada) —</option>
                {sortedOffers.map((offer) => {
                  const compat = isOfferCompatibleWithLead(offer, lead);
                  const brandsLabel =
                    offer.brands && offer.brands.length > 0
                      ? ` · ${offer.brands.join(', ')}`
                      : '';
                  return (
                    <option key={offer.id} value={offer.id}>
                      {compat ? '★ ' : ''}
                      {offer.product} — {offer.fclCount} FCLs · {formatUsd(offer.priceCfrUsdPerTon)}/t (
                      {offer.sifCodes.join(', ')}
                      {brandsLabel})
                    </option>
                  );
                })}
              </select>

              {selectedOffer && (
                <div className="space-y-1.5 pt-1 text-[11px] text-slate-700">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-md px-2.5 py-1.5">
                    <span>
                      <strong className="text-[#1F3864]">{selectedOffer.product}</strong> ·{' '}
                      {selectedOffer.packaging} · {selectedOffer.sifCodes.join(', ')}
                      {selectedOffer.brands && selectedOffer.brands.length > 0
                        ? ` · Marcas: ${selectedOffer.brands.join(', ')}`
                        : ''}
                    </span>
                    <span className="font-mono tabular-nums font-semibold text-emerald-800">
                      {selectedOffer.fclCount} FCLs ({computeOfferTotalVolume(selectedOffer)} t) ·{' '}
                      {formatUsd(selectedOffer.priceCfrUsdPerTon)}/t
                    </span>
                  </div>
                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={recordOfferOnSend}
                      onChange={(e) => setRecordOfferOnSend(e.target.checked)}
                      className="rounded border-slate-300 text-[#1F3864] focus:ring-[#2F5597]"
                    />
                    Registrar esta oferta no histórico do lead ao enviar
                  </label>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className="inline-flex flex-wrap items-center rounded-lg bg-slate-100 p-1 gap-0.5"
                role="group"
                aria-label="Destinatário da mensagem"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOfferId('');
                    setMsgTarget('buyer');
                  }}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                    msgTarget === 'buyer'
                      ? 'bg-[#1F3864] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Follow-up Comprador
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOfferId('');
                    setMsgTarget('supplier');
                  }}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                    msgTarget === 'supplier'
                      ? 'bg-violet-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Cotação p/ Fornecedor
                </button>
                {selectedOffer && (
                  <button
                    type="button"
                    onClick={() => setMsgTarget('offer')}
                    className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors ${
                      msgTarget === 'offer'
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Oferta Selecionada
                  </button>
                )}
              </div>

              {msgTarget === 'supplier' && (
                <button
                  type="button"
                  onClick={handleRegenerateSupplierQuote}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:text-violet-900 hover:underline"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Gerar Modelo Cotação
                </button>
              )}
            </div>

            <div className="text-[11px] text-slate-500">
              <span className="font-semibold text-slate-600">Assunto (E-mail): </span>
              <span>{emailSubject}</span>
            </div>

            <label htmlFor="drawer-next-msg" className="sr-only">
              Texto da oferta ou próxima mensagem para o lead
            </label>
            <textarea
              id="drawer-next-msg"
              rows={5}
              value={draftMessage}
              onChange={(e) => setDraftMessage(e.target.value)}
              className="w-full p-3 text-xs leading-relaxed bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2F5597] focus:bg-white"
            />

            {/* Direct Channel Dispatch: Email, WhatsApp, LinkedIn */}
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Enviar para o Lead via
                </span>
                <span className="text-[11px] text-slate-500">
                  {channelLinks.hasDirectEmail ? lead.email : 'E-mail a preencher'} ·{' '}
                  {channelLinks.hasDirectPhone ? lead.phone : 'WhatsApp sem nº salvo'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <a
                  href={channelLinks.emailHref}
                  onClick={() => void handleChannelSend('email')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#1F3864] hover:bg-[#2F5597] rounded-lg transition-colors"
                >
                  <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Enviar por E-mail
                </a>
                <a
                  href={channelLinks.whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void handleChannelSend('whatsapp')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
                >
                  <MessageCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Enviar por WhatsApp
                </a>
                <a
                  href={channelLinks.linkedinHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void handleChannelSend('linkedin')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0A66C2] hover:bg-[#004182] rounded-lg transition-colors"
                >
                  <Linkedin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  Enviar por LinkedIn
                </a>
              </div>
              {channelNotice && (
                <div
                  className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-[11px] font-medium text-emerald-900"
                  role="status"
                >
                  {channelNotice}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleSaveMessage}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1F3864] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                {savedNotice ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    Mensagem Salva
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    Salvar Alterações
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleCopyMessage}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors ${
                  copied
                    ? 'bg-emerald-700 text-white'
                    : msgTarget === 'supplier'
                      ? 'bg-violet-700 text-white hover:bg-violet-800'
                      : 'bg-slate-700 text-white hover:bg-slate-800'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    Copiado para Área de Transferência!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    {msgTarget === 'supplier'
                      ? `Copiar Cotação (${msgLang.toUpperCase()})`
                      : `Copiar Mensagem (${msgLang.toUpperCase()})`}
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Delete Lead Control */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
            {!confirmDelete ? (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 hover:text-red-800 py-1.5 px-2.5 rounded-lg hover:bg-red-50 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Excluir Lead
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-red-700">Confirmar exclusão?</span>
                <button
                  type="button"
                  onClick={() => onDeleteLead(lead.id)}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-md"
                >
                  Sim, Excluir
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-3 py-1.5 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
