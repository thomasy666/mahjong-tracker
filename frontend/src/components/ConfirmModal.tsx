import { useTranslation } from 'react-i18next'
import { btn } from '../lib/buttons'
import { Modal } from './Modal'

interface Props {
  title: string
  message: string
  confirmLabel: string
  onConfirm: () => void
  onClose: () => void
  pending?: boolean
}

/** An in-app replacement for window.confirm for destructive actions. */
export function ConfirmModal({ title, message, confirmLabel, onConfirm, onClose, pending = false }: Props) {
  const { t } = useTranslation()
  return (
    <Modal title={title} onClose={onClose} locked={pending}>
      <p className="text-sm text-stone-600 mb-4">{message}</p>
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onClose} className={btn.secondary}>{t('cancel')}</button>
        <button type="button" onClick={onConfirm} disabled={pending} className={btn.danger}>{confirmLabel}</button>
      </div>
    </Modal>
  )
}
