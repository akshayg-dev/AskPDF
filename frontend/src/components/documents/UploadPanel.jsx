import { useRef, useState } from 'react';
import { uploadDocuments } from '../../services/api.js';
import { Icon } from '../Icon.jsx';
import { Notice } from '../ui/Feedback.jsx';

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
    if (chosen.length > 10) {
      setNotice({ tone: 'error', message: 'Upload up to 10 PDFs at a time.' });
      return;
    }
    const invalid = chosen.find((file) => !file.name.toLowerCase().endsWith('.pdf') || (file.type && file.type !== 'application/pdf'));
    if (invalid) {
      setNotice({ tone: 'error', message: `${invalid.name} is not a PDF file.` });
      return;
    }

    setBusy(true);
    setProgress(0);
    try {
      const response = await uploadDocuments(chosen, setProgress);
      const accepted = response.data.documents.length;
      const failures = response.data.failures || [];
      setNotice({
        tone: failures.length ? 'error' : 'success',
        message: failures.length
          ? `${accepted} accepted. ${failures.map((failure) => `${failure.filename}: ${failure.message}`).join(' · ')}`
          : `${accepted} ${accepted === 1 ? 'PDF' : 'PDFs'} queued for processing.`,
      });
      await onUploaded?.();
    } catch (error) {
      setNotice({ tone: 'error', message: error.message || 'The upload failed. Please try again.' });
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
      <div className="upload-copy"><strong>Bring your documents in</strong><span>Drop PDFs here or choose files from your device. Up to 10 at a time.</span></div>
      <button className="button button-secondary" type="button" onClick={() => inputRef.current?.click()} disabled={busy}>{busy ? 'Uploading…' : 'Choose PDFs'}</button>
      {progress !== null && <div className="upload-progress"><div><span>{busy ? 'Uploading files' : 'Upload complete'}</span><span>{progress}%</span></div><div className="progress-track"><span style={{ width: `${progress}%` }} /></div></div>}
      <div className="upload-notice"><Notice tone={notice?.tone} onDismiss={() => setNotice(null)}>{notice?.message}</Notice></div>
    </section>
  );
}
