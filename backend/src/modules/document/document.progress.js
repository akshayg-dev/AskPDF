const stageRanges = {
  extracting: [0, 20],
  chunking: [20, 30],
  embedding: [30, 85],
  indexing: [85, 99],
};

export const calculateDocumentProgress = (progress = {}) => {
  const stage = progress.stage || 'queued';
  if (stage === 'completed') return { ...progress, percent: 100, etaSeconds: 0 };
  if (stage === 'quota_wait') return { ...progress, stage, percent: Math.min(99, Math.max(progress.percent || 0, 30)), etaSeconds: null };
  const [start, end] = stageRanges[stage] || [0, 0];
  let ratio = 0;
  if (stage === 'extracting') ratio = progress.totalPages ? progress.extractedPages / progress.totalPages : 0;
  if (stage === 'chunking') ratio = progress.totalChunks ? 1 : 0;
  if (stage === 'embedding') ratio = progress.totalChunks ? progress.embeddedChunks / progress.totalChunks : 0;
  if (stage === 'indexing') ratio = progress.totalChunks ? progress.indexedVectors / progress.totalChunks : 0;
  const percent = Math.min(99, Math.max(progress.percent || 0, Math.floor(start + (end - start) * Math.min(1, ratio))));
  const stageTotal = stage === 'extracting' ? progress.totalPages : stage === 'embedding' ? progress.totalChunks : stage === 'indexing' ? progress.totalChunks : 0;
  const stageDone = stage === 'extracting' ? progress.extractedPages : stage === 'embedding' ? progress.embeddedChunks : stage === 'indexing' ? progress.indexedVectors : 0;
  const startedAt = progress.stageStartedAt || progress.startedAt;
  const elapsedSeconds = startedAt ? (Date.now() - new Date(startedAt).getTime()) / 1000 : 0;
  const etaSeconds = stageDone > 0 && stageTotal >= stageDone && elapsedSeconds >= 1
    ? Math.max(0, Math.ceil((stageTotal - stageDone) / (stageDone / elapsedSeconds)))
    : null;
  return { ...progress, stage, percent, etaSeconds };
};

export const formatEta = (seconds) => {
  if (!Number.isFinite(seconds) || seconds < 0) return 'Estimating...';
  if (seconds < 1) return 'Almost done';
  if (seconds < 60) return `About ${Math.max(1, Math.round(seconds))} sec remaining`;
  const minutes = Math.ceil(seconds / 60);
  return `About ${minutes} min remaining`;
};
