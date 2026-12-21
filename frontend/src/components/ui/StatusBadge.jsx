const labels = {
  queued: 'Queued',
  processing: 'Processing',
  ready: 'Ready',
  failed: 'Failed',
  deleting: 'Deleting',
  'quota-wait': 'Waiting for quota',
};

export function StatusBadge({ status, stage }) {
  const variant = status === 'processing' && stage === 'quota_wait' ? 'quota-wait' : status;
  const label = labels[variant] || 'Unknown';
  return <span className={`status-badge status-${variant || 'unknown'}`} role="status" aria-label={`Document status: ${label}`} title={label}><span aria-hidden="true" />{label}</span>;
}
