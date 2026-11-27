import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  formatGeminiUserError,
  withGeminiRetryAndFallback,
} from './src/utils/geminiRetry.ts';
import {
  classifyAttachment,
  extractTextFromDocumentBuffer,
} from './src/utils/documentParser.ts';
import { buildZipBuffer } from './src/utils/zipBuilder.ts';
import { buildChromeExtensionFiles } from './src/utils/chromeExtensionFiles.ts';
import { ExtensionInboxStore, isAllowedBridgeOrigin } from './src/utils/extensionBridge.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isAllowedAppsScriptUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024, // 20 MB por arquivo
    files: 5,
  },
});

const extensionInbox = new ExtensionInboxStore(50);

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '25mb' }));

  // CORS restrito para a extensão Chrome (chrome-extension://<id>) e mesma origem
  app.use(['/api/gemini/extract-whatsapp', '/api/extension'], (req, res, next) => {
    const origin = req.headers.origin;
    const reqHost = req.get('x-forwarded-host') || req.get('host');
    if (origin) {
      if (!isAllowedBridgeOrigin(origin, reqHost)) {
        if (req.method === 'OPTIONS') {
          return res.status(403).end();
        }
        return res.status(403).json({ error: 'Origem não autorizada para esta rota.' });
      }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  app.post('/api/gemini/extract-whatsapp', (req, res, next) => {
    if (req.is('multipart/form-data')) {
      return upload.array('files', 5)(req, res, (err) => {
        if (err) {
          return res.status(400).json({
            error: `Erro no upload dos arquivos: ${err.message}`,
          });
        }
        return next();
      });
    }
    return next();
  }, async (req, res) => {
    const conversationText = typeof req.body?.conversationText === 'string'
      ? req.body.conversationText.trim()
      : '';

    interface NormalizedUploadFile {
      originalname: string;
      mimetype: string;
      buffer: Buffer;
    }

    let uploadedFiles: NormalizedUploadFile[] = [];
    if (Array.isArray(req.files) && req.files.length > 0) {
      uploadedFiles = (req.files as Express.Multer.File[]).map((f) => ({
        originalname: f.originalname,
        mimetype: f.mimetype,
        buffer: f.buffer,
      }));
    } else if (Array.isArray(req.body?.attachments)) {
      const rawAttachments = req.body.attachments.slice(0, 5);
      for (const att of rawAttachments) {
        if (
          att &&
          typeof att.name === 'string' &&
          typeof att.dataBase64 === 'string' &&
          att.dataBase64.length > 0
        ) {
          const cleanB64 = att.dataBase64.includes(',')
            ? att.dataBase64.split(',').pop() || ''
            : att.dataBase64;
          const buffer = Buffer.from(cleanB64, 'base64');
          if (buffer.length > 20 * 1024 * 1024) {
            return res.status(400).json({
              error: `O arquivo "${att.name}" excede o limite de 20 MB.`,
            });
          }
          uploadedFiles.push({
            originalname: att.name,
            mimetype: typeof att.mimeType === 'string' ? att.mimeType : '',
            buffer,
          });
        }
      }
    }

    if ((!conversationText || conversationText.length < 5) && uploadedFiles.length === 0) {
      return res.status(400).json({
        error: 'Cole uma conversa de WhatsApp ou anexe pelo menos um arquivo (áudio, PDF, DOC/DOCX ou TXT).',
      });
    }

    if (conversationText.length > 30000) {
      return res.status(400).json({
        error: 'O texto excede o limite máximo de 30.000 caracteres.',
      });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          'GEMINI_API_KEY não configurada no ambiente. Configure a chave em Settings > Secrets para ativar a extração com Gemini.',
      });
    }

    try {
      const classifiedFiles = uploadedFiles.map((file) => ({
        file,
        classified: classifyAttachment(file.originalname, file.mimetype),
      }));

      const invalidFile = classifiedFiles.find((item) => !item.classified);
      if (invalidFile) {
        return res.status(400).json({
          error: `Formato não suportado para "${invalidFile.file.originalname}". Envie áudios (.ogg, .opus, .mp3, .wav, .m4a), PDF, DOC, DOCX ou TXT.`,
        });
      }

      const audioParts: { fileName: string; inlineData: { mimeType: string; data: string } }[] = [];
      const extractedDocSections: string[] = [];
      const pdfParts: { inlineData: { mimeType: string; data: string } }[] = [];
      const processedFiles: { name: string; kind: string }[] = [];

      const attachmentResults = await Promise.all(
        classifiedFiles.map(async ({ file, classified }) => {
          const info = classified!;
          if (info.kind === 'audio') {
            return {
              kind: info.kind,
              name: file.originalname,
              audioPart: {
                fileName: file.originalname,
                inlineData: {
                  mimeType: info.normalizedMime,
                  data: file.buffer.toString('base64'),
                },
              },
            };
          }

          if (info.kind === 'pdf') {
            return {
              kind: info.kind,
              name: file.originalname,
              pdfPart: {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: file.buffer.toString('base64'),
                },
              },
            };
          }

          const docText = await extractTextFromDocumentBuffer(info.kind, file.buffer);
          return {
            kind: info.kind,
            name: file.originalname,
            docSection: docText
              ? `[ARQUIVO ${info.kind.toUpperCase()}: ${file.originalname}]\n${docText.slice(0, 20000)}`
              : '',
          };
        })
      );

      for (const resItem of attachmentResults) {
        processedFiles.push({ name: resItem.name, kind: resItem.kind });
        if ('audioPart' in resItem && resItem.audioPart) {
          audioParts.push(resItem.audioPart);
        }
        if ('pdfPart' in resItem && resItem.pdfPart) {
          pdfParts.push(resItem.pdfPart);
        }
        if ('docSection' in resItem && resItem.docSection) {
          extractedDocSections.push(resItem.docSection);
        }
      }

      const combinedTextSections: string[] = [];
      if (conversationText) {
        combinedTextSections.push(`[CONVERSA / TEXTO COLADO]\n${conversationText}`);
      }
      if (audioParts.length > 0) {
        combinedTextSections.push(
          `[ÁUDIOS ANEXADOS NA ORDEM DAS PARTES MULTIMODAIS]\n${audioParts
            .map((a, idx) => `${idx + 1}. ${a.fileName}`)
            .join('\n')}\nInstrução obrigatória: Transcreva fielmente apenas a fala humana realmente audível em cada áudio no campo "transcripts", preservando o idioma original falado (português, inglês ou espanhol). NUNCA invente ou alucine falas, nomes, empresas, produtos ou valores se o áudio contiver apenas silêncio, ruído, música ou tom sem fala humana inteligível — nesses casos preencha text exatamente com "[sem fala audível]" e não invente dados comerciais.`
        );
      }
      if (extractedDocSections.length > 0) {
        combinedTextSections.push(...extractedDocSections);
      }

      const promptText = `Analise exclusivamente os fatos reais presentes no conteúdo comercial abaixo (conversas de WhatsApp ou LinkedIn, áudios anexados e/ou documentos PDF/DOC) envolvendo negociação de exportação de proteínas da GBC Global Foods LLC. Se houver áudios anexados, transcreva apenas o que for realmente dito em "transcripts" e extraia os dados do lead e eventuais atualizações concretas de ofertas ativas/disponibilidade de carga/cotação de fornecedor em "offersToSync" sem inventar informações ausentes.\n\n${combinedTextSections.join('\n\n')}`;

      const multimodalParts = [
        ...audioParts.map((a) => ({ inlineData: a.inlineData })),
        ...pdfParts,
        { text: promptText },
      ];

      const contentsPayload =
        audioParts.length > 0 || pdfParts.length > 0
          ? { parts: multimodalParts }
          : promptText;

      const { result: response, modelUsed } = await withGeminiRetryAndFallback(
        async (model) =>
          ai.models.generateContent({
            model,
            contents: contentsPayload,
            config: {
              ...(model === 'gemini-4-hydrogen'
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
              systemInstruction:
                'Você é um analista sênior de comércio exterior da GBC Global Foods LLC (exportadora de proteínas). Extraia com precisão os dados comerciais do diálogo, áudios ou documentos. Política padrão GBC: pagamento 30/70 ou 40/60 T/T; pedidos de L/C não confirmada, D/A, crédito aberto ou divergência de consignatário devem gerar riskLevel "Alto" e complianceAlert explícito. Classifique leadType entre: "Comprador" ou "Fornecedor" (use "Fornecedor" se o contato for frigorífico, produtor ou vendedor ofertando cargas/mercadoria; caso contrário, use "Comprador"). Classifique stage entre: "Prospecção", "Qualificação", "Oferta Enviada", "Contra-Proposta", "Fechamento", "Embarcado", "Stand-by". Classifique category entre: "Carne Bovina", "Miúdos", "Aves", "Couros", "Pescados", "Misto". Classifique riskLevel entre: "Baixo", "Médio", "Alto". Classifique urgency entre: "Crítica", "Alta", "Média", "Baixa". Gere sugestões profissionais de próxima resposta em inglês (en), espanhol (es) e português (pt). Além disso, preencha "offersToSync" quando houver informação concreta de oferta ativa da GBC ou cotação/disponibilidade de carga de fornecedor (produto, preço USD/t, FCLs disponíveis, peso por FCL, SIFs, marcas, embalagem ou janela de embarque como Dez/Jan); retorne [] se for apenas conversa genérica ou consulta de comprador sem dados concretos de oferta/disponibilidade e jamais invente preços ou volumes não citados.',
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING, description: 'Nome completo do contato' },
                  role: { type: Type.STRING, description: 'Cargo do contato' },
                  company: { type: Type.STRING, description: 'Nome da empresa compradora' },
                  email: { type: Type.STRING, description: 'E-mail comercial se mencionado' },
                  phone: { type: Type.STRING, description: 'Telefone/WhatsApp se mencionado' },
                  linkedinUrl: { type: Type.STRING, description: 'URL do perfil LinkedIn se mencionada' },
                  country: { type: Type.STRING, description: 'País ou região de destino' },
                  ports: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Lista de portos de destino mencionados',
                  },
                  leadType: {
                    type: Type.STRING,
                    description: 'Categoria do lead: Comprador ou Fornecedor',
                  },
                  category: {
                    type: Type.STRING,
                    description: 'Uma de: Carne Bovina, Miúdos, Aves, Couros, Pescados, Misto',
                  },
                  productsInDemand: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Produtos mencionados na conversa',
                  },
                  targetBidUsdPerTon: {
                    type: Type.NUMBER,
                    description: 'Preço alvo / bid do cliente em USD por tonelada, se mencionado',
                  },
                  estimatedFcls: {
                    type: Type.NUMBER,
                    description: 'Quantidade estimada de contêineres (FCL)',
                  },
                  estimatedRevenueUsd: {
                    type: Type.NUMBER,
                    description: 'Receita total estimada em USD',
                  },
                  paymentTerms: {
                    type: Type.STRING,
                    description: 'Condição de pagamento discutida ou padrão 30/70 T/T',
                  },
                  certificationsSif: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'SIFs ou certificações (ex: Halal, SFDA, SAG) citadas',
                  },
                  stage: {
                    type: Type.STRING,
                    description:
                      'Estágio do funil: Prospecção, Qualificação, Oferta Enviada, Contra-Proposta, Fechamento, Embarcado, Stand-by',
                  },
                  riskLevel: {
                    type: Type.STRING,
                    description: 'Nível de risco/compliance: Baixo, Médio, Alto',
                  },
                  complianceAlert: {
                    type: Type.STRING,
                    description: 'Alerta de compliance caso haja risco de pagamento, sanção, porto ou documentação',
                  },
                  urgency: {
                    type: Type.STRING,
                    description: 'Urgência: Crítica, Alta, Média, Baixa',
                  },
                  bottleneck: {
                    type: Type.STRING,
                    description: 'Resumo curto do gargalo ou próxima ação necessária',
                  },
                  preferredLang: {
                    type: Type.STRING,
                    description: 'Idioma predominante do cliente: en, es ou pt',
                  },
                  nextMessages: {
                    type: Type.OBJECT,
                    properties: {
                      en: { type: Type.STRING, description: 'Resposta sugerida em Inglês' },
                      es: { type: Type.STRING, description: 'Resposta sugerida em Espanhol' },
                      pt: { type: Type.STRING, description: 'Resposta sugerida em Português' },
                    },
                    required: ['en', 'es', 'pt'],
                  },
                  transcripts: {
                    type: Type.ARRAY,
                    description: 'Transcrição literal de cada áudio anexado, na mesma ordem enviada',
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        fileName: { type: Type.STRING },
                        text: { type: Type.STRING },
                      },
                      required: ['fileName', 'text'],
                    },
                  },
                  notes: {
                    type: Type.STRING,
                    description: 'Observações comerciais adicionais extraídas',
                  },
                  offersToSync: {
                    type: Type.ARRAY,
                    description:
                      'Ofertas ativas ou cotações de fornecedores com disponibilidade, preço, SIFs ou marcas para atualizar Ofertas Ativas (Dez/Jan) & Simulador de Receita. Retorne [] quando não houver dados concretos de oferta ou estoque.',
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        product: {
                          type: Type.STRING,
                          description: 'Nome do corte/produto (ex: Beef Mask, Bleached Beef Feet)',
                        },
                        category: {
                          type: Type.STRING,
                          description: 'Uma de: Carne Bovina, Miúdos, Aves, Couros, Pescados, Misto',
                        },
                        packaging: {
                          type: Type.STRING,
                          description: 'Embalagem citada (ex: Carton 20 kg IWP), se mencionada',
                        },
                        fclCount: {
                          type: Type.NUMBER,
                          description: 'Quantidade de FCLs ofertados/disponíveis, se mencionada',
                        },
                        weightPerFclTons: {
                          type: Type.NUMBER,
                          description: 'Toneladas por FCL (ex: 27), se mencionado',
                        },
                        priceCfrUsdPerTon: {
                          type: Type.NUMBER,
                          description: 'Preço em USD por tonelada ofertado/cotado, se mencionado',
                        },
                        sifCodes: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                          description: 'Lista de códigos SIF da oferta (ex: ["SIF 1758"])',
                        },
                        brands: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                          description: 'Lista de marcas ou frigoríficos citados (ex: ["Minerva", "FrigoSul"])',
                        },
                        shipmentWindow: {
                          type: Type.STRING,
                          description: 'Janela de embarque citada (ex: Dez/Jan)',
                        },
                        notes: {
                          type: Type.STRING,
                          description: 'Observações curtas da oferta/cotação',
                        },
                      },
                      required: ['product'],
                    },
                  },
                },
                required: ['name', 'company', 'category', 'stage', 'riskLevel', 'urgency', 'bottleneck', 'nextMessages'],
              },
            },
          }),
        {
          attemptsPerModel: 2,
          baseDelayMs: 400,
        }
      );

      const rawText = (response.text ?? '{}')
        .trim()
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const parsed = JSON.parse(rawText) as Record<string, unknown>;
      const parsedTranscripts = Array.isArray(parsed.transcripts)
        ? (parsed.transcripts as { fileName?: string; text?: string }[])
            .map((t, idx) => ({
              fileName:
                (typeof t?.fileName === 'string' && t.fileName.trim()) ||
                audioParts[idx]?.fileName ||
                `Áudio ${idx + 1}`,
              text: (typeof t?.text === 'string' && t.text.trim()) || '[sem fala audível]',
            }))
        : audioParts.map((a) => ({ fileName: a.fileName, text: '[áudio processado]' }));
      delete parsed.transcripts;
      const parsedOffersToSync = Array.isArray(parsed.offersToSync)
        ? (parsed.offersToSync as Record<string, unknown>[])
        : [];
      delete parsed.offersToSync;

      let inboxId: string | undefined;
      if (req.body?.saveToInbox === true) {
        const saved = extensionInbox.add({
          sourceTitle:
            typeof req.body?.sourceTitle === 'string' ? req.body.sourceTitle.slice(0, 120) : undefined,
          conversationText: conversationText ? conversationText.slice(0, 12000) : undefined,
          modelUsed,
          transcripts: parsedTranscripts,
          extracted: parsed,
          offersToSync: parsedOffersToSync,
        });
        inboxId = saved.id;
      }

      return res.json({
        extracted: parsed,
        offersToSync: parsedOffersToSync,
        modelUsed,
        transcripts: parsedTranscripts,
        processedFiles,
        conversationText: conversationText ? conversationText.slice(0, 12000) : undefined,
        ...(inboxId ? { inboxId } : {}),
      });
    } catch (err) {
      const { httpStatus, message } = formatGeminiUserError(err);
      console.error('Gemini extraction error:', err instanceof Error ? err.message : err);
      return res.status(httpStatus).json({
        error: message,
      });
    }
  });

  app.get('/api/extension/inbox', (_req, res) => {
    return res.json({ items: extensionInbox.list() });
  });

  app.post('/api/extension/inbox/ack', (req, res) => {
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.filter((id: unknown): id is string => typeof id === 'string')
      : [];
    const removed = extensionInbox.acknowledge(ids);
    return res.json({ removed, remaining: extensionInbox.list().length });
  });

  app.get('/api/extension/download.zip', (req, res) => {
    const proto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
    const host = (req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`)
      .split(',')[0]
      .trim();
    const configuredAppUrl =
      process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
        ? process.env.APP_URL
        : `${proto}://${host}`;
    const files = [
      { name: 'gbc-whatsapp-extension/', content: new Uint8Array(0) },
      ...buildChromeExtensionFiles(configuredAppUrl),
    ];
    const zipBuffer = buildZipBuffer(files, {
      compress: (data) => zlib.deflateRawSync(data),
    });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="gbc-whatsapp-extension.zip"');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(zipBuffer.length));
    return res.send(zipBuffer);
  });

  app.post('/api/sheets/sync', async (req, res) => {
    const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
    if (!url || !isAllowedAppsScriptUrl(url)) {
      return res.status(400).json({
        error: 'Informe uma URL HTTPS válida do Google Apps Script (Web App).',
      });
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const upstream = await fetch(url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!upstream.ok) {
        return res.status(502).json({
          error: `A planilha retornou status HTTP ${upstream.status}. Verifique as permissões do Apps Script ("Qualquer pessoa").`,
        });
      }

      const payload = await upstream.json();
      return res.json({ data: payload, syncedAt: new Date().toISOString() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Erro de rede ao conectar à planilha.';
      return res.status(502).json({
        error: `Não foi possível sincronizar com o Apps Script: ${message}`,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GBC Global Foods Command Center listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
