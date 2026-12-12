import { useState, useEffect, useCallback } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import './i18n'
import { sessionsApi } from './api/client'
import { RemovedPlayers } from './components/RemovedPlayers'
import { RecentRounds } from './components/RecentRounds'
import { SessionStats } from './components/SessionStats'
import { ScoreInput } from './components/ScoreInput'
import { DiceRoller } from './components/DiceRoller'
import { RoundHistory } from './components/RoundHistory'
import { Statistics } from './components/Statistics'
import { PlayerManager } from './components/PlayerManager'
import { SessionManager } from './components/SessionManager'
import { SettingsContent } from './components/Settings'
import { Drawer } from './components/Drawer'
import { IconButton } from './components/IconButton'
import { useLiveSync } from './hooks/useLiveSync'
import { BarChart3, History, Settings, Users } from 'lucide-react'

type DrawerType = 'stats' | 'history' | 'players' | 'settings' | null

function App() {
  const { t, i18n } = useTranslation()
  const [activeDrawer, setActiveDrawer] = useState<DrawerType>(null)
  const closeDrawer = useCallback(() => setActiveDrawer(null), [])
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

  return (
    <div className="min-h-dvh md:h-dvh bg-stone-100 text-stone-900 px-4 md:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] pb-6 md:pb-4">
      <div className="max-w-xl md:max-w-[1600px] md:h-full mx-auto flex flex-col">
        {/* Header */}
        <header className="flex items-center justify-between gap-4 min-h-12 mb-3">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold leading-tight truncate">{t('title')}</h1>
            <p className="text-[13px] text-stone-500 truncate">
              {sessionLoading ? '\u00A0' : activeSession ? (
                <>{t('currentSession')} · <span className="text-stone-800 font-medium">{activeSession.name}</span></>
              ) : t('noSession')}
            </p>
          </div>
          <nav className="flex items-center gap-2 shrink-0">
            {/* Language shortcut is desktop-only; on mobile it lives in Settings. */}
            <button onClick={toggleLang} className="hidden md:inline-flex items-center h-10 px-3 rounded-lg border border-stone-900/10 bg-white text-sm text-stone-600 hover:text-stone-900 hover:bg-stone-50 transition-colors" aria-label="Toggle language">
              {i18n.language === 'en' ? '中文' : 'EN'}
            </button>
            <IconButton icon={BarChart3} label={t('statistics')} isActive={activeDrawer === 'stats'} onClick={() => openDrawer('stats')} />
            <IconButton icon={History} label={t('history')} isActive={activeDrawer === 'history'} onClick={() => openDrawer('history')} />
            <IconButton icon={Users} label={t('players')} isActive={activeDrawer === 'players'} onClick={() => openDrawer('players')} />
            <IconButton icon={Settings} label={t('settings')} isActive={activeDrawer === 'settings'} onClick={() => openDrawer('settings')} />
          </nav>
        </header>

        {/* Main view: the board is the table, dice sit beside it. */}
        <div className="grid gap-3 md:flex-1 md:min-h-0 md:grid-cols-[minmax(0,1fr)_280px] lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="flex flex-col gap-3 md:min-h-0">
            <ScoreInput />
            <RecentRounds onShowAll={() => openDrawer('history')} />
            <RemovedPlayers />
          </div>
          <aside className="flex flex-col gap-3 md:min-h-0 md:overflow-y-auto">
            <DiceRoller />
            <SessionStats onShowAll={() => openDrawer('stats')} />
          </aside>
        </div>
      </div>

      {/* Drawers */}
      <Drawer isOpen={activeDrawer === 'stats'} onClose={closeDrawer} title={t('statistics')} closeLabel={t('close')}>
        <Statistics />
      </Drawer>
      <Drawer isOpen={activeDrawer === 'history'} onClose={closeDrawer} title={t('history')} closeLabel={t('close')}>
        <RoundHistory />
      </Drawer>
      <Drawer isOpen={activeDrawer === 'players'} onClose={closeDrawer} title={t('players')} closeLabel={t('close')}>
        <PlayerManager />
      </Drawer>
      <Drawer isOpen={activeDrawer === 'settings'} onClose={closeDrawer} title={t('settings')} closeLabel={t('close')}>
        <div className="space-y-6">
          <SessionManager />
          <SettingsContent onClose={closeDrawer} />
        </div>
      </Drawer>
    </div>
  )
}

export default App
