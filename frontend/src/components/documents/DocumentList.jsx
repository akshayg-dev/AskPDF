import { useState } from 'react';
import { documentsApi } from '../../services/api.js';
import { formatDate, formatFileSize } from '../../utils/format.js';
import { Icon } from '../Icon.jsx';
import { StatusBadge } from '../ui/StatusBadge.jsx';
import { EmptyState, Notice } from '../ui/Feedback.jsx';
import { formatEta } from '../../utils/document-progress.js';

function DocumentRow({ document, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(document.title || '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const rename = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await documentsApi.rename(document._id, title.trim());
      setEditing(false);
      await onChanged();
    } catch (requestError) {
      setError(requestError.message || 'Could not rename this document.');
    } finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      await documentsApi.remove(document._id);
      await onChanged();
    } catch (requestError) {
      setError(requestError.message || 'Could not delete this document.');
      setConfirmDelete(false);
    } finally { setBusy(false); }
  };

  const retry = async () => {
    setBusy(true);
    setError('');
    try { await documentsApi.reprocess(document._id); await onChanged(); }
    catch (requestError) { setError(requestError.message || 'Could not retry processing.'); }
    finally { setBusy(false); }
  };

  return (
    <article className="document-row">
      <div className="document-file-icon"><Icon name="files" size={19} /></div>
      <div className="document-main">
        {editing ? (
          <form className="rename-form" onSubmit={rename}>
            <input aria-label="Document title" autoFocus maxLength={200} required value={title} onChange={(event) => setTitle(event.target.value)} />
            <button className="icon-button icon-button-confirm" type="submit" disabled={busy} title="Save title" aria-label="Save title"><Icon name="check" size={17} /></button>
            <button className="icon-button" type="button" onClick={() => { setEditing(false); setTitle(document.title || ''); }} title="Cancel" aria-label="Cancel rename"><Icon name="close" size={16} /></button>
          </form>
        ) : <strong className="document-title">{document.title || document.originalname}</strong>}
        <span className="document-original">{document.originalname}</span>
        <div className="document-meta"><span>{formatFileSize(document.fileSize)}</span><span>{document.pages ? `${document.pages} ${document.pages === 1 ? 'page' : 'pages'}` : 'PDF'}</span><span>Added {formatDate(document.createdAt)}</span></div>
        {document.processingError && <p className="document-error">{document.processingError}</p>}
        {error && <Notice>{error}</Notice>}
      </div>
      <div className="document-status"><StatusBadge status={document.status} stage={document.progress?.stage} /></div>
      {['queued', 'processing'].includes(document.status) && <div className="document-processing-progress" aria-label={`Processing ${document.progress?.percent || 0}%`}>
        <div className="document-progress-heading"><strong>{document.progress?.stage === 'quota_wait' ? 'Waiting for Gemini quota' : (document.progress?.stage || 'queued').replace('_', ' ')}</strong><span>{document.progress?.percent || 0}%</span></div>
        <div className="document-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={document.progress?.percent || 0}><span style={{ width: `${document.progress?.percent || 0}%` }} /></div>
        <span className="document-progress-detail">{document.progress?.totalChunks ? `${document.progress.embeddedChunks || 0}/${document.progress.totalChunks} chunks embedded · ${document.progress.indexedVectors || 0} indexed` : `${document.progress?.extractedPages || 0}/${document.progress?.totalPages || 0} pages extracted`} · {formatEta(document.progress?.etaSeconds)}</span>
      </div>}
      <div className="document-actions">
        {document.status === 'failed' && <button className="text-action" onClick={retry} disabled={busy}><Icon name="refresh" size={15} /> Retry</button>}
        {!editing && <button className="icon-button row-action" onClick={() => { setTitle(document.title || ''); setEditing(true); setError(''); }} title="Rename document" aria-label={`Rename ${document.title || document.originalname}`} disabled={busy}><Icon name="edit" size={16} /></button>}
        {confirmDelete ? <div className="delete-confirm"><span>Delete?</span><button onClick={remove} disabled={busy}>Yes</button><button onClick={() => setConfirmDelete(false)}>No</button></div> : <button className="icon-button row-action danger-action" onClick={() => setConfirmDelete(true)} title="Delete document" aria-label={`Delete ${document.title || document.originalname}`} disabled={busy}><Icon name="trash" size={16} /></button>}
      </div>
    </article>
  );
}

export function DocumentList({ documents, onChanged, emptyTitle = 'No documents yet', emptyDescription = 'Upload a PDF to add it to your workspace.' }) {
  if (!documents.length) return <EmptyState icon="files" title={emptyTitle} description={emptyDescription} />;
  return <div className="document-list">{documents.map((document) => <DocumentRow key={document._id} document={document} onChanged={onChanged} />)}</div>;
}
