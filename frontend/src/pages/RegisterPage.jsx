import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '../context/AuthContext.jsx';
import { Notice } from '../components/ui/Feedback.jsx';
import { Icon } from '../components/Icon.jsx';
import { AssistantMark } from '../components/chat/AssistantMark.js';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    if (new TextEncoder().encode(form.password).length > 72) {
      setError('Use a password no longer than 72 UTF-8 bytes.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await register(form);
      navigate('/login', { replace: true, state: { notice: 'Your account is ready. Sign in to get started.' } });
    } catch (requestError) {
      setError(requestError.message || 'We could not create your account. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-page auth-page-register">
      <div className="auth-top"><Link to="/login" className="brand"><span className="brand-mark"><AssistantMark size={18} /></span><span>ask<span className="brand-light">pdf</span></span></Link><span className="auth-top-note">A quieter way to work with documents.</span></div>
      <section className="auth-card">
        <div className="auth-card-icon"><AssistantMark size={20} /></div>
        <p className="eyebrow">GET STARTED</p>
        <h1>Make more of<br />what you read.</h1>
        <p className="auth-intro">Create a private workspace for your PDFs.</p>
        <Notice>{error}</Notice>
        <form className="auth-form" onSubmit={submit}>
          <label>Your name<input name="name" autoComplete="name" required minLength={2} maxLength={80} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Name as you'd like it shown" /></label>
          <label>Email address<input type="email" name="email" autoComplete="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} placeholder="you@company.com" /></label>
          <label>Password<input type="password" name="password" autoComplete="new-password" required minLength={10} maxLength={128} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} placeholder="Create a strong password" /><span className="field-help">At least 10 characters, including a letter and a number. Maximum 72 UTF-8 bytes.</span></label>
          <button className="button button-primary button-wide" type="submit" disabled={busy}>{busy ? <><span className="button-spinner" /> Creating account…</> : <>Create account <Icon name="arrow" size={17} /></>}</button>
        </form>
        <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>
      </section>
      <footer className="auth-footer"><span>Private by design</span><span>·</span><span>Answers grounded in your sources</span></footer>
    </main>
  );
}
