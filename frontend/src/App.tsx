import { useState, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import './i18n'
import { sessionsApi } from './api/client'
import { Standings } from './components/Standings'
import { ScoreInput } from './components/ScoreInput'
import { DiceRoller } from './components/DiceRoller'
import { RoundHistory } from './components/RoundHistory'
import { Statistics } from './components/Statistics'
import { PlayerManager } from './components/PlayerManager'
import { SessionManager } from './components/SessionManager'
import { SettingsContent } from './components/Settings'
import { Drawer } from './components/Drawer'
import { IconButton } from './components/IconButton'

type DrawerType = 'stats' | 'history' | 'players' | 'settings' | null

function App() {
  const { t, i18n } = useTranslation()
  const [activeDrawer, setActiveDrawer] = useState<DrawerType>(null)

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
  }, [t, i18n.language])

  const openDrawer = (drawer: DrawerType) => {
    setActiveDrawer(activeDrawer === drawer ? null : drawer)
  }

  return (
    <div className="min-h-screen bg-[#F2F2F7] p-4">
      <div className="max-w-xl md:max-w-5xl lg:max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex items-center justify-between mb-2">
          <h1 className="text-2xl font-bold">{t('title')}</h1>
          <div className="flex items-center gap-2">
            {/* Language shortcut is desktop-only; on mobile it lives in Settings. */}
            <button onClick={toggleLang} className="hidden md:inline-block px-3 py-1 bg-white rounded-xl shadow-sm hover:bg-gray-50 text-sm" aria-label="Toggle language">
              {i18n.language === 'en' ? '中文' : 'EN'}
            </button>
            <IconButton icon="📊" label={t('statistics')} isActive={activeDrawer === 'stats'} onClick={() => openDrawer('stats')} />
            <IconButton icon="📜" label={t('history')} isActive={activeDrawer === 'history'} onClick={() => openDrawer('history')} />
            <IconButton icon="👥" label={t('players')} isActive={activeDrawer === 'players'} onClick={() => openDrawer('players')} />
            <IconButton icon="⚙️" label={t('settings')} isActive={activeDrawer === 'settings'} onClick={() => openDrawer('settings')} />
          </div>
        </div>

        {/* Active session badge */}
        <div className="mb-4">
          {sessionLoading ? (
            <span className="inline-block px-3 py-1 bg-white rounded-full text-xs text-gray-400">…</span>
          ) : activeSession ? (
            <span className="inline-flex items-center gap-1 px-3 py-1 bg-white rounded-full text-xs shadow-sm">
              <span className="text-gray-500">{t('currentSession')}:</span>
              <strong>{activeSession.name}</strong>
            </span>
          ) : (
            <span className="inline-block px-3 py-1 bg-white rounded-full text-xs text-gray-500 shadow-sm">
              {t('noSession')}
            </span>
          )}
        </div>

        {/* Main View */}
        <div className="space-y-4 md:grid md:grid-cols-2 md:gap-4 md:space-y-0">
          <div className="space-y-4">
            <Standings />
            <DiceRoller />
          </div>
          <ScoreInput />
        </div>
      </div>

      {/* Drawers */}
      <Drawer isOpen={activeDrawer === 'stats'} onClose={() => setActiveDrawer(null)} title={t('statistics')} closeLabel={t('close')}>
        <Statistics />
      </Drawer>
      <Drawer isOpen={activeDrawer === 'history'} onClose={() => setActiveDrawer(null)} title={t('history')} closeLabel={t('close')}>
        <RoundHistory />
      </Drawer>
      <Drawer isOpen={activeDrawer === 'players'} onClose={() => setActiveDrawer(null)} title={t('players')} closeLabel={t('close')}>
        <PlayerManager />
      </Drawer>
      <Drawer isOpen={activeDrawer === 'settings'} onClose={() => setActiveDrawer(null)} title={t('settings')} closeLabel={t('close')}>
        <div className="space-y-4">
          <SessionManager />
          <SettingsContent onClose={() => setActiveDrawer(null)} />
        </div>
      </Drawer>
    </div>
  )
}

export default App
