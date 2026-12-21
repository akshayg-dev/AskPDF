export const MAX_PDF_BYTES = 10 * 1024 * 1024;
export const MAX_PDF_FILES = 10;

export const validatePdfSelection = (files) => {
  const chosen = Array.from(files || []);
  const accepted = [];
  const failures = [];
  chosen.forEach((file, index) => {
    if (index >= MAX_PDF_FILES) {
      failures.push({ filename: file.name, message: 'Only 10 PDFs can be uploaded in one batch.' });
    } else if (!file.name.toLowerCase().endsWith('.pdf') || (file.type && file.type !== 'application/pdf')) {
      failures.push({ filename: file.name, message: 'File is not a PDF.' });
    } else if (file.size > MAX_PDF_BYTES) {
      failures.push({ filename: file.name, message: 'File exceeds the 10 MB per-PDF limit.' });
    } else {
      accepted.push(file);
    }
  });
  return { accepted, failures };
};

export const formatUploadBatchNotice = (acceptedCount, failures = []) => {
  if (!failures.length) return '';
  const details = failures.map((failure) => `${failure.filename}: ${failure.message}`).join(' · ');
  return `${acceptedCount} accepted. ${details}`;
};
