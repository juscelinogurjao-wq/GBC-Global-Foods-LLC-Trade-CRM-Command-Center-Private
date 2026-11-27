import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileAudio,
  FileText,
  Loader2,
  MessageSquareText,
  Mic,
  Paperclip,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { ActiveOffer, ExtractedOfferUpdate, Lead, SyncSettings } from '../types/trade';
import { buildLeadsCsvExport } from '../utils/tradeLogic';
import { buildChromeExtensionFiles } from '../utils/chromeExtensionFiles';
import { buildZipBytes, isValidZipBytes } from '../utils/zipBuilder';

interface OffersSyncSummary {
  createdCount: number;
  updatedCount: number;
  affectedOffers: ActiveOffer[];
}

interface SyncAiTabProps {
  leads: Lead[];
  syncSettings: SyncSettings;
  onUpdateSyncSettings: (patch: Partial<SyncSettings>) => void;
  onSyncFromSheetsPayload: (payload: unknown) => { imported: number };
  onUpsertExtractedLead: (extracted: Partial<Lead>) => { action: 'created' | 'updated'; lead: Lead };
  onUpsertExtractedOffers: (extractedOffers: ExtractedOfferUpdate[]) => OffersSyncSummary;
  onSelectLead: (lead: Lead) => void;
  onNavigateToOffers: () => void;
  onRestoreInitialData: () => void;
  extensionSyncInfo: {
    lastCheckedAt: string | null;
    importedCount: number;
    lastLeadNames: string[];
  };
  lastExtensionCapture?: {
    id: string;
    action: 'created' | 'updated';
    lead: Lead;
    offersSync?: OffersSyncSummary;
    conversationText?: string;
    transcripts?: { fileName: string; text: string }[];
    modelUsed?: string;
    sourceTitle?: string;
    capturedAt: string;
  } | null;
  onSyncExtensionInbox: () => Promise<{ imported: number }>;
}

const SAMPLE_WHATSAPP_DIALOG = `[26/11 10:14] Mansur Egamberdiev (Chemical Business LLC): Hi team GBC, we checked the SIF 1758 specs for Beef Mask and Bleached Beef Feet for Poti port.
[26/11 10:18] GBC Export Desk: Thanks Mansur! Our Dez/Jan slot is at $2,450/MT CFR Poti for Beef Mask under 30/70 T/T.
[26/11 10:25] Mansur Egamberdiev: Can we lock 3 FCLs total (2 Beef Mask + 1 Bleached Feet) if we meet at $2,420/MT CFR Poti? Please confirm vessel schedule and transit docs for Central Asia.`;

export function SyncAiTab({
  leads,
  syncSettings,
  onUpdateSyncSettings,
  onSyncFromSheetsPayload,
  onUpsertExtractedLead,
  onUpsertExtractedOffers,
  onSelectLead,
  onNavigateToOffers,
  onRestoreInitialData,
  extensionSyncInfo,
  lastExtensionCapture,
  onSyncExtensionInbox,
}: SyncAiTabProps) {
  const [isCheckingInbox, setIsCheckingInbox] = useState(false);
  const [isDownloadingExt, setIsDownloadingExt] = useState(false);
  const [extDownloadMsg, setExtDownloadMsg] = useState<string | null>(null);
  const [urlInput, setUrlInput] = useState(syncSettings.appsScriptUrl);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(
    null
  );

  interface AttachedItem {
    id: string;
    file: File;
    kind: 'audio' | 'pdf' | 'doc' | 'text';
    objectUrl?: string;
    dataBase64?: string;
  }

  function arrayBufferToBase64(buffer: ArrayBuffer): string {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
      binary += String.fromCharCode(...slice);
    }
    return btoa(binary);
  }

  const [waText, setWaText] = useState('');
  const [attachments, setAttachments] = useState<AttachedItem[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractResult, setExtractResult] = useState<{
    action: 'created' | 'updated';
    lead: Lead;
    offersSync?: OffersSyncSummary;
    transcripts?: { fileName: string; text: string }[];
    modelUsed?: string;
    sourceLabel?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordingChunksRef = useRef<Blob[]>([]);
  const attachmentsRef = useRef<AttachedItem[]>([]);
  const lastAppliedExtIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!lastExtensionCapture || lastExtensionCapture.id === lastAppliedExtIdRef.current) {
      return;
    }
    lastAppliedExtIdRef.current = lastExtensionCapture.id;
    if (lastExtensionCapture.conversationText) {
      setWaText(lastExtensionCapture.conversationText);
    }
    setExtractError(null);
    setExtractResult({
      action: lastExtensionCapture.action,
      lead: lastExtensionCapture.lead,
      offersSync: lastExtensionCapture.offersSync,
      transcripts: lastExtensionCapture.transcripts,
      modelUsed: lastExtensionCapture.modelUsed,
      sourceLabel: lastExtensionCapture.sourceTitle
        ? `Via Extensão Chrome · ${lastExtensionCapture.sourceTitle}`
        : 'Via Extensão Chrome',
    });
  }, [lastExtensionCapture]);

  useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  useEffect(() => {
    return () => {
      for (const item of attachmentsRef.current) {
        if (item.objectUrl) URL.revokeObjectURL(item.objectUrl);
      }
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  useEffect(() => {
    if (!isRecording) {
      setRecordingSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRecording]);

  const [confirmRestore, setConfirmRestore] = useState(false);
  const [restoreDone, setRestoreDone] = useState(false);

  function detectClientFileKind(file: File): 'audio' | 'pdf' | 'doc' | 'text' | null {
    const name = file.name.toLowerCase();
    const mime = (file.type || '').toLowerCase();
    if (
      mime.startsWith('audio/') ||
      mime === 'application/ogg' ||
      /\.(ogg|opus|mp3|wav|m4a|aac|webm|flac)$/i.test(name)
    ) {
      return 'audio';
    }
    if (mime === 'application/pdf' || name.endsWith('.pdf')) {
      return 'pdf';
    }
    if (
      name.endsWith('.docx') ||
      name.endsWith('.doc') ||
      mime.includes('wordprocessingml') ||
      mime === 'application/msword'
    ) {
      return 'doc';
    }
    if (mime.startsWith('text/') || /\.(txt|csv)$/i.test(name)) {
      return 'text';
    }
    return null;
  }

  function showTransientNotice(message: string) {
    setPasteNotice(message);
    window.setTimeout(() => {
      setPasteNotice((prev) => (prev === message ? null : prev));
    }, 4500);
  }

  function normalizeClipboardFileName(file: File, kind: 'audio' | 'pdf' | 'doc' | 'text', index: number): string {
    const trimmed = (file.name || '').trim();
    if (trimmed && trimmed !== 'blob' && trimmed.includes('.')) {
      return trimmed;
    }
    const mime = (file.type || '').toLowerCase();
    const stamp = new Date().toTimeString().slice(0, 5).replace(':', '');
    if (kind === 'audio') {
      const ext = mime.includes('mpeg')
        ? 'mp3'
        : mime.includes('wav')
          ? 'wav'
          : mime.includes('mp4')
            ? 'm4a'
            : mime.includes('webm')
              ? 'webm'
              : 'ogg';
      return `whatsapp_audio_colado_${stamp}_${index + 1}.${ext}`;
    }
    if (kind === 'pdf') return `documento_colado_${stamp}_${index + 1}.pdf`;
    if (kind === 'doc') {
      return mime.includes('wordprocessingml')
        ? `documento_colado_${stamp}_${index + 1}.docx`
        : `documento_colado_${stamp}_${index + 1}.doc`;
    }
    return `conversa_colada_${stamp}_${index + 1}.txt`;
  }

  async function handleAddFiles(
    fileList: FileList | File[] | null,
    source: 'picker' | 'paste' | 'drop' = 'picker'
  ) {
    const rawFiles = fileList ? Array.from(fileList) : [];
    if (rawFiles.length === 0) return;
    setExtractError(null);

    const nextItems: AttachedItem[] = [];
    for (let idx = 0; idx < rawFiles.length; idx++) {
      const rawFile = rawFiles[idx];
      const kind = detectClientFileKind(rawFile);
      if (!kind) {
        setExtractError(
          `Formato não suportado para "${rawFile.name || 'arquivo'}". Envie áudios (.ogg, .opus, .mp3, .wav, .m4a), PDF, DOC, DOCX ou TXT.`
        );
        continue;
      }
      if (rawFile.size > 20 * 1024 * 1024) {
        setExtractError(`O arquivo "${rawFile.name}" excede o limite de 20 MB.`);
        continue;
      }
      try {
        const finalName = normalizeClipboardFileName(rawFile, kind, idx);
        // Lê o conteúdo imediatamente para memória para evitar erros de leitura do disco (ERR_UPLOAD_FILE_CHANGED / Failed to fetch)
        const buffer = await rawFile.arrayBuffer();
        const memoryFile = new File([buffer], finalName, {
          type:
            rawFile.type === 'application/ogg'
              ? 'audio/ogg'
              : rawFile.type || (kind === 'audio' ? 'audio/ogg' : 'application/octet-stream'),
          lastModified: rawFile.lastModified,
        });
        const dataBase64 = arrayBufferToBase64(buffer);
        nextItems.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file: memoryFile,
          kind,
          objectUrl: kind === 'audio' ? URL.createObjectURL(memoryFile) : undefined,
          dataBase64,
        });
      } catch {
        setExtractError(
          `Não foi possível ler o arquivo "${rawFile.name}" do dispositivo. Se estiver em pasta sincronizada (OneDrive/Drive), salve localmente e tente novamente.`
        );
      }
    }

    if (nextItems.length > 0) {
      setAttachments((prev) => [...prev, ...nextItems].slice(0, 5));
      if (source === 'paste') {
        showTransientNotice(
          `${nextItems.length} ${nextItems.length === 1 ? 'arquivo colado' : 'arquivos colados'} da área de transferência!`
        );
      } else if (source === 'drop') {
        showTransientNotice(
          `${nextItems.length} ${nextItems.length === 1 ? 'arquivo adicionado' : 'arquivos adicionados'} por arrastar e soltar!`
        );
      }
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  function extractClipboardFiles(data: DataTransfer | null): File[] {
    if (!data) return [];
    const seen = new Set<string>();
    const collected: File[] = [];

    const pushUnique = (f: File | null) => {
      if (!f) return;
      const key = `${f.name}|${f.size}|${f.type}`;
      if (seen.has(key)) return;
      seen.add(key);
      collected.push(f);
    };

    if (data.files && data.files.length > 0) {
      for (const file of Array.from(data.files)) {
        pushUnique(file);
      }
    }
    if (data.items && data.items.length > 0) {
      for (const item of Array.from(data.items)) {
        if (item.kind === 'file') {
          pushUnique(item.getAsFile());
        }
      }
    }
    return collected;
  }

  async function handleAnalyzerPaste(
    e: React.ClipboardEvent<HTMLElement>,
    fromTextarea: boolean
  ) {
    const pastedFiles = extractClipboardFiles(e.clipboardData);
    const pastedText = e.clipboardData?.getData('text/plain') || '';

    if (pastedFiles.length > 0) {
      if (!fromTextarea || !pastedText) {
        e.preventDefault();
      }
      await handleAddFiles(pastedFiles, 'paste');
      if (!fromTextarea && pastedText.trim()) {
        setWaText((prev) => (prev.trim() ? `${prev}\n${pastedText}` : pastedText));
      }
      return;
    }

    if (!fromTextarea && pastedText.trim()) {
      e.preventDefault();
      setWaText((prev) => (prev.trim() ? `${prev}\n${pastedText}` : pastedText));
      showTransientNotice('Texto da conversa colado da área de transferência!');
    }
  }

  async function handlePasteButtonClick() {
    setExtractError(null);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
        const clipboardItems = await navigator.clipboard.read();
        const files: File[] = [];
        let textContent = '';

        for (const item of clipboardItems) {
          for (const type of item.types) {
            if (
              type.startsWith('audio/') ||
              type === 'application/ogg' ||
              type === 'application/pdf' ||
              type === 'application/msword' ||
              type.includes('wordprocessingml')
            ) {
              const blob = await item.getType(type);
              files.push(new File([blob], '', { type }));
            } else if (type === 'text/plain' && !textContent) {
              const blob = await item.getType(type);
              textContent = (await blob.text()).trim();
            }
          }
        }

        if (files.length > 0) {
          await handleAddFiles(files, 'paste');
          if (textContent) {
            setWaText((prev) => (prev.trim() ? `${prev}\n${textContent}` : textContent));
          }
          return;
        }
        if (textContent) {
          setWaText((prev) => (prev.trim() ? `${prev}\n${textContent}` : textContent));
          showTransientNotice('Texto colado da área de transferência!');
          return;
        }
      }

      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        const txt = (await navigator.clipboard.readText()).trim();
        if (txt) {
          setWaText((prev) => (prev.trim() ? `${prev}\n${txt}` : txt));
          showTransientNotice('Texto colado da área de transferência!');
          return;
        }
      }

      setExtractError(
        'Nenhum áudio ou texto encontrado na área de transferência. Se copiou um arquivo de áudio do WhatsApp Desktop ou pasta, clique na caixa acima e pressione Ctrl+V (ou arraste o áudio para cá). No WhatsApp Web, salve ou arraste o áudio .ogg.'
      );
    } catch {
      setExtractError(
        'Para colar arquivos de áudio copiados, clique na caixa de conversa acima e pressione Ctrl+V (ou arraste os arquivos .ogg diretamente para este card).'
      );
    }
  }

  function handleRemoveAttachment(id: string) {
    setAttachments((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target?.objectUrl) URL.revokeObjectURL(target.objectUrl);
      return prev.filter((item) => item.id !== id);
    });
  }

  async function handleToggleRecording() {
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setExtractError(
        'Gravação direta de microfone indisponível neste navegador. Anexe um arquivo de áudio (.ogg, .opus, .mp3, .wav, .m4a).'
      );
      return;
    }

    try {
      setExtractError(null);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      recordingChunksRef.current = [];

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')
          ? 'audio/ogg;codecs=opus'
          : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          recordingChunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = async () => {
        const mimeType = recorder.mimeType || 'audio/webm';
        const ext = mimeType.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(recordingChunksRef.current, { type: mimeType });
        const recordedFile = new File(
          [blob],
          `audio_whatsapp_${new Date().toTimeString().slice(0, 5).replace(':', '')}.${ext}`,
          { type: mimeType }
        );
        const dataBase64 = arrayBufferToBase64(await blob.arrayBuffer());
        const objectUrl = URL.createObjectURL(recordedFile);
        setAttachments((prev) =>
          [
            ...prev,
            {
              id: `${Date.now()}-rec`,
              file: recordedFile,
              kind: 'audio' as const,
              objectUrl,
              dataBase64,
            },
          ].slice(0, 5)
        );
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setExtractError(
        'Permissão de microfone negada ou indisponível. Você pode anexar áudios do WhatsApp clicando em "Anexar Áudio / PDF / DOC".'
      );
      setIsRecording(false);
    }
  }

  async function handleSyncSheets(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = urlInput.trim();
    onUpdateSyncSettings({ appsScriptUrl: trimmed });

    if (!trimmed) {
      setSyncFeedback({
        type: 'error',
        text: 'Cole a URL Web App do Google Apps Script antes de sincronizar.',
      });
      return;
    }

    setIsSyncing(true);
    setSyncFeedback(null);

    try {
      const response = await fetch('/api/sheets/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed }),
      });
      const json = await response.json();

      if (!response.ok) {
        const msg = json?.error || 'Falha ao sincronizar com a planilha.';
        onUpdateSyncSettings({
          lastSyncAt: new Date().toLocaleString('pt-BR'),
          lastSyncStatus: 'Erro',
          lastSyncMessage: msg,
        });
        setSyncFeedback({ type: 'error', text: msg });
        return;
      }

      const { imported } = onSyncFromSheetsPayload(json.data);
      const stamp = new Date().toLocaleString('pt-BR');
      const okMsg = `Sincronização concluída: ${imported} registros processados da planilha.`;
      onUpdateSyncSettings({
        lastSyncAt: stamp,
        lastSyncStatus: 'Sucesso',
        lastSyncMessage: okMsg,
      });
      setSyncFeedback({ type: 'ok', text: okMsg });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro de rede na sincronização.';
      onUpdateSyncSettings({
        lastSyncAt: new Date().toLocaleString('pt-BR'),
        lastSyncStatus: 'Erro',
        lastSyncMessage: msg,
      });
      setSyncFeedback({ type: 'error', text: msg });
    } finally {
      setIsSyncing(false);
    }
  }

  async function handleExtractGemini() {
    if ((!waText.trim() || waText.trim().length < 5) && attachments.length === 0) {
      setExtractError(
        'Cole um diálogo do WhatsApp ou anexe pelo menos um áudio, PDF, DOC/DOCX ou TXT.'
      );
      return;
    }

    setIsExtracting(true);
    setExtractError(null);
    setExtractResult(null);

    const totalAttachmentBytes = attachments.reduce((sum, item) => sum + item.file.size, 0);
    const canSendJson =
      totalAttachmentBytes <= 15 * 1024 * 1024 &&
      attachments.every((item) => typeof item.dataBase64 === 'string' && item.dataBase64.length > 0);

    const executeRequest = async (): Promise<Response> => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 90000);
      try {
        if (canSendJson) {
          return await fetch('/api/gemini/extract-whatsapp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              conversationText: waText,
              attachments: attachments.map((item) => ({
                name: item.file.name,
                mimeType: item.file.type,
                dataBase64: item.dataBase64,
              })),
            }),
            signal: controller.signal,
          });
        }

        const formData = new FormData();
        formData.append('conversationText', waText);
        for (const item of attachments) {
          formData.append('files', item.file);
        }
        return await fetch('/api/gemini/extract-whatsapp', {
          method: 'POST',
          body: formData,
          signal: controller.signal,
        });
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    try {
      let response: Response;
      try {
        response = await executeRequest();
      } catch (firstErr) {
        const msg = firstErr instanceof Error ? firstErr.message : '';
        if (/failed to fetch|networkerror|load failed/i.test(msg)) {
          await new Promise((r) => window.setTimeout(r, 600));
          response = await executeRequest();
        } else {
          throw firstErr;
        }
      }

      const rawBody = await response.text();
      let json: Record<string, unknown> = {};
      try {
        json = rawBody ? (JSON.parse(rawBody) as Record<string, unknown>) : {};
      } catch {
        setExtractError(
          `Resposta inesperada do servidor (HTTP ${response.status}). Aguarde alguns segundos e clique em "Tentar Novamente".`
        );
        return;
      }

      if (!response.ok) {
        setExtractError(
          typeof json.error === 'string' ? json.error : 'Erro ao analisar conteúdo com Gemini.'
        );
        return;
      }

      const extracted = json.extracted as Partial<Lead>;
      const result = onUpsertExtractedLead(extracted);
      const rawOffersToSync = Array.isArray(json.offersToSync)
        ? (json.offersToSync as ExtractedOfferUpdate[])
        : [];
      const offersSync =
        rawOffersToSync.length > 0 ? onUpsertExtractedOffers(rawOffersToSync) : undefined;
      setExtractResult({
        ...result,
        offersSync: offersSync && offersSync.affectedOffers.length > 0 ? offersSync : undefined,
        transcripts: Array.isArray(json.transcripts)
          ? (json.transcripts as { fileName: string; text: string }[])
          : [],
        modelUsed: typeof json.modelUsed === 'string' ? json.modelUsed : undefined,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setExtractError(
          'O processamento dos anexos excedeu o tempo limite (90s). Tente enviar um áudio por vez ou clique em "Tentar Novamente".'
        );
      } else if (
        err instanceof Error &&
        /failed to fetch|networkerror|load failed/i.test(err.message)
      ) {
        setExtractError(
          'Falha de conexão com o servidor ao enviar os anexos. Verifique sua conexão ou aguarde alguns segundos (o servidor pode estar reiniciando) e clique em "Tentar Novamente".'
        );
      } else {
        setExtractError(
          err instanceof Error ? err.message : 'Falha de comunicação com o servidor Gemini.'
        );
      }
    } finally {
      setIsExtracting(false);
    }
  }

  function handleExportCsv() {
    const csvContent = buildLeadsCsvExport(leads);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute(
      'download',
      `gbc_leads_rd_outlook_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function handleDownloadExtensionZip() {
    setIsDownloadingExt(true);
    setExtDownloadMsg(null);
    try {
      let zipBytes: Uint8Array<ArrayBuffer> | null = null;
      try {
        const res = await fetch('/api/extension/download.zip', {
          method: 'GET',
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (res.ok) {
          const buf = new Uint8Array(await res.arrayBuffer());
          if (isValidZipBytes(buf)) {
            zipBytes = buf;
          }
        }
      } catch {
        // fallback to client-side ZIP builder below
      }

      if (!zipBytes) {
        const entries = [
          { name: 'gbc-whatsapp-extension/', content: new Uint8Array(0) },
          ...buildChromeExtensionFiles(window.location.origin),
        ];
        zipBytes = buildZipBytes(entries);
      }

      if (!isValidZipBytes(zipBytes)) {
        setExtDownloadMsg('Não foi possível gerar um arquivo ZIP válido. Tente novamente.');
        return;
      }

      const blob = new Blob([zipBytes], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', 'gbc-whatsapp-extension.zip');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);

      setExtDownloadMsg(
        `Arquivo gbc-whatsapp-extension.zip baixado (${Math.max(1, Math.round(zipBytes.length / 1024))} KB). Extraia a pasta e carregue em chrome://extensions.`
      );
    } finally {
      setIsDownloadingExt(false);
    }
  }

  function handleConfirmRestore() {
    onRestoreInitialData();
    setConfirmRestore(false);
    setRestoreDone(true);
    setUrlInput('');
    window.setTimeout(() => setRestoreDone(false), 3000);
  }

  return (
    <div className="space-y-6">
      {/* Top 2-column grid: Google Sheets Sync + WhatsApp AI Extractor */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Google Sheets Sync */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4" aria-label="Sincronização Google Sheets">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#1F3864]">
              Sincronização Diária — Google Sheets (Apps Script)
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Conecte a URL Web App (JSON) do seu Google Apps Script para importar novos leads ou atualizar cotações diárias diretamente na base do CRM.
            </p>
          </div>

          <form onSubmit={handleSyncSheets} className="space-y-3">
            <div>
              <label htmlFor="apps-script-url" className="block text-xs font-semibold text-slate-700 mb-1">
                URL da API JSON (Google Apps Script)
              </label>
              <input
                id="apps-script-url"
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#2F5597] focus:bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="submit"
                disabled={isSyncing}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1F3864] hover:bg-[#2F5597] disabled:opacity-60 rounded-lg transition-colors"
              >
                {isSyncing ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                )}
                Sincronizar Planilha Agora
              </button>

              <div className="text-xs text-slate-500 font-mono tabular-nums">
                {syncSettings.lastSyncAt
                  ? `Última atualização: ${syncSettings.lastSyncAt} (${syncSettings.lastSyncStatus})`
                  : 'Nenhuma sincronização executada ainda'}
              </div>
            </div>
          </form>

          {syncFeedback && (
            <div
              className={`rounded-lg p-3 text-xs flex items-start gap-2 border ${
                syncFeedback.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
              role="status"
            >
              {syncFeedback.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              )}
              <span>{syncFeedback.text}</span>
            </div>
          )}

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-[11px] text-slate-600 space-y-1">
            <div className="font-semibold text-slate-700">Contrato JSON esperado do Apps Script:</div>
            <p>
              Retorne um array de objetos ou <code>{`{ "leads": [...] }`}</code> com campos como{' '}
              <code>name</code>, <code>company</code>, <code>email</code>, <code>ports</code>,{' '}
              <code>productsInDemand</code>, <code>targetBidUsdPerTon</code> e <code>stage</code>.
            </p>
          </div>
        </section>

        {/* WhatsApp AI Extractor */}
        <section
          tabIndex={-1}
          onPaste={(e) => {
            if ((e.target as HTMLElement)?.tagName !== 'TEXTAREA') {
              void handleAnalyzerPaste(e, false);
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!isDragOver) setIsDragOver(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsDragOver(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            if (e.dataTransfer?.files?.length) {
              void handleAddFiles(e.dataTransfer.files, 'drop');
            }
          }}
          className={`bg-white rounded-xl p-6 space-y-4 transition-colors outline-none ${
            isDragOver
              ? 'border-2 border-dashed border-[#2F5597] bg-blue-50/40'
              : 'border border-slate-200'
          }`}
          aria-label="Analisador Rápido de Conversa WhatsApp com IA"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#1F3864] flex items-start gap-2">
                <MessageSquareText className="h-4 w-4 text-[#2F5597] mt-1 shrink-0" aria-hidden="true" />
                <span>Analisador Rápido de Conversa WhatsApp (IA)</span>
              </h2>
              <p className="text-xs text-slate-500 leading-relaxed">
                Cole conversas ou áudios copiados (<kbd className="px-1 py-0.5 bg-slate-100 border border-slate-200 rounded text-[10px] font-mono">Ctrl+V</kbd>), arraste ou anexe áudios do WhatsApp, PDF, DOC, DOCX ou TXT. O Gemini transcreve, extrai lead, portos e compliance no CRM e atualiza automaticamente as Ofertas Ativas (Dez/Jan) &amp; Simulador de Receita.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setWaText(SAMPLE_WHATSAPP_DIALOG)}
              className="text-xs font-semibold text-[#2F5597] hover:underline whitespace-nowrap shrink-0"
            >
              Carregar Exemplo
            </button>
          </div>

          <div>
            <label htmlFor="wa-conversation-input" className="sr-only">
              Cole a conversa ou áudios do WhatsApp para extração com Gemini
            </label>
            <textarea
              id="wa-conversation-input"
              rows={5}
              value={waText}
              onChange={(e) => setWaText(e.target.value)}
              onPaste={(e) => void handleAnalyzerPaste(e, true)}
              placeholder="Cole aqui (Ctrl+V) textos ou áudios copiados do WhatsApp/pasta, ou arraste áudios (.ogg, .opus, .mp3, .wav), PDF e DOC/DOCX para cá..."
              className="w-full p-3 text-xs leading-relaxed bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2F5597] focus:bg-white"
            />
          </div>

          {/* Attachments Toolbar: Audio + Paste + Record + PDF/DOC/DOCX */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                id="wa-file-upload"
                type="file"
                multiple
                accept="audio/*,application/ogg,.ogg,.opus,.mp3,.wav,.m4a,.pdf,.doc,.docx,.txt"
                onChange={(e) => void handleAddFiles(e.target.files, 'picker')}
                className="sr-only"
              />
              <label
                htmlFor="wa-file-upload"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1F3864] bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg cursor-pointer transition-colors"
              >
                <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                Anexar Áudio, PDF ou DOC
              </label>

              <button
                type="button"
                onClick={() => void handlePasteButtonClick()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1F3864] bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors"
              >
                <ClipboardPaste className="h-3.5 w-3.5 text-[#2F5597]" aria-hidden="true" />
                Colar Áudio / Texto
              </button>

              <button
                type="button"
                onClick={handleToggleRecording}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                  isRecording
                    ? 'bg-red-50 text-red-700 border-red-300 hover:bg-red-100'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    Parar Gravação ({recordingSeconds}s)
                  </>
                ) : (
                  <>
                    <Mic className="h-3.5 w-3.5 text-[#2F5597]" aria-hidden="true" />
                    Gravar Áudio
                  </>
                )}
              </button>

              <span className="text-[11px] text-slate-400">
                Aceita Ctrl+V, arrastar e soltar, .ogg, .opus, .mp3, .wav, .m4a, .pdf, .doc, .docx, .txt (máx. 5)
              </span>
            </div>

            {pasteNotice && (
              <div
                className="rounded-lg px-3 py-2 text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2"
                role="status"
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{pasteNotice}</span>
              </div>
            )}

            {attachments.length > 0 && (
              <div className="space-y-2" aria-label="Arquivos anexados">
                {attachments.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        {item.kind === 'audio' ? (
                          <FileAudio className="h-4 w-4 text-[#2F5597] shrink-0" aria-hidden="true" />
                        ) : (
                          <FileText className="h-4 w-4 text-[#1F3864] shrink-0" aria-hidden="true" />
                        )}
                        <span className="font-medium text-slate-800 truncate">{item.file.name}</span>
                        <span className="text-[11px] text-slate-400 font-mono tabular-nums shrink-0">
                          ({Math.max(1, Math.round(item.file.size / 1024))} KB)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAttachment(item.id)}
                        aria-label={`Remover anexo ${item.file.name}`}
                        className="p-1 text-slate-400 hover:text-red-700 rounded-md"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    {item.kind === 'audio' && item.objectUrl && (
                      <audio
                        controls
                        preload="metadata"
                        src={item.objectUrl}
                        aria-label={`Reproduzir áudio ${item.file.name}`}
                        className="w-full h-9"
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-slate-400 font-mono tabular-nums">
              {waText.length} caracteres · {attachments.length}{' '}
              {attachments.length === 1 ? 'anexo' : 'anexos'}
            </span>
            <button
              type="button"
              onClick={handleExtractGemini}
              disabled={isExtracting || isRecording}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1F3864] hover:bg-[#2F5597] disabled:opacity-60 rounded-lg transition-colors"
            >
              {isExtracting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              )}
              {isExtracting ? 'Processando com Gemini...' : 'Extrair Dados com Gemini'}
            </button>
          </div>

          {extractError && (
            <div
              className="rounded-lg p-3 text-xs bg-red-50 border border-red-200 text-red-900 flex items-start justify-between gap-3"
              role="alert"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{extractError}</span>
              </div>
              <button
                type="button"
                onClick={handleExtractGemini}
                disabled={isExtracting}
                className="px-2.5 py-1 text-[11px] font-semibold bg-white border border-red-300 text-red-800 hover:bg-red-100 rounded-md whitespace-nowrap shrink-0"
              >
                Tentar Novamente
              </button>
            </div>
          )}

          {extractResult && (
            <div className="rounded-lg p-4 bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">
                    {extractResult.action === 'updated'
                      ? 'Lead atualizado automaticamente no CRM!'
                      : 'Novo lead criado automaticamente no CRM!'}
                  </span>
                  {extractResult.sourceLabel && (
                    <span className="px-2 py-0.5 text-[10px] font-semibold bg-white/90 border border-emerald-300 text-emerald-900 rounded">
                      {extractResult.sourceLabel}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onSelectLead(extractResult.lead)}
                  className="font-semibold text-[#1F3864] hover:underline"
                >
                  Abrir Ficha →
                </button>
              </div>
              <div className="text-emerald-900 space-y-0.5">
                <div>
                  <strong>Contato &amp; Cargo:</strong> {extractResult.lead.name}
                  {extractResult.lead.role ? ` · ${extractResult.lead.role}` : ''} (
                  {extractResult.lead.company})
                </div>
                <div>
                  <strong>Portos &amp; Demanda:</strong> {extractResult.lead.ports.join(', ')} ·{' '}
                  {extractResult.lead.productsInDemand.join(', ')}
                </div>
                <div>
                  <strong>Categoria / Estágio / Risco:</strong>{' '}
                  {extractResult.lead.leadType || 'Comprador'} · {extractResult.lead.stage} · Risco{' '}
                  {extractResult.lead.riskLevel}
                </div>
              </div>

              {extractResult.offersSync && extractResult.offersSync.affectedOffers.length > 0 && (
                <div className="pt-2 border-t border-emerald-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-semibold text-emerald-950">
                      Ofertas Ativas (Dez/Jan) &amp; Simulador de Receita atualizados (
                      {[
                        extractResult.offersSync.updatedCount > 0
                          ? `${extractResult.offersSync.updatedCount} atualizada${extractResult.offersSync.updatedCount > 1 ? 's' : ''}`
                          : null,
                        extractResult.offersSync.createdCount > 0
                          ? `${extractResult.offersSync.createdCount} nova${extractResult.offersSync.createdCount > 1 ? 's' : ''}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      ):
                    </div>
                    <button
                      type="button"
                      onClick={onNavigateToOffers}
                      className="font-semibold text-[#1F3864] hover:underline"
                    >
                      Ver no Simulador Dez/Jan →
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {extractResult.offersSync.affectedOffers.map((offer) => (
                      <div
                        key={offer.id}
                        className="bg-white/85 border border-emerald-200 rounded-md px-2.5 py-2 text-[11px] text-slate-800 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5">
                          <div className="font-semibold text-[#1F3864]">{offer.product}</div>
                          <div className="text-slate-600">
                            {offer.sifCodes.length > 0 ? offer.sifCodes.join(', ') : 'SIF a confirmar'}
                            {offer.brands && offer.brands.length > 0
                              ? ` · Marcas: ${offer.brands.join(', ')}`
                              : ''}
                          </div>
                        </div>
                        <div className="font-mono tabular-nums font-semibold text-emerald-900">
                          {offer.fclCount} FCLs · US$ {offer.priceCfrUsdPerTon.toLocaleString('en-US')}/t
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {extractResult.transcripts && extractResult.transcripts.length > 0 && (
                <div className="pt-2 border-t border-emerald-200 space-y-1.5">
                  <div className="font-semibold text-emerald-950">Transcrição de Áudio (Gemini):</div>
                  {extractResult.transcripts.map((t, idx) => (
                    <div
                      key={`${t.fileName}-${idx}`}
                      className="bg-white/80 border border-emerald-200 rounded-md p-2 text-[11px] text-slate-800 leading-relaxed"
                    >
                      <div className="font-semibold text-slate-600 mb-0.5">{t.fileName}</div>
                      <p>{t.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Chrome Extension for WhatsApp Web & LinkedIn */}
      <section
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        aria-label="Extensão Chrome para WhatsApp Web e LinkedIn"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <h3 className="text-base font-bold text-[#1F3864] flex items-center gap-2">
              <Puzzle className="h-4 w-4 text-[#2F5597] shrink-0" aria-hidden="true" />
              <span>Extensão Chrome — Atalho Direto no WhatsApp Web &amp; LinkedIn</span>
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              Instale esta extensão no Google Chrome ou Microsoft Edge para exibir um atalho dentro do{' '}
              <strong>WhatsApp Web</strong> e dos chats do <strong>LinkedIn</strong> (<kbd className="px-1 py-0.5 bg-slate-100 border border-slate-200 rounded text-[10px] font-mono">Alt+G</kbd>) que lê mensagens, cargo/perfil e áudios direto da aba e envia automaticamente para este CRM, sem baixar arquivos manualmente.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isDownloadingExt}
              onClick={() => void handleDownloadExtensionZip()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1F3864] hover:bg-[#2F5597] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              {isDownloadingExt ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4" aria-hidden="true" />
              )}
              Baixar Extensão Chrome (.zip)
            </button>

            <button
              type="button"
              disabled={isCheckingInbox}
              onClick={async () => {
                setIsCheckingInbox(true);
                await onSyncExtensionInbox();
                setIsCheckingInbox(false);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1F3864] bg-slate-100 hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isCheckingInbox ? 'animate-spin' : ''}`} aria-hidden="true" />
              Sincronizar Capturas da Extensão
            </button>
          </div>
        </div>

        {extDownloadMsg && (
          <div
            className="rounded-lg px-3 py-2 text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center gap-2"
            role="status"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{extDownloadMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div className="font-bold text-[#1F3864] mb-0.5">1. Baixar e Descompactar</div>
            <p className="text-[11px] text-slate-600">
              Clique em <strong>Baixar Extensão Chrome (.zip)</strong> (já configurada com a URL deste servidor) e extraia a pasta.
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div className="font-bold text-[#1F3864] mb-0.5">2. Abrir chrome://extensions</div>
            <p className="text-[11px] text-slate-600">
              Cole <code className="bg-white px-1 rounded border border-slate-200">chrome://extensions</code> na barra do Chrome e ative o <strong>Modo do desenvolvedor</strong>.
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div className="font-bold text-[#1F3864] mb-0.5">3. Carregar sem compactação</div>
            <p className="text-[11px] text-slate-600">
              Clique em <strong>Carregar sem compactação</strong> e selecione a pasta extraída <code className="bg-white px-1 rounded border border-slate-200">gbc-whatsapp-extension</code> (ou clique em Atualizar se já instalou).
            </p>
          </div>
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
            <div className="font-bold text-[#1F3864] mb-0.5">4. Capturar no WhatsApp ou LinkedIn</div>
            <p className="text-[11px] text-slate-600">
              Abra uma conversa no <strong>WhatsApp Web</strong> ou <strong>LinkedIn</strong> (para áudios novos, dê um play rápido) e clique em <strong>GBC CRM · Capturar Chat</strong>.
            </p>
          </div>
        </div>

        <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-1">
          <span>
            {extensionSyncInfo.importedCount > 0
              ? `Última importação da extensão: ${extensionSyncInfo.importedCount} registro(s) (${extensionSyncInfo.lastLeadNames.join(', ')})`
              : 'Capturas enviadas pela extensão são importadas automaticamente ao abrir ou focar esta aba.'}
          </span>
          {extensionSyncInfo.lastCheckedAt && (
            <span className="font-mono tabular-nums text-slate-400">
              Verificado às {extensionSyncInfo.lastCheckedAt}
            </span>
          )}
        </div>
      </section>

      {/* Export & Maintenance Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4" aria-label="Exportação e Restauração">
        <div>
          <h3 className="text-sm font-bold text-[#1F3864]">
            Exportação Corporativa &amp; Backup Local
          </h3>
          <p className="text-xs text-slate-500">
            Exporte todos os {leads.length} leads em CSV UTF-8 (delimitador ponto-e-vírgula) pronto para importação no RD Station ou Mala Direta Outlook.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#2F5597] hover:bg-[#1F3864] rounded-lg transition-colors whitespace-nowrap"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Exportar Excel/CSV (Padrão RD Station / Mala Direta Outlook)
          </button>

          {!confirmRestore ? (
            <button
              type="button"
              onClick={() => setConfirmRestore(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Restaurar Dados Iniciais
            </button>
          ) : (
            <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
              <span className="text-xs font-semibold text-amber-900">Restaurar 12 leads e 27 FCLs?</span>
              <button
                type="button"
                onClick={handleConfirmRestore}
                className="px-2.5 py-1 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md"
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={() => setConfirmRestore(false)}
                className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-md"
              >
                Cancelar
              </button>
            </div>
          )}

          {restoreDone && (
            <span className="text-xs font-semibold text-emerald-700">
              Dados iniciais restaurados!
            </span>
          )}
        </div>
      </section>
    </div>
  );
}
