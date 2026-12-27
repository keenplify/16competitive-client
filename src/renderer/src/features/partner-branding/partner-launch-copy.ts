import { useTranslation, type SupportedLanguageCode } from '../i18n/i18n'

type BaseKey =
  | 'title'
  | 'description'
  | 'waiting'
  | 'ready'
  | 'cancelled'
  | 'accept'
  | 'decline'
  | 'accepted'
  | 'pending'
  | 'connecting'
  | 'retry'
  | 'close'
  | 'error'
  | 'seconds'
type ExtraKey =
  | 'inGame'
  | 'serverConfirmed'
  | 'rankedQueue'
  | 'queuedRanked'
  | 'voiceOff'
  | 'voiceEveryone'
  | 'voiceTeam'
  | 'partyVoice'
type Key = BaseKey | ExtraKey
const rows: Record<SupportedLanguageCode, Record<BaseKey, string>> = {
  en: {
    title: 'Party ready check',
    description: 'Your party is joining {{server}}. Everyone must accept.',
    waiting: 'Waiting for everyone',
    ready: 'Everyone accepted. Opening the game…',
    cancelled: 'The party launch was declined or expired.',
    accept: 'Accept',
    decline: 'Decline',
    accepted: 'Ready',
    pending: 'Waiting',
    connecting: 'Opening game…',
    retry: 'Retry launch',
    close: 'Close',
    error: 'Could not complete the party launch. Try again.',
    seconds: '{{seconds}}s left'
  },
  ru: {
    title: 'Проверка готовности группы',
    description: 'Ваша группа подключается к {{server}}. Все должны принять.',
    waiting: 'Ожидаем всех участников',
    ready: 'Все приняли. Запускаем игру…',
    cancelled: 'Запуск группы отклонён или время истекло.',
    accept: 'Принять',
    decline: 'Отклонить',
    accepted: 'Готов',
    pending: 'Ожидание',
    connecting: 'Запускаем игру…',
    retry: 'Повторить запуск',
    close: 'Закрыть',
    error: 'Не удалось запустить группу. Попробуйте снова.',
    seconds: 'Осталось {{seconds}} с'
  },
  tl: {
    title: 'Party ready check',
    description: 'Sasali ang party ninyo sa {{server}}. Kailangang tumanggap ang lahat.',
    waiting: 'Naghihintay sa lahat',
    ready: 'Tanggap na ng lahat. Binubuksan ang game…',
    cancelled: 'Tinanggihan o nag-expire ang party launch.',
    accept: 'Tanggapin',
    decline: 'Tanggihan',
    accepted: 'Handa',
    pending: 'Naghihintay',
    connecting: 'Binubuksan ang game…',
    retry: 'Subukang buksan ulit',
    close: 'Isara',
    error: 'Hindi natuloy ang party launch. Subukan ulit.',
    seconds: '{{seconds}}s na lang'
  },
  th: {
    title: 'ยืนยันความพร้อมของปาร์ตี้',
    description: 'ปาร์ตี้ของคุณจะเข้า {{server}} ทุกคนต้องยอมรับ',
    waiting: 'รอสมาชิกทุกคน',
    ready: 'ทุกคนยอมรับแล้ว กำลังเปิดเกม…',
    cancelled: 'การเข้าร่วมถูกปฏิเสธหรือหมดเวลา',
    accept: 'ยอมรับ',
    decline: 'ปฏิเสธ',
    accepted: 'พร้อม',
    pending: 'รออยู่',
    connecting: 'กำลังเปิดเกม…',
    retry: 'ลองเปิดเกมอีกครั้ง',
    close: 'ปิด',
    error: 'เข้าร่วมพร้อมกันไม่ได้ โปรดลองอีกครั้ง',
    seconds: 'เหลือ {{seconds}} วินาที'
  },
  id: {
    title: 'Konfirmasi kesiapan party',
    description: 'Party Anda akan masuk ke {{server}}. Semua anggota harus menerima.',
    waiting: 'Menunggu semua anggota',
    ready: 'Semua menerima. Membuka game…',
    cancelled: 'Peluncuran party ditolak atau kedaluwarsa.',
    accept: 'Terima',
    decline: 'Tolak',
    accepted: 'Siap',
    pending: 'Menunggu',
    connecting: 'Membuka game…',
    retry: 'Coba buka lagi',
    close: 'Tutup',
    error: 'Gagal meluncurkan party. Coba lagi.',
    seconds: 'Sisa {{seconds}} dtk'
  },
  hi: {
    title: 'पार्टी रेडी चेक',
    description: 'आपकी पार्टी {{server}} में जा रही है। सभी को स्वीकार करना होगा।',
    waiting: 'सभी का इंतज़ार है',
    ready: 'सभी ने स्वीकार किया। गेम खुल रहा है…',
    cancelled: 'पार्टी लॉन्च अस्वीकार हुआ या समय समाप्त हुआ।',
    accept: 'स्वीकार करें',
    decline: 'मना करें',
    accepted: 'तैयार',
    pending: 'इंतज़ार',
    connecting: 'गेम खुल रहा है…',
    retry: 'फिर से खोलें',
    close: 'बंद करें',
    error: 'पार्टी लॉन्च पूरा नहीं हुआ। फिर कोशिश करें।',
    seconds: '{{seconds}} सेकंड बचे'
  },
  pt: {
    title: 'Confirmação do grupo',
    description: 'Seu grupo vai entrar em {{server}}. Todos precisam aceitar.',
    waiting: 'Aguardando todos',
    ready: 'Todos aceitaram. Abrindo o jogo…',
    cancelled: 'A entrada do grupo foi recusada ou expirou.',
    accept: 'Aceitar',
    decline: 'Recusar',
    accepted: 'Pronto',
    pending: 'Aguardando',
    connecting: 'Abrindo o jogo…',
    retry: 'Tentar abrir novamente',
    close: 'Fechar',
    error: 'Não foi possível entrar com o grupo. Tente novamente.',
    seconds: '{{seconds}} s restantes'
  },
  ja: {
    title: 'パーティー準備確認',
    description: 'パーティーで{{server}}に参加します。全員の承認が必要です。',
    waiting: '全員の返答を待っています',
    ready: '全員が承認しました。ゲームを起動中…',
    cancelled: '参加が拒否されたか、時間切れになりました。',
    accept: '承認',
    decline: '拒否',
    accepted: '準備完了',
    pending: '待機中',
    connecting: 'ゲームを起動中…',
    retry: '起動を再試行',
    close: '閉じる',
    error: 'パーティーで参加できませんでした。もう一度お試しください。',
    seconds: '残り{{seconds}}秒'
  },
  es: {
    title: 'Confirmación del grupo',
    description: 'Tu grupo va a entrar en {{server}}. Todos deben aceptar.',
    waiting: 'Esperando a todos',
    ready: 'Todos aceptaron. Abriendo el juego…',
    cancelled: 'El inicio del grupo fue rechazado o expiró.',
    accept: 'Aceptar',
    decline: 'Rechazar',
    accepted: 'Listo',
    pending: 'En espera',
    connecting: 'Abriendo el juego…',
    retry: 'Reintentar inicio',
    close: 'Cerrar',
    error: 'No se pudo completar el inicio del grupo. Inténtalo de nuevo.',
    seconds: 'Quedan {{seconds}} s'
  }
}
export function usePartnerLaunchText() {
  const { language } = useTranslation()
  return (key: Key, values: Record<string, string | number> = {}) => {
    const extras: Record<SupportedLanguageCode, Record<ExtraKey, string>> = {
      en: {
        inGame: 'In game',
        serverConfirmed: 'Connected to {{server}}',
        rankedQueue: 'Queue for ranked 5v5',
        queuedRanked: 'Ranked search active',
        voiceOff: 'Server voice off',
        voiceEveryone: 'Server voice: everyone',
        voiceTeam: 'Server voice: team',
        partyVoice: 'Party voice stays together'
      },
      ru: {
        inGame: 'В игре',
        serverConfirmed: 'Подключено к {{server}}',
        rankedQueue: 'В очередь рейтингового 5 на 5',
        queuedRanked: 'Поиск рейтинговой игры',
        voiceOff: 'Голос сервера выключен',
        voiceEveryone: 'Голос сервера: все',
        voiceTeam: 'Голос сервера: команда',
        partyVoice: 'Голос группы остаётся общим'
      },
      tl: {
        inGame: 'Nasa laro',
        serverConfirmed: 'Nakakonekta sa {{server}}',
        rankedQueue: 'Pumila sa ranked 5v5',
        queuedRanked: 'Naghahanap ng ranked',
        voiceOff: 'Naka-off ang server voice',
        voiceEveryone: 'Server voice: lahat',
        voiceTeam: 'Server voice: team',
        partyVoice: 'Magkasama pa rin ang party voice'
      },
      th: {
        inGame: 'อยู่ในเกม',
        serverConfirmed: 'เชื่อมต่อกับ {{server}}',
        rankedQueue: 'เข้าคิวแรงก์ 5v5',
        queuedRanked: 'กำลังค้นหาเกมแรงก์',
        voiceOff: 'ปิดเสียงเซิร์ฟเวอร์',
        voiceEveryone: 'เสียงเซิร์ฟเวอร์: ทุกคน',
        voiceTeam: 'เสียงเซิร์ฟเวอร์: ทีม',
        partyVoice: 'เสียงปาร์ตี้ยังอยู่ด้วยกัน'
      },
      id: {
        inGame: 'Dalam game',
        serverConfirmed: 'Terhubung ke {{server}}',
        rankedQueue: 'Antre ranked 5v5',
        queuedRanked: 'Mencari ranked',
        voiceOff: 'Suara server mati',
        voiceEveryone: 'Suara server: semua',
        voiceTeam: 'Suara server: tim',
        partyVoice: 'Suara party tetap bersama'
      },
      hi: {
        inGame: 'गेम में',
        serverConfirmed: '{{server}} से जुड़े हैं',
        rankedQueue: 'रैंक्ड 5v5 कतार में जाएँ',
        queuedRanked: 'रैंक्ड खोज जारी है',
        voiceOff: 'सर्वर वॉइस बंद',
        voiceEveryone: 'सर्वर वॉइस: सभी',
        voiceTeam: 'सर्वर वॉइस: टीम',
        partyVoice: 'पार्टी वॉइस साथ रहती है'
      },
      pt: {
        inGame: 'No jogo',
        serverConfirmed: 'Conectado a {{server}}',
        rankedQueue: 'Entrar na fila 5v5 ranqueada',
        queuedRanked: 'Busca ranqueada ativa',
        voiceOff: 'Voz do servidor desligada',
        voiceEveryone: 'Voz do servidor: todos',
        voiceTeam: 'Voz do servidor: equipe',
        partyVoice: 'A voz do grupo continua unida'
      },
      ja: {
        inGame: 'ゲーム中',
        serverConfirmed: '{{server}}に接続中',
        rankedQueue: 'ランク5対5のキューに入る',
        queuedRanked: 'ランクマッチを検索中',
        voiceOff: 'サーバーボイス：オフ',
        voiceEveryone: 'サーバーボイス：全員',
        voiceTeam: 'サーバーボイス：チーム',
        partyVoice: 'パーティーボイスは継続'
      },
      es: {
        inGame: 'En partida',
        serverConfirmed: 'Conectado a {{server}}',
        rankedQueue: 'Entrar en la cola de 5v5 clasificatorio',
        queuedRanked: 'Búsqueda clasificatoria activa',
        voiceOff: 'Voz del servidor desactivada',
        voiceEveryone: 'Voz del servidor: todos',
        voiceTeam: 'Voz del servidor: equipo',
        partyVoice: 'La voz del grupo se mantiene unida'
      }
    }
    let result =
      key in extras[language] ? extras[language][key as ExtraKey] : rows[language][key as BaseKey]
    for (const [name, value] of Object.entries(values))
      result = result.replaceAll(`{{${name}}}`, String(value))
    return result
  }
}
