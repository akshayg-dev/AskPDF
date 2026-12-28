import { config } from '../../common/config/env.js';
import { AppError } from '../../common/errors/app-error.js';
import { createHash } from 'node:crypto';

const collectionUrl = `${config.qdrantUrl}/collections/${encodeURIComponent(config.qdrantCollection)}`;

const qdrantRequest = async (url, { method = 'GET', body } = {}) => {
  let response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(config.qdrantApiKey ? { 'api-key': config.qdrantApiKey } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(config.llmTimeoutMs),
    });
  } catch (error) {
    throw AppError.upstream(`Qdrant request failed: ${error.name === 'TimeoutError' ? 'timeout' : 'network error'}`);
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status !== 404 && response.status !== 409) {
      console.error('Qdrant API returned an error:', response.status, result.status?.error || 'unknown error');
    }
    throw AppError.upstream(`Qdrant request failed (${response.status})`);
  }
  return result.result;
};

const ensureCollection = async (dimension) => {
  try {
    const current = await qdrantRequest(collectionUrl);
    const currentDimension = current.config?.params?.vectors?.size;
    if (currentDimension !== dimension) throw new Error(`Qdrant collection vector size is ${currentDimension}; expected ${dimension}`);
    return;
  } catch (error) {
    if (error.message.startsWith('Qdrant collection vector size')) throw error;
    if (!(error instanceof AppError) || !error.message.includes('(404)')) throw error;
  }

  try {
    await qdrantRequest(collectionUrl, { method: 'PUT', body: { vectors: { size: dimension, distance: 'Cosine' } } });
  } catch (error) {
    if (!error.message.includes('(409)')) throw error;
    const current = await qdrantRequest(collectionUrl);
    if (current.config?.params?.vectors?.size !== dimension) throw new Error('Qdrant collection vector dimension mismatch');
  }
};

const ensurePayloadIndexes = async () => {
  for (const field of ['owner_id', 'document_id']) {
    await qdrantRequest(`${collectionUrl}/index?wait=true`, {
      method: 'PUT',
      body: {
        field_name: field,
        field_schema: 'keyword',
      },
    });
  }
};

export const upsertDocumentVectors = async (document, chunks, vectors, { onBatchIndexed } = {}) => {
  if (!chunks.length || chunks.length !== vectors.length) throw new Error('Chunk/vector count mismatch');
  await ensureCollection(vectors[0].length);
  await ensurePayloadIndexes();
  const points = chunks.map((chunk, index) => ({
    id: (() => {
      const bytes = createHash('sha256').update(`${document._id}:${index}`).digest().subarray(0, 16);
      bytes[6] = (bytes[6] & 0x0f) | 0x50;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = bytes.toString('hex');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    })(),
    vector: vectors[index],
    payload: {
      owner_id: document.owner.toString(),
      document_id: document._id.toString(),
      document_name: document.title || document.originalname,
      chunk_index: chunk.index,
      text: chunk.text,
    },
  }));
  for (let offset = 0; offset < points.length; offset += 100) {
    await qdrantRequest(`${collectionUrl}/points?wait=true`, { method: 'PUT', body: { points: points.slice(offset, offset + 100) } });
    await onBatchIndexed?.(Math.min(points.length, offset + 100), points.length);
  }
};

export const deleteDocumentVectors = async (documentId, ownerId) => {
  try {
    await ensurePayloadIndexes();
    return await qdrantRequest(`${collectionUrl}/points/delete?wait=true`, {
      method: 'POST',
      body: { filter: { must: [
        { key: 'document_id', match: { value: documentId } },
        { key: 'owner_id', match: { value: ownerId } },
      ] } },
    });
  } catch (error) {
    if (error instanceof AppError && error.message.includes('(404)')) return null;
    throw error;
  }
};

export const searchDocumentVectors = async ({ vector, ownerId, documentIds, limit }) => {
  await ensurePayloadIndexes();
  const result = await qdrantRequest(`${collectionUrl}/points/query`, {
    method: 'POST',
    body: {
      query: vector,
      limit,
      score_threshold: config.retrievalScoreThreshold,
      with_payload: true,
      filter: { must: [
        { key: 'owner_id', match: { value: ownerId } },
        { key: 'document_id', match: { any: documentIds } },
      ] },
    },
  });
  return result.points || [];
};
