import { useState } from 'react'
import { Link } from 'react-router-dom'
import { listCancellations, markRefundProcessed, markGuestNotified, REASONS, REFUND_METHODS } from '../lib/adminApi'
import { formatDate, peso } from '../lib/dates'
import { friendlyError } from '../lib/errors'
import { Loading, ErrorState, Empty, PageHeader, activityLabel, useLoad } from '../components/ui'

const ACTIONS = { reschedule: ['Rescheduled', 'badge-info'], refund: ['Cancelled with refund', 'badge-wait'], cancel: ['Cancelled', 'badge-bad'] }

// History of every reschedule, refund and cancellation. Staff start one from a booking's page;
// guests can also reschedule or cancel online ("by Guest (online)"). A guest's cancellation
// with money paid shows up in "To do" until the refund is sent.
export default function Cancellations({ admin }) {
  const [filter, setFilter] = useState('')
  const { data, error, loading, reload } = useLoad(() => listCancellations(admin), [])
  const rows = (data || []).filter((c) => !filter || (filter === 'todo' ? needsWork(c) : c.action === filter))
  const todo = (data || []).filter(needsWork).length

  return (
    <div>
      <PageHeader title="Requests" />
      <div className="tabs" role="tablist">
        {[['', 'All'], ['todo', `To do${todo ? ` (${todo})` : ''}`], ['reschedule', 'Reschedules'], ['refund', 'Refunds'], ['cancel', 'Cancellations']].map(([k, label]) => (
          <button key={k} role="tab" aria-selected={filter === k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{label}</button>
        ))}
      </div>
      {error && <ErrorState message={error} onRetry={reload} />}
      {loading && <Loading />}
      {data && rows.length === 0 && <Empty text={filter === 'todo' ? 'Nothing left to do.' : 'Nothing here yet.'} />}
      {rows.length > 0 && (
        <div className="stack">
          {rows.map((c) => <Row key={c.id} admin={admin} c={c} onDone={reload} />)}
        </div>
      )}
    </div>
  )
}

function needsWork(c) {
  return (c.action === 'refund' && c.refund_status === 'pending') || !c.guest_notified_at
}

function Row({ admin, c, onDone }) {
  const [error, setError] = useState('')
  // how the refund was sent (starts on what the guest asked for, if they cancelled online)
  const [method, setMethod] = useState(c.refund_method || c.refund_to_method || '')
  const [label, cls] = ACTIONS[c.action]
  async function run(fn) {
    setError('')
    try { await fn(); onDone() } catch (e) { setError(friendlyError(e)) }
  }
  return (
    <article className="card">
      <div className="row-between">
        <div>
          <span className={'badge ' + cls}>{label}</span>{' '}
          <Link to={`/bookings/${c.booking.id}`}><strong>{c.booking.guest_name}</strong></Link>
          <span className="muted"> · {activityLabel(c.activity)} · <span className="mono">{c.booking.reference_number}</span></span>
        </div>
        <span className="hint">{new Date(c.created_at).toLocaleDateString('en-PH', { dateStyle: 'medium' })} · by {c.processed_by_name}</span>
      </div>
      <dl className="facts compact">
        <dt>Reason</dt><dd>{REASONS[c.reason_category]}{c.reason_details ? ` · ${c.reason_details}` : ''}</dd>
        <dt>Date</dt><dd>{c.action === 'reschedule' ? `${formatDate(c.original_visit_date)} → ${formatDate(c.new_visit_date)}` : formatDate(c.original_visit_date)}</dd>
        {c.action === 'refund' && <><dt>Refund</dt><dd>{peso(c.refund_amount)}{c.refund_method ? ` by ${REFUND_METHODS[c.refund_method] || c.refund_method}` : ''} · {c.refund_status === 'processed' ? 'Refunded' : 'Not refunded yet'}</dd></>}
        {c.refund_to_account && <><dt>Send refund to</dt><dd><strong>{c.refund_to_method === 'maya' ? 'Maya' : 'GCash'} {c.refund_to_account}</strong>{c.refund_to_name && <> · account name: <strong>{c.refund_to_name}</strong></>} (from the guest)</dd></>}
        <dt>Customer updated</dt><dd>{!c.processed_by && c.action !== 'refund' ? 'Done by the guest online' : c.guest_notified_at ? new Date(c.guest_notified_at).toLocaleDateString('en-PH', { dateStyle: 'medium' }) : 'Not yet'}</dd>
      </dl>
      <div className="request-actions">
        {c.action === 'refund' && c.refund_status === 'pending' && (
          <span className="refund-sent">
            <select id={`refund-method-${c.id}`} value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Refunded by">
              <option value="">Refunded by…</option>
              {Object.entries(REFUND_METHODS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
            <button className="btn-quiet small" disabled={!method} onClick={() => run(() => markRefundProcessed(admin, c.id, method))}>Mark as refunded</button>
          </span>
        )}
        {!c.guest_notified_at && (
          <button className="btn-quiet small push-right" onClick={() => run(() => markGuestNotified(admin, c.id))}>Mark customer updated</button>
        )}
      </div>
      {error && <p className="error">{error}</p>}
    </article>
  )
}
