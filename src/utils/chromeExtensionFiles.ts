import type { ZipEntryInput } from './zipBuilder';

export function normalizeExtensionBaseUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return `${parsed.protocol}//${parsed.host}`;
    }
  } catch {
    // ignore invalid URL
  }
  return 'http://localhost:3000';
}

export function buildChromeExtensionFiles(backendBaseUrl: string): ZipEntryInput[] {
  const safeBaseUrl = normalizeExtensionBaseUrl(backendBaseUrl);
  const hostPermissions = Array.from(
    new Set([
      'https://web.whatsapp.com/*',
      'https://www.linkedin.com/*',
      'https://aistudio.google.com/*',
      'https://*.run.app/*',
      'http://localhost:3000/*',
      `${safeBaseUrl}/*`,
    ])
  );

  const manifestJson = JSON.stringify(
    {
      manifest_version: 3,
      name: 'GBC Global Foods — Captura WhatsApp & LinkedIn',
      version: '1.2.0',
      description:
        'Atalho direto no WhatsApp Web e LinkedIn para capturar conversas, perfis e áudios e enviar ao CRM GBC Global Foods LLC.',
      permissions: ['activeTab', 'storage'],
      host_permissions: hostPermissions,
      background: {
        service_worker: 'background.js',
      },
      action: {
        default_popup: 'popup.html',
        default_title: 'GBC Captura WhatsApp & LinkedIn',
      },
      content_scripts: [
        {
          matches: ['https://web.whatsapp.com/*', 'https://www.linkedin.com/*'],
          js: ['content.js'],
          css: ['styles.css'],
          run_at: 'document_idle',
        },
        {
          matches: ['https://*.run.app/*', 'http://localhost:3000/*'],
          js: ['crm_bridge.js'],
          all_frames: true,
          run_at: 'document_idle',
        },
      ],
    },
    null,
    2
  );

  const configJson = JSON.stringify(
    {
      defaultBackendUrl: safeBaseUrl,
    },
    null,
    2
  );

  const crmBridgeJs = `(() => {
  if (window.__gbcCrmBridgeMounted) return;
  window.__gbcCrmBridgeMounted = true;

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'GBC_BRIDGE_EXTRACT') return false;

    const isGbcTitle = (document.title || '').includes('GBC Global Foods');
    const isMatchingOrigin =
      typeof message.backendUrl === 'string' &&
      window.location.origin === message.backendUrl;

    if (!isGbcTitle && !isMatchingOrigin) {
      return false;
    }

    (async () => {
      try {
        const res = await fetch('/api/gemini/extract-whatsapp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(message.payload || {}),
        });
        const text = await res.text();
        let json = {};
        try {
          json = text ? JSON.parse(text) : {};
        } catch (_) {
          sendResponse({
            ok: false,
            error: \`Resposta inesperada do servidor CRM (HTTP \${res.status}).\`,
          });
          return;
        }
        if (!res.ok) {
          sendResponse({
            ok: false,
            error: json.error || \`Erro HTTP \${res.status} ao analisar captura.\`,
          });
          return;
        }
        try {
          window.dispatchEvent(new CustomEvent('gbc-extension-captured'));
        } catch (_) {}
        sendResponse({ ok: true, data: json, via: 'crm_bridge' });
      } catch (err) {
        sendResponse({
          ok: false,
          error:
            err && err.message
              ? \`Erro no bridge da aba CRM: \${err.message}\`
              : 'Erro no bridge da aba CRM.',
        });
      }
    })();

    return true;
  });
})();
`;

  const backgroundJs = `const DEFAULT_URL_FALLBACK = ${JSON.stringify(safeBaseUrl)};

async function getBackendUrl() {
  try {
    const stored = await chrome.storage.sync.get(['gbcBackendUrl']);
    if (stored && typeof stored.gbcBackendUrl === 'string' && stored.gbcBackendUrl.trim()) {
      return stored.gbcBackendUrl.trim().replace(/\\/+$/, '');
    }
  } catch (_) {}
  try {
    const res = await fetch(chrome.runtime.getURL('config.json'));
    const cfg = await res.json();
    if (cfg && typeof cfg.defaultBackendUrl === 'string' && cfg.defaultBackendUrl.trim()) {
      return cfg.defaultBackendUrl.trim().replace(/\\/+$/, '');
    }
  } catch (_) {}
  return DEFAULT_URL_FALLBACK;
}

function isValidBackendUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' || u.hostname === 'localhost' || u.hostname === '127.0.0.1';
  } catch (_) {
    return false;
  }
}

function sendToTab(tabId, message) {
  return new Promise((resolve) => {
    try {
      chrome.tabs.sendMessage(tabId, message, (res) => {
        if (chrome.runtime.lastError) {
          resolve({ bridgeMissing: true });
          return;
        }
        resolve(res || { bridgeMissing: true });
      });
    } catch (_) {
      resolve({ bridgeMissing: true });
    }
  });
}

async function tryExtractViaOpenCrmTab(backendUrl, payload) {
  try {
    const tabs = await chrome.tabs.query({
      url: [
        'https://aistudio.google.com/*',
        'https://*.run.app/*',
        'http://localhost:3000/*',
      ],
    });
    if (!Array.isArray(tabs) || tabs.length === 0) return null;

    // Prioriza aba direta do backendUrl e depois abas do AI Studio
    const sorted = [...tabs].sort((a, b) => {
      const aUrl = String(a.url || '');
      const bUrl = String(b.url || '');
      const aScore = aUrl.startsWith(backendUrl) ? 2 : aUrl.includes('aistudio.google.com') ? 1 : 0;
      const bScore = bUrl.startsWith(backendUrl) ? 2 : bUrl.includes('aistudio.google.com') ? 1 : 0;
      return bScore - aScore;
    });

    for (const tab of sorted) {
      if (!tab.id) continue;
      const res = await sendToTab(tab.id, {
        type: 'GBC_BRIDGE_EXTRACT',
        backendUrl,
        payload,
      });
      if (res && !res.bridgeMissing) {
        return { ...res, backendUrl };
      }
    }
  } catch (_) {
    // Segue para fallback direto
  }
  return null;
}

async function tryDirectAuthenticatedFetch(backendUrl, payload) {
  try {
    const res = await fetch(\`\${backendUrl}/api/gemini/extract-whatsapp\`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload),
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const redirectedOutside = res.redirected && res.url && !res.url.startsWith(backendUrl);
    if (redirectedOutside || contentType.includes('text/html')) {
      return {
        ok: false,
        needsAuth: true,
        backendUrl,
        error:
          'Sessão do servidor CRM exige autenticação Google. Mantenha a aba do CRM (ou AI Studio) aberta no Chrome, ou clique em "Abrir CRM" para entrar e tente novamente.',
      };
    }

    const text = await res.text();
    let json = {};
    try {
      json = text ? JSON.parse(text) : {};
    } catch (_) {
      return {
        ok: false,
        backendUrl,
        error: \`Resposta inválida do servidor (HTTP \${res.status}). Verifique a URL do CRM na extensão.\`,
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        backendUrl,
        error: json.error || \`Erro HTTP \${res.status} ao analisar captura.\`,
      };
    }

    return { ok: true, data: json, backendUrl };
  } catch (err) {
    const msg = err && err.message ? err.message : '';
    const isNetworkOrAuthRedirect = /failed to fetch|networkerror|load failed/i.test(msg);
    if (isNetworkOrAuthRedirect) {
      return {
        ok: false,
        needsAuth: true,
        backendUrl,
        error:
          'Não foi possível conectar ao backend GBC porque o servidor AI Studio bloqueou a requisição sem sessão aberta. Mantenha a aba do CRM/AI Studio aberta no Chrome ou clique em "Abrir CRM" para autenticar e tente novamente.',
      };
    }
    return {
      ok: false,
      backendUrl,
      error: msg ? \`Falha de conexão com o backend GBC: \${msg}\` : 'Falha de conexão com o backend GBC.',
    };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return false;

  if (message.type === 'GBC_GET_CONFIG') {
    getBackendUrl().then((backendUrl) => sendResponse({ ok: true, backendUrl }));
    return true;
  }

  if (message.type === 'GBC_SET_CONFIG') {
    const nextUrl = String(message.backendUrl || '').trim().replace(/\\/+$/, '');
    if (!isValidBackendUrl(nextUrl)) {
      sendResponse({ ok: false, error: 'Informe uma URL HTTPS válida (ou http://localhost:3000).' });
      return false;
    }
    chrome.storage.sync.set({ gbcBackendUrl: nextUrl }).then(() => {
      sendResponse({ ok: true, backendUrl: nextUrl });
    });
    return true;
  }

  if (message.type === 'GBC_EXTRACT_CAPTURE') {
    (async () => {
      const backendUrl = await getBackendUrl();
      const payload = {
        conversationText: message.conversationText || '',
        attachments: Array.isArray(message.attachments) ? message.attachments : [],
        saveToInbox: true,
        sourceTitle: message.sourceTitle || '',
      };

      // 1. Tenta enviar pela aba/iframe autenticada do CRM já aberta no navegador (evita bloqueio 302 do AI Studio)
      const bridgeResult = await tryExtractViaOpenCrmTab(backendUrl, payload);
      if (bridgeResult) {
        sendResponse(bridgeResult);
        return;
      }

      // 2. Fallback: fetch direto autenticado (funciona quando já há cookie top-level para backendUrl)
      const directResult = await tryDirectAuthenticatedFetch(backendUrl, payload);
      sendResponse(directResult);
    })();
    return true;
  }

  return false;
});
`;

  const contentJs = `(() => {
  if (window.__gbcWaExtensionMounted) return;
  window.__gbcWaExtensionMounted = true;

  function clearChildren(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function makeEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (typeof text === 'string') el.textContent = text;
    return el;
  }

  function getPlatform() {
    const host = (window.location && window.location.hostname) || '';
    if (host.includes('linkedin.com')) return 'linkedin';
    return 'whatsapp';
  }

  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Falha ao converter áudio para base64.'));
      reader.readAsDataURL(blob);
    });
  }

  // --- WhatsApp Web Readers ---
  function detectWhatsAppContactInfo(mainEl) {
    const selectors = [
      'header [data-testid="conversation-info-header-chat-title"]',
      'header span[dir="auto"][title]',
      'header span[title]',
    ];
    let contactName = '';
    for (const sel of selectors) {
      const el = mainEl.querySelector(sel);
      if (el) {
        const txt = (el.getAttribute('title') || el.textContent || '').trim();
        if (txt) {
          contactName = txt;
          break;
        }
      }
    }

    const headerSpans = Array.from(mainEl.querySelectorAll('header span[title], header span[dir="auto"]'))
      .map((el) => (el.getAttribute('title') || el.textContent || '').replace(/\\s+/g, ' ').trim())
      .filter((t) => t && t !== contactName && !/^(online|digitando\\.{0,3}|visto por|last seen|typing|clique aqui|click here)/i.test(t));

    // Também lê dados visíveis do painel lateral de Dados do Contato (se estiver aberto)
    const drawer = document.querySelector('[data-testid="drawer-right"], [data-testid="contact-info-drawer"], aside');
    const drawerLines = [];
    if (drawer) {
      const candidates = Array.from(drawer.querySelectorAll('span[dir="auto"], span.selectable-text, a[href^="mailto:"], a[href^="http"]'));
      const seenInfo = new Set([contactName]);
      for (const node of candidates) {
        const val = (node.textContent || '').replace(/\\s+/g, ' ').trim();
        if (val && val.length >= 3 && val.length <= 140 && !seenInfo.has(val)) {
          seenInfo.add(val);
          drawerLines.push(val);
          if (drawerLines.length >= 6) break;
        }
      }
    }

    const profileSummary = Array.from(new Set([...headerSpans.slice(0, 2), ...drawerLines])).join(' | ');
    return {
      contactName: contactName || 'Contato WhatsApp Web',
      profileSummary,
    };
  }

  function collectWhatsAppMessages(mainEl, contactInfo) {
    const bubbles = Array.from(
      mainEl.querySelectorAll('[data-testid="msg-container"], div[data-id].message-in, div[data-id].message-out, .message-in, .message-out')
    );
    const seen = new Set();
    const lines = [];
    const recentBubbles = bubbles.slice(-40);

    for (const bubble of recentBubbles) {
      const textNode =
        bubble.querySelector('[data-testid="msg-text"]') ||
        bubble.querySelector('span.selectable-text') ||
        bubble.querySelector('.copyable-text span');
      const msgText = textNode ? (textNode.textContent || '').trim() : '';
      if (!msgText) continue;

      const metaContainer = bubble.closest('[data-pre-plain-text]') || bubble.querySelector('[data-pre-plain-text]');
      const prePlain = metaContainer ? (metaContainer.getAttribute('data-pre-plain-text') || '').trim() : '';
      const isOut =
        bubble.classList.contains('message-out') ||
        Boolean(bubble.closest('.message-out')) ||
        String(bubble.getAttribute('data-id') || '').startsWith('true_');

      const line = prePlain
        ? \`\${prePlain} \${msgText}\`
        : \`[\${isOut ? 'GBC Export Desk' : contactInfo.contactName}]: \${msgText}\`;

      if (!seen.has(line)) {
        seen.add(line);
        lines.push(line);
      }
    }

    if (lines.length === 0) return '';
    const headerMeta = [\`[CANAL: WhatsApp Web]\`, \`[CONTATO: \${contactInfo.contactName}]\`];
    if (contactInfo.profileSummary) {
      headerMeta.push(\`[PERFIL/INFO WHATSAPP: \${contactInfo.profileSummary}]\`);
    }
    return [...headerMeta, ...lines].join('\\n');
  }

  // --- LinkedIn Messaging & Profile Readers ---
  function findActiveLinkedInChatRoot() {
    const threadSelectors = [
      '.msg-thread',
      '.msg-convo-wrapper',
      '[data-view-name="message-thread"]',
    ];
    for (const sel of threadSelectors) {
      const el = document.querySelector(sel);
      if (el && el.offsetParent !== null) {
        return el;
      }
    }

    const bubbles = Array.from(document.querySelectorAll('.msg-overlay-conversation-bubble'));
    const visibleBubbles = bubbles.filter(
      (b) => !b.classList.contains('msg-overlay-conversation-bubble--is-minimized') && b.offsetParent !== null
    );
    const focused = visibleBubbles.find((b) =>
      b.classList.contains('msg-overlay-conversation-bubble--is-active')
    );
    if (focused) return focused;
    if (visibleBubbles.length > 0) return visibleBubbles[visibleBubbles.length - 1];

    if ((window.location.pathname || '').startsWith('/in/')) {
      return document.querySelector('main') || document.body;
    }

    return null;
  }

  function detectLinkedInContactInfo(chatRoot) {
    const nameSelectors = [
      'h2.msg-entity-lockup__entity-title',
      '.msg-entity-lockup__entity-title',
      '.msg-overlay-bubble-header__title a',
      '.msg-overlay-bubble-header__title span',
      '.msg-overlay-bubble-header__title',
      '.msg-thread__link-to-profile',
      'a[href*="/in/"] span[aria-hidden="true"]',
      'main h1',
      'h1',
    ];
    let contactName = '';
    for (const sel of nameSelectors) {
      const el = chatRoot.querySelector(sel);
      if (el) {
        const txt = (el.textContent || '').replace(/\\s+/g, ' ').trim();
        if (txt && txt.length >= 2) {
          contactName = txt;
          break;
        }
      }
    }

    const headlineSelectors = [
      '.msg-entity-lockup__entity-info',
      '.artdeco-entity-lockup__subtitle',
      '.msg-overlay-bubble-header__subtitle',
      '.msg-s-message-group__meta',
      '.text-body-medium.break-words',
      '.text-body-medium',
    ];
    let headline = '';
    for (const sel of headlineSelectors) {
      const el = chatRoot.querySelector(sel);
      if (el) {
        const txt = (el.textContent || '').replace(/\\s+/g, ' ').trim();
        if (txt && txt !== contactName) {
          headline = txt;
          break;
        }
      }
    }

    let profileUrl = '';
    const profileLink = chatRoot.querySelector('a[href*="/in/"]');
    if (profileLink) {
      const rawHref = profileLink.getAttribute('href') || '';
      if (rawHref) {
        try {
          const parsed = new URL(rawHref, window.location.origin);
          profileUrl = \`\${parsed.origin}\${parsed.pathname}\`;
        } catch (_) {}
      }
    } else if ((window.location.pathname || '').startsWith('/in/')) {
      profileUrl = \`\${window.location.origin}\${window.location.pathname}\`;
    }

    return {
      contactName: contactName || 'Contato LinkedIn',
      headline,
      profileUrl,
    };
  }

  function collectLinkedInMessages(chatRoot, contactInfo) {
    const headerMeta = [\`[CANAL: LinkedIn]\`, \`[CONTATO: \${contactInfo.contactName}]\`];
    if (contactInfo.headline) headerMeta.push(\`[CARGO/PERFIL: \${contactInfo.headline}]\`);
    if (contactInfo.profileUrl) headerMeta.push(\`[LINKEDIN URL: \${contactInfo.profileUrl}]\`);

    const items = Array.from(
      chatRoot.querySelectorAll('.msg-s-event-listitem, li.msg-s-message-list__event, [data-view-name="message-list-item"]')
    );

    let lastSender = contactInfo.contactName;
    const recentItems = items.slice(-40);
    const msgLines = [];
    const seen = new Set();

    for (const item of recentItems) {
      const group = item.closest('.msg-s-message-group') || item.parentElement;
      const senderEl =
        item.querySelector('.msg-s-message-group__name') ||
        (group && group.querySelector('.msg-s-message-group__name'));
      if (senderEl && senderEl.textContent) {
        const cleanedSender = senderEl.textContent.replace(/\\s+/g, ' ').trim();
        if (cleanedSender) lastSender = cleanedSender;
      }

      const timeEl =
        item.querySelector('time.msg-s-message-group__timestamp') ||
        (group && group.querySelector('time.msg-s-message-group__timestamp')) ||
        item.querySelector('time');
      const timeTxt = timeEl ? (timeEl.textContent || '').replace(/\\s+/g, ' ').trim() : '';

      const bodyEl =
        item.querySelector('p.msg-s-event-listitem__body') ||
        item.querySelector('.msg-s-event-listitem__body') ||
        item.querySelector('[data-view-name="message-body"]') ||
        item.querySelector('.msg-s-event__content p') ||
        item.querySelector('p');
      const bodyTxt = bodyEl ? (bodyEl.textContent || '').replace(/\\s+/g, ' ').trim() : '';
      if (!bodyTxt) continue;

      const line = timeTxt
        ? \`[\${timeTxt}] \${lastSender}: \${bodyTxt}\`
        : \`[\${lastSender}]: \${bodyTxt}\`;
      if (!seen.has(line)) {
        seen.add(line);
        msgLines.push(line);
      }
    }

    if (msgLines.length === 0) {
      // Se estiver em uma página de perfil /in/... sem chat aberto, envia os dados do perfil
      if ((window.location.pathname || '').startsWith('/in/') && contactInfo.contactName !== 'Contato LinkedIn') {
        const aboutEl = document.querySelector('#about')?.parentElement?.querySelector('.inline-show-more-text, span[aria-hidden="true"]');
        const aboutTxt = aboutEl ? (aboutEl.textContent || '').replace(/\\s+/g, ' ').trim() : '';
        if (aboutTxt) headerMeta.push(\`[SOBRE/EMPRESA: \${aboutTxt.slice(0, 600)}]\`);
        return headerMeta.join('\\n');
      }
      return '';
    }
    return [...headerMeta, ...msgLines].join('\\n');
  }

  // --- Shared Audio Reader ---
  async function collectAudios(containerEl) {
    const audioEls = Array.from(containerEl.querySelectorAll('audio[src]')).filter((el) => {
      const src = el.getAttribute('src') || el.src || '';
      return src.startsWith('blob:') || src.startsWith('https:');
    });

    const latestAudios = audioEls.slice(-4);
    const attachments = [];

    for (let i = 0; i < latestAudios.length; i++) {
      const src = latestAudios[i].src;
      try {
        const resp = await fetch(src);
        const blob = await resp.blob();
        if (blob.size > 0 && blob.size <= 15 * 1024 * 1024) {
          const dataBase64 = await blobToBase64(blob);
          const mimeType = blob.type && blob.type.startsWith('audio/') ? blob.type : 'audio/ogg';
          const ext = mimeType.includes('mpeg') ? 'mp3' : mimeType.includes('wav') ? 'wav' : 'ogg';
          attachments.push({
            name: \`chat_audio_\${i + 1}.\${ext}\`,
            mimeType,
            dataBase64,
          });
        }
      } catch (_) {
        // Ignora blobs revogados ou inacessíveis
      }
    }

    const playButtons = containerEl.querySelectorAll(
      '[data-testid="audio-play"], button[aria-label*="Reproduzir" i], button[aria-label*="Play" i], button[aria-label*="mensagem de voz" i], button[aria-label*="voice message" i]'
    );

    return {
      attachments,
      totalAudioWidgets: playButtons.length,
    };
  }

  // Build floating UI strictly via DOM APIs (no raw HTML injection)
  const platform = getPlatform();
  const root = makeEl('div', 'gbc-ext-root');
  const fab = makeEl('button', 'gbc-ext-fab');
  fab.type = 'button';
  fab.title = 'Capturar conversa e áudios para o CRM GBC (Alt+G)';
  fab.textContent = 'GBC CRM · Capturar Chat';

  const panel = makeEl('div', 'gbc-ext-panel gbc-ext-hidden');
  const header = makeEl('div', 'gbc-ext-header');
  const titleWrap = makeEl('div', 'gbc-ext-title-wrap');
  const title = makeEl(
    'div',
    'gbc-ext-title',
    platform === 'linkedin' ? 'GBC Global Foods — Captura LinkedIn' : 'GBC Global Foods — Captura WhatsApp'
  );
  const subtitle = makeEl('div', 'gbc-ext-subtitle', 'Envia mensagens e áudios da conversa aberta para o CRM');
  titleWrap.appendChild(title);
  titleWrap.appendChild(subtitle);

  const closeBtn = makeEl('button', 'gbc-ext-close', '×');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', 'Fechar painel GBC');
  header.appendChild(titleWrap);
  header.appendChild(closeBtn);

  const statusBox = makeEl('div', 'gbc-ext-status', 'Clique em "Capturar Conversa & Áudios" para analisar o chat aberto.');
  const actionsRow = makeEl('div', 'gbc-ext-actions');
  const captureBtn = makeEl('button', 'gbc-ext-primary', 'Capturar Conversa & Áudios');
  captureBtn.type = 'button';
  const openCrmBtn = makeEl('button', 'gbc-ext-secondary', 'Abrir CRM');
  openCrmBtn.type = 'button';
  actionsRow.appendChild(captureBtn);
  actionsRow.appendChild(openCrmBtn);

  const resultBox = makeEl('div', 'gbc-ext-result gbc-ext-hidden');

  panel.appendChild(header);
  panel.appendChild(statusBox);
  panel.appendChild(actionsRow);
  panel.appendChild(resultBox);
  root.appendChild(panel);
  root.appendChild(fab);
  document.body.appendChild(root);

  function setStatus(text, isError) {
    statusBox.textContent = text;
    statusBox.className = isError ? 'gbc-ext-status gbc-ext-status-err' : 'gbc-ext-status';
  }

  function renderResult(data) {
    clearChildren(resultBox);
    resultBox.className = 'gbc-ext-result';
    const ext = (data && data.extracted) || {};
    const transcripts = Array.isArray(data && data.transcripts) ? data.transcripts : [];
    const offersToSync = Array.isArray(data && data.offersToSync) ? data.offersToSync : [];

    const head = makeEl(
      'div',
      'gbc-ext-res-head',
      \`Lead enviado ao CRM: \${ext.name || 'Contato'}\${ext.role ? ' · ' + ext.role : ''} (\${ext.company || 'Empresa'})\`
    );
    const meta = makeEl(
      'div',
      'gbc-ext-res-meta',
      \`Estágio: \${ext.stage || '-'} · Risco: \${ext.riskLevel || '-'} · Portos: \${
        Array.isArray(ext.ports) && ext.ports.length ? ext.ports.join(', ') : 'A definir'
      }\`
    );
    resultBox.appendChild(head);
    resultBox.appendChild(meta);

    if (offersToSync.length > 0) {
      const offerTitle = makeEl(
        'div',
        'gbc-ext-res-tr-title',
        \`Ofertas Dez/Jan atualizadas (\${offersToSync.length}):\`
      );
      resultBox.appendChild(offerTitle);
      for (const off of offersToSync) {
        const parts = [off && off.product ? off.product : 'Oferta'];
        if (off && typeof off.fclCount === 'number') parts.push(\`\${off.fclCount} FCLs\`);
        if (off && typeof off.priceCfrUsdPerTon === 'number') parts.push(\`US$ \${off.priceCfrUsdPerTon}/t\`);
        if (off && Array.isArray(off.sifCodes) && off.sifCodes.length) parts.push(off.sifCodes.join(', '));
        const item = makeEl('div', 'gbc-ext-res-tr-item', parts.join(' · '));
        resultBox.appendChild(item);
      }
    }

    if (transcripts.length > 0) {
      const trTitle = makeEl('div', 'gbc-ext-res-tr-title', \`Áudios transcritos (\${transcripts.length}):\`);
      resultBox.appendChild(trTitle);
      for (const tr of transcripts) {
        const item = makeEl('div', 'gbc-ext-res-tr-item', \`\${tr.fileName}: \${tr.text}\`);
        resultBox.appendChild(item);
      }
    }
  }

  async function runCapture() {
    panel.classList.remove('gbc-ext-hidden');
    clearChildren(resultBox);
    resultBox.className = 'gbc-ext-result gbc-ext-hidden';
    openCrmBtn.textContent = 'Abrir CRM';

    const currentPlatform = getPlatform();
    const chatContainer =
      currentPlatform === 'linkedin'
        ? findActiveLinkedInChatRoot()
        : document.querySelector('#main');

    if (!chatContainer) {
      const msg =
        currentPlatform === 'linkedin'
          ? 'Abra uma conversa no LinkedIn (/messaging, chat flutuante ou perfil /in/) antes de capturar.'
          : 'Abra uma conversa no WhatsApp Web antes de capturar.';
      setStatus(msg, true);
      return { ok: false, error: msg };
    }

    captureBtn.disabled = true;
    captureBtn.textContent = 'Capturando & Analisando...';
    setStatus('Lendo mensagens, perfil/cargo e áudios da conversa aberta...', false);

    try {
      let contactName = '';
      let conversationText = '';

      if (currentPlatform === 'linkedin') {
        const info = detectLinkedInContactInfo(chatContainer);
        contactName = info.contactName;
        conversationText = collectLinkedInMessages(chatContainer, info);
      } else {
        const waInfo = detectWhatsAppContactInfo(chatContainer);
        contactName = waInfo.contactName;
        conversationText = collectWhatsAppMessages(chatContainer, waInfo);
      }

      const { attachments, totalAudioWidgets } = await collectAudios(chatContainer);

      if (!conversationText && attachments.length === 0) {
        const hint =
          totalAudioWidgets > 0
            ? 'Foram detectados players de áudio ainda não carregados. Dê um play rápido nos áudios que deseja capturar e tente novamente.'
            : 'Nenhuma mensagem de texto ou áudio carregado encontrado na conversa visível.';
        setStatus(hint, true);
        return { ok: false, error: hint };
      }

      const audioHint =
        totalAudioWidgets > attachments.length && attachments.length === 0
          ? ' (Obs: áudios sem play prévio não são carregados pelo navegador.)'
          : '';

      setStatus(
        \`Enviando \${attachments.length} áudio(s) e mensagens de "\${contactName}" para o Gemini...\${audioHint}\`,
        false
      );

      const response = await chrome.runtime.sendMessage({
        type: 'GBC_EXTRACT_CAPTURE',
        conversationText,
        attachments,
        sourceTitle: \`\${contactName} (\${currentPlatform === 'linkedin' ? 'LinkedIn' : 'WhatsApp'})\`,
      });

      if (!response || !response.ok) {
        const errMsg = (response && response.error) || 'Falha ao enviar captura.';
        if (response && response.needsAuth) {
          openCrmBtn.textContent = 'Autenticar / Abrir CRM';
        }
        setStatus(errMsg, true);
        return { ok: false, error: errMsg };
      }

      setStatus('Captura analisada e salva na fila de entrada do CRM GBC!', false);
      renderResult(response.data);
      return { ok: true, data: response.data };
    } finally {
      captureBtn.disabled = false;
      captureBtn.textContent = 'Capturar Conversa & Áudios';
    }
  }

  fab.addEventListener('click', () => {
    panel.classList.toggle('gbc-ext-hidden');
  });

  closeBtn.addEventListener('click', () => {
    panel.classList.add('gbc-ext-hidden');
  });

  captureBtn.addEventListener('click', () => {
    void runCapture();
  });

  openCrmBtn.addEventListener('click', async () => {
    const cfg = await chrome.runtime.sendMessage({ type: 'GBC_GET_CONFIG' });
    if (cfg && cfg.backendUrl) {
      window.open(cfg.backendUrl, '_blank', 'noopener');
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.altKey && (e.key === 'g' || e.key === 'G')) {
      e.preventDefault();
      void runCapture();
    }
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'GBC_TRIGGER_CAPTURE') {
      runCapture().then(sendResponse);
      return true;
    }
    return false;
  });
})();
`;

  const stylesCss = `.gbc-ext-root {
  position: fixed;
  right: 18px;
  bottom: 84px;
  z-index: 99999;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}

.gbc-ext-fab {
  background: #1F3864;
  color: #FFFFFF;
  border: 1px solid #2F5597;
  border-radius: 10px;
  padding: 10px 14px;
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 8px 22px rgba(15, 23, 42, 0.25);
}

.gbc-ext-fab:hover {
  background: #2F5597;
}

.gbc-ext-panel {
  width: 340px;
  background: #FFFFFF;
  border: 1px solid #CBD5E1;
  border-radius: 12px;
  padding: 14px;
  margin-bottom: 10px;
  box-shadow: 0 16px 36px rgba(15, 23, 42, 0.22);
  color: #0F172A;
}

.gbc-ext-hidden {
  display: none !important;
}

.gbc-ext-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 10px;
}

.gbc-ext-title {
  font-size: 13px;
  font-weight: 700;
  color: #1F3864;
}

.gbc-ext-subtitle {
  font-size: 11px;
  color: #64748B;
  margin-top: 2px;
}

.gbc-ext-close {
  border: none;
  background: transparent;
  color: #64748B;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
  padding: 2px 6px;
}

.gbc-ext-status {
  font-size: 11px;
  line-height: 1.45;
  background: #F8FAFC;
  border: 1px solid #E2E8F0;
  border-radius: 8px;
  padding: 8px 10px;
  margin-bottom: 10px;
  color: #334155;
}

.gbc-ext-status-err {
  background: #FEF2F2;
  border-color: #FECACA;
  color: #991B1B;
}

.gbc-ext-actions {
  display: flex;
  gap: 8px;
}

.gbc-ext-primary {
  flex: 1;
  background: #1F3864;
  color: #FFFFFF;
  border: none;
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.gbc-ext-primary:disabled {
  opacity: 0.65;
  cursor: wait;
}

.gbc-ext-secondary {
  background: #F1F5F9;
  color: #1F3864;
  border: 1px solid #CBD5E1;
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.gbc-ext-result {
  margin-top: 10px;
  background: #ECFDF5;
  border: 1px solid #A7F3D0;
  border-radius: 8px;
  padding: 9px 10px;
  font-size: 11px;
  color: #064E3B;
}

.gbc-ext-res-head {
  font-weight: 700;
  margin-bottom: 4px;
}

.gbc-ext-res-meta {
  color: #065F46;
  margin-bottom: 6px;
}

.gbc-ext-res-tr-title {
  font-weight: 700;
  margin-top: 4px;
}

.gbc-ext-res-tr-item {
  margin-top: 3px;
  background: #FFFFFF;
  border: 1px solid #D1FAE5;
  border-radius: 6px;
  padding: 5px 6px;
  color: #1E293B;
}
`;

  const popupHtml = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="UTF-8" />
    <title>GBC Captura WhatsApp & LinkedIn</title>
    <style>
      body {
        width: 340px;
        margin: 0;
        padding: 14px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #F4F7FB;
        color: #0F172A;
      }
      .card {
        background: #FFFFFF;
        border: 1px solid #E2E8F0;
        border-radius: 10px;
        padding: 14px;
      }
      h1 {
        margin: 0 0 4px;
        font-size: 14px;
        color: #1F3864;
      }
      p {
        margin: 0 0 12px;
        font-size: 11px;
        color: #64748B;
        line-height: 1.4;
      }
      label {
        display: block;
        font-size: 11px;
        font-weight: 600;
        color: #334155;
        margin-bottom: 4px;
      }
      input {
        width: 100%;
        box-sizing: border-box;
        padding: 7px 9px;
        font-size: 11px;
        border: 1px solid #CBD5E1;
        border-radius: 6px;
        margin-bottom: 8px;
      }
      .row {
        display: flex;
        gap: 8px;
        margin-top: 6px;
      }
      button {
        flex: 1;
        border: none;
        border-radius: 7px;
        padding: 8px 10px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
      }
      .btn-primary {
        background: #1F3864;
        color: #FFFFFF;
      }
      .btn-secondary {
        background: #E2E8F0;
        color: #1F3864;
      }
      #status {
        margin-top: 10px;
        font-size: 11px;
        line-height: 1.4;
        color: #334155;
        background: #F8FAFC;
        border: 1px solid #E2E8F0;
        border-radius: 6px;
        padding: 8px;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>GBC Global Foods — WhatsApp &amp; LinkedIn</h1>
      <p>Capture mensagens e áudios da aba ativa do WhatsApp Web ou LinkedIn direto para o CRM.</p>

      <label for="backend-url">URL do servidor CRM GBC</label>
      <input id="backend-url" type="url" placeholder="https://..." />

      <div class="row">
        <button id="capture-btn" class="btn-primary" type="button">Capturar Aba Atual</button>
        <button id="open-crm-btn" class="btn-secondary" type="button">Abrir CRM</button>
      </div>

      <button id="save-url-btn" class="btn-secondary" type="button" style="width: 100%; margin-top: 8px;">
        Salvar URL do CRM
      </button>

      <div id="status">Pronto. Mantenha o CRM (ou AI Studio) aberto, abra uma conversa no WhatsApp Web ou LinkedIn e clique em "Capturar Aba Atual".</div>
    </div>
    <script src="popup.js"></script>
  </body>
</html>
`;

  const popupJs = `const urlInput = document.getElementById('backend-url');
const statusEl = document.getElementById('status');
const captureBtn = document.getElementById('capture-btn');
const openCrmBtn = document.getElementById('open-crm-btn');
const saveUrlBtn = document.getElementById('save-url-btn');

chrome.runtime.sendMessage({ type: 'GBC_GET_CONFIG' }, (res) => {
  if (res && res.backendUrl) {
    urlInput.value = res.backendUrl;
  }
});

saveUrlBtn.addEventListener('click', () => {
  chrome.runtime.sendMessage(
    { type: 'GBC_SET_CONFIG', backendUrl: urlInput.value },
    (res) => {
      if (res && res.ok) {
        statusEl.textContent = 'URL salva: ' + res.backendUrl;
      } else {
        statusEl.textContent = (res && res.error) || 'URL inválida.';
      }
    }
  );
});

openCrmBtn.addEventListener('click', () => {
  const target = (urlInput.value || '').trim();
  if (target) {
    chrome.tabs.create({ url: target });
  }
});

captureBtn.addEventListener('click', async () => {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const activeTab = tabs && tabs[0];
  const isSupportedTab =
    activeTab &&
    activeTab.url &&
    (activeTab.url.startsWith('https://web.whatsapp.com') ||
      activeTab.url.startsWith('https://www.linkedin.com'));

  if (!isSupportedTab) {
    statusEl.textContent =
      'Abra uma aba do WhatsApp Web (https://web.whatsapp.com) ou LinkedIn (https://www.linkedin.com) com um chat selecionado.';
    return;
  }

  captureBtn.disabled = true;
  statusEl.textContent = 'Capturando mensagens e áudios da conversa...';
  chrome.tabs.sendMessage(activeTab.id, { type: 'GBC_TRIGGER_CAPTURE' }, (res) => {
    captureBtn.disabled = false;
    if (chrome.runtime.lastError) {
      statusEl.textContent =
        'Recarregue a aba (F5) após instalar ou atualizar a extensão e tente novamente.';
      return;
    }
    if (res && res.ok) {
      const ext = (res.data && res.data.extracted) || {};
      statusEl.textContent =
        'Sucesso! Lead "' +
        (ext.name || 'Contato') +
        '" salvo no Inbox do CRM GBC.';
    } else {
      statusEl.textContent = (res && res.error) || 'Não foi possível capturar a conversa.';
    }
  });
});
`;

  const readmeTxt = `GBC Global Foods LLC — Extensão Chrome (WhatsApp Web & LinkedIn)
==================================================================

Como instalar ou atualizar no Google Chrome / Microsoft Edge:
1. Descompacte este arquivo ZIP em uma pasta no seu computador.
2. Abra o Chrome e acesse: chrome://extensions
3. Ative a chave "Modo do desenvolvedor" (canto superior direito).
4. Clique em "Carregar sem compactação" (Load unpacked) e selecione a pasta extraída (onde está o arquivo manifest.json).
   (Se já tinha uma versão anterior instalada, substitua os arquivos na pasta e clique no ícone de atualizar/recarregar na extensão.)
5. Mantenha uma aba com o CRM GBC aberta (pode ser direto no AI Studio ou clicando em "Abrir CRM" na extensão) para que a sessão autenticada fique ativa.
6. Abra https://web.whatsapp.com ou https://www.linkedin.com (pressione F5 após instalar/atualizar).
7. Entre em qualquer conversa e clique no botão flutuante "GBC CRM · Capturar Chat" (ou atalho Alt+G).
   Dica: para áudios que ainda não foram tocados no navegador, dê um play rápido neles antes de clicar em Capturar para que fiquem carregados na memória da aba.
`;

  const prefix = 'gbc-whatsapp-extension';
  return [
    { name: `${prefix}/manifest.json`, content: manifestJson },
    { name: `${prefix}/config.json`, content: configJson },
    { name: `${prefix}/background.js`, content: backgroundJs },
    { name: `${prefix}/crm_bridge.js`, content: crmBridgeJs },
    { name: `${prefix}/content.js`, content: contentJs },
    { name: `${prefix}/styles.css`, content: stylesCss },
    { name: `${prefix}/popup.html`, content: popupHtml },
    { name: `${prefix}/popup.js`, content: popupJs },
    { name: `${prefix}/README.txt`, content: readmeTxt },
  ];
}
