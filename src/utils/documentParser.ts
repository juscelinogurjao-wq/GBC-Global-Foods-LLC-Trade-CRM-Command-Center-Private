import path from 'path';
import mammoth from 'mammoth';
import WordExtractor from 'word-extractor';

export type SupportedAttachmentKind = 'audio' | 'pdf' | 'docx' | 'doc' | 'text';

const AUDIO_EXTENSIONS = new Set([
  '.ogg',
  '.opus',
  '.mp3',
  '.wav',
  '.m4a',
  '.aac',
  '.webm',
  '.flac',
]);

const AUDIO_MIME_BY_EXT: Record<string, string> = {
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.webm': 'audio/webm',
  '.flac': 'audio/flac',
};

export function classifyAttachment(
  originalName: string,
  mimeType?: string
): { kind: SupportedAttachmentKind; normalizedMime: string } | null {
  const ext = path.extname(originalName || '').toLowerCase();
  const mime = (mimeType || '').toLowerCase();

  if (AUDIO_EXTENSIONS.has(ext) || mime.startsWith('audio/') || mime === 'application/ogg') {
    const normalizedMime =
      AUDIO_MIME_BY_EXT[ext] || (mime.startsWith('audio/') ? mime : 'audio/ogg');
    return { kind: 'audio', normalizedMime };
  }

  if (ext === '.pdf' || mime === 'application/pdf') {
    return { kind: 'pdf', normalizedMime: 'application/pdf' };
  }

  if (
    ext === '.docx' ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return {
      kind: 'docx',
      normalizedMime:
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }

  if (ext === '.doc' || mime === 'application/msword') {
    return { kind: 'doc', normalizedMime: 'application/msword' };
  }

  if (ext === '.txt' || ext === '.csv' || mime.startsWith('text/')) {
    return { kind: 'text', normalizedMime: 'text/plain' };
  }

  return null;
}

export async function extractTextFromDocumentBuffer(
  kind: 'docx' | 'doc' | 'text',
  buffer: Buffer
): Promise<string> {
  if (kind === 'text') {
    return buffer.toString('utf8').trim();
  }

  if (kind === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    return (result.value || '').trim();
  }

  // Legacy binary .doc (or RTF/Word saved as .doc)
  try {
    const extractor = new WordExtractor();
    const doc = await extractor.extract(buffer);
    const body = (doc.getBody() || '').trim();
    const headers = (doc.getHeaders({ includeFooters: true }) || '').trim();
    return [headers, body].filter(Boolean).join('\n').trim();
  } catch {
    // Fallback if a .doc file is actually UTF-8 text or XML
    const asText = buffer.toString('utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (asText.length > 20) {
      return asText;
    }
    throw new Error('Não foi possível extrair texto deste arquivo .doc.');
  }
}
