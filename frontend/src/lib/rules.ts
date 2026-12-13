import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { rulesApi, type HandRule, type Language } from '../api/client'

/** House rules are shared by every device, so pick up changes made elsewhere. */
export function useRules() {
  return useQuery({ queryKey: ['rules'], queryFn: rulesApi.get, refetchInterval: 15_000 })
}

/** Every set of rules, and which one is in use. */
export function useRuleSets() {
  return useQuery({ queryKey: ['rules', 'sets'], queryFn: rulesApi.sets, refetchInterval: 15_000 })
}

/** Hands that come with the app; unless renamed, they are translated by id. */
const BUILT_IN = new Set(['triplets', 'flush', 'sevenPairs', 'kong', 'kongWin', 'flower', 'singleWait', 'plain'])
export const isBuiltIn = (hand: { id: string }) => BUILT_IN.has(hand.id)

/** Names hands in the app's language, also ones recorded under their other name. */
export function useHandName() {
  const { t, i18n } = useTranslation()
  const { data: library } = useRuleSets()
  const language: Language = i18n.language === 'zh' ? 'zh' : 'en'
  return (hand: Pick<HandRule, 'id' | 'name' | 'translations'>) => {
    const known = hand.translations ?? library?.names[hand.id]
    return known?.[language] || (isBuiltIn(hand) ? t(`hand.${hand.id}`) : hand.name)
  }
}
