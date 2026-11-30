import { useEffect, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'

const statuses = ['new', 'contacted', 'qualified', 'closed'] as const
type Status = typeof statuses[number]
type Lead = {
  id: string; name: string; email: string; message: string
  status: Status; owner: string | null; version: number; createdAt: string
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options)
  if (!response.ok) {
    const problem = await response.json().catch(() => null)
    throw new Error(problem?.detail ?? 'The request failed. Please try again.')
  }
  return response.json()
}

const json = (method: string, body: unknown) => ({
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})
const title = (status: Status) => status[0]?.toUpperCase() + status.slice(1)

function LeadEditor({ lead, onSave }: { lead: Lead; onSave: (lead: Lead) => void }) {
  const [owner, setOwner] = useState(lead.owner ?? '')
  const [status, setStatus] = useState(lead.status)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      onSave(await request<Lead>('/api/leads/' + lead.id, json('PUT', { owner, status, version: lead.version })))
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return <details className="lead">
    <summary>
      <span className="lead-name"><strong>{lead.name}</strong><small>{lead.email}</small></span>
      <span className={'status ' + lead.status}>{title(lead.status)}</span>
      <span className="owner">{lead.owner || 'Unassigned'}</span>
    </summary>
    <div className="lead-content">
      <p>{lead.message}</p>
      <small>Received {new Date(lead.createdAt).toLocaleString()}</small>
      <form onSubmit={save} className="edit-form">
        <label>Owner<input value={owner} onChange={e => setOwner(e.target.value)} maxLength={80} /></label>
        <label>Status<select value={status} onChange={e => setStatus(e.target.value as Status)}>
          {statuses.map(item => <option value={item} key={item}>{title(item)}</option>)}
        </select></label>
        <button disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  </details>
}

function App() {
  const [leads, setLeads] = useState<Lead[]>([])
  const [filter, setFilter] = useState<Status | 'all'>('all')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function refresh() {
    setLoading(true)
    setLoadError('')
    try {
      setLeads(await request<Lead[]>('/api/leads'))
    } catch (error) {
      setLoadError((error as Error).message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void refresh() }, [])

  async function capture(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const lead = await request<Lead>('/api/leads', json('POST', fields))
      setLeads(items => [lead, ...items.filter(item => item.id !== lead.id)].slice(0, 200))
      setFilter('all')
      setNotice('Inquiry added to the pipeline.')
      form.reset()
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const filtered = leads.filter(lead => filter === 'all' || lead.status === filter)

  return <>
    <header><div className="shell brand"><span className="brand-mark" aria-hidden="true">L</span> Lead management</div></header>
    <main className="shell">
      <div className="intro"><h1>Sales inquiries</h1><p>Capture new inquiries and track their follow-up.</p></div>
      <section className="metrics" aria-label="Pipeline totals">
        {statuses.map(status => <div key={status}><span>{title(status)}</span><strong>{leads.filter(lead => lead.status === status).length}</strong></div>)}
      </section>
      <div className="workspace">
        <section className="panel capture"><h2>New inquiry</h2>
          <form onSubmit={capture}>
            <label>Name<input name="name" minLength={2} maxLength={100} required autoComplete="name" /></label>
            <label>Email<input name="email" type="email" maxLength={254} required autoComplete="email" /></label>
            <label>Message<textarea name="message" rows={4} minLength={5} maxLength={2000} required /></label>
            <button disabled={busy}>{busy ? 'Adding…' : 'Add inquiry'}</button>
          </form>
          {notice && <p role="status" className="notice">{notice}</p>}
          {error && <p role="alert" className="error">{error}</p>}
        </section>
        <section className="panel">
          <div className="pipeline-heading"><h2>Pipeline</h2><button className="secondary" onClick={refresh} disabled={loading || busy}>Refresh</button></div>
          <label className="filter">Filter by status<select value={filter} onChange={e => setFilter(e.target.value as Status | 'all')}>
            <option value="all">All statuses</option>{statuses.map(status => <option key={status} value={status}>{title(status)}</option>)}
          </select></label>
          {loading && <p role="status">Loading inquiries…</p>}
          {loadError && <p role="alert" className="error">{loadError}</p>}
          {!loading && !loadError && filtered.length === 0 && <p className="empty">{leads.length ? 'No inquiries match this filter.' : 'Add an inquiry to start the pipeline.'}</p>}
          <div>{filtered.map(lead => <LeadEditor key={lead.id + ':' + lead.version} lead={lead} onSave={updated => setLeads(items => items.map(item => item.id === updated.id ? updated : item))} />)}</div>
        </section>
      </div>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
