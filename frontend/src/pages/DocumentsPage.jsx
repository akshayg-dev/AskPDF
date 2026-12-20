import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { UploadPanel } from '../components/documents/UploadPanel.jsx';
import { DocumentList } from '../components/documents/DocumentList.jsx';
import { EmptyState, Loading, Notice, PageHeading } from '../components/ui/Feedback.jsx';
import { useDocuments } from '../hooks/useDocuments.js';
import { Icon } from '../components/Icon.jsx';

const filters = [
  { id: 'all', label: 'All documents' },
  { id: 'processing', label: 'Processing' },
  { id: 'ready', label: 'Ready' },
  { id: 'failed', label: 'Needs attention' },
];

export function DocumentsPage() {
  const { documents, pagination, page, setPage, loading, error, refresh } = useDocuments();
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const filteredDocuments = useMemo(() => documents.filter((document) => {
    const matchesStatus = filter === 'all' || (filter === 'processing' ? ['queued', 'processing'].includes(document.status) : filter === 'failed' ? document.status === 'failed' : document.status === filter);
    const term = query.trim().toLowerCase();
    return matchesStatus && (!term || `${document.title} ${document.originalname}`.toLowerCase().includes(term));
  }), [documents, filter, query]);

  return (
    <div className="page documents-page">
      <PageHeading eyebrow="YOUR LIBRARY" title="Documents" description="Add, organize and keep track of the PDFs in your workspace." />
      <UploadPanel onUploaded={refresh} />
      {error && <Notice>{error}</Notice>}
      <section className="content-panel library-panel">
        <div className="library-heading">
          <div><p className="eyebrow">DOCUMENT LIBRARY</p><h2>{pagination?.total ?? 0} {pagination?.total === 1 ? 'document' : 'documents'}</h2></div>
          <label className="search-field"><Icon name="search" size={17} /><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search documents" aria-label="Search documents" /></label>
        </div>
        <div className="filter-tabs" role="tablist" aria-label="Filter documents">
          {filters.map((item) => <button key={item.id} role="tab" aria-selected={filter === item.id} className={filter === item.id ? 'filter-tab filter-tab-active' : 'filter-tab'} onClick={() => setFilter(item.id)}>{item.label}</button>)}
        </div>
        {loading ? <Loading label="Loading your library" /> : filteredDocuments.length ? <DocumentList documents={filteredDocuments} onChanged={refresh} /> : documents.length ? <EmptyState icon="search" title="No matching documents" description="Try another title or status filter." /> : <EmptyState icon="files" title="A clear space to begin" description="Upload a PDF to make it searchable and ready for questions." action={<Link to="/chat" className="button button-secondary"><Icon name="chat" size={16} /> See how chat works</Link>} />}
        {pagination?.totalPages > 1 && <div className="pagination-controls"><span>Page {page} of {pagination.totalPages}</span><div><button className="button button-secondary" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button><button className="button button-secondary" disabled={page >= pagination.totalPages} onClick={() => setPage((current) => current + 1)}>Next</button></div></div>}
      </section>
    </div>
  );
}
