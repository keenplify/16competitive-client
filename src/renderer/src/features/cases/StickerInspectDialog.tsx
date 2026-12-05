import { X } from 'lucide-react'
import type { CaseSticker } from '../../../../shared/cases'
import { ModalDialog } from '../../components/ui/ModalDialog'
import { Button } from '../../components/ui/Button'
import { useTranslation } from '../i18n/i18n'
import { useInventoryStore } from '../inventory/inventory.store'
import labels from '../skins/skin-preview-translations.json'
import { RotatableSticker } from '../inventory/RotatableSticker'

export function StickerInspectDialog({
  sticker,
  onClose
}: {
  sticker: CaseSticker
  onClose: () => void
}) {
  const t = labels[useTranslation().language]
  const artwork = useInventoryStore((s) => s.images[sticker.imagePath])
  return (
    <ModalDialog
      open
      label={sticker.name}
      onClose={onClose}
      vguiTitlebar={false}
      className="sticker-inspect-dialog max-w-5xl"
    >
      <header className="flex items-center justify-between gap-2 border-b border-white/15 px-4 py-2">
        <h2 className="font-semibold">{sticker.name}</h2>
        <Button variant="ghost" onClick={onClose} aria-label={t.close}>
          <X size={18} />
        </Button>
      </header>
      <RotatableSticker name={sticker.name} imagePath={sticker.imagePath} artwork={artwork} />
      <p className="px-4 py-2 text-center text-sm text-neutral-400">{t.rotate}</p>
    </ModalDialog>
  )
}
