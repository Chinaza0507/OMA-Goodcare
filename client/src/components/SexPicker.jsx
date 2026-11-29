import { useT } from '../i18n/index.jsx'

// Male / Female as two big buttons (one tap). Used to pick the person's cartoon picture.
export default function SexPicker({ value, onChange, label }) {
  const { t } = useT()
  return (
    <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0 text-sm font-semibold">{label ?? t('sex.label')}</legend>
      <div className="grid grid-cols-2 gap-2.5">
        {['male', 'female'].map((s) => (
          <button key={s} type="button" aria-pressed={value === s} onClick={() => onChange(s)}
            className={`min-h-12 cursor-pointer rounded-2xl border-[1.5px] text-base font-semibold transition-colors ${value === s ? 'border-plum bg-plum text-white' : 'border-line bg-white text-ink hover:border-plum-soft'}`}>
            {t(`sex.${s}`)}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
