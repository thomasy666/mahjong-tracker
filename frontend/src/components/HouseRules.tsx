import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Check as CheckIcon, ChevronDown, Plus, Trash2 } from 'lucide-react'
import { aiApi, rulesApi, type HandRule, type HouseRules as Rules, type Language, type RuleLibrary, type RuleSet } from '../api/client'
import { getErrorMessage } from '../api/errors'
import { useAiEnabled } from '../lib/ai'
import { btn, inputClass } from '../lib/buttons'
import { multiplier } from '../lib/round'
import { ruleExamples } from '../lib/ruleExample'
import { sameNames, sameRules } from '../lib/ruleSets'
import { isBuiltIn, useHandName, useRuleSets } from '../lib/rules'
import { Modal } from './Modal'
import { Segmented } from './Segmented'
import { Stepper } from './Stepper'

const heading = 'mt-6 mb-1 text-sm font-medium text-stone-500'
const row = 'flex items-center justify-between gap-3 min-h-14'
const MAX_SETS = 20
const chip = 'h-10 px-3.5 flex items-center gap-1.5 rounded-lg border text-sm transition-colors'
const plainChip = 'bg-white border-stone-900/10 text-stone-700 hover:bg-stone-100'
const newId = (kind: 'set' | 'custom') => `${kind}-${Date.now()}`

/** What each kind of hand is worth and who pays. Saved for every device. */
export function HouseRules() {
  const { t } = useTranslation()
  const handName = useHandName()
  const aiEnabled = useAiEnabled()
  const queryClient = useQueryClient()
  const { data: library, isError } = useRuleSets()
  // Unsaved edits, kept for each set while looking at others.
  const [drafts, setDrafts] = useState<Record<string, RuleSet>>({})
  // The set being looked at; the one in use until another is picked.
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const saved = library?.sets.find((s) => s.id === selectedId) ?? library?.sets.find((s) => s.id === library.active)
  const draft = saved && drafts[saved.id]
  const current = draft ?? saved
  const rules = current?.rules

  const show = (next: RuleLibrary) => {
    queryClient.setQueryData(['rules', 'sets'], next)
    // The rules in use may have changed with it.
    queryClient.invalidateQueries({ queryKey: ['rules'], exact: true })
  }
  const discard = (id: string) => setDrafts((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)))

  const save = useMutation({
    mutationFn: rulesApi.saveSet,
    onSuccess: (next, sent) => {
      show(next)
      setOpenId(null)
      // Unsaved edits to other sets take the new names, so saving them later does not undo these.
      const saved = new Set(sent.rules.hands.map((h) => h.id))
      setDrafts((all) => Object.fromEntries(Object.entries(all)
        .filter(([id]) => id !== sent.id)
        .map(([id, set]) => [id, { ...set, rules: { ...set.rules, hands: set.rules.hands.map(
          (h) => (saved.has(h.id) ? { ...h, translations: next.names[h.id] ?? {} } : h),
        ) } }])))
    },
  })
  const create = useMutation({
    mutationFn: rulesApi.saveSet,
    onSuccess: (next, sent) => {
      show(next)
      setSelectedId(sent.id)
      setOpenId(null)
    },
  })
  const use = useMutation({ mutationFn: rulesApi.use, onSuccess: show })
  const remove = useMutation({
    mutationFn: rulesApi.deleteSet,
    onSuccess: (next, id) => {
      show(next)
      discard(id)
      setSelectedId(null)
      setConfirming(false)
    },
  })

  // Fills in the other language of an added hand, unless someone already typed it.
  const translate = useMutation({
    mutationFn: ({ name }: { setId: string; id: string; name: string }) => aiApi.handName(name),
    onSuccess: (found, { setId, id }) => setDrafts((all) => {
      const set = all[setId]
      if (!set) return all
      const hands = set.rules.hands.map((h) => (h.id === id ? { ...h, translations: { ...found, ...h.translations } } : h))
      return { ...all, [setId]: { ...set, rules: { ...set.rules, hands } } }
    }),
  })

  if (!library || !saved || !current || !rules) {
    return <p className="text-sm text-stone-500">{t(isError ? 'loadError' : 'loading')}</p>
  }

  const label = (set: RuleSet) => set.name || t(`preset.${set.id}`)
  const startingName = ['standard', 'sichuan', 'simple'].includes(saved.id)
  const inUse = saved.id === library.active
  const failed = create.error ?? use.error

  const put = (next: RuleSet) => {
    save.reset()
    // Back to how it was saved means there is nothing to save.
    const unchanged = next.name === saved.name && sameRules(next.rules, saved.rules) && sameNames(next.rules, saved.rules)
    if (unchanged) discard(next.id)
    else setDrafts((all) => ({ ...all, [next.id]: next }))
  }
  const change = (patch: Partial<Rules>) => put({ ...current, rules: { ...rules, ...patch } })
  const changeHand = (id: string, patch: Partial<HandRule>) =>
    change({ hands: rules.hands.map((h) => (h.id === id ? { ...h, ...patch } : h)) })

  const pick = (id: string) => {
    setSelectedId(id)
    setOpenId(null)
    save.reset()
    create.reset()
    use.reset()
  }
  const addSet = () => create.mutate({
    id: newId('set'),
    name: t('copyOf', { name: label(current) }).slice(0, 40),
    rules,
  })

  const addHand = (e: React.FormEvent) => {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return
    const id = newId('custom')
    const language: Language = /\p{Script=Han}/u.test(name) ? 'zh' : 'en'
    if (aiEnabled) translate.mutate({ setId: saved.id, id, name })
    change({ hands: [...rules.hands, { id, name, translations: { [language]: name }, points: 1, repeats: false, doubles: false, never_doubled: false }] })
    setNewName('')
    setOpenId(id)
  }

  const adds = rules.hands.filter((h) => !h.doubles)
  const multiplies = rules.hands.filter((h) => h.doubles)
  const examples = ruleExamples(rules, rules.hands.find((h) => h.id === openId))

  const line = (hand: HandRule) => (
    <HandLine
      key={hand.id}
      hand={hand}
      canDouble={multiplies.length > 0}
      open={hand.id === openId}
      onToggle={() => setOpenId(hand.id === openId ? null : hand.id)}
      onChange={(patch) => changeHand(hand.id, patch)}
      onRemove={() => change({ hands: rules.hands.filter((h) => h.id !== hand.id) })}
    />
  )

  return (
    <div>
      <div role="group" aria-label={t('presets')}>
        <p className="mb-2 text-sm font-medium text-stone-500">{t('presets')}</p>
        <div className="flex flex-wrap gap-2">
          {library.sets.map((set) => (
            <button
              key={set.id}
              type="button"
              aria-pressed={set.id === saved.id}
              onClick={() => pick(set.id)}
              className={`${chip} ${set.id === saved.id ? 'bg-felt border-felt text-[#fff]' : plainChip}`}
            >
              {set.id === library.active && <CheckIcon size={16} strokeWidth={1.5} aria-hidden="true" />}
              {label(drafts[set.id] ?? set)}
              {set.id === library.active && <span className="sr-only">, {t('inUse')}</span>}
              {drafts[set.id] && <span className="sr-only">, {t('unsaved')}</span>}
              {drafts[set.id] && <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-current" />}
            </button>
          ))}
          <button type="button" onClick={addSet} disabled={create.isPending || library.sets.length >= MAX_SETS} className={`${chip} ${plainChip} disabled:opacity-50`}>
            <Plus size={16} strokeWidth={1.5} aria-hidden="true" />{t('newSet')}
          </button>
        </div>
      </div>

      <label className="block mt-4 text-xs text-stone-500">
        {t('setName')}
        <input
          value={current.name}
          maxLength={40}
          placeholder={startingName ? t(`preset.${saved.id}`) : ''}
          onChange={(e) => put({ ...current, name: e.target.value })}
          // A starting set's own name reads as the value, not as a hint.
          className={`${inputClass} !h-11 mt-1 text-sm placeholder:!text-stone-900`}
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2 min-h-14">
        {inUse
          ? <p className="text-sm text-stone-500">{t('scoresNewRounds')}</p>
          : (
            <>
              <button type="button" onClick={() => use.mutate(saved.id)} disabled={!!draft || use.isPending} className={`${btn.primary} !h-11`}>
                {t('useSet')}
              </button>
              <button type="button" onClick={() => { remove.reset(); setConfirming(true) }} className={`${btn.ghost} !h-11 hover:!text-danger`}>
                <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />{t('deleteSet')}
              </button>
            </>
          )}
      </div>
      {!inUse && draft && <p className="text-xs text-stone-500">{t('saveFirst')}</p>}
      {failed && <p role="alert" className="text-xs text-danger">{getErrorMessage(failed, t('saveError'))}</p>}

      {confirming && (
        <Modal title={t('confirmDeleteSet', { name: label(saved) })} onClose={() => setConfirming(false)} locked={remove.isPending}>
          <p className="text-sm text-stone-700 mb-4">{t('pastRoundsStay')}</p>
          {remove.isError && <p role="alert" className="text-danger text-sm mb-2">{getErrorMessage(remove.error, t('saveError'))}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setConfirming(false)} className={btn.secondary}>{t('cancel')}</button>
            <button type="button" onClick={() => remove.mutate(saved.id)} disabled={remove.isPending} className={btn.danger}>{t('deleteSet')}</button>
          </div>
        </Modal>
      )}

      <h3 className={heading}>{t('everyWin')}</h3>
      <div className={row}>
        <span className="text-sm text-stone-900">{t('basicWin')}</span>
        <Stepper label={t('basicWin')} value={rules.base} onChange={(base) => change({ base })} />
      </div>
      <div className={row}>
        <span className="text-sm text-stone-900">{t('selfDrawnBonus')}</span>
        <Stepper label={t('selfDrawnBonus')} value={rules.self_drawn} onChange={(self_drawn) => change({ self_drawn })} />
      </div>

      {adds.length > 0 && (
        <>
          <h3 className={heading}>{t('addsPoints')}</h3>
          <ul aria-label={t('addsPoints')}>{adds.map(line)}</ul>
        </>
      )}
      {multiplies.length > 0 && (
        <>
          <h3 className={heading}>{t('multiplies')}</h3>
          <ul aria-label={t('multiplies')}>{multiplies.map(line)}</ul>
        </>
      )}
      <form onSubmit={addHand} className="flex gap-2 mt-3">
        <input
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          maxLength={40}
          placeholder={t('newHand')}
          aria-label={t('newHand')}
          className={`${inputClass} !h-11`}
        />
        <button type="submit" disabled={!newName.trim()} className={`${btn.secondary} !h-11 shrink-0`}>
          <Plus size={16} strokeWidth={1.5} aria-hidden="true" />{t('add')}
        </button>
      </form>

      <h3 className={heading}>{t('paying')}</h3>
      <div className={row}>
        <span className="text-sm text-stone-900">{t('payRule')}</span>
        <Segmented<Rules['pay_rule']>
          label={t('payRule')}
          large
          value={rules.pay_rule}
          onChange={(pay_rule) => change({ pay_rule })}
          options={[
            { value: 'discarder', label: t('payRuleDiscarder') },
            { value: 'shared', label: t('payRuleShared') },
          ]}
        />
      </div>
      <p className="text-xs text-stone-500">{t(rules.pay_rule === 'discarder' ? 'payRuleDiscarderHint' : 'payRuleSharedHint')}</p>
      <div className={`${row} mt-2`}>
        <span className="text-sm text-stone-900">{t('maxPoints')}</span>
        <Stepper
          label={t('maxPoints')}
          value={rules.max_points ?? 0}
          placeholder={t('noLimit')}
          onChange={(n) => change({ max_points: n || null })}
        />
      </div>

      {/* Stays in view, so every change shows what it does to a real win. */}
      <div className="sticky -bottom-5 -mx-5 mt-6 px-5 pt-3 pb-4 bg-white border-t border-stone-900/10">
        <p className="text-xs text-stone-500">{t('example')}</p>
        <ul aria-label={t('example')} aria-live="polite">
          {examples.map(({ hands, points }, i) => (
            <li key={i} className="flex items-baseline justify-between gap-4 mt-1 text-sm">
              <span className="text-stone-700">{hands.map((h) => handName(h)).join(' + ') || t('hand.plain')}</span>
              <span className="shrink-0 font-medium text-stone-900 tabular-nums">
                {rules.pay_rule === 'discarder'
                  ? t('discarderPays', { points })
                  : t('everyonePaysExample', { points, double: points * 2 })}
              </span>
            </li>
          ))}
        </ul>
        {draft && (
          <div className="flex flex-wrap items-center justify-end gap-2 mt-3">
            <p role={save.isError ? 'alert' : undefined} className={`mr-auto text-xs ${save.isError ? 'text-danger' : 'text-stone-500'}`}>
              {save.isError ? getErrorMessage(save.error, t('saveError')) : t('pastRoundsStay')}
            </p>
            <button type="button" onClick={() => { discard(saved.id); save.reset() }} className={btn.secondary}>{t('cancel')}</button>
            <button type="button" onClick={() => save.mutate(draft)} disabled={save.isPending || translate.isPending || (!startingName && !draft.name.trim())} className={btn.primary}>{t('saveRules')}</button>
          </div>
        )}
      </div>
    </div>
  )
}

interface HandLineProps {
  hand: HandRule
  /** Whether any hand multiplies, so being left out of that means something. */
  canDouble: boolean
  open: boolean
  onToggle: () => void
  onChange: (patch: Partial<HandRule>) => void
  onRemove: () => void
}

/** One rule as a plain line, which opens to edit it. */
function HandLine({ hand, canDouble, open, onToggle, onChange, onRemove }: HandLineProps) {
  const { t, i18n } = useTranslation()
  const handName = useHandName()
  const name = handName(hand)
  // Its name until someone changes it; clearing the field brings it back.
  const usual = (lang: Language) => (isBuiltIn(hand) ? i18n.getFixedT(lang)(`hand.${hand.id}`) : '')
  const worth = hand.doubles ? `×${multiplier(hand)}` : `+${hand.points}`

  return (
    <li className="border-b border-stone-900/[0.06]">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className="w-full flex items-center gap-3 min-h-12 py-2 text-left"
      >
        <span className="min-w-0 flex-1 text-sm text-stone-900">{name}</span>
        <span className="text-sm text-stone-500">
          {!hand.doubles && hand.never_doubled && canDouble && <>{t('neverDoubled')} · </>}
          <span className="font-medium text-stone-900 tabular-nums">{hand.repeats ? t('worthEach', { worth }) : worth}</span>
        </span>
        <ChevronDown
          size={16} strokeWidth={1.5} aria-hidden="true"
          className={`shrink-0 text-stone-400 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {open && (
        <div className="mb-3 px-4 py-2 rounded-lg bg-stone-50 border border-stone-900/[0.06]">
          <div className="grid grid-cols-2 gap-3 py-2">
            {(['en', 'zh'] as const).map((lang) => (
              <label key={lang} className="text-xs text-stone-500">
                {t(lang === 'en' ? 'nameInEnglish' : 'nameInChinese')}
                <input
                  value={hand.translations?.[lang] ?? usual(lang)}
                  maxLength={40}
                  placeholder={usual(lang) || hand.name}
                  onChange={(e) => onChange({ translations: { ...hand.translations, [lang]: e.target.value } })}
                  className={`${inputClass} !h-11 mt-1 text-sm`}
                />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 py-2">
            <Segmented<'adds' | 'multiplies'>
              label={t('howItCounts', { name })}
              large
              value={hand.doubles ? 'multiplies' : 'adds'}
              onChange={(kind) => onChange({ doubles: kind === 'multiplies', points: 1 })}
              options={[{ value: 'adds', label: t('addsPoints') }, { value: 'multiplies', label: t('multiplies') }]}
            />
            {hand.doubles
              ? (
                <Stepper
                  label={name} min={1} max={10}
                  value={Math.max(hand.points, 1)} display={`×${multiplier(hand)}`}
                  onChange={(points) => onChange({ points })}
                />
              )
              : <Stepper label={name} value={hand.points} onChange={(points) => onChange({ points })} />}
          </div>
          <Check label={t('repeatsLabel')} checked={hand.repeats} onChange={(repeats) => onChange({ repeats })} />
          {!hand.doubles && canDouble && (
            <Check label={t('neverDoubledLabel')} checked={hand.never_doubled} onChange={(never_doubled) => onChange({ never_doubled })} />
          )}
          <button type="button" onClick={onRemove} aria-label={t('removeHand', { name })} className={`${btn.ghost} !h-11 -ml-2 hover:!text-danger`}>
            <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />{t('removeRule')}
          </button>
        </div>
      )}
    </li>
  )
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-center gap-3 min-h-11 text-sm text-stone-700">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-5 h-5 accent-felt" />
      {label}
    </label>
  )
}
