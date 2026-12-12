import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Plus, X } from 'lucide-react'
import { rulesApi, type HandRule, type HouseRules as Rules } from '../api/client'
import { getErrorMessage } from '../api/errors'
import { btn, inputClass } from '../lib/buttons'
import { RULE_PRESETS, sameRules } from '../lib/rulePresets'
import { handName, useRules } from '../lib/rules'
import { Segmented } from './Segmented'

const toInt = (value: string) => Math.min(Math.max(Number.parseInt(value, 10) || 0, 0), 1000)

/** What each kind of hand is worth and who pays. Saved for every device. */
export function HouseRules() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { data: saved, isError } = useRules()
  // Unsaved edits; null while nothing was changed.
  const [draft, setDraft] = useState<Rules | null>(null)
  const [newName, setNewName] = useState('')
  const rules = draft ?? saved

  const save = useMutation({
    mutationFn: rulesApi.save,
    onSuccess: (next) => {
      queryClient.setQueryData(['rules'], next)
      setDraft(null)
    },
  })

  if (!rules) return <p className="text-sm text-stone-500">{t(isError ? 'loadError' : 'loading')}</p>

  const change = (patch: Partial<Rules>) => {
    save.reset()
    setDraft({ ...rules, ...patch })
  }
  const changeHand = (id: string, patch: Partial<HandRule>) =>
    change({ hands: rules.hands.map((h) => (h.id === id ? { ...h, ...patch } : h)) })

  const addHand = (e: React.FormEvent) => {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return
    change({ hands: [...rules.hands, { id: `custom-${Date.now()}`, name, points: 1, repeats: false, doubles: false, never_doubled: false }] })
    setNewName('')
  }

  return (
    <div>
      <div role="group" aria-label={t('presets')} className="mb-4">
        <p className="mb-2 text-sm text-stone-700">{t('presets')}</p>
        <div className="flex flex-wrap gap-2">
          {RULE_PRESETS.map((preset) => {
            const isCurrent = sameRules(preset.rules, rules)
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isCurrent}
                onClick={() => change(preset.rules)}
                className={`h-9 px-3 rounded-lg border text-sm transition-colors ${
                  isCurrent ? 'bg-felt border-felt text-[#fff]' : 'bg-white border-stone-900/10 text-stone-700 hover:bg-stone-100'
                }`}
              >
                {t(`preset.${preset.id}`)}
              </button>
            )
          })}
        </div>
        <p className="mt-2 text-xs text-stone-500">{t('presetsHint')}</p>
      </div>
      <NumberRow label={t('basicWin')} value={rules.base} onChange={(base) => change({ base })} />
      <NumberRow label={t('selfDrawnBonus')} value={rules.self_drawn} onChange={(self_drawn) => change({ self_drawn })} />

      <ul aria-label={t('handGroup')} className="my-2 py-2 border-y border-stone-900/[0.08]">
        {rules.hands.map((hand) => {
          const name = handName(t, hand)
          return (
            <li key={hand.id} className="flex items-center gap-2 min-h-11">
              <span className="min-w-0 flex-1 text-sm text-stone-700">{name}</span>
              <label className="flex items-center gap-1.5 text-xs text-stone-500">
                <input
                  type="checkbox"
                  checked={hand.repeats}
                  onChange={(e) => changeHand(hand.id, { repeats: e.target.checked })}
                  aria-label={t('repeatsFor', { name })}
                  className="accent-felt"
                />
                {t('repeats')}
              </label>
              <button
                type="button"
                aria-pressed={hand.doubles}
                aria-label={t('doublesFor', { name })}
                onClick={() => changeHand(hand.id, { doubles: !hand.doubles, points: 1 })}
                className={`shrink-0 w-9 h-9 rounded-lg border text-sm font-medium tabular-nums transition-colors ${
                  hand.doubles ? 'bg-felt border-felt text-[#fff]' : 'bg-white border-stone-900/10 text-stone-500 hover:bg-stone-100'
                }`}
              >
                ×
              </button>
              {hand.doubles
                ? (
                  <select
                    value={Math.max(hand.points, 1)}
                    onChange={(e) => changeHand(hand.id, { points: Number(e.target.value) })}
                    aria-label={name}
                    className={`${inputClass} !w-16 !h-9 !px-2 shrink-0 tabular-nums`}
                  >
                    {[...new Set([1, 2, 3, Math.max(hand.points, 1)])].map((n) => <option key={n} value={n}>×{2 ** n}</option>)}
                  </select>
                )
                : <PointsInput label={name} value={hand.points} onChange={(points) => changeHand(hand.id, { points })} />}
              <button
                type="button"
                onClick={() => change({ hands: rules.hands.filter((h) => h.id !== hand.id) })}
                aria-label={t('removeHand', { name })}
                className="shrink-0 w-8 h-9 -mr-2 flex items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-900 transition-colors"
              >
                <X size={16} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </li>
          )
        })}
        <li>
          <form onSubmit={addHand} className="flex gap-2 mt-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              maxLength={40}
              placeholder={t('newHand')}
              aria-label={t('newHand')}
              className={inputClass}
            />
            <button type="submit" disabled={!newName.trim()} className={`${btn.secondary} shrink-0`}>
              <Plus size={16} strokeWidth={1.5} aria-hidden="true" />{t('add')}
            </button>
          </form>
        </li>
      </ul>

      {rules.hands.some((h) => h.doubles) && rules.hands.some((h) => !h.doubles) && (
        <div role="group" aria-label={t('neverDoubled')} className="py-2">
          <p className="mb-2 text-sm text-stone-700">{t('neverDoubled')}</p>
          <div className="flex flex-wrap gap-2">
            {rules.hands.filter((h) => !h.doubles).map((h) => (
              <button
                key={h.id}
                type="button"
                aria-pressed={h.never_doubled}
                onClick={() => changeHand(h.id, { never_doubled: !h.never_doubled })}
                className={`h-8 px-2.5 rounded-md border text-xs transition-colors ${
                  h.never_doubled ? 'bg-felt border-felt text-[#fff]' : 'bg-white border-stone-900/10 text-stone-600 hover:bg-stone-100'
                }`}
              >
                {handName(t, h)}
              </button>
            ))}
          </div>
        </div>
      )}
      <NumberRow
        label={t('maxPoints')}
        value={rules.max_points}
        placeholder={t('noLimit')}
        onChange={(n) => change({ max_points: n || null })}
      />
      <div className="flex items-center justify-between gap-3 min-h-11">
        <span className="text-sm text-stone-700">{t('payRule')}</span>
        <Segmented<Rules['pay_rule']>
          label={t('payRule')}
          value={rules.pay_rule}
          onChange={(pay_rule) => change({ pay_rule })}
          options={[
            { value: 'discarder', label: t('payRuleDiscarder') },
            { value: 'shared', label: t('payRuleShared') },
          ]}
        />
      </div>
      <p className="text-xs text-stone-500">{t(rules.pay_rule === 'discarder' ? 'payRuleDiscarderHint' : 'payRuleSharedHint')}</p>

      {draft && (
        <div className="flex items-center justify-end gap-2 mt-4">
          {save.isError && <p role="alert" className="mr-auto text-sm text-danger">{getErrorMessage(save.error, t('saveError'))}</p>}
          <button type="button" onClick={() => { setDraft(null); save.reset() }} className={btn.secondary}>{t('cancel')}</button>
          <button type="button" onClick={() => save.mutate(draft)} disabled={save.isPending} className={btn.primary}>{t('saveRules')}</button>
        </div>
      )}
    </div>
  )
}

interface PointsInputProps {
  label: string
  value: number | null
  placeholder?: string
  onChange: (value: number) => void
}

function PointsInput({ label, value, placeholder = '0', onChange }: PointsInputProps) {
  return (
    <input
      type="number"
      min="0"
      max="1000"
      step="1"
      inputMode="numeric"
      aria-label={label}
      value={value || ''}
      placeholder={placeholder}
      onChange={(e) => onChange(toInt(e.target.value))}
      className={`${inputClass} ${placeholder === '0' ? '!w-16' : '!w-24'} !h-9 shrink-0 text-right tabular-nums`}
    />
  )
}

function NumberRow(props: PointsInputProps) {
  return (
    <div className="flex items-center justify-between gap-3 min-h-11">
      <span className="text-sm text-stone-700">{props.label}</span>
      <PointsInput {...props} />
    </div>
  )
}
