import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  INITIAL_LEADS,
  INITIAL_OFFERS,
  INITIAL_SYNC_SETTINGS,
} from './data/seedData';
import type {
  ActiveOffer,
  ActiveTab,
  ExtractedOfferUpdate,
  FunnelStage,
  Lead,
  LeadType,
  ProductCategory,
  RiskLevel,
  SyncSettings,
} from './types/trade';
import { upsertLeadFromExtraction, upsertOffersFromExtraction } from './utils/tradeLogic';
import { OverviewTab } from './components/OverviewTab';
import { PipelineTab } from './components/PipelineTab';
import { OffersTab } from './components/OffersTab';
import { SyncAiTab } from './components/SyncAiTab';
import { LeadDrawer } from './components/LeadDrawer';
import { LeadFormModal } from './components/LeadFormModal';

const STORAGE_KEYS = {
  leads: 'gbc_crm_leads_v1',
  offers: 'gbc_crm_offers_v1',
  sync: 'gbc_crm_sync_v1',
};

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (Array.isArray(fallback) && !Array.isArray(parsed)) return fallback;
    return parsed as T;
  } catch {
    return fallback;
  }
}

const NAV_TABS: { id: ActiveTab; label: string; mobileLabel: string }[] = [
  { id: 'overview', label: 'Visão Diária', mobileLabel: 'Visão' },
  { id: 'pipeline', label: 'Pipeline & CRM', mobileLabel: 'Pipeline' },
  { id: 'offers', label: 'Ofertas Dez/Jan', mobileLabel: 'Ofertas' },
  { id: 'sync', label: 'Sincronização & IA', mobileLabel: 'Sync & IA' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [leads, setLeads] = useState<Lead[]>(() =>
    loadFromStorage(STORAGE_KEYS.leads, INITIAL_LEADS)
  );
  const [offers, setOffers] = useState<ActiveOffer[]>(() =>
    loadFromStorage(STORAGE_KEYS.offers, INITIAL_OFFERS)
  );
  const [syncSettings, setSyncSettings] = useState<SyncSettings>(() =>
    loadFromStorage(STORAGE_KEYS.sync, INITIAL_SYNC_SETTINGS)
  );

  // Pipeline filter state
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<FunnelStage | 'Todos'>('Todos');
  const [categoryFilter, setCategoryFilter] = useState<ProductCategory | 'Todas'>('Todas');
  const [riskFilter, setRiskFilter] = useState<RiskLevel | 'Todos'>('Todos');
  const [leadTypeFilter, setLeadTypeFilter] = useState<LeadType | 'Todos'>('Todos');

  // Drawer & Modal state
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [isLeadModalOpen, setIsLeadModalOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [extensionSyncInfo, setExtensionSyncInfo] = useState<{
    lastCheckedAt: string | null;
    importedCount: number;
    lastLeadNames: string[];
  }>({ lastCheckedAt: null, importedCount: 0, lastLeadNames: [] });
  const [lastExtensionCapture, setLastExtensionCapture] = useState<{
    id: string;
    action: 'created' | 'updated';
    lead: Lead;
    offersSync?: {
      createdCount: number;
      updatedCount: number;
      affectedOffers: ActiveOffer[];
    };
    conversationText?: string;
    transcripts?: { fileName: string; text: string }[];
    modelUsed?: string;
    sourceTitle?: string;
    capturedAt: string;
  } | null>(null);
  const leadsRef = useRef<Lead[]>(leads);
  const offersRef = useRef<ActiveOffer[]>(offers);

  useEffect(() => {
    leadsRef.current = leads;
  }, [leads]);

  useEffect(() => {
    offersRef.current = offers;
  }, [offers]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.leads, JSON.stringify(leads));
    } catch {
      // Ignore storage quota errors
    }
  }, [leads]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.offers, JSON.stringify(offers));
    } catch {
      // Ignore storage quota errors
    }
  }, [offers]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.sync, JSON.stringify(syncSettings));
    } catch {
      // Ignore storage quota errors
    }
  }, [syncSettings]);

  const selectedLead = leads.find((l) => l.id === selectedLeadId) || null;

  function handleQuickStageChange(leadId: string, nextStage: FunnelStage) {
    setLeads((prev) =>
      prev.map((l) =>
        l.id === leadId
          ? { ...l, stage: nextStage, lastContactDate: new Date().toISOString().slice(0, 10) }
          : l
      )
    );
  }

  function handleUpdateLead(updated: Lead) {
    setLeads((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
  }

  function handleSaveLeadFromModal(savedLead: Lead) {
    setLeads((prev) => {
      const exists = prev.some((l) => l.id === savedLead.id);
      if (exists) {
        return prev.map((l) => (l.id === savedLead.id ? savedLead : l));
      }
      return [savedLead, ...prev];
    });
    setIsLeadModalOpen(false);
    setEditingLead(null);
  }

  function handleDeleteLead(leadId: string) {
    setLeads((prev) => prev.filter((l) => l.id !== leadId));
    if (selectedLeadId === leadId) {
      setSelectedLeadId(null);
    }
  }

  function handleUpdateOffer(offerId: string, patch: Partial<ActiveOffer>) {
    setOffers((prev) =>
      prev.map((offer) => (offer.id === offerId ? { ...offer, ...patch } : offer))
    );
  }

  function handleSaveOffer(savedOffer: ActiveOffer) {
    setOffers((prev) => {
      const exists = prev.some((o) => o.id === savedOffer.id);
      if (exists) {
        return prev.map((o) => (o.id === savedOffer.id ? savedOffer : o));
      }
      return [savedOffer, ...prev];
    });
  }

  function handleDeleteOffer(offerId: string) {
    setOffers((prev) => prev.filter((o) => o.id !== offerId));
  }

  function handleResetOffers() {
    setOffers(INITIAL_OFFERS);
  }

  function handleUpdateSyncSettings(patch: Partial<SyncSettings>) {
    setSyncSettings((prev) => ({ ...prev, ...patch }));
  }

  function handleSyncFromSheetsPayload(payload: unknown): { imported: number } {
    const rawRows: Partial<Lead>[] = Array.isArray(payload)
      ? payload
      : Array.isArray((payload as { leads?: unknown })?.leads)
        ? ((payload as { leads: Partial<Lead>[] }).leads)
        : Array.isArray((payload as { data?: unknown })?.data)
          ? ((payload as { data: Partial<Lead>[] }).data)
          : [];

    if (rawRows.length === 0) {
      return { imported: 0 };
    }

    let nextLeads = [...leads];
    let count = 0;
    for (const row of rawRows) {
      if (row && (row.name || row.company || row.email)) {
        const res = upsertLeadFromExtraction(nextLeads, row);
        nextLeads = res.leads;
        count += 1;
      }
    }
    setLeads(nextLeads);
    return { imported: count };
  }

  function handleUpsertExtractedLead(extracted: Partial<Lead>) {
    const res = upsertLeadFromExtraction(leadsRef.current, extracted);
    leadsRef.current = res.leads;
    setLeads(res.leads);
    return { action: res.action, lead: res.lead };
  }

  function handleUpsertExtractedOffers(extractedOffers: ExtractedOfferUpdate[]) {
    const res = upsertOffersFromExtraction(offersRef.current, extractedOffers);
    offersRef.current = res.offers;
    setOffers(res.offers);
    return {
      createdCount: res.createdCount,
      updatedCount: res.updatedCount,
      affectedOffers: res.affectedOffers,
    };
  }

  const handleSyncExtensionInbox = useCallback(async (): Promise<{ imported: number }> => {
    try {
      const res = await fetch('/api/extension/inbox');
      if (!res.ok) return { imported: 0 };
      const json = (await res.json()) as {
        items?: {
          id: string;
          createdAt?: string;
          sourceTitle?: string;
          conversationText?: string;
          modelUsed?: string;
          transcripts?: { fileName: string; text: string }[];
          extracted: Partial<Lead>;
          offersToSync?: ExtractedOfferUpdate[];
        }[];
      };
      const items = Array.isArray(json.items) ? json.items : [];
      const stamp = new Date().toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      });

      if (items.length === 0) {
        setExtensionSyncInfo((prev) => ({ ...prev, lastCheckedAt: stamp }));
        return { imported: 0 };
      }

      const importedNames: string[] = [];
      let next = [...leadsRef.current];
      let nextOffers = [...offersRef.current];
      let latestCapture: typeof lastExtensionCapture = null;

      // Items arrive newest-first; apply oldest-first so final state reflects latest capture
      const orderedItems = [...items].reverse();
      for (const item of orderedItems) {
        if (item && item.extracted) {
          const upserted = upsertLeadFromExtraction(next, item.extracted);
          next = upserted.leads;
          importedNames.push(`${upserted.lead.name} (${upserted.lead.company})`);

          let offersSync:
            | {
                createdCount: number;
                updatedCount: number;
                affectedOffers: ActiveOffer[];
              }
            | undefined;
          if (Array.isArray(item.offersToSync) && item.offersToSync.length > 0) {
            const offersRes = upsertOffersFromExtraction(nextOffers, item.offersToSync);
            nextOffers = offersRes.offers;
            if (offersRes.affectedOffers.length > 0) {
              offersSync = {
                createdCount: offersRes.createdCount,
                updatedCount: offersRes.updatedCount,
                affectedOffers: offersRes.affectedOffers,
              };
            }
          }

          latestCapture = {
            id: item.id,
            action: upserted.action,
            lead: upserted.lead,
            offersSync,
            conversationText: item.conversationText,
            transcripts: Array.isArray(item.transcripts) ? item.transcripts : [],
            modelUsed: item.modelUsed,
            sourceTitle: item.sourceTitle,
            capturedAt: stamp,
          };
        }
      }

      leadsRef.current = next;
      setLeads(next);
      offersRef.current = nextOffers;
      setOffers(nextOffers);
      if (latestCapture) {
        setLastExtensionCapture(latestCapture);
      }

      const ackIds = items.map((i) => i.id).filter(Boolean);
      if (ackIds.length > 0) {
        await fetch('/api/extension/inbox/ack', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: ackIds }),
        });
      }

      setExtensionSyncInfo({
        lastCheckedAt: stamp,
        importedCount: items.length,
        lastLeadNames: importedNames,
      });
      return { imported: items.length };
    } catch {
      return { imported: 0 };
    }
  }, []);

  useEffect(() => {
    void handleSyncExtensionInbox();
    const onFocus = () => {
      void handleSyncExtensionInbox();
    };
    const onExtensionCaptured = () => {
      void handleSyncExtensionInbox();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('gbc-extension-captured', onExtensionCaptured);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('gbc-extension-captured', onExtensionCaptured);
    };
  }, [handleSyncExtensionInbox]);

  useEffect(() => {
    if (activeTab !== 'sync') return;
    const timer = window.setInterval(() => {
      void handleSyncExtensionInbox();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [activeTab, handleSyncExtensionInbox]);

  function handleRestoreInitialData() {
    setLeads(INITIAL_LEADS);
    setOffers(INITIAL_OFFERS);
    setSyncSettings(INITIAL_SYNC_SETTINGS);
    setSelectedLeadId(null);
    setSearchQuery('');
    setStageFilter('Todos');
    setCategoryFilter('Todas');
    setRiskFilter('Todos');
    setLeadTypeFilter('Todos');
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F7FB] text-slate-900">
      {/* Executive 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 bg-[#1F3864] text-white border-b border-[#16294B]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('overview');
            }}
            className="text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            GBC Global Foods LLC
          </a>

          {/* Zone 2: Concise single-line navigation tabs (Desktop) */}
          <nav
            aria-label="Navegação Principal"
            className="hidden md:flex items-center gap-6"
          >
            {NAV_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'border-white text-white font-semibold'
                      : 'border-transparent text-slate-300 hover:text-white hover:border-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingLead(null);
                setIsLeadModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1F3864] bg-white hover:bg-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Novo Lead
            </button>
          </div>
        </div>

        {/* Mobile Tab Strip */}
        <nav
          aria-label="Navegação Mobile"
          className="md:hidden border-t border-white/10 px-2 grid grid-cols-4"
        >
          {NAV_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`px-1.5 py-2.5 text-center text-xs font-medium border-b-2 whitespace-nowrap ${
                  isActive
                    ? 'border-white text-white font-semibold'
                    : 'border-transparent text-slate-300'
                }`}
              >
                {tab.mobileLabel}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main id="top" className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Contextual Page Heading */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#1F3864] text-balance">
              {activeTab === 'overview' && 'Visão Diária & Radar de Follow-up'}
              {activeTab === 'pipeline' && 'Pipeline de Leads & CRM'}
              {activeTab === 'offers' && 'Ofertas Ativas (Dez/Jan) & Simulador de Receita'}
              {activeTab === 'sync' && 'Sincronização Diária & Extrator IA'}
            </h1>
            <p className="text-xs text-slate-500">
              Trade &amp; CRM Command Center · Exportação de Proteínas · Padrão GBC 30/70 e 40/60 T/T
            </p>
          </div>
        </div>

        {activeTab === 'overview' && (
          <OverviewTab
            leads={leads}
            offers={offers}
            onSelectLead={(lead) => setSelectedLeadId(lead.id)}
            onNavigateToPipelineWithStage={(stage) => {
              setStageFilter(stage);
              setActiveTab('pipeline');
            }}
          />
        )}

        {activeTab === 'pipeline' && (
          <PipelineTab
            leads={leads}
            searchQuery={searchQuery}
            onSearchQueryChange={setSearchQuery}
            stageFilter={stageFilter}
            onStageFilterChange={setStageFilter}
            categoryFilter={categoryFilter}
            onCategoryFilterChange={setCategoryFilter}
            riskFilter={riskFilter}
            onRiskFilterChange={setRiskFilter}
            leadTypeFilter={leadTypeFilter}
            onLeadTypeFilterChange={setLeadTypeFilter}
            onQuickStageChange={handleQuickStageChange}
            onSelectLead={(lead) => setSelectedLeadId(lead.id)}
            onOpenNewLeadModal={() => {
              setEditingLead(null);
              setIsLeadModalOpen(true);
            }}
          />
        )}

        {activeTab === 'offers' && (
          <OffersTab
            offers={offers}
            leads={leads}
            onUpdateOffer={handleUpdateOffer}
            onSaveOffer={handleSaveOffer}
            onDeleteOffer={handleDeleteOffer}
            onResetOffers={handleResetOffers}
            onSelectLead={(lead) => setSelectedLeadId(lead.id)}
          />
        )}

        {activeTab === 'sync' && (
          <SyncAiTab
            leads={leads}
            syncSettings={syncSettings}
            onUpdateSyncSettings={handleUpdateSyncSettings}
            onSyncFromSheetsPayload={handleSyncFromSheetsPayload}
            onUpsertExtractedLead={handleUpsertExtractedLead}
            onUpsertExtractedOffers={handleUpsertExtractedOffers}
            onSelectLead={(lead) => setSelectedLeadId(lead.id)}
            onNavigateToOffers={() => setActiveTab('offers')}
            onRestoreInitialData={handleRestoreInitialData}
            extensionSyncInfo={extensionSyncInfo}
            lastExtensionCapture={lastExtensionCapture}
            onSyncExtensionInbox={handleSyncExtensionInbox}
          />
        )}
      </main>

      {/* Lead Side Drawer */}
      <LeadDrawer
        lead={selectedLead}
        offers={offers}
        onClose={() => setSelectedLeadId(null)}
        onUpdateLead={handleUpdateLead}
        onEditFullLead={(lead) => {
          setEditingLead(lead);
          setIsLeadModalOpen(true);
        }}
        onDeleteLead={handleDeleteLead}
      />

      {/* Add / Edit Lead Modal */}
      <LeadFormModal
        isOpen={isLeadModalOpen}
        editingLead={editingLead}
        onClose={() => {
          setIsLeadModalOpen(false);
          setEditingLead(null);
        }}
        onSave={handleSaveLeadFromModal}
      />
    </div>
  );
}
