import { useQuery } from '@tanstack/react-query'
import type { TFunction } from 'i18next'
import { rulesApi } from '../api/client'

/** House rules are shared by every device, so pick up changes made elsewhere. */
export function useRules() {
  return useQuery({ queryKey: ['rules'], queryFn: rulesApi.get, refetchInterval: 15_000 })
}

/** Built-in hands have no stored name and are translated; added ones keep theirs. */
export const handName = (t: TFunction, hand: { id: string; name: string }) => hand.name || t(`hand.${hand.id}`)
