import { useRef, useState } from 'react';
import { uploadDocuments } from '../../services/api.js';
import { Icon } from '../Icon.jsx';
import { Notice } from '../ui/Feedback.jsx';
import { formatUploadBatchNotice, validatePdfSelection } from '../../utils/upload-validation.js';

export function UploadPanel({ onUploaded }) {
  const inputRef = useRef(null);
  const [progress, setProgress] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [dragging, setDragging] = useState(false);

  const startUpload = async (files) => {
    setNotice(null);
    const chosen = Array.from(files || []);
    if (!chosen.length) return;
    const validation = validatePdfSelection(chosen);
    if (!validation.accepted.length) {
      setNotice({
        tone: 'error',
        message: validation.failures.map((failure) => `${failure.filename}: ${failure.message}`).join(' '),
      });
      return;
    }

    setBusy(true);
    setProgress(0);
    try {
      const response = await uploadDocuments(validation.accepted, setProgress);
      const accepted = response.data.documents.length;
      const failures = [...validation.failures, ...(response.data.failures || [])];
      await onUploaded?.(response.data.documents);
      const batchNotice = formatUploadBatchNotice(accepted, failures);
      setNotice(batchNotice ? {
        tone: 'error',
        message: batchNotice,
      } : null);
    } catch (error) {
      const batchNotice = formatUploadBatchNotice(0, error.details?.uploadFailures || []);
      setNotice({ tone: 'error', message: batchNotice || error.message || 'The upload failed. Please try again.' });
    } finally {
      setBusy(false);
      window.setTimeout(() => setProgress(null), 700);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <section className={`upload-panel${dragging ? ' upload-dragging' : ''}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }} onDrop={(event) => { event.preventDefault(); setDragging(false); startUpload(event.dataTransfer.files); }}>
      <input ref={inputRef} className="visually-hidden" type="file" accept="application/pdf,.pdf" multiple onChange={(event) => startUpload(event.target.files)} />
      <div className="upload-symbol"><Icon name="upload" size={20} /></div>
      <div className="upload-copy"><strong>Bring your documents in</strong><span>Drop PDFs here or choose files from your device. Up to 10 PDFs, 10 MB each.</span></div>
      <button className="button button-secondary" type="button" onClick={() => inputRef.current?.click()} disabled={busy}>{busy ? 'Uploading…' : 'Choose PDFs'}</button>
      {progress !== null && <div className="upload-progress"><div><span>{busy ? 'Uploading files' : 'Upload complete'}</span><span>{progress}%</span></div><div className="progress-track"><span style={{ width: `${progress}%` }} /></div></div>}
      <div className="upload-notice"><Notice tone={notice?.tone} onDismiss={() => setNotice(null)}>{notice?.message}</Notice></div>
    </section>
  );
}
