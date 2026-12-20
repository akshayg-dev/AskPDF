const labels = {
  queued: 'Queued',
  processing: 'Processing',
  ready: 'Ready',
  failed: 'Failed',
  deleting: 'Deleting',
};

export function StatusBadge({ status }) {
  return <span className={`status-badge status-${status || 'unknown'}`}><span />{labels[status] || 'Unknown'}</span>;
}
