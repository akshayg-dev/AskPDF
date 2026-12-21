export function handleComposerKeyDown(event, { question, sending, submit }) {
  if (event.key !== 'Enter' || event.shiftKey) return;

  event.preventDefault();
  if (question.trim() && !sending) submit();
}

export function requestConversationDeletion(conversation, onOpen) {
  onOpen(conversation);
}

export function cancelConversationDeletion({ deleting, onCancel }) {
  if (!deleting) onCancel();
}

export async function confirmConversationDeletion({ conversation, remove, onDeleted, onError }) {
  try {
    await remove(conversation._id);
    onDeleted(conversation);
  } catch (error) {
    onError(error);
  }
}

export const removeFailedStreamExchange = (messages, { userId, assistantId }) =>
  messages.filter((message) => message._id !== userId && message._id !== assistantId);

export const reconcileStreamSuccess = (messages, { userId, assistantId, userMessage, assistantMessage }) =>
  messages.map((message) => message._id === assistantId
    ? { ...assistantMessage, role: 'assistant', isStreaming: false }
    : message._id === userId && userMessage ? userMessage : message);
