export const uniqueDisplayedCitations = (citations = []) => {
  const seen = new Map();
  const displayed = [];
  for (const [index, citation] of citations.entries()) {
    if (!citation?.documentName || !citation.excerpt?.trim()) continue;
    const sourceNumber = (citation.sourceIndex ?? index) + 1;
    const documentId = String(citation.documentId || citation.documentName).trim().toLocaleLowerCase();
    const section = citation.chunkIndex == null
      ? citation.excerpt.trim().replace(/\s+/g, ' ').toLocaleLowerCase()
      : String(citation.chunkIndex);
    const key = `${documentId}:${section}`;
    if (seen.has(key)) {
      const existing = displayed[seen.get(key)];
      const excerpt = citation.excerpt.trim();
      if (!existing.sourceIndices.includes(sourceNumber)) existing.sourceIndices.push(sourceNumber);
      if (!existing.excerpt.split('\n\n').includes(excerpt)) existing.excerpt = `${existing.excerpt}\n\n${excerpt}`;
      continue;
    }
    seen.set(key, displayed.length);
    displayed.push({ ...citation, excerpt: citation.excerpt.trim(), sourceIndices: [sourceNumber] });
  }
  return displayed;
};
