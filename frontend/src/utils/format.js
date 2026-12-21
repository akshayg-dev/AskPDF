export const formatFileSize = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
};

export const formatDate = (value) => {
  if (!value) return 'recently';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'recently';
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
};

const localCalendarDay = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());

export const formatRelativeDate = (value, now = new Date()) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const days = Math.round((localCalendarDay(now) - localCalendarDay(date)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return `${days} days ago`;
  return formatDate(value);
};

export const formatConversationTimestamp = (value, now = new Date()) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const dayDifference = Math.round((localCalendarDay(now) - localCalendarDay(date)) / 86_400_000);
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
  if (dayDifference === 0) return `Today \u00b7 ${time}`;
  if (dayDifference === 1) return `Yesterday \u00b7 ${time}`;
  const dayLabel = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(date);
  return `${dayLabel} \u00b7 ${time}`;
};

export const getConversationActivityTimestamp = (conversation) => conversation?.lastMessageAt || conversation?.createdAt || '';
