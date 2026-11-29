import { Link } from 'react-router-dom'
import Logo from '../components/Logo.jsx'
import { SUPPORT_EMAIL } from '../lib/support.js'

// Short, plain-language Terms and Privacy pages (opened from sign-up and the footer).
const PAGES = {
  terms: {
    title: 'Terms of use',
    intro: 'ỌMA helps you book a time at a hospital or clinic and follow your place in the queue. By using ỌMA you agree to these simple rules.',
    sections: [
      ['Booking', 'A booking is a time slot, not a promise of care at an exact minute. The hospital decides who is seen and when. Your estimate updates live as the front desk works.'],
      ['The ₦300 deposit', 'When you book, ₦300 from your Kolo holds your spot. You get it back after you are seen, if you cancel at least 2 hours before, or if the hospital cancels the day. If you don’t show up, the hospital keeps it.'],
      ['Kolo', 'Adding money to Kolo is a test feature for now. No real money moves.'],
      ['Emergencies', 'ỌMA is not for emergencies. In an emergency, go straight to the hospital or call 112.'],
      ['Your account', 'Keep your PIN secret. You can delete your account at any time from Settings.'],
      ['Hospitals', 'Hospitals on ỌMA are checked before patients can find them. Hospitals marked “Demo” are made up, for trying the app.'],
    ],
  },
  privacy: {
    title: 'Privacy',
    intro: 'We collect only what we need to book your visits, and we never sell your data.',
    sections: [
      ['What we keep', 'Your name, phone number, sex (for your picture), the family members you add, your bookings, and your Kolo history. Email is optional.'],
      ['Who sees it', 'The hospital you book with sees your name and your booking, so the front desk can call you. Other hospitals do not.'],
      ['Your PIN', 'Your PIN is stored scrambled, so nobody at ỌMA can read it.'],
      ['Your choices', 'You can change your details or delete your account at any time from Profile and Settings.'],
      ['The law', 'We follow the Nigeria Data Protection Act. You agreed to this when you signed up.'],
    ],
  },
}

export default function Legal({ page }) {
  const p = PAGES[page]
  return (
    <div className="min-h-screen bg-cream px-5 py-10">
      <div className="mx-auto flex max-w-[680px] flex-col gap-6">
        <Link to="/" className="self-start text-plum no-underline" aria-label="ỌMA home"><Logo width={44} /></Link>
        <h1 className="m-0 text-[34px] font-extrabold">{p.title}</h1>
        <p className="m-0 text-[17px] leading-relaxed text-muted">{p.intro}</p>
        {p.sections.map(([h, body]) => (
          <section key={h} className="rounded-[20px] border border-line bg-white p-5">
            <h2 className="m-0 text-lg font-bold">{h}</h2>
            <p className="m-0 mt-1.5 text-[15px] leading-relaxed text-muted">{body}</p>
          </section>
        ))}
        <p className="m-0 text-sm text-muted">Questions? Write to <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-plum">{SUPPORT_EMAIL}</a>.</p>
      </div>
    </div>
  )
}
