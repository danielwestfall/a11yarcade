import React, { useState, useEffect, useRef } from 'react';
import { Bug, X, Send, CheckCircle2, ExternalLink, Download, ClipboardList } from 'lucide-react';
import { apiUrl } from '../utils/api';
import { soundManager } from '../utils/sound';

const CATEGORIES = [
  { id: 'BUG', label: '🐛 Bug Report' },
  { id: 'A11Y', label: '♿ A11y / Contrast' },
  { id: 'IDEA', label: '💡 Feature Idea' },
  { id: 'CONTENT', label: '📝 Question / BoK' }
];

const GITHUB_NEW_ISSUE_URL = 'https://github.com/danielwestfall/a11yarcade/issues/new';

export default function FeedbackModal({ activeTab, soloSubMode, preferences }) {
  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState('FORM'); // 'FORM' | 'LOG'
  const [category, setCategory] = useState('BUG');
  const [message, setMessage] = useState('');
  const [reporter, setReporter] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [submittedReport, setSubmittedReport] = useState(null);
  const [reports, setReports] = useState([]);
  const [loadingLog, setLoadingLog] = useState(false);

  const textareaRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    setTimeout(() => textareaRef.current?.focus(), 40);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const fetchLog = async () => {
    setLoadingLog(true);
    try {
      const res = await fetch(apiUrl('/api/feedback'));
      const data = await res.json();
      setReports(Array.isArray(data.reports) ? data.reports : []);
    } catch {
      setReports([]);
    } finally {
      setLoadingLog(false);
    }
  };

  const handleOpen = () => {
    try { soundManager.playClick(); } catch {}
    setError('');
    setSubmittedReport(null);
    setView('FORM');
    setIsOpen(true);
  };

  const buildContext = () => {
    let prefs = preferences;
    if (!prefs) {
      try {
        prefs = JSON.parse(localStorage.getItem('a11yarcade_preferences') || '{}');
      } catch {
        prefs = {};
      }
    }
    return {
      tab: activeTab || 'LIVE',
      subMode: soloSubMode || '',
      theme: prefs?.theme || 'dark',
      skin: prefs?.skin || 'arcade',
      fontScale: prefs?.fontScale || 100,
      viewport: typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '',
      url: typeof window !== 'undefined' ? window.location.href : ''
    };
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (message.trim().length < 4) {
      setError('Please describe the issue or feedback (at least 4 characters).');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(apiUrl('/api/feedback'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          message: message.trim(),
          reporter: reporter.trim(),
          context: buildContext()
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || 'Could not submit report. Please try again.');
      } else {
        setSubmittedReport(data.report);
        setMessage('');
        try { soundManager.playCorrect(); } catch {}
      }
    } catch {
      setError('Network error submitting feedback. You can still open a GitHub Issue below.');
    } finally {
      setSubmitting(false);
    }
  };

  const buildGitHubIssueUrl = (reportObj) => {
    const r = reportObj || { category, reporter: reporter || 'Anonymous', message, context: buildContext() };
    const cleanMsg = String(r.message || '').trim();
    const prefix = `[${r.category}]`;
    const withoutDup = cleanMsg.toUpperCase().startsWith(prefix.toUpperCase())
      ? cleanMsg.slice(prefix.length).trim()
      : cleanMsg;
    const shortTitle = withoutDup.length > 68
      ? `${withoutDup.slice(0, 68).replace(/\s+\S*$/, '')}...`
      : withoutDup;
    const title = `${prefix} ${shortTitle || 'Feedback'}`;
    const body = [
      `**Category:** ${r.category}`,
      `**Reporter:** ${r.reporter || 'Anonymous'}`,
      '',
      '### Description',
      r.message || '',
      '',
      '### Auto-Captured Context',
      `- **Tab / Mode:** ${r.context?.tab || 'N/A'}${r.context?.subMode ? ` (${r.context.subMode})` : ''}`,
      `- **Theme / Skin:** ${r.context?.theme || 'dark'} / ${r.context?.skin || 'arcade'}`,
      `- **Font Scale:** ${r.context?.fontScale || 100}%`,
      `- **Viewport:** ${r.context?.viewport || 'N/A'}`,
      `- **URL:** ${r.context?.url || 'N/A'}`
    ].join('\n');
    return `${GITHUB_NEW_ISSUE_URL}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  };

  const handleDownloadLog = () => {
    const blob = new Blob([JSON.stringify(reports, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `a11yarcade-feedback-log-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      {/* Always-available Floating Bug Report / Feedback Trigger */}
      <button
        type="button"
        onClick={handleOpen}
        aria-label="Report Bug or send feedback"
        style={{
          position: 'fixed',
          left: '1rem',
          bottom: '0.75rem',
          zIndex: 1800,
          minHeight: '44px',
          padding: '0.55rem 0.95rem',
          borderRadius: '999px',
          background: 'var(--bg-surface-elevated)',
          color: 'var(--text-primary)',
          border: '2px solid var(--arcade-cyan, #38bdf8)',
          boxShadow: '0 6px 20px rgba(0, 0, 0, 0.35)',
          fontFamily: "'Space Grotesk', sans-serif",
          fontWeight: 800,
          fontSize: '0.84rem',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.45rem'
        }}
      >
        <Bug size={16} color="#38bdf8" aria-hidden="true" />
        <span>Report Bug</span>
      </button>

      {isOpen && (
        <div
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsOpen(false);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2500,
            background: 'rgba(2, 6, 23, 0.78)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem'
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="feedback-modal-title"
            className="card"
            style={{
              width: '100%',
              maxWidth: '580px',
              maxHeight: '90vh',
              overflowY: 'auto',
              background: 'var(--bg-surface)',
              border: '2px solid var(--arcade-cyan, #38bdf8)',
              borderRadius: '12px',
              padding: '1.35rem 1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1rem'
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Bug size={20} color="var(--arcade-cyan, #38bdf8)" aria-hidden="true" />
                <h2 id="feedback-modal-title" style={{ margin: 0, fontSize: '1.2rem', fontWeight: 900, color: 'var(--text-primary)' }}>
                  Feedback &amp; Bug Reports
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close feedback modal"
                className="btn-secondary"
                style={{ minHeight: '38px', minWidth: '38px', padding: '0.35rem' }}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            {/* Mode Switcher: Submit vs View Log */}
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setView('FORM')}
                aria-pressed={view === 'FORM'}
                className={view === 'FORM' ? 'btn-primary' : 'btn-secondary'}
                style={{ flex: 1, minHeight: '40px', fontSize: '0.84rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}
              >
                <Send size={14} aria-hidden="true" /> Submit Report
              </button>
              <button
                type="button"
                onClick={() => {
                  setView('LOG');
                  fetchLog();
                }}
                aria-pressed={view === 'LOG'}
                className={view === 'LOG' ? 'btn-primary' : 'btn-secondary'}
                style={{ flex: 1, minHeight: '40px', fontSize: '0.84rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem' }}
              >
                <ClipboardList size={14} aria-hidden="true" /> View Saved Log
              </button>
            </div>

            {view === 'FORM' ? (
              submittedReport ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', padding: '0.75rem', borderRadius: '8px', background: 'var(--bg-surface-elevated)', border: '1px solid var(--arcade-green, #10b981)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--arcade-green, #10b981)', fontWeight: 900 }}>
                    <CheckCircle2 size={20} aria-hidden="true" />
                    <span>Report logged! Thank you for helping improve A11y Arcade.</span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    Saved to the server log (ID: <code>{submittedReport.id}</code>). You can also file it directly on GitHub Issues with one click:
                  </p>
                  <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <a
                      href={buildGitHubIssueUrl(submittedReport)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-primary"
                      style={{ minHeight: '42px', padding: '0.5rem 0.9rem', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.84rem' }}
                    >
                      <ExternalLink size={15} aria-hidden="true" /> Open as GitHub Issue
                    </a>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => setSubmittedReport(null)}
                      style={{ minHeight: '42px', padding: '0.5rem 0.9rem', fontSize: '0.84rem' }}
                    >
                      Send Another
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                  <div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
                      Category:
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(125px, 1fr))', gap: '0.45rem' }}>
                      {CATEGORIES.map((c) => {
                        const active = category === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setCategory(c.id)}
                            style={{
                              minHeight: '40px',
                              padding: '0.4rem 0.6rem',
                              borderRadius: '8px',
                              background: active ? 'var(--arcade-cyan, #38bdf8)' : 'var(--bg-surface-elevated)',
                              color: active ? 'var(--on-arcade-cyan, #090d16)' : 'var(--text-primary)',
                              border: `2px solid ${active ? 'var(--arcade-cyan, #38bdf8)' : 'var(--border-color)'}`,
                              fontWeight: 800,
                              fontSize: '0.78rem',
                              cursor: 'pointer'
                            }}
                          >
                            {c.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="feedback-message-input" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '0.35rem' }}>
                      What happened or what would you like improved?
                    </label>
                    <textarea
                      ref={textareaRef}
                      id="feedback-message-input"
                      rows={4}
                      maxLength={2000}
                      required
                      className="input-field"
                      placeholder="Describe the bug, contrast issue, or suggestion..."
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      style={{ width: '100%', resize: 'vertical' }}
                    />
                  </div>

                  <div>
                    <label htmlFor="feedback-reporter-input" style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                      Your Name / Handle (Optional):
                    </label>
                    <input
                      id="feedback-reporter-input"
                      type="text"
                      maxLength={80}
                      className="input-field"
                      placeholder="e.g. Daniel or Anonymous"
                      value={reporter}
                      onChange={(e) => setReporter(e.target.value)}
                      style={{ width: '100%' }}
                    />
                  </div>

                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', background: 'var(--bg-surface-elevated)', padding: '0.5rem 0.7rem', borderRadius: '6px', border: '1px solid var(--border-color)' }}>
                    <strong>Auto-captured context:</strong> {activeTab}{soloSubMode ? ` / ${soloSubMode}` : ''} • {preferences?.theme || 'dark'} / {preferences?.skin || 'arcade'} • {preferences?.fontScale || 100}% zoom
                  </div>

                  {error && (
                    <div role="alert" style={{ fontSize: '0.82rem', fontWeight: 700, color: '#ef4444' }}>
                      {error}
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <a
                      href={buildGitHubIssueUrl()}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ fontSize: '0.78rem', color: 'var(--arcade-cyan)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                    >
                      <ExternalLink size={13} aria-hidden="true" /> Open directly on GitHub
                    </a>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="btn-primary"
                      style={{ minHeight: '44px', padding: '0.55rem 1.25rem', display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
                    >
                      <Send size={15} aria-hidden="true" />
                      <span>{submitting ? 'Sending...' : 'Submit Report'}</span>
                    </button>
                  </div>
                </form>
              )
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-secondary)' }}>
                    {loadingLog ? 'Loading log...' : `${reports.length} logged report(s)`}
                  </span>
                  {reports.length > 0 && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={handleDownloadLog}
                      style={{ minHeight: '36px', padding: '0.3rem 0.7rem', fontSize: '0.78rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                    >
                      <Download size={14} aria-hidden="true" /> Export JSON
                    </button>
                  )}
                </div>

                {!loadingLog && reports.length === 0 ? (
                  <p style={{ margin: '0.5rem 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                    No reports logged yet. Submitted reports are stored in <code>data/feedback_log.json</code> and accessible at <code>/api/feedback</code>.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', maxHeight: '340px', overflowY: 'auto' }}>
                    {reports.map((r) => (
                      <div key={r.id} style={{ padding: '0.75rem', borderRadius: '8px', background: 'var(--bg-surface-elevated)', border: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', fontSize: '0.74rem' }}>
                          <strong style={{ color: 'var(--arcade-cyan)' }}>[{r.category}] {r.reporter}</strong>
                          <span style={{ color: 'var(--text-muted)', fontFamily: "'Space Mono', monospace" }}>
                            {new Date(r.timestamp).toLocaleString()}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.85rem', color: 'var(--text-primary)', lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>
                          {r.message}
                        </div>
                        {r.context?.tab && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: "'Space Mono', monospace" }}>
                            {r.context.tab}{r.context.subMode ? `/${r.context.subMode}` : ''} • {r.context.theme}/{r.context.skin} • {r.context.fontScale}% • {r.context.viewport}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
