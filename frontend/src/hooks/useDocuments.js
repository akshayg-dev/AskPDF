import { useCallback, useEffect, useRef, useState } from 'react';
import { documentsApi } from '../services/api.js';

export function useDocuments(limit = 20) {
  const [documents, setDocuments] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestVersion = useRef(0);

  const refresh = useCallback(async () => {
    const version = ++requestVersion.current;
    try {
      const response = await documentsApi.list(page, limit);
      if (version === requestVersion.current) {
        setDocuments(response.data.documents);
        setPagination(response.data.pagination);
        setError('');
      }
      return response.data.documents;
    } catch (requestError) {
      if (version === requestVersion.current) setError(requestError.message || 'Could not load your documents.');
      throw requestError;
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [limit, page]);

  useEffect(() => { refresh().catch(() => {}); }, [refresh]);

  useEffect(() => {
    if (pagination && page > Math.max(1, pagination.totalPages)) setPage(Math.max(1, pagination.totalPages));
  }, [page, pagination]);

  useEffect(() => {
    if (!documents.some((document) => ['queued', 'processing', 'deleting'].includes(document.status))) return undefined;
    const timer = window.setInterval(() => { refresh().catch(() => {}); }, 5000);
    return () => window.clearInterval(timer);
  }, [documents, refresh]);

  return { documents, pagination, page, setPage, loading, error, refresh };
}
