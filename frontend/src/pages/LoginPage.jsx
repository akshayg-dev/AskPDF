import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { Notice } from '../components/ui/Feedback.jsx';
import { Icon } from '../components/Icon.jsx';
import { AssistantMark } from '../components/chat/AssistantMark.js';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login({ email: form.email, password: form.password });
      navigate(location.state?.from?.pathname || '/', { replace: true });
    } catch (requestError) {
      setError(requestError.message || 'We could not sign you in. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-top"><Link to="/login" className="brand"><span className="brand-mark"><AssistantMark size={18} /></span><span>ask<span className="brand-light">pdf</span></span></Link><span className="auth-top-note">Document intelligence, made clear.</span></div>
      <section className="auth-card">
        <div className="auth-card-icon"><Icon name="files" size={20} /></div>
        <p className="eyebrow">WELCOME BACK</p>
        <h1>Your documents,<br />within reach.</h1>
        <p className="auth-intro">Sign in to continue where your reading left off.</p>
        <Notice tone="success">{location.state?.notice}</Notice>
        <Notice>{error}</Notice>
        <form className="auth-form" onSubmit={submit}>
          <label>Email address<input type="email" name="email" autoComplete="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="you@company.com" /></label>
          <label>Password<input type="password" name="password" autoComplete="current-password" required value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="Enter your password" /></label>
          <button className="button button-primary button-wide" type="submit" disabled={busy}>{busy ? <><span className="button-spinner" /> Signing in…</> : <>Sign in <Icon name="arrow" size={17} /></>}</button>
        </form>
        <p className="auth-switch">New to AskPDF? <Link to="/register">Create an account</Link></p>
      </section>
      <footer className="auth-footer"><span>Private by design</span><span>·</span><span>Answers grounded in your sources</span></footer>
    </main>
  );
}
