import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownWideNarrow, ArrowLeft, ArrowRight, BookOpen, CalendarDays, Check, ChevronDown, CircleHelp, Clock3, Edit3, LayoutDashboard, Maximize2, Menu, Pause, Pin, Play, Plus, Search, SlidersHorizontal, Sparkles, Trash2, X } from 'lucide-react'

const departments = ['All departments', 'Computer Science and Engineering', 'AI-ML', 'Data Science', 'Electronics and Communication Engineering', 'Electrical and Computer Engineering', 'Mechanical Engineering', 'Civil Engineering', 'Information Technology', 'Student Affairs']
const categories = ['Academic', 'Events', 'Examination', 'Scholarship', 'General']
const displayDepartment = new URLSearchParams(window.location.search).get('display')
const displayMode = displayDepartment !== null
const selectedDisplayDepartment = departments.slice(1).find(item => item.toLowerCase() === displayDepartment?.trim().toLowerCase()) || null
const today = () => new Date().toLocaleDateString('en-CA')
function prettyDate(date) { return new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) }
function daysUntil(date) {
  if (!date) return null
  const [year, month, day] = date.split('-').map(Number)
  const [todayYear, todayMonth, todayDay] = today().split('-').map(Number)
  return Math.round((Date.UTC(year, month - 1, day) - Date.UTC(todayYear, todayMonth - 1, todayDay)) / 86400000)
}
function categoryClass(category = '') { return category.toLowerCase().replaceAll(' ', '-') }

function App() {
  const [notices, setNotices] = useState([])
  const [query, setQuery] = useState('')
  const [department, setDepartment] = useState(displayMode ? selectedDisplayDepartment || displayDepartment : 'All departments')
  const [category, setCategory] = useState('All categories')
  const [sort, setSort] = useState('Newest first')
  const [admin, setAdmin] = useState(false)
  const [authenticated, setAuthenticated] = useState(false)
  const [setupNeeded, setSetupNeeded] = useState(false)
  const [authModal, setAuthModal] = useState(false)
  const [authForm, setAuthForm] = useState({ username: '', password: '' })
  const [authError, setAuthError] = useState('')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [appError, setAppError] = useState('')
  const [modal, setModal] = useState(null)
  const [mobileMenu, setMobileMenu] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [displayIndex, setDisplayIndex] = useState(0)
  const [displayPaused, setDisplayPaused] = useState(false)
  const searchRef = useRef(null)
  const [form, setForm] = useState({ title: '', details: '', department: departments[1], category: 'Academic', expiryDate: '', pinned: false })

  const refreshNotices = async () => {
    const response = await fetch('/api/notices')
    if (!response.ok) throw new Error('Could not load notices. Start the notice board server and refresh.')
    setNotices(await response.json())
  }
  useEffect(() => {
    Promise.all([fetch('/api/status').then(r => r.json()), refreshNotices()])
      .then(([status]) => { setSetupNeeded(!status.initialized); setAuthenticated(status.authenticated); setAdmin(!displayMode && status.authenticated) })
      .catch(error => setAppError(error.message))
      .finally(() => setLoading(false))
  }, [])
  useEffect(() => {
    if (!displayMode) return
    const timer = window.setInterval(() => refreshNotices().catch(error => setAppError(error.message)), 60000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    const onKeyDown = event => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); searchRef.current?.focus() }
      if (event.key === 'Escape') { setModal(null); setAuthModal(false); setHelpOpen(false); setMobileMenu(false) }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const activeNotices = useMemo(() => notices.filter(n => !n.expiryDate || n.expiryDate >= today()), [notices])
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return activeNotices.filter(n => (department === 'All departments' || n.department === department) && (category === 'All categories' || n.category === category) && (!needle || `${n.title} ${n.details} ${n.department} ${n.category}`.toLowerCase().includes(needle)))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (sort === 'Newest first' ? b.datePosted.localeCompare(a.datePosted) : a.datePosted.localeCompare(b.datePosted)))
  }, [activeNotices, query, department, category, sort])
  useEffect(() => { setDisplayIndex(0) }, [department, category, query, visible.length])
  useEffect(() => {
    if (!displayMode || displayPaused || visible.length < 2) return
    const timer = window.setInterval(() => setDisplayIndex(index => (index + 1) % visible.length), 12000)
    return () => window.clearInterval(timer)
  }, [displayMode, displayPaused, visible.length])
  const resetForm = () => setForm({ title: '', details: '', department: departments[1], category: 'Academic', expiryDate: '', pinned: false })
  const openNew = () => { resetForm(); setModal({ mode: 'new' }) }
  const openEdit = notice => { setForm({ title: notice.title, details: notice.details, department: notice.department, category: notice.category, expiryDate: notice.expiryDate || '', pinned: Boolean(notice.pinned) }); setModal({ mode: 'edit', id: notice.id }) }
  const saveNotice = async event => {
    event.preventDefault()
    const cleanForm = { ...form, title: form.title.trim(), details: form.details.trim() }
    if (!cleanForm.title || !cleanForm.details) return
    setBusy(true)
    try {
      const response = await fetch(modal.mode === 'edit' ? `/api/notices/${modal.id}` : '/api/notices', { method: modal.mode === 'edit' ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cleanForm) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not save this notice.')
      await refreshNotices(); setModal(null); setAppError('')
    } catch (error) { setAppError(error.message) } finally { setBusy(false) }
  }
  const removeNotice = async id => { if (window.confirm('Delete this notice? This can’t be undone.')) { try { const response = await fetch(`/api/notices/${id}`, { method: 'DELETE' }); if (!response.ok) throw new Error('Could not delete this notice.'); await refreshNotices() } catch (error) { setAppError(error.message) } } }
  const submitAuth = async event => {
    event.preventDefault(); setBusy(true); setAuthError('')
    try {
      const response = await fetch(setupNeeded ? '/api/setup' : '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(authForm) })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Sign in failed.')
      setAuthenticated(true); setAdmin(true); setSetupNeeded(false); setAuthModal(false); setAuthForm({ username: '', password: '' }); await refreshNotices()
    } catch (error) { setAuthError(error.message) } finally { setBusy(false) }
  }
  const switchAdmin = async () => {
    if (!authenticated) { setAuthError(''); setAuthModal(true); return }
    if (admin) { await fetch('/api/logout', { method: 'POST' }); setAuthenticated(false); setAdmin(false) }
    else { setAdmin(true) }
  }
  const clearFilters = () => { setQuery(''); setDepartment('All departments'); setCategory('All categories'); setSort('Newest first') }

  return <div className={`app-shell ${displayMode ? 'display-mode' : ''}`}>
    {displayMode && <header className="display-header"><div className="display-brand"><img src="/abeslogo.webp" alt="" /><div><span>ABES ENGINEERING COLLEGE</span><h1>{selectedDisplayDepartment || 'Department'} <span>Notice Board</span></h1></div></div><div className="display-meta"><span><i /> Live updates · refreshes every minute</span><button className="display-fullscreen" onClick={() => document.documentElement.requestFullscreen?.()}><Maximize2 size={16} /> Full screen</button></div></header>}
    <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>
      <div className="brand"><div className="brand-mark"><img src="/abeslogo.webp" alt="ABES Engineering College crest" /></div><div><strong>ABES</strong><span>ENGINEERING COLLEGE</span></div><button className="icon-btn sidebar-close" onClick={() => setMobileMenu(false)} aria-label="Close menu"><X size={18} /></button></div>
      <div className="side-label">CAMPUS</div>
      <button className={`nav-item ${!admin ? 'selected' : ''}`} onClick={() => { setAdmin(false); setMobileMenu(false) }}><LayoutDashboard size={18} />Notice board</button>
      {admin && <button className="nav-item selected" onClick={() => setMobileMenu(false)}><BookOpen size={18} />Manage notices</button>}
      <div className="side-bottom"><div className="help-card"><div className="help-icon"><CircleHelp size={17} /></div><strong>Need a hand?</strong><p>Find tips for browsing notices and setting up a department TV display.</p><button className="help-contact" onClick={() => setHelpOpen(true)}>Open portal help <ArrowRight size={13} /></button></div><div className="profile"><div className="avatar">AB</div><div className="profile-copy"><strong>ABES Engineering College</strong><span>{admin ? 'Administrator demo' : 'Campus community'}</span></div><ChevronDown size={16} className="profile-chevron" /></div></div>
    </aside>
    {mobileMenu && <button className="scrim" onClick={() => setMobileMenu(false)} aria-label="Close menu" />}
    <main className="main-area">
      <header className="topbar"><button className="icon-btn menu-toggle" onClick={() => setMobileMenu(true)} aria-label="Open menu"><Menu size={20} /></button><div className="breadcrumb">Campus <span>/</span> <strong>{admin ? 'Manage notices' : 'Notice board'}</strong></div><div className="top-actions"><span className="live-indicator"><i /> Live board</span><div className="top-avatar" aria-label="ABES">AB</div></div></header>
      <section className="page-content">
        <div className="hero-row"><div><div className="eyebrow"><Sparkles size={14} /> YOUR CAMPUS, IN THE KNOW</div><h1>{admin ? 'Manage notices' : 'The campus notice board'}</h1><p className="intro">{admin ? 'Keep your campus community up to date.' : 'Everything happening across ABES, all in one place.'}</p></div>{admin && <button className="primary-btn" onClick={openNew}><Plus size={17} /> New notice</button>}</div>
        {admin && <p className="demo-note">Signed in as administrator · Changes are saved to the SQLite database.</p>}
        {appError && <div className="app-error" role="alert">{appError}</div>}
        <div className="stats-row"><div className="stat-card"><div className="stat-icon blue"><LayoutDashboard size={17} /></div><div><strong>{activeNotices.length}</strong><span>Active notices</span></div></div><div className="stat-card"><div className="stat-icon gold"><Pin size={17} /></div><div><strong>{activeNotices.filter(n => n.pinned).length}</strong><span>Pinned for you</span></div></div><div className="stat-card"><div className="stat-icon mint"><CalendarDays size={17} /></div><div><strong>{new Set(activeNotices.map(n => n.department)).size}</strong><span>Departments</span></div></div><div className="stats-note"><span className="note-check"><Check size={13} /></span> Up to date <span className="note-dot">·</span> Updated just now</div></div>
        <div className="board-heading"><div><h2>{admin ? 'All notices' : 'Latest announcements'}</h2><p>{admin ? 'Create and maintain your campus announcements.' : 'The latest news and updates from around campus.'}</p></div><div className="heading-count">{visible.length} <span>{visible.length === 1 ? 'notice' : 'notices'}</span></div></div>
        <div className="filter-bar"><label className="search-box"><Search size={17} /><input ref={searchRef} value={query} onChange={e => setQuery(e.target.value)} placeholder="Search notices..." aria-label="Search notices" /><kbd>Ctrl K</kbd></label><span className="filter-divider" /><label className="select-wrap"><SlidersHorizontal size={15} /><select aria-label="Filter by department" value={department} onChange={e => setDepartment(e.target.value)}>{departments.map(d => <option key={d}>{d}</option>)}</select><ChevronDown size={14} /></label><label className="select-wrap category-filter"><select aria-label="Filter by category" value={category} onChange={e => setCategory(e.target.value)}><option>All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</select><ChevronDown size={14} /></label><label className="select-wrap sort-wrap"><ArrowDownWideNarrow size={15} /><select aria-label="Sort notices" value={sort} onChange={e => setSort(e.target.value)}><option>Newest first</option><option>Oldest first</option></select><ChevronDown size={14} /></label></div>
        <div className="notice-list">{loading ? <div className="empty-state"><h3>Loading notices…</h3></div> : visible.length ? visible.filter((_, index) => !displayMode || index === displayIndex).map(notice => { const remaining = daysUntil(notice.expiryDate); return <article className="notice-card" key={notice.id}><div className="notice-main"><div className="notice-meta"><span className={`category-pill ${categoryClass(notice.category)}`}>{notice.category}</span>{notice.pinned && <span className="pinned-pill"><Pin size={11} fill="currentColor" /> Pinned</span>}{remaining !== null && remaining <= 3 && <span className="deadline-pill">{remaining === 0 ? 'Due today' : `Due in ${remaining} day${remaining === 1 ? '' : 's'}`}</span>}<span className="meta-dot">·</span><span className="dept-name">{notice.department}</span></div><h3>{notice.title}</h3><p className="notice-details">{notice.details}</p><div className="notice-footer"><span><CalendarDays size={14} /> Posted {prettyDate(notice.datePosted)}</span>{notice.expiryDate && <span><Clock3 size={14} /> Expires {prettyDate(notice.expiryDate)}</span>}</div></div>{admin && <div className="notice-actions"><button className="action-btn" onClick={() => openEdit(notice)} aria-label={`Edit ${notice.title}`}><Edit3 size={15} /></button><button className="action-btn delete-action" onClick={() => removeNotice(notice.id)} aria-label={`Delete ${notice.title}`}><Trash2 size={15} /></button></div>}</article> }) : <div className="empty-state"><div className="empty-icon"><Search size={22} /></div><h3>No notices found</h3><p>Try a different search or adjust your filters.</p><button onClick={clearFilters}>Clear filters</button></div>}</div>
        {displayMode && !loading && visible.length > 0 && <div className="display-controls"><button onClick={() => setDisplayIndex(index => (index - 1 + visible.length) % visible.length)} aria-label="Previous notice"><ArrowLeft size={17} /> Previous</button><span>Notice {displayIndex + 1} of {visible.length}<span className="display-progress"><i style={{ animationPlayState: displayPaused ? 'paused' : 'running' }} /></span></span><button onClick={() => setDisplayPaused(value => !value)} aria-label={displayPaused ? 'Resume slideshow' : 'Pause slideshow'}>{displayPaused ? <Play size={16} /> : <Pause size={16} />}{displayPaused ? 'Resume' : 'Pause'}</button><button onClick={() => setDisplayIndex(index => (index + 1) % visible.length)} aria-label="Next notice">Next <ArrowRight size={17} /></button></div>}
        <footer className="page-footer"><div className="footer-credit"><strong>Developed &amp; Maintained By:</strong> Pratham Gupta · Pradhan Mahata · CSE-22<span>Full Stack Development Team</span><span>© 2026 ABESEC Ghaziabad. All Rights Reserved.</span></div></footer>
      </section>
    </main>
    {!displayMode && <button className="admin-switch" onClick={switchAdmin} aria-label={admin ? 'Sign out of administrator view' : 'Administrator sign in'}>{admin ? <LayoutDashboard size={14} /> : <Edit3 size={14} />}{admin ? 'Sign out' : 'Admin sign in'}</button>}
    {helpOpen && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setHelpOpen(false)}><section className="notice-modal portal-help" role="dialog" aria-modal="true" aria-labelledby="help-title"><div className="modal-head"><div><span className="modal-kicker">ABES NOTICE BOARD</span><h2 id="help-title">Portal help</h2></div><button type="button" className="icon-btn" onClick={() => setHelpOpen(false)} aria-label="Close help"><X size={19} /></button></div><div className="help-section"><h3>Find a notice</h3><p>Search by title, details, department, or category. Use the department and category menus to narrow the list. Press <kbd>Ctrl</kbd> + <kbd>K</kbd> to jump to search.</p></div><div className="help-section"><h3>Manage notices</h3><p>Choose <strong>Admin sign in</strong> to create or edit announcements. The first administrator account is set up from that sign-in window. Ask your notice board administrator if you need access.</p></div><div className="help-section"><h3>Show notices on a department TV</h3><p>After the portal is hosted on a computer reachable from the campus network, open its department display link on the TV browser. For example:</p><code className="help-url">http://&lt;server-address&gt;:8000/?display=Mechanical%20Engineering</code><p>The screen advances to another notice every 12 seconds and refreshes the list every minute. Use the controls to pause or skip notices. Select <strong>Full screen</strong> on the display page. Replace the department name in the link to set up another TV.</p></div><div className="help-tip"><CircleHelp size={16} /><span>The current demo server only accepts connections from its own computer. Campus IT or the project administrator must host it for TVs to connect.</span></div><div className="modal-actions"><button type="button" className="primary-btn" onClick={() => setHelpOpen(false)}>Got it</button></div></section></div>}
    {authModal && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setAuthModal(false)}><form className="notice-modal auth-modal" onSubmit={submitAuth}><div className="modal-head"><div><span className="modal-kicker">SECURE ADMIN ACCESS</span><h2>{setupNeeded ? 'Set up administrator' : 'Administrator sign in'}</h2></div><button type="button" className="icon-btn" onClick={() => setAuthModal(false)} aria-label="Close"><X size={19} /></button></div>{setupNeeded && <p className="auth-help">Create the first admin account for this notice board. Choose a password with at least 10 characters.</p>}<label className="field-label">Username<input required minLength="3" maxLength="40" autoComplete="username" value={authForm.username} onChange={e => setAuthForm({ ...authForm, username: e.target.value })} /></label><label className="field-label">Password<input required minLength={setupNeeded ? 10 : 1} type="password" autoComplete={setupNeeded ? 'new-password' : 'current-password'} value={authForm.password} onChange={e => setAuthForm({ ...authForm, password: e.target.value })} /></label>{authError && <p className="auth-error" role="alert">{authError}</p>}<div className="modal-actions"><button type="button" className="secondary-btn" onClick={() => setAuthModal(false)}>Cancel</button><button disabled={busy} type="submit" className="primary-btn">{busy ? 'Please wait…' : setupNeeded ? 'Create admin account' : 'Sign in'}</button></div></form></div>}
    {modal && <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && setModal(null)}><form className="notice-modal" onSubmit={saveNotice}><div className="modal-head"><div><span className="modal-kicker">NOTICE BOARD</span><h2>{modal.mode === 'edit' ? 'Edit notice' : 'Create a notice'}</h2></div><button type="button" className="icon-btn" onClick={() => setModal(null)} aria-label="Close"><X size={19} /></button></div><label className="field-label">Notice title<input required maxLength="100" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="e.g. Guest lecture this Thursday" /></label><label className="field-label">Details<textarea required maxLength="2000" rows="4" value={form.details} onChange={e => setForm({ ...form, details: e.target.value })} placeholder="Share the important details with your campus..." /></label><div className="field-grid"><label className="field-label">Department<select required value={form.department} onChange={e => setForm({ ...form, department: e.target.value })}>{departments.slice(1).map(d => <option key={d}>{d}</option>)}</select></label><label className="field-label">Category<select required value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{categories.map(c => <option key={c}>{c}</option>)}</select></label></div><label className="field-label expiry-field">Expiry date <span className="optional">OPTIONAL</span><input type="date" min={today()} value={form.expiryDate} onChange={e => setForm({ ...form, expiryDate: e.target.value })} /></label><label className="pin-toggle"><input type="checkbox" checked={form.pinned} onChange={e => setForm({ ...form, pinned: e.target.checked })} /><span className="fake-checkbox"><Check size={13} /></span><span><strong>Pin this notice</strong><small>Keep it at the top of the board</small></span><Pin size={16} className="pin-toggle-icon" /></label><div className="modal-actions"><button type="button" className="secondary-btn" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="primary-btn"><Check size={16} />{modal.mode === 'edit' ? 'Save changes' : 'Publish notice'}</button></div></form></div>}
  </div>
}

export default App
