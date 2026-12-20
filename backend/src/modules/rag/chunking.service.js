export const chunkText = (input, { chunkSize = 1200, overlap = 160 } = {}) => {
  const text = input.replace(/\r/g, '').replace(/[\t ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!text) return [];
  if (overlap < 0 || chunkSize < 1 || overlap >= chunkSize) throw new RangeError('Invalid chunk sizing');

  const chunks = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + chunkSize, text.length);
    if (end < text.length) {
      const boundary = text.lastIndexOf(' ', end);
      if (boundary > start + chunkSize * 0.65) end = boundary;
    }
    const content = text.slice(start, end).trim();
    if (content) chunks.push({ index: chunks.length, text: content });
    if (end >= text.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
};
