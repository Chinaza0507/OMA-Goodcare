/// <reference types="vite/client" />
// End-to-end rules tests for the Convex backend (run: npm test).
import { convexTest } from 'convex-test'
import { ConvexError } from 'convex/values'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import schema from './schema'
import { api, internal } from './_generated/api'

const modules = import.meta.glob('./**/*.ts')
process.env.PIN_PEPPER = 'test-pepper-test-pepper-test-pepper-0123456789'
process.env.OMA_PRACTICE_CODES = 'on'
process.env.OMA_WELCOME_BALANCE = '0' // most tests top up by hand

// Tuesday 10 March 2026, 09:00 in Lagos, so "today" and open times are predictable.
const DAY = '2026-03-10'
const at = (hhmm: string, day = DAY) => new Date(`${day}T${hhmm}:00+01:00`)
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(at('09:00')) })
afterEach(() => vi.useRealTimers())

const code = async (p: Promise<unknown>) => {
  try { await p } catch (e) { if (e instanceof ConvexError) return (e.data as { code: string }).code; throw e }
  return 'no error'
}
type T = ReturnType<typeof convexTest>
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6]

async function setup(type: 'private' | 'school' | 'dental' = 'private', bookingDays = EVERY_DAY) {
  const t = convexTest(schema, modules)
  await t.mutation(internal.setup.createAdmin, { name: 'Admin', email: 'admin@test.ng', password: 'admin-pass-1' })
  const admin = await t.mutation(api.auth.workLogin, { email: 'admin@test.ng', password: 'admin-pass-1' }) as { token: string }
  const h = await t.mutation(api.patient.registerHospital, {
    hospitalName: 'Test Hospital', type, state: 'Lagos', area: 'Yaba', address: '1 Test Road', email: 'desk@test.ng', password: 'desk-pass-1',
  })
  await t.mutation(api.hospital.approveClinic, { token: admin.token, id: h.clinic.id })
  const desk = h.token
  const deptId = (await t.mutation(api.hospital.addDepartment, { token: desk, name: 'Dental', bookingDays, opensAt: '08:00', closesAt: '16:00' })).department.id
  await t.mutation(api.hospital.addService, { token: desk, departmentId: deptId, name: 'Cleaning', minutes: 30, price: 5000 })
  await t.mutation(api.hospital.addService, { token: desk, departmentId: deptId, name: 'Check-up', minutes: 30, price: 0 })
  const services = (await t.query(api.hospital.managerClinic, { token: desk })).departments[0].services
  const svc = (name: string) => services.find((s) => s.name === name)!.id
  return { t, admin: admin.token, desk, clinicId: h.clinic.id, deptId, cleaning: svc('Cleaning'), checkup: svc('Check-up') }
}

async function patient(t: T, phone: string, topUp = 1000) {
  const r = await t.mutation(api.auth.register, { name: `Ada ${phone.slice(-2)}`, phone, pin: '1234', consent: true })
  if (topUp) await t.mutation(api.patient.koloTopUp, { token: r.token, amount: topUp })
  const self = (await t.query(api.patient.familyList, { token: r.token })).members[0]
  return { token: r.token, selfId: self.id }
}
const book = (t: T, p: { token: string; selfId: string }, serviceId: string, time: string, date = DAY) =>
  t.mutation(api.patient.book, { token: p.token, familyMemberId: p.selfId, serviceId, date, time })

describe('sign-in', () => {
  test('wrong PIN is refused, and 5 failures lock the account', async () => {
    const { t } = await setup()
    await patient(t, '08031111111', 0)
    for (let i = 0; i < 5; i++) expect(await t.mutation(api.auth.login, { phone: '08031111111', secret: '9999' })).toEqual({ error: 'bad_credentials' })
    const locked = await t.mutation(api.auth.login, { phone: '08031111111', secret: '1234' }) as { error: string }
    expect(locked.error).toBe('account_locked')
  })

  test('a disabled staff member loses access at once', async () => {
    const { t, desk } = await setup()
    const s = await t.mutation(api.hospital.addStaff, { token: desk, name: 'Nurse Joy', email: 'joy@test.ng', password: 'joy-pass-12' })
    const joy = await t.mutation(api.auth.workLogin, { email: 'joy@test.ng', password: 'joy-pass-12' }) as { token: string }
    await t.query(api.hospital.staffToday, { token: joy.token })
    await t.mutation(api.hospital.setStaffActive, { token: desk, id: s.staff.id, active: false })
    expect(await code(t.query(api.hospital.staffToday, { token: joy.token }))).toMatch(/session_expired|account_disabled/)
  })

  test('forgot PIN: code works once, wrong codes count down', async () => {
    const { t } = await setup()
    await patient(t, '08032222222', 0)
    const r = await t.mutation(api.auth.forgotPin, { phone: '08032222222' })
    const wrong = await t.mutation(api.auth.resetPin, { phone: '08032222222', code: r.practiceCode === '111111' ? '222222' : '111111', pin: '5678' })
    expect(wrong).toEqual({ error: 'bad_code', triesLeft: 4 })
    expect(await t.mutation(api.auth.resetPin, { phone: '08032222222', code: r.practiceCode!, pin: '5678' })).toEqual({ ok: true })
    expect(await t.mutation(api.auth.resetPin, { phone: '08032222222', code: r.practiceCode!, pin: '5678' })).toEqual({ error: 'code_expired' })
  })
})

describe('services and booking days', () => {
  test('hospitals show only departments with services; a dental clinic can register', async () => {
    const { t, clinicId } = await setup('dental')
    const c = (await t.query(api.patient.clinic, { id: clinicId })).clinic
    expect(c.type).toBe('dental')
    expect(c.departments[0].services.map((s) => s.name)).toEqual(['Check-up', 'Cleaning'])
  })

  test('standard 35-minute blocks; a longer booking shifts every block after it', async () => {
    const { t, cleaning, desk, deptId } = await setup()
    const day = async (sv: string) => (await t.query(api.patient.availability, { serviceId: sv })).days.find((d) => d.date === DAY)!.times
    // Opens 08:00, now 09:00: the chain is 09:10, 09:45, 10:20, 10:55, 11:30, 12:05, 12:40, 13:15…
    expect((await day(cleaning)).slice(0, 4)).toEqual(['09:10', '09:45', '10:20', '10:55'])
    const a = await patient(t, '08033333333')
    await book(t, a, cleaning, '10:20') // a 30-min cleaning still holds the 35-min block
    expect(await day(cleaning)).not.toContain('10:20')
    expect(await day(cleaning)).toContain('10:55') // chain unchanged
    const b = await patient(t, '08034444444')
    expect(await code(book(t, b, cleaning, '10:20'))).toBe('slot_taken')
    expect(await code(book(t, b, cleaning, '10:40'))).toBe('slot_taken') // not a block start
    // Braces (60 min) at 12:05 holds 12:05–13:05, so the blocks after it shift to 13:05, 13:40…
    await t.mutation(api.hospital.addService, { token: desk, departmentId: deptId, name: 'Braces', minutes: 60, price: null })
    const braces = (await t.query(api.hospital.managerClinic, { token: desk })).departments[0].services.find((x) => x.name === 'Braces')!.id
    await book(t, b, braces, '12:05')
    const after = await day(cleaning)
    expect(after).not.toContain('12:05')
    expect(after).not.toContain('12:40')
    expect(after).not.toContain('13:15')
    expect(after).toContain('13:05')
    expect(after).toContain('13:40')
  })

  test('book up to 2 days ahead, and only on booking days', async () => {
    const { t, cleaning } = await setup('private', [2, 4]) // Tuesday and Thursday
    const a = await patient(t, '08035555555', 2000)
    const days = (await t.query(api.patient.availability, { serviceId: cleaning })).days.map((d) => d.date)
    expect(days).toEqual(['2026-03-10', '2026-03-12']) // Tue (today) and Thu; Wed is not a booking day
    expect((await book(t, a, cleaning, '11:30', '2026-03-12')).appointment.date).toBe('2026-03-12')
    expect(await code(book(t, a, cleaning, '11:30', '2026-03-11'))).toBe('invalid_date') // Wednesday
    expect(await code(book(t, a, cleaning, '11:30', '2026-03-17'))).toBe('invalid_date') // too far ahead
  })

  test('booking holds ₦300; not enough Kolo keeps nothing', async () => {
    const { t, cleaning } = await setup()
    const a = await patient(t, '08036666666')
    await book(t, a, cleaning, '10:20')
    expect(await t.query(api.patient.kolo, { token: a.token })).toMatchObject({ available: 700, reserved: 300 })
    const broke = await patient(t, '08036666667', 0)
    expect(await code(book(t, broke, cleaning, '11:30'))).toBe('kolo_low')
    expect((await t.query(api.patient.visits, { token: broke.token })).appointments).toHaveLength(0)
  })

  test('early cancel returns the deposit; late cancel needs confirmation and forfeits it', async () => {
    const { t, cleaning } = await setup()
    const a = await patient(t, '08037777777')
    const early = await book(t, a, cleaning, '13:50')
    expect((await t.mutation(api.patient.cancelVisit, { token: a.token, id: early.appointment.id })).depositStatus).toBe('returned')
    const late = await book(t, a, cleaning, '10:20')
    expect(await code(t.mutation(api.patient.cancelVisit, { token: a.token, id: late.appointment.id }))).toBe('needs_confirmation')
    expect((await t.mutation(api.patient.cancelVisit, { token: a.token, id: late.appointment.id, confirm: true })).depositStatus).toBe('forfeited')
  })
})

describe('honest wait times', () => {
  test('if the doctor runs late, the next patient is told', async () => {
    const { t, desk, cleaning } = await setup()
    const a = await patient(t, '08038000001')
    const b = await patient(t, '08038000002')
    const first = await book(t, a, cleaning, '09:45')
    const second = await book(t, b, cleaning, '10:20')
    await t.mutation(api.hospital.checkIn, { token: desk, id: first.appointment.id })
    vi.setSystemTime(at('10:05'))
    await t.mutation(api.hospital.call, { token: desk, id: first.appointment.id }) // started 20 min late
    const q = (await t.query(api.patient.visit, { token: b.token, id: second.appointment.id })).appointment.queue!
    expect(q.estimatedFrom).toBe('10:35') // 10:05 + 30 min cleaning
    expect(q.delayMinutes).toBe(15)
  })
})

describe('wait estimate ignores no-shows in waiting', () => {
  test('someone 10+ min late who never arrived does not push others back', async () => {
    const { t, cleaning } = await setup()
    const a = await patient(t, '08038000011')
    const b = await patient(t, '08038000012')
    await book(t, a, cleaning, '09:45') // never arrives
    const second = await book(t, b, cleaning, '10:20')
    vi.setSystemTime(at('10:05'))
    const q = (await t.query(api.patient.visit, { token: b.token, id: second.appointment.id })).appointment.queue!
    expect(q.ahead).toBe(0)
    expect(q.estimatedFrom).toBe('10:20')
    expect(q.delayMinutes).toBe(0)
  })
})

describe('front desk', () => {
  test('arrive, call next, seen: deposit goes to the fee; free service returns it', async () => {
    const { t, desk, deptId, cleaning, checkup } = await setup()
    const a = await patient(t, '08038888888')
    const r = await book(t, a, cleaning, '09:45')
    expect(await code(t.mutation(api.hospital.callNext, { token: desk, departmentId: deptId }))).toBe('nobody_waiting')
    await t.mutation(api.hospital.checkIn, { token: desk, id: r.appointment.id })
    expect((await t.mutation(api.hospital.callNext, { token: desk, departmentId: deptId })).queueNumber).toBe(1)
    expect((await t.mutation(api.hospital.seen, { token: desk, id: r.appointment.id })).depositStatus).toBe('returned')
    const b = await patient(t, '08038888889')
    const free = await book(t, b, checkup, '10:20')
    await t.mutation(api.hospital.call, { token: desk, id: free.appointment.id })
    expect((await t.mutation(api.hospital.seen, { token: desk, id: free.appointment.id })).depositStatus).toBe('returned')
  })

  test('no-show only after the grace time', async () => {
    const { t, desk, cleaning } = await setup()
    const a = await patient(t, '08039000001')
    const r = await book(t, a, cleaning, '09:45')
    await t.mutation(api.hospital.call, { token: desk, id: r.appointment.id })
    expect(await code(t.mutation(api.hospital.noShow, { token: desk, id: r.appointment.id }))).toBe('grace_not_ended')
    vi.setSystemTime(at('09:11'))
    expect((await t.mutation(api.hospital.noShow, { token: desk, id: r.appointment.id })).depositStatus).toBe('forfeited')
    const stats = await t.query(api.hospital.staffStats, { token: desk })
    expect(stats.totals.depositsKeptNaira).toBe(300)
  })

  test("walk-ins are logged for the day but never enter the booking line", async () => {
    const { t, desk, deptId, cleaning, clinicId } = await setup()
    const a = await patient(t, '08039000006')
    const r = await book(t, a, cleaning, '09:45')
    const w = (await t.mutation(api.hospital.addWalkIn, { token: desk, departmentId: deptId, name: 'Baba Musa' })).walkIn
    expect(w.number).toBe(1)
    await t.mutation(api.hospital.setWalkInStatus, { token: desk, id: w.id, status: 'seen' })
    const today = await t.query(api.hospital.staffToday, { token: desk })
    expect(today.walkIns).toHaveLength(1)
    expect(today.appointments).toHaveLength(1)
    expect((await t.query(api.patient.visit, { token: a.token, id: r.appointment.id })).appointment.queue!.ahead).toBe(0)
    expect((await t.query(api.hospital.staffStats, { token: desk })).totals).toMatchObject({ walkIns: 1, walkInsSeen: 1, booked: 1 })
    const screen = await t.query(api.hospital.nowServing, { clinicId })
    expect(screen.departments[0].next).toEqual([]) // walk-ins are not on the TV line
  })

  test('move to front changes the order of the booking line', async () => {
    const { t, desk, deptId, cleaning } = await setup()
    const a = await patient(t, '08039000002')
    const b = await patient(t, '08039000003')
    const r1 = await book(t, a, cleaning, '09:45')
    const r2 = await book(t, b, cleaning, '10:20')
    await t.mutation(api.hospital.checkIn, { token: desk, id: r1.appointment.id })
    await t.mutation(api.hospital.checkIn, { token: desk, id: r2.appointment.id })
    await t.mutation(api.hospital.moveToFront, { token: desk, id: r2.appointment.id, reason: 'High fever' })
    expect((await t.mutation(api.hospital.callNext, { token: desk, departmentId: deptId })).queueNumber).toBe(2)
  })

  test('cancel a day returns every deposit', async () => {
    const { t, desk, cleaning } = await setup()
    const a = await patient(t, '08039000004')
    await book(t, a, cleaning, '11:30', '2026-03-11')
    expect((await t.mutation(api.hospital.cancelDay, { token: desk, date: '2026-03-11', reason: 'Doctor away' })).cancelled).toBe(1)
    expect(await t.query(api.patient.kolo, { token: a.token })).toMatchObject({ available: 1000, reserved: 0 })
  })

  test("a hospital cannot touch another hospital's patients", async () => {
    const { t, cleaning } = await setup()
    const a = await patient(t, '08039000005')
    const r = await book(t, a, cleaning, '11:30')
    const other = await t.mutation(api.patient.registerHospital, {
      hospitalName: 'Other Clinic', type: 'eye', state: 'Lagos', area: 'Ikeja', address: '2 Road', email: 'other@test.ng', password: 'other-pass-1',
    })
    expect(await code(t.mutation(api.hospital.checkIn, { token: other.token, id: r.appointment.id }))).toBe('not_authorised_for_clinic')
  })
})

describe('school clinic rule', () => {
  test('no deposit; second no-show blocks booking for 7 days', async () => {
    const { t, desk, cleaning, checkup } = await setup('school')
    const s = await patient(t, '08039000009', 0)
    for (const day of [DAY, '2026-03-11']) {
      vi.setSystemTime(at('09:00', day))
      const r = await book(t, s, cleaning, '09:45', day)
      expect(r.appointment.deposit.status).toBe('none')
      await t.mutation(api.hospital.call, { token: desk, id: r.appointment.id })
      vi.setSystemTime(at('09:11', day))
      await t.mutation(api.hospital.noShow, { token: desk, id: r.appointment.id })
    }
    expect(await code(book(t, s, checkup, '13:15', '2026-03-12'))).toBe('booking_blocked')
  })
})

describe('new accounts', () => {
  test('a new patient starts with ₦1,000 test money and can book straight away', async () => {
    process.env.OMA_WELCOME_BALANCE = '1000'
    try {
      const { t, cleaning } = await setup()
      const p = await patient(t, '08035550099', 0)
      expect(await t.query(api.patient.kolo, { token: p.token })).toMatchObject({ available: 1000, reserved: 0 })
      await book(t, p, cleaning, '10:20')
      expect(await t.query(api.patient.kolo, { token: p.token })).toMatchObject({ available: 700, reserved: 300 })
    } finally { process.env.OMA_WELCOME_BALANCE = '0' }
  })
})

describe('profile picture', () => {
  test('sex chosen at sign-up is saved and can be changed', async () => {
    const { t } = await setup()
    const r = await t.mutation(api.auth.register, { name: 'Tunde B', phone: '08035550111', pin: '1234', consent: true, sex: 'male' })
    expect((await t.query(api.auth.me, { token: r.token })).user.sex).toBe('male')
    await t.mutation(api.auth.updateMe, { token: r.token, sex: 'female' })
    expect((await t.query(api.auth.me, { token: r.token })).user.sex).toBe('female')
  })
})

describe('late arrivals', () => {
  test('someone 15+ min late joins behind the people already waiting', async () => {
    const { t, desk, deptId, checkup } = await setup()
    const a = await book(t, await patient(t, '08035550001'), checkup, '09:10') // will be late
    const b = await book(t, await patient(t, '08035550002'), checkup, '09:45')
    const c = await book(t, await patient(t, '08035550003'), checkup, '10:20') // arrives early
    vi.setSystemTime(at('10:00'))
    await t.mutation(api.hospital.checkIn, { token: desk, id: b.appointment.id })
    await t.mutation(api.hospital.checkIn, { token: desk, id: c.appointment.id })
    vi.setSystemTime(at('10:05'))
    await t.mutation(api.hospital.checkIn, { token: desk, id: a.appointment.id }) // 55 min late
    const order: number[] = []
    for (const appt of [b, c, a]) {
      order.push((await t.mutation(api.hospital.callNext, { token: desk, departmentId: deptId })).queueNumber)
      await t.mutation(api.hospital.seen, { token: desk, id: appt.appointment.id })
    }
    expect(order).toEqual([2, 3, 1])
  })

  test('someone within the 15 min grace keeps their place', async () => {
    const { t, desk, deptId, checkup } = await setup()
    const a = await book(t, await patient(t, '08035550004'), checkup, '09:10')
    const b = await book(t, await patient(t, '08035550005'), checkup, '09:45')
    vi.setSystemTime(at('09:20'))
    await t.mutation(api.hospital.checkIn, { token: desk, id: b.appointment.id })
    await t.mutation(api.hospital.checkIn, { token: desk, id: a.appointment.id }) // 10 min late: fine
    expect((await t.mutation(api.hospital.callNext, { token: desk, departmentId: deptId })).queueNumber).toBe(1)
  })
})
