import { useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ArrowLeft } from 'lucide-react'
import { gameApi, roundsApi, type Statistic } from '../api/client'
import { btn } from '../lib/buttons'
import { formatSigned, playerColor, scoreColor } from '../lib/format'
import { handStats } from '../lib/handStats'
import { useRules } from '../lib/rules'
import { headToHead, type StoryRound } from '../lib/story'
import { Card } from './Card'
import { HandKinds, HandTable } from './HandStats'
import { HeadToHead } from './HeadToHead'
import { PersonCard } from './PersonCard'
import { Records } from './Records'
import { ScoreChart } from './ScoreChart'
import { Segmented } from './Segmented'

type Scope = 'session' | 'all'

export interface StatPerson {
  id: number
  name: string
  color: string
  avatar_path: string | null
  removed: boolean
  score: number
}

export function Statistics({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation()
  const [scope, setScope] = useState<Scope>('session')
  return (
    <div className="pb-20">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-3">
        <button type="button" onClick={onBack} className={btn.secondary}>
          <ArrowLeft size={16} strokeWidth={1.5} aria-hidden="true" />{t('backToTable')}
        </button>
        <h2 className="text-lg font-semibold mr-auto">{t('statistics')}</h2>
        <Segmented<Scope>
          label={t('statisticsFor')}
          large
          value={scope}
          onChange={setScope}
          options={[{ value: 'session', label: t('thisSession') }, { value: 'all', label: t('allTime') }]}
        />
      </div>
      {scope === 'session' ? <SessionStatistics /> : <AllTime />}
    </div>
  )
}

function SessionStatistics() {
  const { t } = useTranslation()
  const stats = useQuery({ queryKey: ['statistics'], queryFn: gameApi.statistics })
  const rounds = useQuery({ queryKey: ['rounds'], queryFn: roundsApi.list })
  const standings = useQuery({ queryKey: ['standings'], queryFn: gameApi.standings })
  const story = useMemo(() => rounds.data && [...rounds.data].reverse(), [rounds.data])

  if (stats.isError || rounds.isError || standings.isError) return <p className="text-danger">{t('loadError')}</p>
  if (!stats.data || !story || !standings.data) return <p className="text-stone-500">{t('loading')}</p>
  if (!stats.data.length) return <p className="text-stone-500">{t('noStatistics')}</p>
  return (
    <Page people={standings.data} rounds={story} chart={<Card title={t('chartTitle')}><ScoreChart className="h-72" /></Card>}>
      <Card title={t('scores')}>
        <ResultsTable
          rows={standings.data.flatMap((p) => stats.data.find((s) => s.id === p.id) ?? [])}
          columns={[
            { label: t('rounds'), value: (s) => s.rounds },
            { label: t('winRate'), value: (s) => `${s.win_rate}%` },
            { label: t('avg'), value: (s) => s.avg, signed: true },
            { label: t('best'), value: (s) => s.best, signed: true },
            { label: t('worst'), value: (s) => s.worst, signed: true },
          ]}
        />
      </Card>
    </Page>
  )
}

function AllTime() {
  const { t } = useTranslation()
  const { data, isError } = useQuery({ queryKey: ['allTime'], queryFn: gameApi.allTime })

  if (isError) return <p className="text-danger">{t('loadError')}</p>
  if (!data) return <p className="text-stone-500">{t('loading')}</p>
  if (!data.people.length) return <p className="text-stone-500">{t('noStatistics')}</p>
  return (
    <Page people={data.people.map((p) => ({ ...p, score: p.total }))} rounds={data.rounds}>
      <Card title={t('scores')}>
        <ResultsTable
          rows={data.people}
          columns={[
            { label: t('sessions'), value: (s) => s.sessions },
            { label: t('rounds'), value: (s) => s.rounds },
            { label: t('winRate'), value: (s) => `${s.win_rate}%` },
            { label: t('avg'), value: (s) => s.avg, signed: true },
            { label: t('best'), value: (s) => s.best, signed: true },
            { label: t('worst'), value: (s) => s.worst, signed: true },
            { label: t('total'), value: (s) => s.total, signed: true },
          ]}
        />
      </Card>
    </Page>
  )
}

interface PageProps {
  /** From first to last. */
  people: StatPerson[]
  /** Oldest first. */
  rounds: StoryRound[]
  chart?: ReactNode
  /** The table of scores. */
  children: ReactNode
}

/** The same page for one session or for all of them. */
function Page({ people, rounds, chart, children }: PageProps) {
  const { t } = useTranslation()
  const { hands, versus, played } = useMemo(() => ({
    hands: handStats(rounds),
    versus: headToHead(rounds),
    played: new Set(rounds.flatMap((r) => r.scores.map((s) => s.player_id))),
  }), [rounds])
  const shown = people.filter((p) => played.has(p.id))
  const { data: rules } = useRules()
  const extras = new Set(['flower', ...(rules?.hands ?? []).filter((h) => h.never_doubled).map((h) => h.id)])
  const tracked = rounds.filter((r) => r.events?.some((e) => e.kind === 'win')).length

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {!tracked && (
        <p className="lg:col-span-2 px-4 py-3 rounded-xl bg-felt/10 text-sm text-stone-800">{t('noHandStats')}</p>
      )}
      <ul className="lg:col-span-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {shown.map((p) => <PersonCard key={p.id} person={p} people={shown} hands={hands} versus={versus} extras={extras} tracked={tracked > 0} />)}
      </ul>
      <HeadToHead people={shown} versus={versus} rounds={rounds.length} />
      <Records people={people} rounds={rounds} />
      {/* Two columns that fill up on their own, so cards of different heights leave no holes. */}
      <div className="grid gap-3 content-start min-w-0">
        {chart ?? children}
        {tracked > 0 && <HandTable people={shown} hands={hands} tracked={tracked} />}
      </div>
      <div className="grid gap-3 content-start min-w-0">
        {chart && children}
        {tracked > 0 && <HandKinds people={shown} hands={hands} />}
      </div>
    </div>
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
            <tr key={row.id} className={`border-b border-stone-900/[0.05] last:border-0 ${row.removed ? 'text-stone-400' : 'text-stone-700'}`}>
              <th scope="row" className="h-11 pr-2 text-left font-medium">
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
