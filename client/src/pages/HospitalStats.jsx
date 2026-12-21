import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import HospitalShell from '../components/HospitalShell.jsx'
import { api } from '../api.js'
import { useAuth } from '../auth.jsx'

const ACTION = {
  check_in: 'Marked as arrived',
  call: 'Called to the doctor',
  seen: 'Seen by the doctor',
  no_show: 'Marked as no-show',
  move_to_front: 'Moved to the front',
  late_arrival_requeued: 'Arrived late, back in queue',
  walk_in_registered: 'Walk-in logged',
  cancelled_by_clinic: 'Visit cancelled by hospital',
  day_cancelled: 'Rest of day cancelled',
  service_added: 'Service added',
  service_updated: 'Service changed',
  department_created: 'Department added',
  department_updated: 'Department changed',
  staff_created: 'Staff account added',
  clinic_settings_changed: 'Hospital rules changed',
  clinic_registered: 'Hospital registered',
  clinic_approved: 'Approved by ỌMA',
}
const time = (iso) => new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos' }).format(new Date(iso))
const mins = (n) => (n == null ? '—' : `${Math.round(n)} min`)

function Tile({ label, value, tone = 'text-ink', hint, className = '', open, onClick }) {
  return (
    <button type="button" onClick={onClick} aria-expanded={open}
      className={`cursor-pointer rounded-[22px] bg-white p-5 text-left font-[inherit] ring-1 transition ${open ? 'ring-2 ring-plum' : 'ring-line hover:ring-plum/40'} ${className}`}>
      <div className="flex items-center justify-between gap-2 text-sm font-semibold text-muted">
        {label}
        <span aria-hidden="true" className={`text-base leading-none transition ${open ? 'rotate-180 text-plum' : ''}`}>▾</span>
      </div>
      <div className={`mt-1 font-display text-[34px] font-extrabold leading-none ${tone}`}>{value}</div>
      {hint && <div className="mt-2 text-xs text-muted">{hint}</div>}
    </button>
  )
}

const LIST_TITLE = {
  seen: 'Bookings seen today', wait: 'How long each person waited', walkins: 'Walk-ins logged today',
  noshows: 'No-shows today', deposits: 'Deposits kept today',
}
const WALK_STATUS = { waiting: 'Waiting', seen: 'Seen', left: 'Went home' }

// The names behind a number box.
function NameList({ kind, day, onClose }) {
  const appts = day?.appointments ?? []
  const waitMin = (a) => Math.round((new Date(a.calledAt) - new Date(a.arrivedAt)) / 60_000)
  let rows = []
  if (kind === 'seen') rows = appts.filter((a) => a.status === 'seen').map((a) => [a.queueNumber, a.name, a.departmentName, a.calledAt && a.arrivedAt ? `waited ${waitMin(a)} min` : ''])
  if (kind === 'wait') rows = appts.filter((a) => a.calledAt && a.arrivedAt).sort((x, y) => waitMin(y) - waitMin(x)).map((a) => [a.queueNumber, a.name, a.departmentName, `${waitMin(a)} min`])
  if (kind === 'noshows') rows = appts.filter((a) => a.status === 'no_show').map((a) => [a.queueNumber, a.name, a.departmentName, `booked ${a.time}`])
  if (kind === 'deposits') rows = appts.filter((a) => a.depositStatus === 'forfeited').map((a) => [a.queueNumber, a.name, a.departmentName, a.status === 'no_show' ? '₦300 · no-show' : '₦300 · late cancel'])
  if (kind === 'walkins') {
    const names = new Map(appts.map((a) => [a.departmentId, a.departmentName]))
    rows = (day?.walkIns ?? []).map((w) => [`W${w.number}`, w.name, names.get(w.departmentId) ?? '', WALK_STATUS[w.status] ?? w.status])
  }
  return (
    <section className="rounded-[24px] bg-white p-5 ring-2 ring-plum">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="m-0 text-base font-bold">{LIST_TITLE[kind]}</h2>
        <button type="button" onClick={onClose} className="cursor-pointer rounded-xl border-0 bg-plum-tint px-3 py-1.5 text-sm font-semibold text-plum">Close</button>
      </div>
      {!day ? <div aria-hidden="true" className="h-16 animate-pulse rounded-2xl bg-[#efe7ec]" /> : rows.length === 0 ? (
        <p className="m-0 text-sm text-muted">Nobody yet.</p>
      ) : (
        <ul className="m-0 flex max-h-[360px] list-none flex-col divide-y divide-line overflow-y-auto p-0">
          {rows.map(([num, name, dept, extra], i) => (
            <li key={i} className="flex items-center gap-3 py-2.5 text-sm">
              <span className="w-10 shrink-0 font-display font-extrabold text-plum">{typeof num === 'number' ? `#${num}` : num}</span>
              <span className="min-w-0 flex-1"><b>{name}</b><span className="block text-xs text-muted">{dept}</span></span>
              <span className="shrink-0 text-right text-muted">{extra}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default function HospitalStats() {
  const { user, clinic, checking } = useAuth()
  const [stats, setStats] = useState(null)
  const [log, setLog] = useState(null)
  const [day, setDay] = useState(null)
  const [open, setOpen] = useState(null)
  const toggle = (k) => setOpen((o) => (o === k ? null : k))
  const [students, setStudents] = useState(null)
  const [error, setError] = useState(false)
  const isStaff = user && (user.role === 'manager' || user.role === 'staff')
  const isSchool = clinic?.type === 'school'

  useEffect(() => {
    if (!isStaff) return
    Promise.all([api('/staff/stats'), api('/staff/log'), api('/staff/today')])
      .then(([s, l, d]) => { setStats(s); setLog(l.entries); setDay(d) })
      .catch(() => setError(true))
  }, [isStaff])
  useEffect(() => { if (isStaff && isSchool) api('/staff/noshows').then((d) => setStudents(d.students)).catch(() => {}) }, [isStaff, isSchool])

  if (checking) return null
  if (!isStaff) return <Navigate to="/hospital/login" replace />

  const tot = stats?.totals
  return (
    <HospitalShell>
      <div className="flex flex-col gap-5">
        <div>
          <p className="m-0 text-sm text-muted">{new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Lagos' }).format(new Date())}</p>
          <h1 className="m-0 text-[28px] font-extrabold leading-tight">Today’s numbers</h1>
        </div>

        {error && <p role="alert" className="m-0 text-muted">Could not load today’s numbers. Check the connection.</p>}
        {!stats && !error && <div aria-hidden="true" className="h-40 animate-pulse rounded-[24px] bg-[#efe7ec]" />}

        {stats && (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Tile label="Bookings seen" value={tot?.patientsSeen ?? 0} tone="text-plum" open={open === 'seen'} onClick={() => toggle('seen')} />
              <Tile label="Average wait" value={mins(tot?.averageWaitMinutes)} hint="From arriving to being called" open={open === 'wait'} onClick={() => toggle('wait')} />
              <Tile label="Walk-ins logged" value={tot?.walkIns ?? 0} open={open === 'walkins'} onClick={() => toggle('walkins')} />
              <Tile label="No-shows" value={tot?.noShows ?? 0} tone="text-rose" open={open === 'noshows'} onClick={() => toggle('noshows')} />
              <Tile label="Deposits kept" value={`₦${(tot?.depositsKeptNaira ?? 0).toLocaleString('en-NG')}`} tone="text-[#2E8B57]" hint="From no-shows and late cancellations" className="col-span-2 lg:col-span-1" open={open === 'deposits'} onClick={() => toggle('deposits')} />
            </div>
            <p className="-mt-2 m-0 text-xs text-muted">Tap a box to see the names.</p>
            {open && <NameList kind={open} day={day} onClose={() => setOpen(null)} />}

            <section>
              <h2 className="m-0 mb-3 text-base font-bold">By department</h2>
              {stats.byDepartment.length === 0 ? <p className="m-0 text-sm text-muted">No departments yet.</p> : (
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {stats.byDepartment.map((d) => (
                    <div key={d.departmentId} className="rounded-[22px] bg-white p-5 ring-1 ring-line">
                      <h3 className="m-0 text-[15px] font-bold">{d.departmentName}</h3>
                      <div className="mt-2 flex items-baseline gap-2">
                        <span className="font-display text-[30px] font-extrabold leading-none text-plum">{d.patientsSeen}</span>
                        <span className="text-sm text-muted">seen of {d.booked} booked</span>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5 text-xs font-semibold">
                        <span className="rounded-full bg-plum-tint px-2.5 py-1 text-plum">{d.walkIns} walk-ins</span>
                        <span className="rounded-full bg-blush px-2.5 py-1 text-rose">{d.noShows} no-shows</span>
                        <span className="rounded-full bg-[#f1eee6] px-2.5 py-1 text-ink">Wait {mins(d.averageWaitMinutes)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <div className={`grid items-start gap-5 ${isSchool ? 'lg:grid-cols-[1fr_360px]' : ''}`}>
              <section className="rounded-[24px] bg-white p-5 ring-1 ring-line">
                <h2 className="m-0 text-base font-bold">Action log</h2>
                <p className="m-0 mb-3 mt-1 text-xs text-muted">Every action at the desk is recorded here and can’t be edited.</p>
                {log.length === 0 ? <p className="m-0 rounded-2xl border border-dashed border-line p-5 text-center text-sm text-muted">Nothing has happened yet today.</p> : (
                  <ul className="m-0 flex max-h-[520px] list-none flex-col divide-y divide-line overflow-y-auto p-0">
                    {log.map((e) => (
                      <li key={e.id} className="flex gap-3 py-2.5 text-sm">
                        <span className="w-16 shrink-0 font-semibold text-muted">{time(e.createdAt)}</span>
                        <span className="min-w-0 flex-1">
                          <b>{ACTION[e.action] ?? e.action.replaceAll('_', ' ')}</b>
                          {e.patientName && <> · {e.patientName}</>}
                          {e.reason && <span className="block text-muted">Reason: {e.reason}</span>}
                        </span>
                        <span className="shrink-0 text-xs text-muted">{e.staffName}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {isSchool && (
                <section className="rounded-[24px] bg-white p-5 ring-1 ring-line">
                  <h2 className="m-0 mb-3 text-base font-bold">Students who missed visits</h2>
                  {!students ? <div aria-hidden="true" className="h-24 animate-pulse rounded-2xl bg-[#efe7ec]" /> : students.length === 0 ? (
                    <p className="m-0 text-sm text-muted">No missed visits.</p>
                  ) : (
                    <ul className="m-0 flex list-none flex-col divide-y divide-line p-0">
                      {students.map((s) => (
                        <li key={s.name} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                          <b>{s.name}</b>
                          <span className="text-right">
                            {s.missCount} missed
                            {s.blockedUntil && <span className="block text-xs font-semibold text-rose">Can’t book until {new Date(s.blockedUntil).toLocaleDateString('en-GB')}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}
            </div>
          </>
        )}
      </div>
    </HospitalShell>
  )
}
