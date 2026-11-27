import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyAttachment, extractTextFromDocumentBuffer } from './documentParser';

test('classifies WhatsApp audio, PDF, DOC, DOCX, and TXT attachments accurately', () => {
  assert.deepEqual(classifyAttachment('voice_note.opus', 'application/octet-stream'), {
    kind: 'audio',
    normalizedMime: 'audio/ogg',
  });
  assert.deepEqual(classifyAttachment('audio.ogg', 'audio/ogg'), {
    kind: 'audio',
    normalizedMime: 'audio/ogg',
  });
  assert.deepEqual(classifyAttachment('proforma.pdf', 'application/pdf'), {
    kind: 'pdf',
    normalizedMime: 'application/pdf',
  });
  assert.deepEqual(classifyAttachment('contrato.docx'), {
    kind: 'docx',
    normalizedMime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  assert.deepEqual(classifyAttachment('especificacao.doc'), {
    kind: 'doc',
    normalizedMime: 'application/msword',
  });
  assert.deepEqual(classifyAttachment('chat_export.txt', 'text/plain'), {
    kind: 'text',
    normalizedMime: 'text/plain',
  });
  assert.equal(classifyAttachment('malware.exe', 'application/x-msdownload'), null);
});

test('extracts UTF-8 text from text buffers cleanly', async () => {
  const sample = 'Lead: Mansur Egamberdiev - CFR Poti $2,410/t';
  const extracted = await extractTextFromDocumentBuffer('text', Buffer.from(sample, 'utf8'));
  assert.equal(extracted, sample);
});
