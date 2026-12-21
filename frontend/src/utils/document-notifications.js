const contentFor = (document, status) => {
  const name = document.title || document.originalname || 'PDF';
  if (status === 'ready') return { tone: 'success', message: `${name} is ready to use` };
  if (status === 'failed') return { tone: 'error', message: `${name} could not be processed. Open the document for details or retry processing.` };
  return { tone: 'info', message: `${name} queued for processing` };
};

export const upsertDocumentNotification = (notifications, document, status) => {
  const existing = notifications.find((notification) => notification.id === document._id);
  if (existing?.status === status) return notifications;
  const notification = { id: document._id, status, ...contentFor(document, status) };
  return [...notifications.filter((item) => item.id !== document._id), notification];
};

export const createNotificationAutoDismiss = ({ setTimer, clearTimer, onDismiss, delayMs = 4500 }) => {
  const timers = new Map();
  return {
    schedule(id, status) {
      this.cancel(id);
      if (status === 'failed') return false;
      timers.set(id, setTimer(() => {
        timers.delete(id);
        onDismiss(id);
      }, delayMs));
      return true;
    },
    cancel(id) {
      if (!timers.has(id)) return;
      clearTimer(timers.get(id));
      timers.delete(id);
    },
    dispose() {
      for (const timer of timers.values()) clearTimer(timer);
      timers.clear();
    },
  };
};
