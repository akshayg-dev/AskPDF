import Conversation from './conversation.model.js';
import Message from './message.model.js';
import Document from '../document/document.model.js';
import { AppError } from '../../common/errors/app-error.js';
import { embedQuery, generateAnswer, generateConversationTitle } from '../../integrations/ai/gemini.client.js';
import { searchDocumentVectors } from '../../integrations/vector-store/qdrant.client.js';

const MAX_CONTEXT_CHARS = 2200;
const NO_ANSWER = 'I could not find relevant information in the selected documents.';

export const prepareAnswer = async (ownerId, { question, conversationId, documentIds }) => {
  let conversation = null;
  let selectedIds = documentIds;

  if (conversationId) {
    conversation = await Conversation.findOne({ _id: conversationId, owner: ownerId });
    if (!conversation) throw AppError.notFound('Conversation not found');
    const storedIds = conversation.documentIds.map(String).sort();
    if (documentIds && documentIds.map(String).sort().join(',') !== storedIds.join(',')) {
      throw AppError.badRequest('A conversation cannot switch its selected documents');
    }
    selectedIds = storedIds;
  }

  const documentFilter = { owner: ownerId, status: 'ready' };
  if (selectedIds) documentFilter._id = { $in: selectedIds };
  const documents = await Document.find(documentFilter).select('_id title originalname');
  if (selectedIds && documents.length !== selectedIds.length) throw AppError.notFound('One or more selected documents are unavailable');
  if (documents.length === 0) throw AppError.badRequest('Upload a PDF and wait for processing before asking a question');
  const ids = documents.map((document) => document._id.toString());
  const documentNames = new Map(documents.map((document) => [document._id.toString(), document.title || document.originalname]));

  const queryVector = await embedQuery(question);
  const matches = await searchDocumentVectors({ vector: queryVector, ownerId: ownerId.toString(), documentIds: ids, limit: 8 });
  const sources = matches
    .map((point, sourceIndex) => point.payload?.text && ids.includes(point.payload.document_id) ? ({
      sourceIndex,
      documentId: point.payload.document_id,
      documentName: documentNames.get(point.payload.document_id) || point.payload.document_name,
      chunkIndex: point.payload.chunk_index,
      text: String(point.payload.text).slice(0, MAX_CONTEXT_CHARS),
      score: Number(point.score || 0),
    }) : null)
    .filter(Boolean);

  const history = conversation
    ? await Message.find({ conversation: conversation._id }).sort({ createdAt: -1, _id: -1 }).limit(8).select('role content').lean()
    : [];
  return { ownerId, question, conversation, documents, sources, history: history.reverse() };
};

export const persistAnswer = async (prepared, answer) => {
  const { ownerId, question, documents, sources } = prepared;
  let { conversation } = prepared;
  const createdConversation = !conversation;
  if (createdConversation) {
    conversation = await Conversation.create({
      owner: ownerId,
      documentIds: documents.map(({ _id }) => _id),
      title: fallbackConversationTitle(question),
      titleSource: 'fallback',
      titleGenerationStatus: 'pending',
      lastMessageAt: new Date(),
    });
  }

  const citations = sources.map((source) => ({
    sourceIndex: source.sourceIndex,
    documentId: source.documentId,
    documentName: source.documentName,
    chunkIndex: source.chunkIndex,
    excerpt: source.text.slice(0, 360),
    score: source.score,
  }));
  const [userMessage, assistantMessage] = await Message.create([
    { conversation: conversation._id, role: 'user', content: question },
    { conversation: conversation._id, role: 'assistant', content: answer, citations },
  ]);
  if (assistantMessage.createdAt) conversation.lastMessageAt = assistantMessage.createdAt;
  await conversation.save();

  if (createdConversation) void scheduleConversationTitle({ conversation, ownerId, question });

  return { conversation, userMessage, assistantMessage };
};

export const scheduleConversationTitle = ({ conversation, ownerId, question, generateTitle = generateConversationTitle, model = Conversation }) => {
  if (conversation.titleSource !== 'fallback' || conversation.titleGenerationStatus !== 'pending') return Promise.resolve(false);
  const filter = { _id: conversation._id, owner: ownerId, titleSource: 'fallback', titleGenerationStatus: 'pending' };
  return Promise.resolve()
    .then(() => generateTitle(question))
    .then((title) => model.findOneAndUpdate(filter, { $set: { title, titleSource: 'generated', titleGenerationStatus: 'complete' } }))
    .then(() => true)
    .catch(() => model.findOneAndUpdate(filter, { $set: { titleGenerationStatus: 'failed' } }).then(() => false).catch(() => false));
};

export const fallbackConversationTitle = (question) => {
  const cleaned = String(question || '').replace(/\s+/g, ' ').trim();
  const title = cleaned.length > 72 ? `${cleaned.slice(0, 69).trimEnd()}…` : cleaned;
  return title.slice(0, 160) || 'New conversation';
};

export const ask = async (ownerId, input) => {
  const prepared = await prepareAnswer(ownerId, input);
  const answer = prepared.sources.length
    ? await generateAnswer(prepared.question, prepared.sources, prepared.history)
    : NO_ANSWER;
  return persistAnswer(prepared, answer);
};

export { NO_ANSWER };

export const listConversations = async (ownerId) => Conversation.find({ owner: ownerId })
  .sort({ pinned: -1, lastMessageAt: -1 }).limit(100).select('title titleSource titleGenerationStatus pinned documentIds lastMessageAt createdAt updatedAt');

export const renameConversation = async (ownerId, conversationId, title) => {
  const conversation = await Conversation.findOneAndUpdate(
    { _id: conversationId, owner: ownerId },
    { $set: { title, titleSource: 'manual', titleGenerationStatus: 'complete' } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!conversation) throw AppError.notFound('Conversation not found');
  return conversation;
};

export const setConversationPinned = async (ownerId, conversationId, pinned) => {
  const conversation = await Conversation.findOneAndUpdate(
    { _id: conversationId, owner: ownerId }, { $set: { pinned } }, { returnDocument: 'after' },
  );
  if (!conversation) throw AppError.notFound('Conversation not found');
  return conversation;
};

export const listMessages = async (ownerId, conversationId) => {
  const conversation = await Conversation.findOne({ _id: conversationId, owner: ownerId });
  if (!conversation) throw AppError.notFound('Conversation not found');
  return Message.find({ conversation: conversation._id }).sort({ createdAt: 1, _id: 1 }).limit(500);
};

export const deleteConversation = async (ownerId, conversationId) => {
  const conversation = await Conversation.findOne({ _id: conversationId, owner: ownerId });
  if (!conversation) throw AppError.notFound('Conversation not found');
  await Message.deleteMany({ conversation: conversation._id });
  await Conversation.deleteOne({ _id: conversation._id, owner: ownerId });
};
