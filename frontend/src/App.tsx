import { useState, useEffect, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import './i18n'
import { sessionsApi } from './api/client'
import { RemovedPlayers } from './components/RemovedPlayers'
import { RecentRounds } from './components/RecentRounds'
import { Standings } from './components/Standings'
import { Tonight } from './components/Tonight'
import { AskChat } from './components/AskChat'
import { ScoreInput } from './components/ScoreInput'
import { ScoreChart } from './components/ScoreChart'
import { RoundHistory } from './components/RoundHistory'
import { Statistics } from './components/Statistics'
import { PlayerManager } from './components/PlayerManager'
import { SessionManager } from './components/SessionManager'
import { SettingsContent } from './components/Settings'
import { Drawer } from './components/Drawer'
import { IconButton } from './components/IconButton'
import { useLiveSync } from './hooks/useLiveSync'
import { useWakeLock } from './hooks/useWakeLock'
import { usePref } from './lib/prefs'
import { useAiEnabled } from './lib/ai'
import { BarChart3, ChevronDown, History, Settings, Users } from 'lucide-react'

type DrawerType = 'history' | 'players' | 'settings' | 'sessions' | null

function App() {
  const { t, i18n } = useTranslation()
  const [activeDrawer, setActiveDrawer] = useState<DrawerType>(null)
  const closeDrawer = useCallback(() => setActiveDrawer(null), [])
  const [showStats, setShowStats] = useState(false)
  const aiEnabled = useAiEnabled()
  const [keepAwake] = usePref('keepAwake')
  useWakeLock(keepAwake === 'on')
  useLiveSync()

  // Active session badge (also consumed by ScoreInput via the same query key).
  const { data: activeSession, isPending: sessionLoading } = useQuery({
    queryKey: ['activeSession'],
    queryFn: sessionsApi.active,
  })

  const toggleLang = () => {
    const newLang = i18n.language === 'en' ? 'zh' : 'en'
    i18n.changeLanguage(newLang)
    localStorage.setItem('lang', newLang)
  }

  useEffect(() => {
    document.title = t('title')
    document.documentElement.lang = i18n.language === 'zh' ? 'zh-Hans' : 'en'
  }, [t, i18n.language])

  const openDrawer = (drawer: DrawerType) => {
    setActiveDrawer((current) => (current === drawer ? null : drawer))
  }

  const toggleStats = (show: boolean) => {
    setShowStats(show)
    window.scrollTo(0, 0)
  }

  return (
    <div className="min-h-dvh md:h-dvh bg-stone-100 text-stone-900 px-4 md:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-6 md:pb-4">
      <div className="max-w-xl md:max-w-[1600px] md:h-full mx-auto flex flex-col">
        {/* Header */}
        <header className="flex items-center justify-between gap-4 min-h-12 mb-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-semibold leading-tight truncate">{t('title')}</h1>
            <button
              type="button"
              onClick={() => openDrawer('sessions')}
              aria-label={`${t('sessions')}: ${activeSession?.name ?? t('noSession')}`}
              className="flex items-center gap-1 max-w-full h-7 px-1.5 -mx-1.5 rounded-md text-sm text-stone-600 hover:bg-stone-900/[0.05] hover:text-stone-900 transition-colors"
            >
              <span className="truncate">{sessionLoading ? '\u00A0' : activeSession?.name ?? t('noSession')}</span>
              <ChevronDown size={14} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
            </button>
          </div>
          <nav className="flex items-center gap-2 shrink-0">
            {/* Language shortcut is desktop-only; on mobile it lives in Settings. */}
            <button onClick={toggleLang} className="hidden md:inline-flex items-center h-10 px-3 rounded-lg border border-stone-900/10 bg-white text-sm text-stone-600 hover:text-stone-900 hover:bg-stone-50 transition-colors" aria-label="Toggle language">
              {i18n.language === 'en' ? '中文' : 'EN'}
            </button>
            <IconButton icon={BarChart3} label={t('statistics')} isActive={showStats} onClick={() => toggleStats(!showStats)} />
            <IconButton icon={History} label={t('history')} isActive={activeDrawer === 'history'} onClick={() => openDrawer('history')} />
            <IconButton icon={Users} label={t('players')} isActive={activeDrawer === 'players'} onClick={() => openDrawer('players')} />
            <IconButton icon={Settings} label={t('settings')} isActive={activeDrawer === 'settings'} onClick={() => openDrawer('settings')} />
          </nav>
        </header>

        {showStats && <main className="md:flex-1 md:min-h-0 md:overflow-y-auto"><Statistics onBack={() => toggleStats(false)} /></main>}

        {/* Main view: the board is the table, the standings and the night's story sit beside it.
            Only hidden behind the statistics, so a half-entered round stays as it is. */}
        <div className={`${showStats ? 'hidden' : 'grid'} gap-3 md:flex-1 md:min-h-0 md:grid-rows-[minmax(0,1fr)_auto] lg:grid-rows-1 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_380px]`}>
          <div className="flex flex-col gap-3 md:min-h-0">
            <ScoreInput />
            <RecentRounds onShowAll={() => openDrawer('history')} />
            <RemovedPlayers />
          </div>
          {/* Room at the bottom for the Ask button. */}
          <aside className={`flex flex-col gap-3 md:grid md:grid-cols-2 lg:flex lg:min-h-0 lg:overflow-y-auto ${aiEnabled ? 'pb-16' : ''}`}>
            <Standings />
            <section className="flex flex-col lg:flex-1 lg:max-h-[420px] bg-white rounded-xl border border-stone-900/[0.08] p-4 pr-2">
              <h2 className="text-sm font-semibold text-stone-900">{t('chartTitle')}</h2>
              <ScoreChart className="flex-1 min-h-[180px]" />
            </section>
            <Tonight onShowAll={() => toggleStats(true)} />
          </aside>
        </div>
      </div>

      {/* Drawers */}
      <Drawer isOpen={activeDrawer === 'history'} onClose={closeDrawer} title={t('history')} closeLabel={t('close')}>
        <RoundHistory />
      </Drawer>
      <Drawer isOpen={activeDrawer === 'players'} onClose={closeDrawer} title={t('players')} closeLabel={t('close')}>
        <PlayerManager />
      </Drawer>
      <Drawer isOpen={activeDrawer === 'settings'} onClose={closeDrawer} title={t('settings')} closeLabel={t('close')} wide>
        <SettingsContent onClose={closeDrawer} />
      </Drawer>
      <Drawer isOpen={activeDrawer === 'sessions'} onClose={closeDrawer} title={t('sessions')} closeLabel={t('close')}>
        <SessionManager onSwitched={closeDrawer} />
      </Drawer>

      <AskChat />
    </div>
  )
}

export default App
