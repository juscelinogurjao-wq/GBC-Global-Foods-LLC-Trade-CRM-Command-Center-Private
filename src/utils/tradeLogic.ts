import type {
  ActiveOffer,
  DashboardKPIs,
  ExtractedOfferUpdate,
  FunnelStage,
  Lead,
  LeadType,
  MessageLang,
  OfferSummaryMetrics,
  ProductCategory,
  RiskLevel,
  UrgencyLevel,
} from '../types/trade';
import { PRODUCT_CATEGORIES } from '../types/trade';

const URGENCY_WEIGHT: Record<UrgencyLevel, number> = {
  Crítica: 4,
  Alta: 3,
  Média: 2,
  Baixa: 1,
};

const RISK_WEIGHT: Record<RiskLevel, number> = {
  Alto: 3,
  Médio: 2,
  Baixo: 1,
};

export function computeOfferTotalVolume(offer: ActiveOffer): number {
  const fcl = Math.max(0, Number(offer.fclCount) || 0);
  const weight = Math.max(0, Number(offer.weightPerFclTons) || 0);
  return Math.round(fcl * weight * 100) / 100;
}

export function computeOfferTotalRevenue(offer: ActiveOffer): number {
  const volume = computeOfferTotalVolume(offer);
  const price = Math.max(0, Number(offer.priceCfrUsdPerTon) || 0);
  return Math.round(volume * price * 100) / 100;
}

export function computeOffersSummary(offers: ActiveOffer[]): OfferSummaryMetrics {
  let totalFcls = 0;
  let totalVolumeTons = 0;
  let totalRevenueUsd = 0;

  for (const offer of offers) {
    const fcls = Math.max(0, Number(offer.fclCount) || 0);
    const vol = computeOfferTotalVolume(offer);
    const rev = computeOfferTotalRevenue(offer);
    totalFcls += fcls;
    totalVolumeTons += vol;
    totalRevenueUsd += rev;
  }

  const weightedAvgPriceUsdPerTon =
    totalVolumeTons > 0 ? Math.round((totalRevenueUsd / totalVolumeTons) * 100) / 100 : 0;

  return {
    totalFcls,
    totalVolumeTons: Math.round(totalVolumeTons * 100) / 100,
    totalRevenueUsd: Math.round(totalRevenueUsd * 100) / 100,
    weightedAvgPriceUsdPerTon,
  };
}

export function computeDashboardKPIs(leads: Lead[], offers: ActiveOffer[]): DashboardKPIs {
  const activeLeads = leads.filter((l) => l.stage !== 'Stand-by');
  const closingOrCounter = leads.filter(
    (l) => l.stage === 'Fechamento' || l.stage === 'Contra-Proposta'
  );
  const urgentFollowUps = leads.filter(
    (l) =>
      l.stage !== 'Stand-by' &&
      l.stage !== 'Embarcado' &&
      (l.urgency === 'Crítica' || l.urgency === 'Alta')
  );
  const complianceAlerts = leads.filter(
    (l) => l.riskLevel === 'Alto' || Boolean(l.complianceAlert && l.complianceAlert.trim().length > 0)
  );

  // Receita estimada combina cargas ativas programadas (Ofertas Dez/Jan) e pipeline em fechamento/embarcado quando aplicável.
  // Para refletir exatamente as cargas programadas da janela Dez/Jan + pipeline comprometido se ofertas estiverem zeradas:
  const offersSummary = computeOffersSummary(offers);
  const pipelineClosingRevenue = leads
    .filter((l) => l.stage === 'Fechamento' || l.stage === 'Embarcado')
    .reduce((acc, l) => acc + (Number(l.estimatedRevenueUsd) || 0), 0);

  const estimatedProgrammedRevenueUsd =
    offersSummary.totalRevenueUsd > 0 ? offersSummary.totalRevenueUsd : pipelineClosingRevenue;

  return {
    activeLeadsCount: activeLeads.length,
    closingOrCounterCount: closingOrCounter.length,
    urgentFollowUpsCount: urgentFollowUps.length,
    estimatedProgrammedRevenueUsd,
    complianceAlertsCount: complianceAlerts.length,
  };
}

export function getPriorityQueue(leads: Lead[]): Lead[] {
  return [...leads]
    .filter((l) => l.stage !== 'Embarcado' && l.stage !== 'Stand-by')
    .sort((a, b) => {
      const urgDiff = URGENCY_WEIGHT[b.urgency] - URGENCY_WEIGHT[a.urgency];
      if (urgDiff !== 0) return urgDiff;
      const riskDiff = RISK_WEIGHT[b.riskLevel] - RISK_WEIGHT[a.riskLevel];
      if (riskDiff !== 0) return riskDiff;
      return b.estimatedRevenueUsd - a.estimatedRevenueUsd;
    });
}

export interface OfferLeadMatch {
  lead: Lead;
  matchType: 'Categoria & Demanda' | 'Demanda' | 'Categoria';
  matchedProducts: string[];
  matchedSifs: string[];
  score: number;
}

const GENERIC_PRODUCT_STOPWORDS = new Set([
  'beef',
  'bovina',
  'bovino',
  'carne',
  'frozen',
  'congelado',
  'congelada',
  'halal',
  'cut',
  'mix',
  'meat',
  'corte',
  'cortes',
  'sem',
  'com',
  'para',
]);

export function analyzePipelineMatchesForOffer(
  offer: ActiveOffer,
  leads: Lead[]
): OfferLeadMatch[] {
  const offerProductNorm = offer.product.toLowerCase().trim();
  const specificTokens: Record<string, string[]> = {
    'beef mask': ['beef mask', 'mask'],
    'burned beef feet': ['burned beef feet', 'burned feet', 'beef feet'],
    'bleached beef feet': ['bleached beef feet', 'bleached feet'],
    'dried hides': ['dried hides'],
    'salted hides': ['salted hides'],
    'mix kidney+lips': ['kidney', 'lips', 'mix kidney'],
    'beef tongue swiss cut': ['beef tongue', 'tongue', 'swiss cut'],
  };

  const keywordTokens = offerProductNorm
    .split(/[^a-z0-9áéíóúâêôãõç]+/i)
    .map((t) => t.trim())
    .filter((t) => t.length >= 4 && !GENERIC_PRODUCT_STOPWORDS.has(t));

  const searchTokens = Array.from(
    new Set([...(specificTokens[offerProductNorm] || [offerProductNorm]), ...keywordTokens])
  ).filter(Boolean);

  const offerSifsNorm = offer.sifCodes.map((s) => s.toLowerCase().trim()).filter(Boolean);

  const matches: OfferLeadMatch[] = [];

  for (const lead of leads) {
    if (lead.stage === 'Stand-by') continue;
    if (lead.leadType === 'Fornecedor') continue;

    const categoryMatch = lead.category === offer.category;
    const matchedProducts = lead.productsInDemand.filter((prod) => {
      const p = prod.toLowerCase();
      return searchTokens.some((token) => p.includes(token));
    });
    const demandMatch = matchedProducts.length > 0;

    if (!categoryMatch && !demandMatch) {
      continue;
    }

    const matchedSifs = lead.certificationsSif.filter((cert) => {
      const c = cert.toLowerCase().trim();
      return offerSifsNorm.some((os) => c.includes(os) || os.includes(c));
    });

    const matchType: OfferLeadMatch['matchType'] =
      categoryMatch && demandMatch
        ? 'Categoria & Demanda'
        : demandMatch
          ? 'Demanda'
          : 'Categoria';

    const baseScore =
      matchType === 'Categoria & Demanda' ? 100 : matchType === 'Demanda' ? 80 : 40;
    const score = baseScore + matchedProducts.length * 10 + matchedSifs.length * 5;

    matches.push({
      lead,
      matchType,
      matchedProducts,
      matchedSifs,
      score,
    });
  }

  return matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const urgDiff = URGENCY_WEIGHT[b.lead.urgency] - URGENCY_WEIGHT[a.lead.urgency];
    if (urgDiff !== 0) return urgDiff;
    return b.lead.estimatedRevenueUsd - a.lead.estimatedRevenueUsd;
  });
}

export function findCompatibleLeadsForOffer(offer: ActiveOffer, leads: Lead[]): Lead[] {
  return analyzePipelineMatchesForOffer(offer, leads).map((m) => m.lead);
}

export interface LeadFilters {
  query: string;
  stage: FunnelStage | 'Todos';
  category: ProductCategory | 'Todas';
  riskLevel: RiskLevel | 'Todos';
  leadType?: LeadType | 'Todos';
}

export function filterLeads(leads: Lead[], filters: LeadFilters): Lead[] {
  const q = filters.query.trim().toLowerCase();
  return leads.filter((lead) => {
    const resolvedLeadType: LeadType = lead.leadType === 'Fornecedor' ? 'Fornecedor' : 'Comprador';
    if (filters.stage !== 'Todos' && lead.stage !== filters.stage) return false;
    if (filters.category !== 'Todas' && lead.category !== filters.category) return false;
    if (filters.riskLevel !== 'Todos' && lead.riskLevel !== filters.riskLevel) return false;
    if (filters.leadType && filters.leadType !== 'Todos' && resolvedLeadType !== filters.leadType) {
      return false;
    }
    if (!q) return true;

    const searchable = [
      lead.name,
      lead.company,
      lead.country,
      lead.email,
      resolvedLeadType,
      ...lead.ports,
      ...lead.certificationsSif,
      ...lead.productsInDemand,
      lead.category,
    ]
      .join(' ')
      .toLowerCase();

    return searchable.includes(q);
  });
}

export function formatUsd(value: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatNumberPt(value: number, decimals = 0): string {
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

function formatOfferSifsAndBrands(offer: ActiveOffer, label: string): string {
  const sifs = offer.sifCodes.length > 0 ? offer.sifCodes.join(', ') : 'SIF padrão';
  const brands = offer.brands && offer.brands.length > 0 ? ` | ${label}: ${offer.brands.join(', ')}` : '';
  return `${sifs}${brands}`;
}

export function generateOffersBroadcastText(
  offers: ActiveOffer[],
  lang: 'en' | 'es' | 'pt' = 'en'
): string {
  const summary = computeOffersSummary(offers);
  const activeOffers = offers.filter((o) => o.fclCount > 0);

  if (lang === 'pt') {
    const lines = [
      '*GBC GLOBAL FOODS LLC — DISPONIBILIDADE DE CARGAS (DEZ/JAN)*',
      `Total Disponível: ${summary.totalFcls} FCLs (${formatNumberPt(summary.totalVolumeTons, 0)} t) | Embarque Dezembro/Janeiro`,
      'Condição Padrão: 30% Adiantamento / 70% contra BL (T/T) ou 40/60 T/T',
      '',
      ...activeOffers.map((o) => {
        const vol = computeOfferTotalVolume(o);
        return `• *${o.product}* — ${o.fclCount} FCLs (${vol}t) | *${formatUsd(o.priceCfrUsdPerTon)}/t CFR* | ${o.packaging} | ${formatOfferSifsAndBrands(o, 'Marcas')}`;
      }),
      '',
      'Favor confirmar porto de destino e volume pretendido para travarmos alocação.',
    ];
    return lines.join('\n');
  }

  if (lang === 'es') {
    const lines = [
      '*GBC GLOBAL FOODS LLC — OFERTAS ACTIVAS (DIC/ENE)*',
      `Volumen Disponible: ${summary.totalFcls} FCLs (${formatNumberPt(summary.totalVolumeTons, 0)} MT) | Embarque Diciembre/Enero`,
      'Pago Estándar: 30% Adelanto / 70% contra BL (T/T) o 40/60 T/T',
      '',
      ...activeOffers.map((o) => {
        const vol = computeOfferTotalVolume(o);
        return `• *${o.product}* — ${o.fclCount} FCLs (${vol} MT) | *${formatUsd(o.priceCfrUsdPerTon)}/MT CFR* | ${o.packaging} | ${formatOfferSifsAndBrands(o, 'Marcas')}`;
      }),
      '',
      'Por favor confirmar puerto de destino y cantidad de FCLs para reservar lote.',
    ];
    return lines.join('\n');
  }

  const lines = [
    '*GBC GLOBAL FOODS LLC — ACTIVE PROTEIN OFFERS (DEC/JAN)*',
    `Available Allocation: ${summary.totalFcls} FCLs (${formatNumberPt(summary.totalVolumeTons, 0)} MT) | Dec/Jan Shipment`,
    'Standard Payment Terms: 30% Advance / 70% against BL (T/T) or 40/60 T/T',
    '',
    ...activeOffers.map((o) => {
      const vol = computeOfferTotalVolume(o);
      return `• *${o.product}* — ${o.fclCount} FCLs (${vol} MT) | *${formatUsd(o.priceCfrUsdPerTon)}/MT CFR* | ${o.packaging} | ${formatOfferSifsAndBrands(o, 'Brands')}`;
    }),
    '',
    'Please confirm destination port and FCL quantity to lock your vessel slot.',
  ];
  return lines.join('\n');
}

export function buildDefaultSupplierQuoteMessages(
  lead: Pick<
    Lead,
    | 'name'
    | 'company'
    | 'leadType'
    | 'category'
    | 'productsInDemand'
    | 'estimatedFcls'
    | 'certificationsSif'
    | 'ports'
    | 'paymentTerms'
  >
): { en: string; es: string; pt: string } {
  const products =
    lead.productsInDemand && lead.productsInDemand.length > 0
      ? lead.productsInDemand.join(', ')
      : lead.category || 'Proteínas';
  const fcls = Math.max(1, Number(lead.estimatedFcls) || 1);
  const sifs =
    lead.certificationsSif && lead.certificationsSif.length > 0
      ? lead.certificationsSif.join(', ')
      : 'SIF habilitado';
  const ports =
    lead.ports && lead.ports.length > 0 && lead.ports[0] !== 'A definir'
      ? lead.ports.join(', ')
      : 'Santos / Paranaguá (FOB ou CFR)';
  const payment = lead.paymentTerms || '30% Adiantamento / 70% contra BL (T/T)';
  const isSupplier = lead.leadType === 'Fornecedor';
  const contactLabel =
    isSupplier && lead.name
      ? `${lead.name}${lead.company ? ` (${lead.company})` : ''}`
      : 'parceiro fornecedor';
  const contactLabelEn =
    isSupplier && lead.name
      ? `${lead.name}${lead.company ? ` (${lead.company})` : ''}`
      : 'Supplier Partner';
  const contactLabelEs =
    isSupplier && lead.name
      ? `${lead.name}${lead.company ? ` (${lead.company})` : ''}`
      : 'Proveedor';

  return {
    pt: `Olá ${contactLabel}, aqui é da GBC Global Foods LLC. Solicitamos cotação firme (FOB / FCA / CFR) para ${products} — volume de ${fcls} FCL(s), embarque Dez/Jan (${ports}). Favor informar preço USD/t, SIFs e marcas disponíveis (${sifs}), embalagem e disponibilidade de produção sob condição ${payment}.`,
    en: `Hi ${contactLabelEn}, GBC Global Foods LLC is requesting a firm supplier quotation (FOB / CFR) for ${products} — ${fcls} FCL(s), Dec/Jan shipment (${ports}). Please confirm best USD/MT price, available SIF plants/brands (${sifs}), packing specs, and production slot under ${payment}.`,
    es: `Hola ${contactLabelEs}, desde GBC Global Foods LLC solicitamos cotización firme de proveedor (FOB / CFR) para ${products} — ${fcls} FCL(s), embarque Dic/Ene (${ports}). Por favor confirmar precio en USD/t, plantas SIF/marcas disponibles (${sifs}), empaque y disponibilidad bajo ${payment}.`,
  };
}

function escapeCsvCell(value: string | number | undefined): string {
  const str = value === undefined || value === null ? '' : String(value);
  const sanitized = str.replace(/\r?\n/g, ' ').replace(/"/g, '""');
  return `"${sanitized}"`;
}

export function buildLeadsCsvExport(leads: Lead[]): string {
  const headers = [
    'Nome',
    'Cargo',
    'Empresa',
    'Email',
    'Telefone',
    'Pais',
    'Portos',
    'Categoria_Lead',
    'Categoria',
    'Produtos_Demanda',
    'Estagio_Funil',
    'Nivel_Risco',
    'Urgencia',
    'Target_Bid_USD_t',
    'FCLs_Estimados',
    'Receita_Estimada_USD',
    'Condicao_Pagamento',
    'SIFs_Certificacoes',
    'Gargalo_Atual',
    'Alerta_Compliance',
    'Ultimo_Contato',
  ];

  const rows = leads.map((l) =>
    [
      l.name,
      l.role,
      l.company,
      l.email,
      l.phone,
      l.country,
      l.ports.join(' / '),
      l.leadType === 'Fornecedor' ? 'Fornecedor' : 'Comprador',
      l.category,
      l.productsInDemand.join(' | '),
      l.stage,
      l.riskLevel,
      l.urgency,
      l.targetBidUsdPerTon ?? '',
      l.estimatedFcls,
      l.estimatedRevenueUsd,
      l.paymentTerms,
      l.certificationsSif.join(' / '),
      l.bottleneck,
      l.complianceAlert ?? '',
      l.lastContactDate,
    ]
      .map(escapeCsvCell)
      .join(';')
  );

  // UTF-8 BOM para compatibilidade direta com Excel Brasil, RD Station e Mala Direta Outlook
  return '\uFEFF' + [headers.join(';'), ...rows].join('\n');
}

export function upsertLeadFromExtraction(existingLeads: Lead[], extracted: Partial<Lead>): {
  leads: Lead[];
  action: 'created' | 'updated';
  lead: Lead;
} {
  const normName = (extracted.name || '').trim().toLowerCase();
  const normCompany = (extracted.company || '').trim().toLowerCase();
  const normEmail = (extracted.email || '').trim().toLowerCase();

  const matchIndex = existingLeads.findIndex((l) => {
    if (normEmail && l.email.toLowerCase() === normEmail) return true;
    if (normName && l.name.toLowerCase() === normName) return true;
    if (normCompany && normCompany.length > 3 && l.company.toLowerCase() === normCompany) return true;
    return false;
  });

  const today = new Date().toISOString().slice(0, 10);

  if (matchIndex >= 0) {
    const current = existingLeads[matchIndex];
    const mergedProducts = Array.from(
      new Set([...(current.productsInDemand || []), ...(extracted.productsInDemand || [])].filter(Boolean))
    );
    const mergedPorts = Array.from(
      new Set([...(current.ports || []), ...(extracted.ports || [])].filter(Boolean))
    );
    const mergedHistory = [
      ...(current.offerHistory || []),
      ...(extracted.offerHistory || []),
    ];

    const updated: Lead = {
      ...current,
      role: extracted.role || current.role,
      company: extracted.company || current.company,
      email: extracted.email || current.email,
      phone: extracted.phone || current.phone,
      linkedinUrl: extracted.linkedinUrl || current.linkedinUrl,
      country: extracted.country || current.country,
      ports: mergedPorts.length > 0 ? mergedPorts : current.ports,
      leadType:
        extracted.leadType === 'Fornecedor' || extracted.leadType === 'Comprador'
          ? extracted.leadType
          : current.leadType || 'Comprador',
      category: extracted.category || current.category,
      productsInDemand: mergedProducts.length > 0 ? mergedProducts : current.productsInDemand,
      offerHistory: mergedHistory,
      targetBidUsdPerTon: extracted.targetBidUsdPerTon ?? current.targetBidUsdPerTon,
      estimatedFcls: extracted.estimatedFcls ?? current.estimatedFcls,
      estimatedRevenueUsd: extracted.estimatedRevenueUsd ?? current.estimatedRevenueUsd,
      paymentTerms: extracted.paymentTerms || current.paymentTerms,
      certificationsSif:
        extracted.certificationsSif && extracted.certificationsSif.length > 0
          ? Array.from(new Set([...current.certificationsSif, ...extracted.certificationsSif]))
          : current.certificationsSif,
      stage: extracted.stage || current.stage,
      riskLevel: extracted.riskLevel || current.riskLevel,
      complianceAlert: extracted.complianceAlert || current.complianceAlert,
      urgency: extracted.urgency || current.urgency,
      bottleneck: extracted.bottleneck || current.bottleneck,
      nextMessages: {
        en: extracted.nextMessages?.en || current.nextMessages.en,
        es: extracted.nextMessages?.es || current.nextMessages.es,
        pt: extracted.nextMessages?.pt || current.nextMessages.pt,
      },
      lastContactDate: today,
    };

    const nextLeads = [...existingLeads];
    nextLeads[matchIndex] = updated;
    return { leads: nextLeads, action: 'updated', lead: updated };
  }

  const newLead: Lead = {
    id: `lead-${Date.now()}`,
    name: extracted.name?.trim() || 'Novo Contato WhatsApp',
    role: extracted.role?.trim() || 'Comprador / Importador',
    company: extracted.company?.trim() || 'Empresa a Confirmar',
    email: extracted.email?.trim() || 'contato@pendente.com',
    phone: extracted.phone?.trim() || 'A confirmar',
    linkedinUrl: extracted.linkedinUrl?.trim() || undefined,
    country: extracted.country?.trim() || 'Internacional',
    ports: extracted.ports && extracted.ports.length > 0 ? extracted.ports : ['A definir'],
    leadType:
      extracted.leadType === 'Fornecedor' || extracted.leadType === 'Comprador'
        ? extracted.leadType
        : 'Comprador',
    category: extracted.category || 'Carne Bovina',
    productsInDemand:
      extracted.productsInDemand && extracted.productsInDemand.length > 0
        ? extracted.productsInDemand
        : ['Proteína Bovina'],
    offerHistory: extracted.offerHistory || [],
    targetBidUsdPerTon: extracted.targetBidUsdPerTon,
    estimatedFcls: extracted.estimatedFcls || 1,
    estimatedRevenueUsd: extracted.estimatedRevenueUsd || 55000,
    paymentTerms: extracted.paymentTerms || '30% Adiantamento / 70% contra BL (T/T)',
    certificationsSif:
      extracted.certificationsSif && extracted.certificationsSif.length > 0
        ? extracted.certificationsSif
        : ['SIF a definir'],
    stage: extracted.stage || 'Qualificação',
    riskLevel: extracted.riskLevel || 'Médio',
    complianceAlert: extracted.complianceAlert,
    urgency: extracted.urgency || 'Alta',
    bottleneck: extracted.bottleneck || 'Validar porto de destino, volume de FCLs e condições 30/70 T/T.',
    nextMessages: {
      en:
        extracted.nextMessages?.en ||
        `Hi ${extracted.name || 'Partner'}, thanks for reaching out to GBC Global Foods LLC. Let us confirm your destination port and target volume under 30/70 T/T terms.`,
      es:
        extracted.nextMessages?.es ||
        `Hola ${extracted.name || 'estimado'}, gracias por contactar a GBC Global Foods LLC. Confirmemos puerto de destino y volumen bajo condiciones 30/70 T/T.`,
      pt:
        extracted.nextMessages?.pt ||
        `Olá ${extracted.name || 'parceiro'}, obrigado pelo contato com a GBC Global Foods LLC. Vamos confirmar o porto de destino e volume no padrão 30/70 T/T.`,
    },
    preferredLang: extracted.preferredLang || 'en',
    lastContactDate: today,
    notes: extracted.notes,
  };

  return { leads: [newLead, ...existingLeads], action: 'created', lead: newLead };
}

function normalizeOfferCategory(raw: unknown, fallback: ProductCategory = 'Carne Bovina'): ProductCategory {
  if (typeof raw === 'string' && (PRODUCT_CATEGORIES as string[]).includes(raw)) {
    return raw as ProductCategory;
  }
  return fallback;
}

export function upsertOffersFromExtraction(
  existingOffers: ActiveOffer[],
  extractedOffers: ExtractedOfferUpdate[]
): {
  offers: ActiveOffer[];
  createdCount: number;
  updatedCount: number;
  affectedOffers: ActiveOffer[];
} {
  if (!Array.isArray(extractedOffers) || extractedOffers.length === 0) {
    return {
      offers: existingOffers,
      createdCount: 0,
      updatedCount: 0,
      affectedOffers: [],
    };
  }

  const nextOffers = [...existingOffers];
  const affectedOffers: ActiveOffer[] = [];
  let createdCount = 0;
  let updatedCount = 0;

  extractedOffers.forEach((raw, idx) => {
    const productName = typeof raw?.product === 'string' ? raw.product.trim() : '';
    if (productName.length < 2) return;

    const cleanSifs = Array.isArray(raw.sifCodes)
      ? raw.sifCodes.map((s) => (typeof s === 'string' ? s.trim() : '')).filter(Boolean)
      : [];
    const cleanBrands = Array.isArray(raw.brands)
      ? raw.brands.map((b) => (typeof b === 'string' ? b.trim() : '')).filter(Boolean)
      : [];

    const hasValidPrice =
      typeof raw.priceCfrUsdPerTon === 'number' &&
      Number.isFinite(raw.priceCfrUsdPerTon) &&
      raw.priceCfrUsdPerTon > 0;
    const hasValidFcls =
      typeof raw.fclCount === 'number' && Number.isFinite(raw.fclCount) && raw.fclCount >= 0;
    const hasValidWeight =
      typeof raw.weightPerFclTons === 'number' &&
      Number.isFinite(raw.weightPerFclTons) &&
      raw.weightPerFclTons > 0;

    // Exige pelo menos preço, volume de FCL, SIF ou marca para evitar ruído sem dados comerciais
    if (!hasValidPrice && !hasValidFcls && cleanSifs.length === 0 && cleanBrands.length === 0) {
      return;
    }

    const normProduct = productName.toLowerCase();
    let matchIndex = nextOffers.findIndex(
      (o) => o.product.trim().toLowerCase() === normProduct
    );
    if (matchIndex < 0 && normProduct.length >= 4) {
      const fuzzyMatches = nextOffers
        .map((o, i) => ({ o, i }))
        .filter(({ o }) => {
          const existingNorm = o.product.trim().toLowerCase();
          return existingNorm.includes(normProduct) || normProduct.includes(existingNorm);
        });
      if (fuzzyMatches.length === 1) {
        matchIndex = fuzzyMatches[0].i;
      }
    }

    if (matchIndex >= 0) {
      const current = nextOffers[matchIndex];
      const mergedSifs = Array.from(new Set([...current.sifCodes, ...cleanSifs]));
      const mergedBrands = Array.from(new Set([...(current.brands || []), ...cleanBrands]));

      const updated: ActiveOffer = {
        ...current,
        category: normalizeOfferCategory(raw.category, current.category),
        packaging:
          typeof raw.packaging === 'string' && raw.packaging.trim()
            ? raw.packaging.trim()
            : current.packaging,
        fclCount: hasValidFcls ? Math.max(0, Math.round(raw.fclCount!)) : current.fclCount,
        weightPerFclTons: hasValidWeight
          ? Math.max(1, Number(raw.weightPerFclTons))
          : current.weightPerFclTons,
        priceCfrUsdPerTon: hasValidPrice
          ? Math.max(0, Math.round(raw.priceCfrUsdPerTon!))
          : current.priceCfrUsdPerTon,
        sifCodes: mergedSifs.length > 0 ? mergedSifs : current.sifCodes,
        brands: mergedBrands.length > 0 ? mergedBrands : undefined,
        shipmentWindow:
          typeof raw.shipmentWindow === 'string' && raw.shipmentWindow.trim()
            ? raw.shipmentWindow.trim()
            : current.shipmentWindow,
        notes:
          typeof raw.notes === 'string' && raw.notes.trim()
            ? raw.notes.trim()
            : current.notes,
      };

      nextOffers[matchIndex] = updated;
      affectedOffers.push(updated);
      updatedCount += 1;
      return;
    }

    const created: ActiveOffer = {
      id: `offer-${Date.now()}-${idx}`,
      product: productName,
      category: normalizeOfferCategory(raw.category, 'Carne Bovina'),
      packaging:
        typeof raw.packaging === 'string' && raw.packaging.trim()
          ? raw.packaging.trim()
          : 'Caixas papelão 20 kg (poly-lined)',
      fclCount: hasValidFcls ? Math.max(0, Math.round(raw.fclCount!)) : 1,
      weightPerFclTons: hasValidWeight ? Math.max(1, Number(raw.weightPerFclTons)) : 27,
      priceCfrUsdPerTon: hasValidPrice ? Math.max(0, Math.round(raw.priceCfrUsdPerTon!)) : 0,
      sifCodes: cleanSifs.length > 0 ? cleanSifs : ['SIF a definir'],
      brands: cleanBrands.length > 0 ? cleanBrands : undefined,
      shipmentWindow:
        typeof raw.shipmentWindow === 'string' && raw.shipmentWindow.trim()
          ? raw.shipmentWindow.trim()
          : 'Dez/Jan',
      notes:
        typeof raw.notes === 'string' && raw.notes.trim() ? raw.notes.trim() : undefined,
    };

    nextOffers.unshift(created);
    affectedOffers.push(created);
    createdCount += 1;
  });

  return {
    offers: nextOffers,
    createdCount,
    updatedCount,
    affectedOffers,
  };
}

export function buildOfferMessageForLead(
  offer: ActiveOffer,
  lead: Pick<Lead, 'name' | 'company' | 'ports' | 'paymentTerms'>,
  lang: MessageLang
): { subject: string; body: string } {
  const volumeTons = computeOfferTotalVolume(offer);
  const priceStr = formatUsd(offer.priceCfrUsdPerTon);
  const port =
    lead.ports && lead.ports.length > 0 && lead.ports[0] !== 'A definir'
      ? lead.ports[0]
      : 'destination port';
  const portPtEs =
    lead.ports && lead.ports.length > 0 && lead.ports[0] !== 'A definir'
      ? lead.ports[0]
      : 'porto de destino';
  const payment = lead.paymentTerms || '30% Adiantamento / 70% contra BL (T/T)';
  const sifs = offer.sifCodes.length > 0 ? offer.sifCodes.join(', ') : 'SIF padrão';
  const brandsLineEn =
    offer.brands && offer.brands.length > 0 ? ` | Brands: ${offer.brands.join(', ')}` : '';
  const brandsLinePt =
    offer.brands && offer.brands.length > 0 ? ` | Marcas: ${offer.brands.join(', ')}` : '';
  const brandsLineEs =
    offer.brands && offer.brands.length > 0 ? ` | Marcas: ${offer.brands.join(', ')}` : '';
  const contactName = lead.name || 'Partner';
  const companySuffix = lead.company ? ` (${lead.company})` : '';

  if (lang === 'pt') {
    return {
      subject: `Oferta GBC Global Foods — ${offer.product} (${offer.fclCount} FCLs · ${offer.shipmentWindow})`,
      body: `Olá ${contactName}${companySuffix}, segue nossa oferta firme da GBC Global Foods LLC:\n\n• Produto: ${offer.product}\n• Volume Disponível: ${offer.fclCount} FCL(s) (${formatNumberPt(volumeTons, 0)} MT · ${offer.weightPerFclTons} t/FCL)\n• Preço Indicativo CFR (${portPtEs}): ${priceStr}/MT\n• Embalagem: ${offer.packaging}\n• SIFs: ${sifs}${brandsLinePt}\n• Janela de Embarque: ${offer.shipmentWindow}\n• Pagamento: ${payment}\n\nConfirme por favor o porto e quantidade de FCLs para reservarmos o embarque.`,
    };
  }

  if (lang === 'es') {
    return {
      subject: `Oferta GBC Global Foods — ${offer.product} (${offer.fclCount} FCLs · ${offer.shipmentWindow})`,
      body: `Hola ${contactName}${companySuffix}, compartimos nuestra oferta firme de GBC Global Foods LLC:\n\n• Producto: ${offer.product}\n• Disponibilidad: ${offer.fclCount} FCL(s) (${formatNumberPt(volumeTons, 0)} MT · ${offer.weightPerFclTons} t/FCL)\n• Precio CFR (${portPtEs}): ${priceStr}/MT\n• Empaque: ${offer.packaging}\n• SIFs: ${sifs}${brandsLineEs}\n• Ventana de Embarque: ${offer.shipmentWindow}\n• Condición de Pago: ${payment}\n\nPor favor confírmenos puerto y cantidad de FCLs para reservar el espacio en buque.`,
    };
  }

  return {
    subject: `GBC Global Foods Offer — ${offer.product} (${offer.fclCount} FCLs · ${offer.shipmentWindow})`,
    body: `Hi ${contactName}${companySuffix}, please find our firm offer from GBC Global Foods LLC:\n\n• Product: ${offer.product}\n• Available Allocation: ${offer.fclCount} FCL(s) (${formatNumberPt(volumeTons, 0)} MT · ${offer.weightPerFclTons} MT/FCL)\n• CFR Price (${port}): ${priceStr}/MT\n• Packaging: ${offer.packaging}\n• Plants / SIFs: ${sifs}${brandsLineEn}\n• Shipment Window: ${offer.shipmentWindow}\n• Payment Terms: ${payment}\n\nPlease confirm destination port and FCL quantity so we can lock your vessel allocation.`,
  };
}

export function buildLeadChannelLinks(
  lead: Pick<Lead, 'name' | 'company' | 'email' | 'phone' | 'linkedinUrl' | 'notes'>,
  subject: string,
  body: string
): {
  emailHref: string;
  whatsappHref: string;
  linkedinHref: string;
  hasDirectEmail: boolean;
  hasDirectPhone: boolean;
  hasDirectLinkedin: boolean;
} {
  const rawEmail = (lead.email || '').trim();
  const hasDirectEmail =
    Boolean(rawEmail) &&
    rawEmail.includes('@') &&
    !rawEmail.toLowerCase().includes('pendente.com');
  const emailTarget = hasDirectEmail ? rawEmail : '';
  const emailHref = `mailto:${emailTarget}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  const digits = (lead.phone || '').replace(/\D/g, '');
  const hasDirectPhone = digits.length >= 8;
  const whatsappHref = hasDirectPhone
    ? `https://wa.me/${digits}?text=${encodeURIComponent(body)}`
    : `https://wa.me/?text=${encodeURIComponent(body)}`;

  const explicitLinkedin = (lead.linkedinUrl || '').trim();
  const notesLinkedinMatch = (lead.notes || '').match(/https?:\/\/(?:www\.)?linkedin\.com\/[^\s)\]]+/i);
  const resolvedLinkedinUrl =
    /^https?:\/\/(?:[a-z]+\.)?linkedin\.com\//i.test(explicitLinkedin)
      ? explicitLinkedin
      : notesLinkedinMatch
        ? notesLinkedinMatch[0]
        : '';
  const hasDirectLinkedin = Boolean(resolvedLinkedinUrl);
  const searchQuery = [lead.name, lead.company]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(' ');
  const linkedinHref = hasDirectLinkedin
    ? resolvedLinkedinUrl
    : searchQuery
      ? `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(searchQuery)}`
      : 'https://www.linkedin.com/messaging/';

  return {
    emailHref,
    whatsappHref,
    linkedinHref,
    hasDirectEmail,
    hasDirectPhone,
    hasDirectLinkedin,
  };
}

