import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { gameApi, roundsApi, type Statistic } from '../api/client'
import { formatSigned, playerColor, scoreColor } from '../lib/format'
import { AskStats } from './AskStats'
import { HandStats } from './HandStats'
import { ScoreChart } from './ScoreChart'
import { Segmented } from './Segmented'

type Scope = 'session' | 'all'

export function Statistics() {
  const { t } = useTranslation()
  const [scope, setScope] = useState<Scope>('session')
  return (
    <div className="space-y-6">
      <AskStats />
      <Segmented<Scope>
        label={t('statisticsFor')}
        value={scope}
        onChange={setScope}
        options={[{ value: 'session', label: t('thisSession') }, { value: 'all', label: t('allTime') }]}
      />
      {scope === 'session' ? <SessionStatistics /> : <AllTime />}
    </div>
  )
}

function SessionStatistics() {
  const { t } = useTranslation()
  const { data: stats, isError } = useQuery({ queryKey: ['statistics'], queryFn: gameApi.statistics })
  const { data: rounds } = useQuery({ queryKey: ['rounds'], queryFn: roundsApi.list })
  const { data: standings } = useQuery({ queryKey: ['standings'], queryFn: gameApi.standings })

  if (isError) return <p className="text-danger">{t('loadError')}</p>
  if (!stats) return <p className="text-stone-400">{t('loading')}</p>
  if (!stats.length) return <p className="text-stone-500">{t('noStatistics')}</p>
  return (
    <>
      <ScoreChart className="h-64" />
      <ResultsTable
        rows={stats}
        columns={[
          { label: t('rounds'), value: (s) => s.rounds },
          { label: t('winRate'), value: (s) => `${s.win_rate}%` },
          { label: t('avg'), value: (s) => s.avg, signed: true },
          { label: t('best'), value: (s) => s.best, signed: true },
          { label: t('worst'), value: (s) => s.worst, signed: true },
        ]}
      />
      {rounds && standings && <HandStats rounds={rounds} people={standings} />}
    </>
  )
}

function AllTime() {
  const { t } = useTranslation()
  const { data, isError } = useQuery({ queryKey: ['allTime'], queryFn: gameApi.allTime })

  if (isError) return <p className="text-danger">{t('loadError')}</p>
  if (!data) return <p className="text-stone-400">{t('loading')}</p>
  if (!data.people.length) return <p className="text-stone-500">{t('noStatistics')}</p>
  return (
    <>
      <ResultsTable
        rows={data.people}
        columns={[
          { label: t('sessions'), value: (s) => s.sessions },
          { label: t('rounds'), value: (s) => s.rounds },
          { label: t('winRate'), value: (s) => `${s.win_rate}%` },
          { label: t('avg'), value: (s) => s.avg, signed: true },
          { label: t('total'), value: (s) => s.total, signed: true },
        ]}
      />
      <HandStats rounds={data.rounds} people={data.people} />
    </>
  )
}

interface ResultsTableProps<T extends Statistic> {
  rows: T[]
  columns: (
    | { label: string; value: (row: T) => number; signed: true }
    | { label: string; value: (row: T) => number | string; signed?: false }
  )[]
}

function ResultsTable<T extends Statistic>({ rows, columns }: ResultsTableProps<T>) {
  const { t } = useTranslation()
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="border-b border-stone-900/10 text-xs text-stone-500">
            <th scope="col" className="py-2 pr-2 text-left font-normal">{t('players')}</th>
            {columns.map((c) => <th key={c.label} scope="col" className="py-2 pl-2 text-right font-normal">{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className={`border-b border-stone-900/[0.05] ${row.removed ? 'text-stone-400' : 'text-stone-700'}`}>
              <th scope="row" className="py-2 pr-2 text-left font-medium">
                <span className="inline-flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: playerColor(row.color) }} aria-hidden="true" />
                  {row.name}
                </span>
              </th>
              {columns.map((c) => c.signed
                ? <td key={c.label} className={`pl-2 text-right ${scoreColor(c.value(row))}`}>{formatSigned(c.value(row))}</td>
                : <td key={c.label} className="pl-2 text-right">{c.value(row)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
