import test from 'node:test';
import assert from 'node:assert/strict';
import { formatUploadBatchNotice, MAX_PDF_BYTES, MAX_PDF_FILES, validatePdfSelection } from '../src/utils/upload-validation.js';

test('PDF upload validation accepts the 10 MB per-file and 10-file boundaries', () => {
  const accepted = Array.from({ length: MAX_PDF_FILES }, (_item, index) => ({
    name: `document-${index}.pdf`,
    type: 'application/pdf',
    size: MAX_PDF_BYTES,
  }));
  const result = validatePdfSelection(accepted);
  assert.equal(result.accepted.length, MAX_PDF_FILES);
  assert.deepEqual(result.failures, []);
});

test('PDF upload validation keeps valid files and reports each invalid selection independently', () => {
  const valid = { name: 'valid.pdf', type: 'application/pdf', size: MAX_PDF_BYTES };
  const result = validatePdfSelection([valid,
    { ...valid, name: 'large.pdf', size: MAX_PDF_BYTES + 1 },
    { ...valid, name: 'notes.txt', type: 'text/plain' },
  ]);
  assert.equal(result.accepted.length, 1);
  assert.deepEqual(result.failures.map(({ filename }) => filename), ['large.pdf', 'notes.txt']);
  assert.match(result.failures[0].message, /10 MB/);
  assert.match(result.failures[1].message, /not a PDF/);

  const overCount = validatePdfSelection(Array.from({ length: 11 }, (_item, index) => ({ ...valid, name: `${index}.pdf` })));
  assert.equal(overCount.accepted.length, 10);
  assert.equal(overCount.failures[0].filename, '10.pdf');
});

test('upload notices include filenames and backend reasons for all-failed and partial batches', () => {
  const failures = [
    { filename: 'broken.pdf', message: 'Not a valid PDF.' },
    { filename: 'oversized.pdf', message: 'PDF exceeds 10 MB.' },
  ];
  const allFailed = formatUploadBatchNotice(0, failures);
  assert.match(allFailed, /^0 accepted\./);
  assert.match(allFailed, /broken\.pdf: Not a valid PDF\./);
  assert.match(allFailed, /oversized\.pdf: PDF exceeds 10 MB\./);
  assert.match(formatUploadBatchNotice(1, failures), /^1 accepted\./);
});
