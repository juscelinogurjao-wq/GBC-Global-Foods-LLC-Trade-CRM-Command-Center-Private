export type FunnelStage =
  | 'Prospecção'
  | 'Qualificação'
  | 'Oferta Enviada'
  | 'Contra-Proposta'
  | 'Fechamento'
  | 'Embarcado'
  | 'Stand-by';

export type ProductCategory =
  | 'Carne Bovina'
  | 'Miúdos'
  | 'Aves'
  | 'Couros'
  | 'Pescados'
  | 'Misto';

export type LeadType = 'Comprador' | 'Fornecedor';

export type RiskLevel = 'Baixo' | 'Médio' | 'Alto';

export type UrgencyLevel = 'Crítica' | 'Alta' | 'Média' | 'Baixa';

export type MessageLang = 'en' | 'es' | 'pt';

export interface OfferHistoryItem {
  date: string;
  product: string;
  priceUsdPerTon: number;
  volumeTons: number;
  notes?: string;
}

export interface Lead {
  id: string;
  name: string;
  role: string;
  company: string;
  email: string;
  phone: string;
  linkedinUrl?: string;
  country: string;
  ports: string[];
  leadType?: LeadType;
  category: ProductCategory;
  productsInDemand: string[];
  offerHistory: OfferHistoryItem[];
  targetBidUsdPerTon?: number;
  estimatedFcls: number;
  estimatedRevenueUsd: number;
  paymentTerms: string;
  certificationsSif: string[];
  stage: FunnelStage;
  riskLevel: RiskLevel;
  complianceAlert?: string;
  urgency: UrgencyLevel;
  bottleneck: string;
  nextMessages: {
    en: string;
    es: string;
    pt: string;
  };
  supplierQuoteMessages?: {
    en: string;
    es: string;
    pt: string;
  };
  preferredLang: MessageLang;
  lastContactDate: string;
  notes?: string;
}

export interface ActiveOffer {
  id: string;
  product: string;
  category: ProductCategory;
  packaging: string;
  fclCount: number;
  weightPerFclTons: number;
  priceCfrUsdPerTon: number;
  sifCodes: string[];
  brands?: string[];
  shipmentWindow: string;
  notes?: string;
}

export interface ExtractedOfferUpdate {
  product: string;
  category?: ProductCategory;
  packaging?: string;
  fclCount?: number;
  weightPerFclTons?: number;
  priceCfrUsdPerTon?: number;
  sifCodes?: string[];
  brands?: string[];
  shipmentWindow?: string;
  notes?: string;
}

export interface SyncSettings {
  appsScriptUrl: string;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
  lastSyncMessage?: string | null;
}

export interface DashboardKPIs {
  activeLeadsCount: number;
  closingOrCounterCount: number;
  urgentFollowUpsCount: number;
  estimatedProgrammedRevenueUsd: number;
  complianceAlertsCount: number;
}

export interface OfferSummaryMetrics {
  totalFcls: number;
  totalVolumeTons: number;
  totalRevenueUsd: number;
  weightedAvgPriceUsdPerTon: number;
}

export type ActiveTab = 'overview' | 'pipeline' | 'offers' | 'sync';

export const FUNNEL_STAGES: FunnelStage[] = [
  'Prospecção',
  'Qualificação',
  'Oferta Enviada',
  'Contra-Proposta',
  'Fechamento',
  'Embarcado',
  'Stand-by',
];

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'Carne Bovina',
  'Miúdos',
  'Aves',
  'Couros',
  'Pescados',
  'Misto',
];

export const LEAD_TYPES: LeadType[] = ['Comprador', 'Fornecedor'];

export const RISK_LEVELS: RiskLevel[] = ['Baixo', 'Médio', 'Alto'];

export const URGENCY_LEVELS: UrgencyLevel[] = ['Crítica', 'Alta', 'Média', 'Baixa'];
