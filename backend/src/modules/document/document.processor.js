import { PDFParse } from 'pdf-parse';
import { readStorageFile } from '../../integrations/storage/local-storage.js';
import { embedTexts } from '../../integrations/ai/gemini.client.js';
import { deleteDocumentVectors, upsertDocumentVectors } from '../../integrations/vector-store/qdrant.client.js';
import { chunkText } from '../rag/chunking.service.js';
import { markDocumentProcessing, markDocumentReady, processableDocument, updateDocumentProgress } from './document.service.js';

export const extractPdf = async (buffer) => {
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return { text: result.text, numpages: result.total };
  } finally {
    await parser.destroy();
  }
};

export const processPdfDocument = async (documentId) => {
  const document = await markDocumentProcessing(documentId);
  if (!document) return;

  try {
    const buffer = await readStorageFile(document.filePath);
    const parsed = await extractPdf(buffer);
    await updateDocumentProgress(documentId, { stage: 'extracting', totalPages: parsed.numpages || 0, extractedPages: parsed.numpages || 0 });
    const text = parsed.text?.trim();
    if (!text) throw new Error('No extractable text was found in the PDF');
    if (text.length > 5_000_000) throw new Error('Extracted PDF text exceeds the processing limit');
    const chunks = chunkText(text);
    if (chunks.length === 0) throw new Error('PDF produced no searchable text chunks');
    await updateDocumentProgress(documentId, { stage: 'chunking', totalChunks: chunks.length });
    let embeddedChunks = 0;
    const vectors = await embedTexts(chunks.map(({ text: chunk }) => chunk), {
      onQuotaWait: async () => updateDocumentProgress(documentId, { stage: 'quota_wait', totalChunks: chunks.length, embeddedChunks }),
      onQuotaGranted: async () => updateDocumentProgress(documentId, { stage: 'embedding', totalChunks: chunks.length, embeddedChunks }),
      onBatchComplete: async (completed, total) => {
        embeddedChunks = completed;
        await updateDocumentProgress(documentId, { stage: 'embedding', totalChunks: chunks.length, embeddedChunks });
      },
    });

    // A user may delete a document while its worker job is running.
    if (!(await processableDocument(documentId))) return;
    await updateDocumentProgress(documentId, { stage: 'indexing', totalChunks: chunks.length, embeddedChunks });
    await upsertDocumentVectors(document, chunks, vectors, {
      onBatchIndexed: async (indexedVectors) => updateDocumentProgress(documentId, { stage: 'indexing', totalChunks: chunks.length, embeddedChunks, indexedVectors }),
    });

    if (!(await processableDocument(documentId))) {
      await deleteDocumentVectors(documentId, document.owner.toString());
      return;
    }
    await markDocumentReady(documentId, { textLength: text.length, pages: parsed.numpages || 0, chunkCount: chunks.length });
  } catch (error) {
    await deleteDocumentVectors(documentId, document.owner.toString()).catch(() => {});
    throw error;
  }
};
