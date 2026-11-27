import test from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL_LEADS, INITIAL_OFFERS } from '../data/seedData';
import {
  analyzePipelineMatchesForOffer,
  buildDefaultSupplierQuoteMessages,
  buildLeadChannelLinks,
  buildLeadsCsvExport,
  buildOfferMessageForLead,
  computeDashboardKPIs,
  computeOffersSummary,
  computeOfferTotalRevenue,
  computeOfferTotalVolume,
  filterLeads,
  findCompatibleLeadsForOffer,
  generateOffersBroadcastText,
  getPriorityQueue,
  upsertLeadFromExtraction,
  upsertOffersFromExtraction,
} from './tradeLogic';

test('initial seed has 12 leads and 7 offers totaling 27 FCLs', () => {
  assert.equal(INITIAL_LEADS.length, 12);
  assert.equal(INITIAL_OFFERS.length, 7);
  const summary = computeOffersSummary(INITIAL_OFFERS);
  assert.equal(summary.totalFcls, 27);
  assert.ok(summary.totalVolumeTons > 650);
  assert.ok(summary.weightedAvgPriceUsdPerTon > 2000);
});

test('offer volume, revenue, and weighted average price update accurately', () => {
  const sample = INITIAL_OFFERS[0]; // Beef Mask: 4 FCL * 27t * $2450
  assert.equal(computeOfferTotalVolume(sample), 108);
  assert.equal(computeOfferTotalRevenue(sample), 264600);

  const modified = INITIAL_OFFERS.map((o, idx) =>
    idx === 0 ? { ...o, fclCount: 6, priceCfrUsdPerTon: 2600 } : o
  );
  const summary = computeOffersSummary(modified);
  assert.equal(summary.totalFcls, 29);
  assert.ok(summary.totalRevenueUsd > computeOffersSummary(INITIAL_OFFERS).totalRevenueUsd);
});

test('dashboard KPIs count compliance alerts and closing/counter leads accurately', () => {
  const kpis = computeDashboardKPIs(INITIAL_LEADS, INITIAL_OFFERS);
  assert.equal(kpis.activeLeadsCount, 12);
  assert.equal(kpis.closingOrCounterCount, 7); // 4 Contra-Proposta + 3 Fechamento
  assert.ok(kpis.complianceAlertsCount >= 1);
  assert.equal(kpis.estimatedProgrammedRevenueUsd, computeOffersSummary(INITIAL_OFFERS).totalRevenueUsd);
});

test('filterLeads filters by port, company, SIF, category, and risk level', () => {
  const byPort = filterLeads(INITIAL_LEADS, {
    query: 'Poti',
    stage: 'Todos',
    category: 'Todas',
    riskLevel: 'Todos',
  });
  assert.equal(byPort.length, 1);
  assert.equal(byPort[0].name, 'Mansur Egamberdiev');

  const highRisk = filterLeads(INITIAL_LEADS, {
    query: '',
    stage: 'Todos',
    category: 'Todas',
    riskLevel: 'Alto',
  });
  assert.equal(highRisk.length, 1);
  assert.equal(highRisk[0].name, 'Mazhar Shaikh');
});

test('priority queue orders critical urgency leads first and finds compatible leads', () => {
  const queue = getPriorityQueue(INITIAL_LEADS);
  assert.equal(queue[0].urgency, 'Crítica');
  const beefMaskOffer = INITIAL_OFFERS[0];
  const compatible = findCompatibleLeadsForOffer(beefMaskOffer, INITIAL_LEADS);
  assert.ok(compatible.some((l) => l.name === 'Mansur Egamberdiev'));
  assert.ok(compatible.some((l) => l.name === 'Jack Skaaning'));
  assert.equal(compatible.some((l) => l.name === 'Alexi Carrasco'), false);
});

test('CSV export includes UTF-8 BOM and semicolon delimiter for RD Station / Outlook', () => {
  const csv = buildLeadsCsvExport(INITIAL_LEADS);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('Mansur Egamberdiev'));
  assert.ok(csv.includes('Mazhar Shaikh'));
  assert.ok(csv.split('\n').length === 13);
});

test('broadcast text formats all active offers cleanly', () => {
  const textEn = generateOffersBroadcastText(INITIAL_OFFERS, 'en');
  assert.ok(textEn.includes('27 FCLs'));
  assert.ok(textEn.includes('Beef Tongue Swiss Cut'));
});

test('upsertLeadFromExtraction updates existing lead or creates new one', () => {
  const updatedRes = upsertLeadFromExtraction(INITIAL_LEADS, {
    name: 'Mansur Egamberdiev',
    targetBidUsdPerTon: 2420,
    ports: ['Batumi'],
  });
  assert.equal(updatedRes.action, 'updated');
  assert.equal(updatedRes.leads.length, 12);
  assert.equal(updatedRes.lead.targetBidUsdPerTon, 2420);
  assert.ok(updatedRes.lead.ports.includes('Poti'));
  assert.ok(updatedRes.lead.ports.includes('Batumi'));

  const createdRes = upsertLeadFromExtraction(INITIAL_LEADS, {
    name: 'Carlos Mendoza',
    company: 'Andes Meats SpA',
    ports: ['Iquique'],
    category: 'Carne Bovina',
  });
  assert.equal(createdRes.action, 'created');
  assert.equal(createdRes.leads.length, 13);
  assert.equal(createdRes.lead.leadType, 'Comprador');
});

test('filterLeads, CSV export, and upsert handle Fornecedor vs Comprador leadType', () => {
  const supplierRes = upsertLeadFromExtraction(INITIAL_LEADS, {
    name: 'João Frigorífico',
    company: 'FrigoSul Export',
    leadType: 'Fornecedor',
    category: 'Carne Bovina',
  });
  assert.equal(supplierRes.action, 'created');
  assert.equal(supplierRes.lead.leadType, 'Fornecedor');

  const onlySuppliers = filterLeads(supplierRes.leads, {
    query: '',
    stage: 'Todos',
    category: 'Todas',
    riskLevel: 'Todos',
    leadType: 'Fornecedor',
  });
  assert.equal(onlySuppliers.length, 1);
  assert.equal(onlySuppliers[0].name, 'João Frigorífico');

  const onlyBuyers = filterLeads(supplierRes.leads, {
    query: '',
    stage: 'Todos',
    category: 'Todas',
    riskLevel: 'Todos',
    leadType: 'Comprador',
  });
  assert.equal(onlyBuyers.length, 12);

  const csv = buildLeadsCsvExport(supplierRes.leads);
  assert.ok(csv.includes('Categoria_Lead'));
  assert.ok(csv.includes('"Fornecedor"'));
  assert.ok(csv.includes('"Comprador"'));
});

test('broadcast includes offer brands and buildDefaultSupplierQuoteMessages formats RFQ messages', () => {
  const offersWithBrand = INITIAL_OFFERS.map((o, idx) =>
    idx === 0 ? { ...o, brands: ['Minerva', 'GBC Select'] } : o
  );
  const ptBroadcast = generateOffersBroadcastText(offersWithBrand, 'pt');
  assert.ok(ptBroadcast.includes('Marcas: Minerva, GBC Select'));
  const enBroadcast = generateOffersBroadcastText(offersWithBrand, 'en');
  assert.ok(enBroadcast.includes('Brands: Minerva, GBC Select'));

  const rfq = buildDefaultSupplierQuoteMessages({
    name: 'Carlos Frigorífico',
    company: 'FrigoNorte SA',
    leadType: 'Fornecedor',
    category: 'Miúdos',
    productsInDemand: ['Beef Mask', 'Bleached Beef Feet'],
    estimatedFcls: 3,
    certificationsSif: ['SIF 1758', 'Halal'],
    ports: ['Santos'],
    paymentTerms: '30% Adiantamento / 70% contra BL (T/T)',
  });
  assert.ok(rfq.pt.includes('cotação firme'));
  assert.ok(rfq.pt.includes('Beef Mask, Bleached Beef Feet'));
  assert.ok(rfq.pt.includes('SIF 1758, Halal'));
  assert.ok(rfq.en.includes('supplier quotation'));
  assert.ok(rfq.es.includes('cotización firme de proveedor'));
});

test('upsertOffersFromExtraction updates existing offers, creates new ones, and ignores empty noise', () => {
  // 1) Update existing Beef Mask offer with new FCLs, price, SIF, and brand
  const updateRes = upsertOffersFromExtraction(INITIAL_OFFERS, [
    {
      product: 'Beef Mask',
      fclCount: 6,
      priceCfrUsdPerTon: 2520,
      sifCodes: ['SIF 1758', 'SIF 2058'],
      brands: ['FrigoSul'],
    },
    // 2) Create new active offer not in initial list
    {
      product: 'Beef Silverside Frozen',
      category: 'Carne Bovina',
      fclCount: 2,
      weightPerFclTons: 27,
      priceCfrUsdPerTon: 4850,
      sifCodes: ['SIF 2058'],
      brands: ['Minerva'],
      shipmentWindow: 'Dez/Jan',
    },
    // 3) Ignore incomplete/noisy entry without price, FCLs, SIFs, or brands
    {
      product: 'Produto Sem Dados',
    },
  ]);

  assert.equal(updateRes.updatedCount, 1);
  assert.equal(updateRes.createdCount, 1);
  assert.equal(updateRes.affectedOffers.length, 2);
  assert.equal(updateRes.offers.length, INITIAL_OFFERS.length + 1);

  const updatedMask = updateRes.offers.find((o) => o.product === 'Beef Mask');
  assert.ok(updatedMask);
  assert.equal(updatedMask.fclCount, 6);
  assert.equal(updatedMask.priceCfrUsdPerTon, 2520);
  assert.ok(updatedMask.sifCodes.includes('SIF 2058'));
  assert.ok(updatedMask.brands?.includes('FrigoSul'));

  const createdSilverside = updateRes.offers.find((o) => o.product === 'Beef Silverside Frozen');
  assert.ok(createdSilverside);
  assert.equal(createdSilverside.fclCount, 2);
  assert.equal(createdSilverside.priceCfrUsdPerTon, 4850);
  assert.deepEqual(createdSilverside.brands, ['Minerva']);
});

test('buildOfferMessageForLead and buildLeadChannelLinks generate Email, WhatsApp, and LinkedIn links', () => {
  const offer = { ...INITIAL_OFFERS[0], brands: ['Minerva'] };
  const lead = {
    ...INITIAL_LEADS[0],
    linkedinUrl: 'https://www.linkedin.com/in/mansur-gbc-test',
  };

  const ptOfferMsg = buildOfferMessageForLead(offer, lead, 'pt');
  assert.ok(ptOfferMsg.subject.includes('Beef Mask'));
  assert.ok(ptOfferMsg.body.includes('4 FCL(s)'));
  assert.ok(ptOfferMsg.body.includes('Marcas: Minerva'));
  assert.ok(ptOfferMsg.body.includes(lead.ports[0]));

  const enOfferMsg = buildOfferMessageForLead(offer, lead, 'en');
  assert.ok(enOfferMsg.body.includes('Brands: Minerva'));

  const links = buildLeadChannelLinks(lead, ptOfferMsg.subject, ptOfferMsg.body);
  assert.equal(links.hasDirectEmail, true);
  assert.equal(links.hasDirectPhone, true);
  assert.equal(links.hasDirectLinkedin, true);
  assert.ok(links.emailHref.startsWith(`mailto:${lead.email}?subject=`));
  assert.ok(links.whatsappHref.startsWith('https://wa.me/'));
  assert.equal(links.linkedinHref, 'https://www.linkedin.com/in/mansur-gbc-test');

  const fallbackLinks = buildLeadChannelLinks(
    { name: 'Ana Silva', company: 'EuroMeat', email: 'contato@pendente.com', phone: 'A confirmar' },
    'Assunto',
    'Olá Ana'
  );
  assert.equal(fallbackLinks.hasDirectEmail, false);
  assert.equal(fallbackLinks.hasDirectPhone, false);
  assert.equal(fallbackLinks.hasDirectLinkedin, false);
  assert.ok(fallbackLinks.emailHref.startsWith('mailto:?subject='));
  assert.ok(fallbackLinks.whatsappHref.startsWith('https://wa.me/?text='));
  assert.ok(fallbackLinks.linkedinHref.includes('linkedin.com/search/results/people/'));
});

test('analyzePipelineMatchesForOffer matches by Categoria & Demanda, ranks exact demand higher, and excludes suppliers', () => {
  const newPoultryOffer = {
    id: 'offer-aves-new',
    product: 'Whole Chicken Griller Halal 1100g',
    category: 'Aves' as const,
    packaging: 'Carton 15 kg',
    fclCount: 3,
    weightPerFclTons: 27,
    priceCfrUsdPerTon: 1980,
    sifCodes: ['SIF 1758'],
    shipmentWindow: 'Dez/Jan',
  };

  const leadsWithSupplier = [
    ...INITIAL_LEADS,
    {
      ...INITIAL_LEADS[0],
      id: 'lead-sup-aves',
      name: 'FrigoAves Supplier',
      leadType: 'Fornecedor' as const,
      category: 'Aves' as const,
      productsInDemand: ['Whole Chicken Griller Halal'],
    },
  ];

  const matches = analyzePipelineMatchesForOffer(newPoultryOffer, leadsWithSupplier);
  assert.ok(matches.some((m) => m.lead.name === 'Vikraman Reddy'));
  assert.equal(
    matches.some((m) => m.lead.name === 'FrigoAves Supplier'),
    false
  );
});


