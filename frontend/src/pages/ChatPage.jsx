import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { conversationsApi, documentsApi, streamChat } from '../services/api.js';
import { ConversationList } from '../components/chat/ConversationList.jsx';
import { MarkdownMessage } from '../components/chat/MarkdownMessage.js';
import { AssistantMark } from '../components/chat/AssistantMark.js';
import { Icon } from '../components/Icon.jsx';
import { EmptyState, Loading, Notice } from '../components/ui/Feedback.jsx';
import { formatConversationTimestamp } from '../utils/format.js';
import { uniqueDisplayedCitations } from '../utils/citation-display.js';
import { cancelConversationDeletion, confirmConversationDeletion, handleComposerKeyDown, reconcileStreamSuccess, removeFailedStreamExchange, requestConversationDeletion } from '../utils/chat-interactions.js';

const suggestions = [
  'Give me a concise summary.',
  'What are the most important details?',
  'What should I pay attention to?',
];

function CitationList({ citations = [] }) {
  const displayedCitations = uniqueDisplayedCitations(citations);
  if (!displayedCitations.length) return null;
  return (
    <div className="citation-list">
      <p className="citation-heading"><span /> Sources from your documents</p>
      {displayedCitations.map((citation) => (
        <details className="citation-card" key={`${citation.documentId}-${citation.chunkIndex}-${citation.sourceIndices.join('-')}`}>
          <summary><span className="citation-number" aria-label={`Source citations ${citation.sourceIndices.join(', ')}`}>{citation.sourceIndices.join(', ')}</span><span className="citation-name">{citation.documentName}</span><span className="citation-page">Section {citation.chunkIndex + 1}</span><Icon name="chevron" size={15} /></summary>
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
      {assistant ? <div className="assistant-mark"><AssistantMark size={16} /></div> : <div className="message-avatar">You</div>}
      <div className="message-content-wrap">
        <div className="message-byline"><strong>{assistant ? 'AskPDF' : 'You'}</strong>{message.createdAt && <span>{formatConversationTimestamp(message.createdAt)}</span>}{message.isStreaming && <span className="streaming-label"><i /> Writing</span>}</div>
        <div className="message-content">{message.content ? <MarkdownMessage content={message.content} /> : message.isStreaming ? <span className="typing-dots"><i /><i /><i /></span> : ''}</div>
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
  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const scrollAreaRef = useRef(null);
  const shouldAutoScrollRef = useRef(true);
  const controllerRef = useRef(null);
  const preservedConversationRef = useRef(null);
  const sendingRef = useRef(false);
  const deletingRef = useRef(false);
  const cancelDeleteRef = useRef(null);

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
      return undefined;
    }
    const preserved = preservedConversationRef.current === conversationId;
    if (preserved) {
      preservedConversationRef.current = null;
      setLoadingMessages(false);
      return undefined;
    }
    let active = true;
    setMessages([]);
    setLoadingMessages(true);
    conversationsApi.messages(conversationId)
      .then((response) => { if (active) setMessages(response.data.messages); })
      .catch((requestError) => { if (active) setError(requestError.message || 'Could not open this conversation.'); })
      .finally(() => { if (active) setLoadingMessages(false); });
    return () => { active = false; };
  }, [conversationId]);

  useEffect(() => {
    if (!conversationId) setSelectedDocumentIds(readyDocuments.slice(0, 25).map((document) => document._id));
    else {
      const conversation = conversations.find((item) => item._id === conversationId);
      if (conversation) setSelectedDocumentIds(conversation.documentIds.map(String));
    }
  }, [conversationId, conversations, readyDocuments]);

  useEffect(() => {
    if (!conversations.some((conversation) => conversation.titleGenerationStatus === 'pending')) return undefined;
    const timer = window.setInterval(() => {
      conversationsApi.list().then((response) => setConversations(response.data.conversations)).catch(() => {});
    }, 3000);
    return () => window.clearInterval(timer);
  }, [conversations]);

  useEffect(() => {
    const scrollArea = scrollAreaRef.current;
    if (!scrollArea) return;
    if (shouldAutoScrollRef.current) scrollArea.scrollTop = scrollArea.scrollHeight;
  }, [messages, sending]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  useEffect(() => {
    if (!deleteCandidate) return undefined;
    cancelDeleteRef.current?.focus();
    const handleEscape = (event) => {
      if (event.key === 'Escape') cancelConversationDeletion({ deleting: deletingRef.current, onCancel: () => setDeleteCandidate(null) });
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [deleteCandidate]);

  const startNew = () => {
    controllerRef.current?.abort();
    setQuestion('');
    setError('');
    setHistoryOpen(false);
    navigate('/chat');
  };

  const deleteConversation = (conversation) => {
    setDataError('');
    requestConversationDeletion(conversation, setDeleteCandidate);
  };

  const renameConversation = async (id, title) => {
    try {
      const response = await conversationsApi.rename(id, title);
      setConversations((current) => current.map((item) => item._id === id ? response.data.conversation : item));
      return true;
    } catch (requestError) {
      setDataError(requestError.message || 'Could not rename this conversation.');
      return false;
    }
  };

  const pinConversation = async (id, pinned) => {
    const previous = conversations;
    setConversations((current) => current.map((item) => item._id === id ? { ...item, pinned } : item));
    try {
      const response = await conversationsApi.setPinned(id, pinned);
      setConversations((current) => current.map((item) => item._id === id ? response.data.conversation : item));
      return true;
    } catch (requestError) {
      setConversations(previous);
      setDataError(requestError.message || 'Could not update the pin state.');
      return false;
    }
  };

  const confirmDeleteConversation = async () => {
    if (!deleteCandidate || deletingRef.current) return;
    deletingRef.current = true;
    setDeleting(true);
    await confirmConversationDeletion({
      conversation: deleteCandidate,
      remove: (id) => conversationsApi.remove(id),
      onDeleted(conversation) {
        setConversations((current) => current.filter((item) => item._id !== conversation._id));
        if (conversation._id === conversationId) navigate('/chat', { replace: true });
        setDeleteCandidate(null);
      },
      onError(requestError) {
        setDataError(requestError.message || 'Could not delete this conversation. Please try again.');
      },
    });
    deletingRef.current = false;
    setDeleting(false);
  };

  const submitQuestion = async (event) => {
    event.preventDefault();
    const cleanQuestion = question.trim();
    if (!cleanQuestion || sendingRef.current) return;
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
    sendingRef.current = true;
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
      setMessages((current) => reconcileStreamSuccess(current, {
        userId, assistantId, userMessage: result.userMessage, assistantMessage: result.message,
      }));
      if (result.conversationId && result.conversationId !== conversationId) {
        preservedConversationRef.current = result.conversationId;
        navigate(`/chat/${result.conversationId}`, { replace: true });
      }
      conversationsApi.list().then((response) => setConversations(response.data.conversations)).catch(() => {});
    } catch (requestError) {
      if (requestError.name !== 'AbortError') {
        setError(requestError.message || 'The answer could not be completed. Please try again.');
        setMessages((current) => removeFailedStreamExchange(current, { userId, assistantId }));
      }
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
      sendingRef.current = false;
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
          {loadingSidebar ? <Loading label="Loading history" /> : <ConversationList conversations={conversations} activeId={conversationId} onDelete={deleteConversation} onRename={renameConversation} onPin={pinConversation} />}
        </div>
        <div className="history-library-link"><Link to="/"><Icon name="home" size={16} /><span>Workspace overview</span><Icon name="arrow" size={14} /></Link><Link to="/documents"><Icon name="files" size={16} /><span>Browse your documents</span><Icon name="arrow" size={14} /></Link></div>
      </aside>

      <section className="chat-workspace">
        <header className="chat-workspace-header">
          <div><button className="mobile-history-toggle icon-button" onClick={() => setHistoryOpen((open) => !open)} aria-label="Show conversation history"><Icon name="chat" size={17} /></button><span className="chat-header-mark"><AssistantMark size={16} /></span><span>{conversationId ? conversations.find((item) => item._id === conversationId)?.title || 'Conversation' : 'Ask your documents'}</span></div>
          <div className="chat-header-context"><span className="context-dot" /> Grounded in your sources</div>
        </header>
        {dataError && <div className="chat-data-error"><Notice>{dataError}</Notice></div>}

        <div ref={scrollAreaRef} onScroll={(event) => { const element = event.currentTarget; shouldAutoScrollRef.current = element.scrollHeight - element.scrollTop - element.clientHeight < 140; }} className={`chat-scroll-area${messages.length ? ' has-messages' : ''}`}>
          {loadingMessages ? <Loading label="Opening conversation" /> : messages.length ? (
            <div className="message-thread">{messages.map((message) => <ChatMessage key={message._id} message={message} />)}</div>
          ) : (
            <div className="chat-welcome">
              <div className="welcome-icon"><AssistantMark size={24} /></div>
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
            <textarea value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={8000} rows={2} aria-label="Ask a question" placeholder={readyDocuments.length ? 'Ask anything about your documents…' : 'Add a processed PDF to start asking'} disabled={sending || (!readyDocuments.length && !conversationId)} onKeyDown={(event) => handleComposerKeyDown(event, { question, sending, submit: () => event.currentTarget.form.requestSubmit() })} />
            <div className="composer-footer">
              <div className="document-picker-wrap">
                <button className="source-picker" type="button" onClick={() => setPickerOpen((open) => !open)} disabled={Boolean(conversationId) || !readyDocuments.length} aria-expanded={pickerOpen}><Icon name="files" size={15} /><span>{conversationId ? `${selectedDocumentIds.length} selected source${selectedDocumentIds.length === 1 ? '' : 's'}` : selectedDocumentIds.length === readyDocuments.length && readyDocuments.length ? 'All ready documents' : `${selectedDocumentIds.length} of ${readyDocuments.length} sources`}</span><Icon name="chevron" size={14} /></button>
                {pickerOpen && !conversationId && <div className="source-picker-menu"><div className="source-picker-title"><strong>Use these documents</strong><span>{selectedDocumentIds.length} of 25 max</span></div>{readyDocuments.map((document) => <label className="source-option" key={document._id}><input type="checkbox" checked={selectedDocumentIds.includes(document._id)} disabled={!selectedDocumentIds.includes(document._id) && selectedDocumentIds.length >= 25} onChange={() => selectDocument(document._id)} /><span>{document.title || document.originalname}</span></label>)}<button type="button" className="source-picker-done" onClick={() => setPickerOpen(false)}>Done</button></div>}
              </div>
              <div className="composer-submit-side"><span>Enter to send · Shift + Enter for a new line</span><button className="send-button" type="submit" disabled={sending || !question.trim() || (!conversationId && !selectedDocumentIds.length)} aria-label="Send question">{sending ? <span className="button-spinner" /> : <Icon name="send" size={17} />}</button></div>
            </div>
          </form>
          <p className="composer-disclaimer">Answers are generated from selected documents. Check the cited excerpts for context.</p>
        </div>
      </section>
      {deleteCandidate && <div className="conversation-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) cancelConversationDeletion({ deleting, onCancel: () => setDeleteCandidate(null) }); }}>
        <section className="conversation-dialog" role="alertdialog" aria-modal="true" aria-labelledby="conversation-delete-title" aria-describedby="conversation-delete-description">
          <p className="eyebrow">DELETE CONVERSATION</p>
          <h2 id="conversation-delete-title">Delete this conversation?</h2>
          <p id="conversation-delete-description">“{deleteCandidate.title || 'Untitled conversation'}” and its chat history will be deleted.</p>
          {dataError && <Notice>{dataError}</Notice>}
          <div className="conversation-dialog-actions">
            <button ref={cancelDeleteRef} className="button button-secondary" type="button" disabled={deleting} onClick={() => cancelConversationDeletion({ deleting, onCancel: () => setDeleteCandidate(null) })}>Cancel</button>
            <button className="button conversation-dialog-delete" type="button" disabled={deleting} onClick={confirmDeleteConversation}>{deleting ? 'Deleting…' : 'Delete'}</button>
          </div>
        </section>
      </div>}
    </div>
  );
}
