import { useQuery } from '@tanstack/react-query'
import { aiApi } from '../api/client'

/** Whether the server has an AI key; everything AI stays hidden without one. */
export function useAiEnabled() {
  const { data } = useQuery({ queryKey: ['aiStatus'], queryFn: aiApi.status })
  return data?.enabled ?? false
}
