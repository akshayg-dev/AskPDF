import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { conversationsApi, documentsApi, streamChat } from '../services/api.js';
import { ConversationList } from '../components/chat/ConversationList.jsx';
import { Icon } from '../components/Icon.jsx';
import { EmptyState, Loading, Notice } from '../components/ui/Feedback.jsx';
import { formatRelativeDate } from '../utils/format.js';

const suggestions = [
  'Give me a concise summary.',
  'What are the most important details?',
  'What should I pay attention to?',
];

function CitationList({ citations = [] }) {
  if (!citations.length) return null;
  return (
    <div className="citation-list">
      <p className="citation-heading"><span /> Sources from your documents</p>
      {citations.map((citation, index) => (
        <details className="citation-card" key={`${citation.documentId}-${citation.chunkIndex}-${index}`}>
          <summary><span className="citation-number">{index + 1}</span><span className="citation-name">{citation.documentName}</span><span className="citation-page">Section {citation.chunkIndex + 1}</span><Icon name="chevron" size={15} /></summary>
          <p>{citation.excerpt}</p>
        </details>
      ))}
    </div>
  );
}

function ChatMessage({ message }) {
  const assistant = message.role === 'assistant';
  return (
    <article className={`chat-message${assistant ? ' assistant-message' : ' user-message'}`}>
      {assistant ? <div className="assistant-mark"><Icon name="spark" size={16} /></div> : <div className="message-avatar">You</div>}
      <div className="message-content-wrap">
        <div className="message-byline"><strong>{assistant ? 'AskPDF' : 'You'}</strong>{message.createdAt && <span>{formatRelativeDate(message.createdAt)}</span>}{message.isStreaming && <span className="streaming-label"><i /> Writing</span>}</div>
        <div className="message-content">{message.content || (message.isStreaming ? <span className="typing-dots"><i /><i /><i /></span> : '')}</div>
        {assistant && <CitationList citations={message.citations} />}
      </div>
    </article>
  );
}

export function ChatPage() {
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState([]);
  const [readyDocuments, setReadyDocuments] = useState([]);
  const [selectedDocumentIds, setSelectedDocumentIds] = useState([]);
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [loadingMessages, setLoadingMessages] = useState(Boolean(conversationId));
  const [loadingSidebar, setLoadingSidebar] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [dataError, setDataError] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const bottomRef = useRef(null);
  const controllerRef = useRef(null);

  const loadSidebar = async () => {
    try {
      const [conversationResponse, documentResponse] = await Promise.all([conversationsApi.list(), documentsApi.list(1, 100)]);
      setConversations(conversationResponse.data.conversations);
      setReadyDocuments(documentResponse.data.documents.filter((document) => document.status === 'ready'));
      setDataError('');
    } catch (requestError) {
      setDataError(requestError.message || 'Could not load your documents and conversations.');
    } finally { setLoadingSidebar(false); }
  };

  useEffect(() => { loadSidebar(); }, []);

  useEffect(() => {
    controllerRef.current?.abort();
    setHistoryOpen(false);
    setError('');
    if (!conversationId) {
      setMessages([]);
      setLoadingMessages(false);
      setSelectedDocumentIds(readyDocuments.slice(0, 25).map((document) => document._id));
      return undefined;
    }
    const conversation = conversations.find((item) => item._id === conversationId);
    if (conversation) setSelectedDocumentIds(conversation.documentIds.map(String));
    let active = true;
    setLoadingMessages(true);
    conversationsApi.messages(conversationId)
      .then((response) => { if (active) setMessages(response.data.messages); })
      .catch((requestError) => { if (active) setError(requestError.message || 'Could not open this conversation.'); })
      .finally(() => { if (active) setLoadingMessages(false); });
    return () => { active = false; };
  }, [conversationId, conversations, readyDocuments]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: sending ? 'smooth' : 'auto', block: 'end' });
  }, [messages, sending]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const startNew = () => {
    controllerRef.current?.abort();
    setQuestion('');
    setError('');
    setHistoryOpen(false);
    navigate('/chat');
  };

  const deleteConversation = async (conversation) => {
    if (!window.confirm(`Delete “${conversation.title || 'this conversation'}”?`)) return;
    try {
      await conversationsApi.remove(conversation._id);
      setConversations((current) => current.filter((item) => item._id !== conversation._id));
      if (conversation._id === conversationId) navigate('/chat', { replace: true });
    } catch (requestError) { setDataError(requestError.message || 'Could not delete this conversation.'); }
  };

  const submitQuestion = async (event) => {
    event.preventDefault();
    const cleanQuestion = question.trim();
    if (!cleanQuestion || sending) return;
    if (!conversationId && !selectedDocumentIds.length) {
      setError('Select at least one ready document to ask a question.');
      return;
    }

    const userId = `local-user-${Date.now()}`;
    const assistantId = `local-assistant-${Date.now()}`;
    const input = { question: cleanQuestion };
    if (conversationId) input.conversationId = conversationId;
    else input.documentIds = selectedDocumentIds;
    setMessages((current) => [...current, { _id: userId, role: 'user', content: cleanQuestion, createdAt: new Date().toISOString() }, { _id: assistantId, role: 'assistant', content: '', citations: [], isStreaming: true }]);
    setQuestion('');
    setError('');
    setSending(true);
    let streamedText = '';
    const controller = new AbortController();
    controllerRef.current = controller;

    try {
      const result = await streamChat(input, {
        signal: controller.signal,
        onToken(token) {
          streamedText += token;
          setMessages((current) => current.map((message) => message._id === assistantId ? { ...message, content: streamedText } : message));
        },
      });
      setMessages((current) => current.map((message) => message._id === assistantId ? { ...result.message, role: 'assistant', isStreaming: false } : message));
      if (result.conversationId && result.conversationId !== conversationId) navigate(`/chat/${result.conversationId}`, { replace: true });
      conversationsApi.list().then((response) => setConversations(response.data.conversations)).catch(() => {});
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        setError(requestError.message || 'The answer could not be completed. Please try again.');
        setMessages((current) => current.map((message) => message._id === assistantId ? { ...message, isStreaming: false, content: streamedText || 'No answer was saved. You can try the question again.' } : message));
      }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
      setSending(false);
    }
  };

  const selectDocument = (id) => {
    if (selectedDocumentIds.includes(id)) {
      setSelectedDocumentIds((current) => current.filter((documentId) => documentId !== id));
    } else if (selectedDocumentIds.length >= 25) setError('Select up to 25 documents for a conversation.');
    else {
      setError('');
      setSelectedDocumentIds((current) => [...current, id]);
    }
  };

  return (
    <div className="chat-page">
      {historyOpen && <button className="history-backdrop" aria-label="Close conversation history" onClick={() => setHistoryOpen(false)} />}
      <aside className={`chat-history-panel${historyOpen ? ' history-mobile-open' : ''}`}>
        <div className="chat-history-top"><div><p className="eyebrow">YOUR WORKSPACE</p><h1>Conversations</h1></div><button className="icon-button new-chat-button" title="New conversation" aria-label="New conversation" onClick={startNew}><Icon name="plus" size={18} /></button></div>
        <button className="button button-secondary new-conversation-button" onClick={startNew}><Icon name="plus" size={16} /> New conversation</button>
        <div className="history-list-wrap">
          {loadingSidebar ? <Loading label="Loading history" /> : <ConversationList conversations={conversations} activeId={conversationId} onDelete={deleteConversation} />}
        </div>
        <div className="history-library-link"><Link to="/"><Icon name="home" size={16} /><span>Workspace overview</span><Icon name="arrow" size={14} /></Link><Link to="/documents"><Icon name="files" size={16} /><span>Browse your documents</span><Icon name="arrow" size={14} /></Link></div>
      </aside>

      <section className="chat-workspace">
        <header className="chat-workspace-header">
          <div><button className="mobile-history-toggle icon-button" onClick={() => setHistoryOpen((open) => !open)} aria-label="Show conversation history"><Icon name="chat" size={17} /></button><span className="chat-header-mark"><Icon name="spark" size={16} /></span><span>{conversationId ? conversations.find((item) => item._id === conversationId)?.title || 'Conversation' : 'Ask your documents'}</span></div>
          <div className="chat-header-context"><span className="context-dot" /> Grounded in your sources</div>
        </header>
        {dataError && <div className="chat-data-error"><Notice>{dataError}</Notice></div>}

        <div className={`chat-scroll-area${messages.length ? ' has-messages' : ''}`}>
          {loadingMessages ? <Loading label="Opening conversation" /> : messages.length ? (
            <div className="message-thread">{messages.map((message) => <ChatMessage key={message._id} message={message} />)}<div ref={bottomRef} /></div>
          ) : (
            <div className="chat-welcome">
              <div className="welcome-icon"><Icon name="spark" size={23} /></div>
              <p className="eyebrow">A BETTER WAY THROUGH THE DETAILS</p>
              <h2>Ask a question.<br /><span>Find the part that matters.</span></h2>
              <p className="welcome-copy">AskPDF searches the documents you choose and gives you an answer with the source beside it.</p>
              {readyDocuments.length ? <div className="suggestion-group"><span>Try a starting point</span><div>{suggestions.map((suggestion) => <button key={suggestion} onClick={() => setQuestion(suggestion)}>{suggestion}<Icon name="arrow" size={14} /></button>)}</div></div> : <EmptyState icon="files" title="Add a document first" description="Once a PDF is processed, you can ask questions and inspect the sources." action={<Link className="button button-secondary" to="/documents"><Icon name="plus" size={16} /> Add documents</Link>} />}
            </div>
          )}
        </div>

        <div className="composer-wrap">
          {error && <Notice>{error}</Notice>}
          <form className="chat-composer" onSubmit={submitQuestion}>
            <textarea value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={8000} rows={2} aria-label="Ask a question" placeholder={readyDocuments.length ? 'Ask anything about your documents…' : 'Add a processed PDF to start asking'} disabled={sending || (!readyDocuments.length && !conversationId)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); event.currentTarget.form.requestSubmit(); } }} />
            <div className="composer-footer">
              <div className="document-picker-wrap">
                <button className="source-picker" type="button" onClick={() => setPickerOpen((open) => !open)} disabled={Boolean(conversationId) || !readyDocuments.length} aria-expanded={pickerOpen}><Icon name="files" size={15} /><span>{conversationId ? `${selectedDocumentIds.length} selected source${selectedDocumentIds.length === 1 ? '' : 's'}` : selectedDocumentIds.length === readyDocuments.length && readyDocuments.length ? 'All ready documents' : `${selectedDocumentIds.length} of ${readyDocuments.length} sources`}</span><Icon name="chevron" size={14} /></button>
                {pickerOpen && !conversationId && <div className="source-picker-menu"><div className="source-picker-title"><strong>Use these documents</strong><span>{selectedDocumentIds.length} of 25 max</span></div>{readyDocuments.map((document) => <label className="source-option" key={document._id}><input type="checkbox" checked={selectedDocumentIds.includes(document._id)} disabled={!selectedDocumentIds.includes(document._id) && selectedDocumentIds.length >= 25} onChange={() => selectDocument(document._id)} /><span>{document.title || document.originalname}</span></label>)}<button type="button" className="source-picker-done" onClick={() => setPickerOpen(false)}>Done</button></div>}
              </div>
              <div className="composer-submit-side"><span>⌘ / Ctrl + Enter</span><button className="send-button" type="submit" disabled={sending || !question.trim() || (!conversationId && !selectedDocumentIds.length)} aria-label="Send question">{sending ? <span className="button-spinner" /> : <Icon name="send" size={17} />}</button></div>
            </div>
          </form>
          <p className="composer-disclaimer">Answers are generated from selected documents. Check the cited excerpts for context.</p>
        </div>
      </section>
    </div>
  );
}
