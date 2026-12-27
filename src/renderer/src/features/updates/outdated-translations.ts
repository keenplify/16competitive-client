import type { GuardLanguage } from '../../../../shared/guard-update-translations'

interface OutdatedCopy {
  app: string
  web: string
  updateNow: string
  refresh: string
}

export const outdatedTranslations: Record<GuardLanguage, OutdatedCopy> = {
  en: {
    app: 'Your client is outdated. A new version is available.',
    web: 'Your version is outdated. A new version is available.',
    updateNow: 'Update now',
    refresh: 'Refresh'
  },
  ru: {
    app: 'Ваш клиент устарел. Доступна новая версия.',
    web: 'Ваша версия устарела. Доступна новая версия.',
    updateNow: 'Обновить сейчас',
    refresh: 'Обновить страницу'
  },
  tl: {
    app: 'Luma na ang client mo. May bagong bersyon na.',
    web: 'Luma na ang bersyon mo. May bagong bersyon na.',
    updateNow: 'I-update ngayon',
    refresh: 'I-refresh'
  },
  th: {
    app: 'ไคลเอนต์ของคุณล้าสมัยแล้ว มีเวอร์ชันใหม่พร้อมใช้งาน',
    web: 'เวอร์ชันของคุณล้าสมัยแล้ว มีเวอร์ชันใหม่พร้อมใช้งาน',
    updateNow: 'อัปเดตเลย',
    refresh: 'รีเฟรช'
  },
  id: {
    app: 'Klien Anda sudah usang. Versi baru tersedia.',
    web: 'Versi Anda sudah usang. Versi baru tersedia.',
    updateNow: 'Perbarui sekarang',
    refresh: 'Muat ulang'
  },
  hi: {
    app: 'आपका क्लाइंट पुराना हो गया है। नया वर्शन उपलब्ध है।',
    web: 'आपका वर्शन पुराना हो गया है। नया वर्शन उपलब्ध है।',
    updateNow: 'अभी अपडेट करें',
    refresh: 'रीफ़्रेश करें'
  },
  pt: {
    app: 'Seu cliente está desatualizado. Há uma nova versão disponível.',
    web: 'Sua versão está desatualizada. Há uma nova versão disponível.',
    updateNow: 'Atualizar agora',
    refresh: 'Recarregar'
  },
  ja: {
    app: 'クライアントが古くなっています。新しいバージョンがあります。',
    web: 'お使いのバージョンは古くなっています。新しいバージョンがあります。',
    updateNow: '今すぐ更新',
    refresh: '再読み込み'
  },
  es: {
    app: 'Tu cliente está desactualizado. Hay una nueva versión disponible.',
    web: 'Tu versión está desactualizada. Hay una nueva versión disponible.',
    updateNow: 'Actualizar ahora',
    refresh: 'Actualizar'
  }
}
