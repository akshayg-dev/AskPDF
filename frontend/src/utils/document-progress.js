export const formatEta = (seconds) => {
  if (!Number.isFinite(seconds) || seconds < 0) return 'Estimating...';
  if (seconds < 1) return 'Almost done';
  if (seconds < 60) return `About ${Math.max(1, Math.round(seconds))} sec remaining`;
  return `About ${Math.ceil(seconds / 60)} min remaining`;
};
