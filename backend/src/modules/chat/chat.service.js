import Conversation from './conversation.model.js';
import Message from './message.model.js';
import Document from '../document/document.model.js';
import { AppError } from '../../common/errors/app-error.js';
import { embedQuery, generateAnswer } from '../../integrations/ai/gemini.client.js';
import { searchDocumentVectors } from '../../integrations/vector-store/qdrant.client.js';

const MAX_CONTEXT_CHARS = 2200;
const NO_ANSWER = 'I could not find the answer in the selected documents.';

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
    .filter((point) => point.payload?.text && ids.includes(point.payload.document_id))
    .map((point) => ({
      documentId: point.payload.document_id,
      documentName: documentNames.get(point.payload.document_id) || point.payload.document_name,
      chunkIndex: point.payload.chunk_index,
      text: String(point.payload.text).slice(0, MAX_CONTEXT_CHARS),
      score: Number(point.score || 0),
    }));

  const history = conversation
    ? await Message.find({ conversation: conversation._id }).sort({ createdAt: -1, _id: -1 }).limit(8).select('role content').lean()
    : [];
  return { ownerId, question, conversation, documents, sources, history: history.reverse() };
};

export const persistAnswer = async (prepared, answer) => {
  const { ownerId, question, documents, sources } = prepared;
  let { conversation } = prepared;
  if (!conversation) {
    conversation = await Conversation.create({
      owner: ownerId,
      documentIds: documents.map(({ _id }) => _id),
      title: question.slice(0, 160),
      lastMessageAt: new Date(),
    });
  }

  const citations = sources.map((source) => ({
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
  conversation.lastMessageAt = new Date();
  await conversation.save();

  return { conversation, userMessage, assistantMessage };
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
  .sort({ lastMessageAt: -1 }).limit(100).select('title documentIds lastMessageAt createdAt updatedAt');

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
