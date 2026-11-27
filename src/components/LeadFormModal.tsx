import { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import type {
  FunnelStage,
  Lead,
  LeadType,
  MessageLang,
  ProductCategory,
  RiskLevel,
  UrgencyLevel,
} from '../types/trade';
import {
  FUNNEL_STAGES,
  LEAD_TYPES,
  PRODUCT_CATEGORIES,
  RISK_LEVELS,
  URGENCY_LEVELS,
} from '../types/trade';
import { buildDefaultSupplierQuoteMessages } from '../utils/tradeLogic';

interface LeadFormModalProps {
  isOpen: boolean;
  editingLead: Lead | null;
  onClose: () => void;
  onSave: (leadData: Lead) => void;
}

const DEFAULT_PAYMENT_30_70 = '30% Adiantamento / 70% contra BL (T/T)';
const DEFAULT_PAYMENT_40_60 = '40% Adiantamento / 60% contra BL (T/T)';

export function LeadFormModal({
  isOpen,
  editingLead,
  onClose,
  onSave,
}: LeadFormModalProps) {
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [country, setCountry] = useState('');
  const [portsText, setPortsText] = useState('');
  const [leadType, setLeadType] = useState<LeadType>('Comprador');
  const [category, setCategory] = useState<ProductCategory>('Carne Bovina');
  const [productsText, setProductsText] = useState('');
  const [targetBid, setTargetBid] = useState('');
  const [estimatedFcls, setEstimatedFcls] = useState('2');
  const [estimatedRevenueUsd, setEstimatedRevenueUsd] = useState('120000');
  const [paymentTerms, setPaymentTerms] = useState(DEFAULT_PAYMENT_30_70);
  const [sifsText, setSifsText] = useState('SIF 1758, SIF 2051');
  const [stage, setStage] = useState<FunnelStage>('Qualificação');
  const [riskLevel, setRiskLevel] = useState<RiskLevel>('Baixo');
  const [urgency, setUrgency] = useState<UrgencyLevel>('Alta');
  const [bottleneck, setBottleneck] = useState('');
  const [complianceAlert, setComplianceAlert] = useState('');
  const [preferredLang, setPreferredLang] = useState<MessageLang>('en');
  const [msgEn, setMsgEn] = useState('');
  const [msgEs, setMsgEs] = useState('');
  const [msgPt, setMsgPt] = useState('');
  const [supMsgEn, setSupMsgEn] = useState('');
  const [supMsgEs, setSupMsgEs] = useState('');
  const [supMsgPt, setSupMsgPt] = useState('');
  const [msgEditorTarget, setMsgEditorTarget] = useState<'buyer' | 'supplier'>('buyer');
  const [msgEditorLang, setMsgEditorLang] = useState<MessageLang>('en');
  const [formError, setFormError] = useState<string | null>(null);

  function buildSupplierTemplateDraft(overrideLeadType?: LeadType) {
    const ports = portsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const products = productsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const sifs = sifsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return buildDefaultSupplierQuoteMessages({
      name: name.trim() || 'Fornecedor',
      company: company.trim(),
      leadType: overrideLeadType || leadType,
      category,
      productsInDemand: products.length > 0 ? products : [category],
      estimatedFcls: Math.max(1, Number(estimatedFcls) || 1),
      certificationsSif: sifs.length > 0 ? sifs : ['SIF habilitado'],
      ports: ports.length > 0 ? ports : ['Santos / Paranaguá'],
      paymentTerms: paymentTerms.trim() || DEFAULT_PAYMENT_30_70,
    });
  }

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    if (editingLead) {
      const resolvedLeadType = editingLead.leadType || 'Comprador';
      const defaultSup = buildDefaultSupplierQuoteMessages(editingLead);
      setName(editingLead.name);
      setRole(editingLead.role);
      setCompany(editingLead.company);
      setEmail(editingLead.email);
      setPhone(editingLead.phone);
      setLinkedinUrl(editingLead.linkedinUrl || '');
      setCountry(editingLead.country);
      setPortsText(editingLead.ports.join(', '));
      setLeadType(resolvedLeadType);
      setCategory(editingLead.category);
      setProductsText(editingLead.productsInDemand.join(', '));
      setTargetBid(editingLead.targetBidUsdPerTon ? String(editingLead.targetBidUsdPerTon) : '');
      setEstimatedFcls(String(editingLead.estimatedFcls));
      setEstimatedRevenueUsd(String(editingLead.estimatedRevenueUsd));
      setPaymentTerms(editingLead.paymentTerms);
      setSifsText(editingLead.certificationsSif.join(', '));
      setStage(editingLead.stage);
      setRiskLevel(editingLead.riskLevel);
      setUrgency(editingLead.urgency);
      setBottleneck(editingLead.bottleneck);
      setComplianceAlert(editingLead.complianceAlert || '');
      setPreferredLang(editingLead.preferredLang);
      setMsgEn(editingLead.nextMessages.en);
      setMsgEs(editingLead.nextMessages.es);
      setMsgPt(editingLead.nextMessages.pt);
      setSupMsgEn(editingLead.supplierQuoteMessages?.en || defaultSup.en);
      setSupMsgEs(editingLead.supplierQuoteMessages?.es || defaultSup.es);
      setSupMsgPt(editingLead.supplierQuoteMessages?.pt || defaultSup.pt);
      setMsgEditorTarget(resolvedLeadType === 'Fornecedor' ? 'supplier' : 'buyer');
      setMsgEditorLang(resolvedLeadType === 'Fornecedor' ? 'pt' : editingLead.preferredLang || 'en');
    } else {
      setName('');
      setRole('Import Director');
      setCompany('');
      setEmail('');
      setPhone('');
      setLinkedinUrl('');
      setCountry('');
      setPortsText('');
      setLeadType('Comprador');
      setCategory('Carne Bovina');
      setProductsText('Beef Mask, Bleached Beef Feet');
      setTargetBid('');
      setEstimatedFcls('2');
      setEstimatedRevenueUsd('120000');
      setPaymentTerms(DEFAULT_PAYMENT_30_70);
      setSifsText('SIF 1758, SIF 2051');
      setStage('Qualificação');
      setRiskLevel('Baixo');
      setUrgency('Alta');
      setBottleneck('');
      setComplianceAlert('');
      setPreferredLang('en');
      setMsgEn('');
      setMsgEs('');
      setMsgPt('');
      setSupMsgEn('');
      setSupMsgEs('');
      setSupMsgPt('');
      setMsgEditorTarget('buyer');
      setMsgEditorLang('en');
    }
  }, [isOpen, editingLead]);

  if (!isOpen) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !company.trim()) {
      setFormError('Nome do contato e Empresa são obrigatórios.');
      return;
    }

    const ports = portsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const products = productsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const sifs = sifsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const parsedBid = targetBid.trim() ? Number(targetBid) : undefined;
    const fcls = Math.max(0, Number(estimatedFcls) || 1);
    const rev = Math.max(0, Number(estimatedRevenueUsd) || 0);
    const today = new Date().toISOString().slice(0, 10);

    const contactName = name.trim();
    const defaultSup = buildDefaultSupplierQuoteMessages({
      name: contactName,
      company: company.trim(),
      leadType,
      category,
      productsInDemand: products.length > 0 ? products : [category],
      estimatedFcls: fcls,
      certificationsSif: sifs.length > 0 ? sifs : ['SIF Padrão'],
      ports: ports.length > 0 ? ports : ['A definir'],
      paymentTerms: paymentTerms.trim() || DEFAULT_PAYMENT_30_70,
    });

    const savedLead: Lead = {
      id: editingLead?.id || `lead-${Date.now()}`,
      name: contactName,
      role: role.trim() || 'Comprador Internacional',
      company: company.trim(),
      email: email.trim() || 'contato@pendente.com',
      phone: phone.trim() || 'Não informado',
      linkedinUrl: linkedinUrl.trim() || undefined,
      country: country.trim() || 'Internacional',
      ports: ports.length > 0 ? ports : ['A definir'],
      leadType,
      category,
      productsInDemand: products.length > 0 ? products : [category],
      offerHistory: editingLead?.offerHistory || [],
      targetBidUsdPerTon: parsedBid && Number.isFinite(parsedBid) ? parsedBid : undefined,
      estimatedFcls: fcls,
      estimatedRevenueUsd: rev,
      paymentTerms: paymentTerms.trim() || DEFAULT_PAYMENT_30_70,
      certificationsSif: sifs.length > 0 ? sifs : ['SIF Padrão'],
      stage,
      riskLevel,
      complianceAlert: complianceAlert.trim() || undefined,
      urgency,
      bottleneck:
        bottleneck.trim() ||
        `Confirmar especificação de ${products[0] || category} e condição ${paymentTerms}.`,
      preferredLang,
      lastContactDate: editingLead?.lastContactDate || today,
      nextMessages: {
        en:
          msgEn.trim() ||
          `Hi ${contactName}, sharing our latest GBC Global Foods LLC Dec/Jan protein availability for ${ports[0] || 'your destination port'}. Let us know your target FCL volume under ${paymentTerms}.`,
        es:
          msgEs.trim() ||
          `Hola ${contactName}, compartimos la disponibilidad Dic/Ene de GBC Global Foods LLC para ${ports[0] || 'su puerto de destino'}. Confírmenos volumen de FCLs bajo ${paymentTerms}.`,
        pt:
          msgPt.trim() ||
          `Olá ${contactName}, segue nossa disponibilidade Dez/Jan da GBC Global Foods LLC para ${ports[0] || 'seu porto de destino'}. Confirme o volume de FCLs na condição ${paymentTerms}.`,
      },
      supplierQuoteMessages: {
        en: supMsgEn.trim() || defaultSup.en,
        es: supMsgEs.trim() || defaultSup.es,
        pt: supMsgPt.trim() || defaultSup.pt,
      },
      notes: editingLead?.notes,
    };

    onSave(savedLead);
  }

  function getActiveEditorMessage(): string {
    if (msgEditorTarget === 'supplier') {
      const current =
        msgEditorLang === 'en' ? supMsgEn : msgEditorLang === 'es' ? supMsgEs : supMsgPt;
      return current || buildSupplierTemplateDraft()[msgEditorLang];
    }
    return msgEditorLang === 'en' ? msgEn : msgEditorLang === 'es' ? msgEs : msgPt;
  }

  function setActiveEditorMessage(value: string) {
    if (msgEditorTarget === 'supplier') {
      if (msgEditorLang === 'en') setSupMsgEn(value);
      else if (msgEditorLang === 'es') setSupMsgEs(value);
      else setSupMsgPt(value);
    } else {
      if (msgEditorLang === 'en') setMsgEn(value);
      else if (msgEditorLang === 'es') setMsgEs(value);
      else setMsgPt(value);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-lead-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
          <h2 id="modal-lead-title" className="text-lg font-bold text-[#1F3864]">
            {editingLead ? `Editar Lead — ${editingLead.name}` : 'Adicionar Novo Lead Comercial'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {formError && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label htmlFor="lead-name" className="block text-xs font-semibold text-slate-700 mb-1">
                Nome do Contato *
              </label>
              <input
                id="lead-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ex: Carlos Silva"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              />
            </div>

            <div>
              <label htmlFor="lead-company" className="block text-xs font-semibold text-slate-700 mb-1">
                Empresa *
              </label>
              <input
                id="lead-company"
                type="text"
                required
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Ex: EuroMeat Trading"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              />
            </div>

            <div>
              <label htmlFor="lead-role" className="block text-xs font-semibold text-slate-700 mb-1">
                Cargo
              </label>
              <input
                id="lead-role"
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              />
            </div>

            <div>
              <label htmlFor="lead-type" className="block text-xs font-semibold text-slate-700 mb-1">
                Categoria de Lead
              </label>
              <select
                id="lead-type"
                value={leadType}
                onChange={(e) => {
                  const nextType = e.target.value as LeadType;
                  setLeadType(nextType);
                  if (nextType === 'Fornecedor') {
                    setMsgEditorTarget('supplier');
                    setMsgEditorLang('pt');
                    const draft = buildSupplierTemplateDraft('Fornecedor');
                    if (!supMsgPt) setSupMsgPt(draft.pt);
                    if (!supMsgEn) setSupMsgEn(draft.en);
                    if (!supMsgEs) setSupMsgEs(draft.es);
                  } else {
                    setMsgEditorTarget('buyer');
                  }
                }}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              >
                {LEAD_TYPES.map((typeOption) => (
                  <option key={typeOption} value={typeOption}>
                    {typeOption}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label htmlFor="lead-email" className="block text-xs font-semibold text-slate-700 mb-1">
                E-mail
              </label>
              <input
                id="lead-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="buyer@company.com"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              />
            </div>
            <div>
              <label htmlFor="lead-phone" className="block text-xs font-semibold text-slate-700 mb-1">
                Telefone / WhatsApp
              </label>
              <input
                id="lead-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+971 50 ..."
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              />
            </div>
            <div>
              <label htmlFor="lead-country" className="block text-xs font-semibold text-slate-700 mb-1">
                País / Região
              </label>
              <input
                id="lead-country"
                type="text"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                placeholder="Ex: Chile"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              />
            </div>
            <div>
              <label htmlFor="lead-ports" className="block text-xs font-semibold text-slate-700 mb-1">
                Portos (vírgula)
              </label>
              <input
                id="lead-ports"
                type="text"
                value={portsText}
                onChange={(e) => setPortsText(e.target.value)}
                placeholder="Poti, Jeddah"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="lead-linkedin" className="block text-xs font-semibold text-slate-700 mb-1">
              Perfil LinkedIn (URL opcional)
            </label>
            <input
              id="lead-linkedin"
              type="url"
              value={linkedinUrl}
              onChange={(e) => setLinkedinUrl(e.target.value)}
              placeholder="https://www.linkedin.com/in/perfil-do-lead"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label htmlFor="lead-category" className="block text-xs font-semibold text-slate-700 mb-1">
                Categoria Principal
              </label>
              <select
                id="lead-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as ProductCategory)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="lead-stage" className="block text-xs font-semibold text-slate-700 mb-1">
                Estágio do Funil
              </label>
              <select
                id="lead-stage"
                value={stage}
                onChange={(e) => setStage(e.target.value as FunnelStage)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {FUNNEL_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="lead-risk" className="block text-xs font-semibold text-slate-700 mb-1">
                Risco / Compliance
              </label>
              <select
                id="lead-risk"
                value={riskLevel}
                onChange={(e) => setRiskLevel(e.target.value as RiskLevel)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {RISK_LEVELS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="lead-urgency" className="block text-xs font-semibold text-slate-700 mb-1">
                Urgência
              </label>
              <select
                id="lead-urgency"
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as UrgencyLevel)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {URGENCY_LEVELS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="lead-products" className="block text-xs font-semibold text-slate-700 mb-1">
                Produtos em Demanda (separados por vírgula)
              </label>
              <input
                id="lead-products"
                type="text"
                value={productsText}
                onChange={(e) => setProductsText(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label htmlFor="lead-sifs" className="block text-xs font-semibold text-slate-700 mb-1">
                SIFs &amp; Certificações (separados por vírgula)
              </label>
              <input
                id="lead-sifs"
                type="text"
                value={sifsText}
                onChange={(e) => setSifsText(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label htmlFor="lead-bid" className="block text-xs font-semibold text-slate-700 mb-1">
                Target / Bid (USD/t)
              </label>
              <input
                id="lead-bid"
                type="number"
                value={targetBid}
                onChange={(e) => setTargetBid(e.target.value)}
                placeholder="2380"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label htmlFor="lead-fcls" className="block text-xs font-semibold text-slate-700 mb-1">
                FCLs Estimados
              </label>
              <input
                id="lead-fcls"
                type="number"
                min="0"
                value={estimatedFcls}
                onChange={(e) => setEstimatedFcls(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label htmlFor="lead-rev" className="block text-xs font-semibold text-slate-700 mb-1">
                Receita Estimada (USD)
              </label>
              <input
                id="lead-rev"
                type="number"
                min="0"
                value={estimatedRevenueUsd}
                onChange={(e) => setEstimatedRevenueUsd(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono"
              />
            </div>
            <div>
              <label htmlFor="lead-payment" className="block text-xs font-semibold text-slate-700 mb-1">
                Pagamento (Padrão GBC)
              </label>
              <div className="space-y-1">
                <input
                  id="lead-payment"
                  type="text"
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
                />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPaymentTerms(DEFAULT_PAYMENT_30_70)}
                    className="text-[11px] font-semibold text-[#2F5597] hover:underline"
                  >
                    30/70 T/T
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setPaymentTerms(DEFAULT_PAYMENT_40_60)}
                    className="text-[11px] font-semibold text-[#2F5597] hover:underline"
                  >
                    40/60 T/T
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="lead-bottleneck" className="block text-xs font-semibold text-slate-700 mb-1">
              Gargalo Atual / Próxima Ação
            </label>
            <input
              id="lead-bottleneck"
              type="text"
              value={bottleneck}
              onChange={(e) => setBottleneck(e.target.value)}
              placeholder="Ex: Aguardando contraproposta CFR e envio de contrato assinado"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>

          {/* Editor da Próxima Mensagem */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#1F3864]">
                Editor da Próxima Mensagem
              </div>
              <div className="inline-flex items-center rounded-lg bg-white border border-slate-200 p-0.5" role="group" aria-label="Idioma da mensagem no cadastro">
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
                    onClick={() => setMsgEditorLang(item.id)}
                    className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                      msgEditorLang === item.id
                        ? 'bg-[#1F3864] text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className="inline-flex items-center rounded-lg bg-white border border-slate-200 p-0.5"
                role="group"
                aria-label="Tipo de mensagem no cadastro"
              >
                <button
                  type="button"
                  onClick={() => setMsgEditorTarget('buyer')}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                    msgEditorTarget === 'buyer'
                      ? 'bg-[#1F3864] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Follow-up Comprador
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMsgEditorTarget('supplier');
                    const draft = buildSupplierTemplateDraft();
                    if (!supMsgPt) setSupMsgPt(draft.pt);
                    if (!supMsgEn) setSupMsgEn(draft.en);
                    if (!supMsgEs) setSupMsgEs(draft.es);
                  }}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                    msgEditorTarget === 'supplier'
                      ? 'bg-violet-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Cotação p/ Fornecedor
                </button>
              </div>

              {msgEditorTarget === 'supplier' && (
                <button
                  type="button"
                  onClick={() => {
                    const draft = buildSupplierTemplateDraft();
                    setActiveEditorMessage(draft[msgEditorLang]);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:text-violet-900 hover:underline"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Gerar Modelo Cotação
                </button>
              )}
            </div>

            <div>
              <label htmlFor="modal-next-msg" className="sr-only">
                Mensagem para comprador ou cotação para fornecedores
              </label>
              <textarea
                id="modal-next-msg"
                rows={3}
                value={getActiveEditorMessage()}
                onChange={(e) => setActiveEditorMessage(e.target.value)}
                placeholder={
                  msgEditorTarget === 'supplier'
                    ? 'Mensagem de solicitação de cotação (FOB/CFR, SIFs, marcas e FCLs) para enviar aos fornecedores...'
                    : 'Mensagem de follow-up comercial para o comprador...'
                }
                className="w-full px-3 py-2 text-xs leading-relaxed bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="lead-compliance" className="block text-xs font-semibold text-red-700 mb-1">
              Alerta de Risco / Compliance (opcional — exibido em destaque vermelho)
            </label>
            <textarea
              id="lead-compliance"
              rows={2}
              value={complianceAlert}
              onChange={(e) => setComplianceAlert(e.target.value)}
              placeholder="Ex: Cliente solicitou L/C não confirmada ou divergência de consignatário..."
              className="w-full px-3 py-2 text-xs border border-red-200 rounded-lg bg-red-50/40"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold text-white bg-[#1F3864] hover:bg-[#2F5597] rounded-lg"
            >
              {editingLead ? 'Salvar Alterações' : 'Cadastrar Lead'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
