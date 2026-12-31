import type { SupportedLanguageCode } from './i18n'

const english = {
  'customRoom.chooseBetForFormat':
    'Choose a bet below to play this format. No bet plays Race to 5.',
  'customRoom.raceToFiveNeedsBet':
    'Race to 30 and MR12 need a bet. Race to 5 is played without a bet.',
  'customRoom.saving': 'Saving room settings…',
  'customRoom.saved': 'Room settings saved.',
  'customRoom.technicalTimeouts': 'Technical timeouts',
  'customRoom.technicalTimeoutHint':
    'A disconnect or /pause holds the next round for up to 60 seconds. Three per team. Use /unpause to resume.',
  'customRoom.fadeToBlack': 'Fade to black',
  'customRoom.fadeToBlackHint':
    'Dead players see a black screen until the next round, so they cannot watch or call out for teammates.',
  'customRoom.knifeRound': 'Knife round',
  'customRoom.knifeRoundHint':
    'The match opens with a knife round: knives only, no buying. It does not count, and its winners start as Terrorists.',
  'customRoom.disableBreaks': 'Disable breaks',
  'customRoom.disableBreaksHint':
    'By default a player can type /break in game to sit out as a spectator and /unbreak again to return. Tick this to turn breaks off.',
  'customRoom.classicModeHint':
    'Everyone in the match sees the original CS 1.6 models, with no skins. Useful for tournaments where players don’t want skins. CS 1.6 only. Off for every new room.',
  'customRoom.friendlyFire': 'Friendly fire',
  'customRoom.friendlyFireHint': 'Allow teammates to damage each other. Has no effect in FFA.',
  'customRoom.startingMoney': 'Starting money',
  'customRoom.roundTime': 'Round time (minutes)',
  'customRoom.roundTimeHint': '0.1–60 minutes. Leave blank to use the mode and map default.',
  'customRoom.freezeTime': 'Freeze time (seconds)',
  'customRoom.freezeTimeHint':
    '0–20 seconds before each round starts. Leave blank to use the mode default.',
  'customRoom.moneyHint': 'Default: $800. Maximum: $16,000.',
  'customRoom.settings': 'Room settings',
  'customRoom.description': 'Save your changes before starting the ready check.',
  'customRoom.rules': 'Rules',
  'customRoom.default': 'Default',
  'customRoom.title': 'Room title',
  'customRoom.mode': 'Mode',
  'customRoom.map': 'Map',
  'customRoom.password': 'Password',
  'customRoom.optionalPassword': 'Optional password',
  'customRoom.replacePassword': 'Replace password',
  'customRoom.passwordHint': 'Leave blank to keep the current password.',
  'customRoom.cancel': 'Cancel',
  'customRoom.save': 'Save changes',
  'customRoom.close': 'Close room settings',
  'customRoom.saveFailed': 'Could not save room settings. Check your selections and try again.',
  'customRoom.start': 'Start ready check',
  'customRoom.mode.unrated': 'Unranked',
  'customRoom.mode.2v2': '2v2',
  'customRoom.mode.legacy': 'Legacy',
  'customRoom.mode.legacy_3v3': 'Legacy 3v3',
  'customRoom.mode.cs13_3v3': 'CS13',
  'customRoom.mode.cs13_1v1': 'CS 1.3 1v1',
  'customRoom.mode.ffa': 'FFA',
  'customRoom.mode.arena': 'Arena',
  'customRoom.betTitle': 'Custom game betting',
  'customRoom.betPerTeam': 'Stake per team',
  'customRoom.betHint':
    'Everyone on a team pays an equal share. Losers forfeit their share; the winning team splits the pot after the 20% platform cut.',
  'customRoom.betNoBet': 'No bet',
  'customRoom.betCustom': 'Custom per team',
  'customRoom.betCustomPlaceholder': 'e.g. 150',
  'customRoom.betPcashValue': '{{amount}} PCash',
  'customRoom.betInsufficient': 'Some players lack the Papa Cash for their share.',
  'customRoom.lock.community': 'Only members of {{community}} can join this room.',
  'customRoom.lock.vip': 'You need VIP to join this room.',
  'customRoom.lock.communityVip': 'Only VIP members of {{community}} can join this room.',
  'customRoom.lock.host': 'the host community',
  'customRoom.topUpRequired': 'Top up at least {{amount}} to play custom games in your community.',
  'customRoom.vipRequired': 'Custom games are a VIP feature in your community.',
  'customRoom.betShare': 'BET: {{amount}}',
  'customRoom.joinUnavailable': 'Unavailable',
  'customRoom.betCommunityRequired':
    "Only members of the host's community can join a room with a bet.",
  'customRoom.betShortTooltip':
    'Needs {{amount}} to play in this room. The game cannot start while a player is short.',
  'customRoom.vipGateTitle': 'Extra VIP features',
  'customRoom.vipGateHint':
    'Only active VIP members can create and join custom games in this community.',
  'customRoom.vipExpired': 'Your membership expired on {{date}}.',
  'customRoom.vipCreateTooltip': 'You need to be a {{community}} VIP to create custom rooms.',
  'customRoom.vipJoinToast': 'You need to be a {{community}} VIP to join custom rooms.',
  'customRoom.betShortTooltipSelf':
    'You need {{amount}} to play in this room. Balance: {{balance}}.'
} as const

type RoomSettingsTranslations = Record<keyof typeof english, string>

export const roomSettingsTranslations: Record<SupportedLanguageCode, RoomSettingsTranslations> = {
  en: english,
  ru: {
    'customRoom.chooseBetForFormat':
      'Выберите ставку ниже, чтобы играть в этом формате. Без ставки играют до 5 побед.',
    'customRoom.raceToFiveNeedsBet':
      'Для «До 30 побед» и MR12 нужна ставка. До 5 побед играют без ставки.',
    'customRoom.saving': 'Сохранение настроек…',
    'customRoom.saved': 'Настройки комнаты сохранены.',
    'customRoom.technicalTimeouts': 'Технические паузы',
    'customRoom.technicalTimeoutHint':
      'При отключении или по /pause следующий раунд задерживается до 60 секунд. По три паузы на команду. Для продолжения введите /unpause.',
    'customRoom.fadeToBlack': 'Затемнение экрана',
    'customRoom.fadeToBlackHint':
      'После смерти экран остаётся чёрным до следующего раунда: нельзя наблюдать и подсказывать команде.',
    'customRoom.knifeRound': 'Ножевой раунд',
    'customRoom.knifeRoundHint':
      'Матч начинается с раунда на ножах: только ножи, без закупки. Он не идёт в счёт, победители начинают за террористов.',
    'customRoom.disableBreaks': 'Отключить перерывы',
    'customRoom.disableBreaksHint':
      'По умолчанию игрок может написать /break в игре, чтобы уйти в наблюдатели, и снова /unbreak, чтобы вернуться. Отметьте, чтобы отключить перерывы.',
    'customRoom.classicModeHint':
      'Все в матче видят оригинальные модели CS 1.6 без скинов. Удобно для турниров, где скины не нужны. Только CS 1.6. В каждой новой комнате выключено.',
    'customRoom.friendlyFire': 'Огонь по своим',
    'customRoom.friendlyFireHint': 'Разрешить урон союзникам. Не влияет на FFA.',
    'customRoom.startingMoney': 'Стартовые деньги',
    'customRoom.roundTime': 'Время раунда (минуты)',
    'customRoom.roundTimeHint': '0.1–60 минут. Оставьте пустым, чтобы использовать время режима и карты.',
    'customRoom.freezeTime': 'Время заморозки (секунды)',
    'customRoom.freezeTimeHint':
      '0–20 секунд перед началом каждого раунда. Оставьте пустым, чтобы использовать значение режима.',
    'customRoom.moneyHint': 'По умолчанию: $800. Максимум: $16 000.',
    'customRoom.settings': 'Настройки комнаты',
    'customRoom.description': 'Сохраните изменения перед проверкой готовности.',
    'customRoom.rules': 'Правила',
    'customRoom.default': 'По умолчанию',
    'customRoom.title': 'Название комнаты',
    'customRoom.mode': 'Режим',
    'customRoom.map': 'Карта',
    'customRoom.password': 'Пароль',
    'customRoom.optionalPassword': 'Необязательный пароль',
    'customRoom.replacePassword': 'Заменить пароль',
    'customRoom.passwordHint': 'Оставьте пустым, чтобы сохранить текущий пароль.',
    'customRoom.cancel': 'Отмена',
    'customRoom.save': 'Сохранить',
    'customRoom.close': 'Закрыть настройки комнаты',
    'customRoom.saveFailed':
      'Не удалось сохранить настройки. Проверьте выбранные параметры и повторите попытку.',
    'customRoom.start': 'Проверить готовность',
    'customRoom.mode.unrated': 'Без рейтинга',
    'customRoom.mode.2v2': '2v2',
    'customRoom.mode.legacy': 'Классика',
    'customRoom.mode.legacy_3v3': 'Классика 3v3',
    'customRoom.mode.cs13_3v3': 'CS13',
    'customRoom.mode.cs13_1v1': 'CS 1.3 1v1',
    'customRoom.mode.ffa': 'Каждый за себя',
    'customRoom.mode.arena': 'Арена',
    'customRoom.betTitle': 'Ставки в своих играх',
    'customRoom.betPerTeam': 'Ставка за команду',
    'customRoom.betHint':
      'Каждый игрок команды платит равную долю. Проигравшие теряют долю; победившая команда делит банк за вычетом 20% платформы.',
    'customRoom.betNoBet': 'Без ставки',
    'customRoom.betCustom': 'Своя сумма за команду',
    'customRoom.betCustomPlaceholder': 'напр. 150',
    'customRoom.betPcashValue': '{{amount}} PCash',
    'customRoom.betInsufficient': 'У некоторых игроков не хватает Papa Cash на свою долю.',
    'customRoom.lock.community': 'В эту комнату могут войти только участники {{community}}.',
    'customRoom.lock.vip': 'Для входа в эту комнату нужен VIP-статус.',
    'customRoom.lock.communityVip': 'В эту комнату могут войти только VIP-участники {{community}}.',
    'customRoom.lock.host': 'сообщества организатора',
    'customRoom.topUpRequired':
      'Пополните баланс минимум на {{amount}}, чтобы играть в свои игры в вашем сообществе.',
    'customRoom.vipRequired': 'Свои игры — VIP-функция вашего сообщества.',
    'customRoom.betShare': 'СТАВКА: {{amount}}',
    'customRoom.joinUnavailable': 'Недоступно',
    'customRoom.betCommunityRequired':
      'В комнату со ставкой могут входить только участники сообщества хоста.',
    'customRoom.betShortTooltip':
      'Нужно {{amount}} для игры в этой комнате. Игра не начнётся, пока у игрока не хватает средств.',
    'customRoom.vipGateTitle': 'Дополнительные VIP-функции',
    'customRoom.vipGateHint':
      'Создавать свои игры и входить в них могут только активные VIP-участники.',
    'customRoom.vipExpired': 'Ваша подписка истекла {{date}}.',
    'customRoom.vipCreateTooltip':
      'Чтобы создавать свои игры, нужно быть VIP-участником {{community}}.',
    'customRoom.vipJoinToast':
      'Чтобы входить в свои игры, нужно быть VIP-участником {{community}}.',
    'customRoom.betShortTooltipSelf':
      'Вам нужно {{amount}} для игры в этой комнате. Баланс: {{balance}}.'
  },
  tl: {
    'customRoom.chooseBetForFormat':
      'Pumili ng taya sa ibaba para malaro ang format na ito. Race to 5 ang walang taya.',
    'customRoom.raceToFiveNeedsBet':
      'Kailangan ng taya para sa Race to 30 at MR12. Walang taya ang Race to 5.',
    'customRoom.saving': 'Sine-save ang room settings…',
    'customRoom.saved': 'Na-save ang room settings.',
    'customRoom.technicalTimeouts': 'Mga teknikal na timeout',
    'customRoom.technicalTimeoutHint':
      'Kapag may nadiskonekta o gumamit ng /pause, maghihintay ang susunod na round nang hanggang 60 segundo. Tatlo bawat koponan. Gamitin ang /unpause para magpatuloy.',
    'customRoom.fadeToBlack': 'Fade to black',
    'customRoom.fadeToBlackHint':
      'Itim ang screen ng patay na player hanggang sa susunod na round, kaya hindi siya makakapanood o makakapagturo sa kakampi.',
    'customRoom.knifeRound': 'Knife round',
    'customRoom.knifeRoundHint':
      'Magsisimula ang match sa knife round: kutsilyo lang, bawal bumili. Hindi ito kasama sa score, at Terrorist muna ang mananalo.',
    'customRoom.disableBreaks': 'I-off ang break',
    'customRoom.disableBreaksHint':
      'Bilang default, puwedeng mag-type ng /break sa laro ang player para manood muna bilang spectator, at /unbreak ulit para bumalik. I-tick ito para i-off ang break.',
    'customRoom.classicModeHint':
      'Orihinal na modelo ng CS 1.6 ang makikita ng lahat sa laban, walang skin. Bagay sa mga tournament na ayaw ng skin. CS 1.6 lang. Naka-off sa bawat bagong room.',
    'customRoom.friendlyFire': 'Friendly fire',
    'customRoom.friendlyFireHint': 'Payagang masaktan ang kakampi. Walang epekto sa FFA.',
    'customRoom.startingMoney': 'Panimulang pera',
    'customRoom.roundTime': 'Oras ng round (minuto)',
    'customRoom.roundTimeHint': '0.1–60 minuto. Iwanang blangko para gamitin ang default ng mode at mapa.',
    'customRoom.freezeTime': 'Freeze time (segundo)',
    'customRoom.freezeTimeHint':
      '0–20 segundo bago magsimula ang bawat round. Iwanang blangko para gamitin ang default ng mode.',
    'customRoom.moneyHint': 'Default: $800. Pinakamataas: $16,000.',
    'customRoom.settings': 'Room settings',
    'customRoom.description': 'I-save ang changes bago simulan ang ready check.',
    'customRoom.rules': 'Mga patakaran',
    'customRoom.default': 'Default',
    'customRoom.title': 'Pangalan ng room',
    'customRoom.mode': 'Mode',
    'customRoom.map': 'Mapa',
    'customRoom.password': 'Password',
    'customRoom.optionalPassword': 'Optional na password',
    'customRoom.replacePassword': 'Palitan ang password',
    'customRoom.passwordHint': 'Iwang blank para manatili ang kasalukuyang password.',
    'customRoom.cancel': 'Kanselahin',
    'customRoom.save': 'I-save ang changes',
    'customRoom.close': 'Isara ang room settings',
    'customRoom.saveFailed':
      'Hindi na-save ang room settings. Tingnan ang mga pinili at subukan ulit.',
    'customRoom.start': 'Simulan ang ready check',
    'customRoom.mode.unrated': 'Walang ranggo',
    'customRoom.mode.2v2': '2v2',
    'customRoom.mode.legacy': 'Legacy',
    'customRoom.mode.legacy_3v3': 'Legacy 3v3',
    'customRoom.mode.cs13_3v3': 'CS13',
    'customRoom.mode.cs13_1v1': 'CS 1.3 1v1',
    'customRoom.mode.ffa': 'Lahat magkakalaban',
    'customRoom.mode.arena': 'Arena',
    'customRoom.betTitle': 'Taya sa custom game',
    'customRoom.betPerTeam': 'Taya bawat team',
    'customRoom.betHint':
      'Pantay na hati ang bayad ng bawat miyembro ng team. Matatalo ang taya ng natalo; hahatiin ng panalong team ang pot pagkatapos ng 20% na kaltas ng platform.',
    'customRoom.betNoBet': 'Walang taya',
    'customRoom.betCustom': 'Custom bawat team',
    'customRoom.betCustomPlaceholder': 'hal. 150',
    'customRoom.betPcashValue': '{{amount}} PCash',
    'customRoom.betInsufficient': 'May mga player na kulang ang Papa Cash para sa bahagi nila.',
    'customRoom.lock.community':
      'Mga miyembro lang ng {{community}} ang puwedeng sumali sa room na ito.',
    'customRoom.lock.vip': 'Kailangan mo ng VIP para makasali sa room na ito.',
    'customRoom.lock.communityVip':
      'Mga VIP na miyembro lang ng {{community}} ang puwedeng sumali sa room na ito.',
    'customRoom.lock.host': 'community ng host',
    'customRoom.topUpRequired':
      'Mag-top up ng hindi bababa sa {{amount}} para makapaglaro ng custom games sa community ninyo.',
    'customRoom.vipRequired': 'VIP feature ng community ninyo ang custom games.',
    'customRoom.betShare': 'TAYA: {{amount}}',
    'customRoom.joinUnavailable': 'Hindi available',
    'customRoom.betCommunityRequired':
      'Mga miyembro lang ng community ng host ang puwedeng sumali sa room na may taya.',
    'customRoom.betShortTooltip':
      "Kailangan ng {{amount}} para makalaro sa room na ito. Hindi magsisimula ang laro hangga't may kulang.",
    'customRoom.vipGateTitle': 'Extra VIP features',
    'customRoom.vipGateHint':
      'Mga aktibong VIP member lang ang makakagawa at makakasali sa custom games sa community na ito.',
    'customRoom.vipExpired': 'Nag-expire ang membership mo noong {{date}}.',
    'customRoom.vipCreateTooltip':
      'Kailangan mong maging VIP ng {{community}} para makagawa ng custom games.',
    'customRoom.vipJoinToast':
      'Kailangan mong maging VIP ng {{community}} para makasali sa custom games.',
    'customRoom.betShortTooltipSelf':
      'Kailangan mo ng {{amount}} para makalaro sa room na ito. Balanse: {{balance}}.'
  },
  th: {
    'customRoom.chooseBetForFormat':
      'เลือกเดิมพันด้านล่างเพื่อเล่นรูปแบบนี้ หากไม่เดิมพันจะเล่น Race to 5',
    'customRoom.raceToFiveNeedsBet':
      'Race to 30 และ MR12 ต้องมีเดิมพัน ส่วน Race to 5 เล่นแบบไม่เดิมพัน',
    'customRoom.saving': 'กำลังบันทึกการตั้งค่าห้อง…',
    'customRoom.saved': 'บันทึกการตั้งค่าห้องแล้ว',
    'customRoom.technicalTimeouts': 'เวลานอกทางเทคนิค',
    'customRoom.technicalTimeoutHint':
      'เมื่อผู้เล่นหลุดหรือใช้ /pause รอบถัดไปจะรอสูงสุด 60 วินาที ทีมละ 3 ครั้ง ใช้ /unpause เพื่อเล่นต่อ',
    'customRoom.fadeToBlack': 'จอดำเมื่อเสียชีวิต',
    'customRoom.fadeToBlackHint':
      'ผู้เล่นที่ตายจะเห็นจอดำจนถึงรอบถัดไป จึงดูหรือบอกตำแหน่งให้เพื่อนร่วมทีมไม่ได้',
    'customRoom.knifeRound': 'รอบมีด',
    'customRoom.knifeRoundHint':
      'แมตช์เริ่มด้วยรอบมีด: ใช้ได้แค่มีดและซื้อของไม่ได้ ไม่นับคะแนน และทีมที่ชนะจะเริ่มเป็นผู้ก่อการร้าย',
    'customRoom.disableBreaks': 'ปิดการพัก',
    'customRoom.disableBreaksHint':
      'โดยปกติผู้เล่นพิมพ์ /break ในเกมเพื่อออกไปเป็นผู้ชม และพิมพ์ /unbreak อีกครั้งเพื่อกลับมา ติ๊กเพื่อปิดการพัก',
    'customRoom.classicModeHint':
      'ทุกคนในแมตช์จะเห็นโมเดลดั้งเดิมของ CS 1.6 โดยไม่มีสกิน เหมาะกับทัวร์นาเมนต์ที่ไม่ต้องการสกิน เฉพาะ CS 1.6 และปิดไว้ในทุกห้องใหม่',
    'customRoom.friendlyFire': 'ยิงพวกเดียวกัน',
    'customRoom.friendlyFireHint': 'อนุญาตให้ทำความเสียหายแก่เพื่อนร่วมทีม ไม่มีผลใน FFA',
    'customRoom.startingMoney': 'เงินเริ่มต้น',
    'customRoom.roundTime': 'เวลาแต่ละรอบ (นาที)',
    'customRoom.roundTimeHint': '0.1–60 นาที เว้นว่างเพื่อใช้ค่าเริ่มต้นของโหมดและแผนที่',
    'customRoom.freezeTime': 'เวลาฟรีซ (วินาที)',
    'customRoom.freezeTimeHint': '0–20 วินาทีก่อนเริ่มแต่ละรอบ เว้นว่างเพื่อใช้ค่าเริ่มต้นของโหมด',
    'customRoom.moneyHint': 'ค่าเริ่มต้น: $800 สูงสุด: $16,000',
    'customRoom.settings': 'ตั้งค่าห้อง',
    'customRoom.description': 'บันทึกการเปลี่ยนแปลงก่อนเริ่มตรวจสอบความพร้อม',
    'customRoom.rules': 'กติกา',
    'customRoom.default': 'ค่าเริ่มต้น',
    'customRoom.title': 'ชื่อห้อง',
    'customRoom.mode': 'โหมด',
    'customRoom.map': 'แผนที่',
    'customRoom.password': 'รหัสผ่าน',
    'customRoom.optionalPassword': 'รหัสผ่าน (ไม่บังคับ)',
    'customRoom.replacePassword': 'เปลี่ยนรหัสผ่าน',
    'customRoom.passwordHint': 'เว้นว่างไว้เพื่อใช้รหัสผ่านปัจจุบัน',
    'customRoom.cancel': 'ยกเลิก',
    'customRoom.save': 'บันทึกการเปลี่ยนแปลง',
    'customRoom.close': 'ปิดการตั้งค่าห้อง',
    'customRoom.saveFailed': 'บันทึกการตั้งค่าห้องไม่ได้ ตรวจสอบตัวเลือกแล้วลองอีกครั้ง',
    'customRoom.start': 'เริ่มตรวจสอบความพร้อม',
    'customRoom.mode.unrated': 'ไม่จัดอันดับ',
    'customRoom.mode.2v2': '2v2',
    'customRoom.mode.legacy': 'ดั้งเดิม',
    'customRoom.mode.legacy_3v3': 'ดั้งเดิม 3v3',
    'customRoom.mode.cs13_3v3': 'CS13',
    'customRoom.mode.cs13_1v1': 'CS 1.3 1v1',
    'customRoom.mode.ffa': 'ทุกคนเป็นศัตรู',
    'customRoom.mode.arena': 'อารีนา',
    'customRoom.betTitle': 'เดิมพันในเกมกำหนดเอง',
    'customRoom.betPerTeam': 'เงินเดิมพันต่อทีม',
    'customRoom.betHint':
      'ทุกคนในทีมจ่ายส่วนแบ่งเท่ากัน ผู้แพ้เสียส่วนแบ่ง ทีมชนะแบ่งเงินกองกลางหลังหักค่าธรรมเนียมแพลตฟอร์ม 20%',
    'customRoom.betNoBet': 'ไม่เดิมพัน',
    'customRoom.betCustom': 'กำหนดเองต่อทีม',
    'customRoom.betCustomPlaceholder': 'เช่น 150',
    'customRoom.betPcashValue': '{{amount}} PCash',
    'customRoom.betInsufficient': 'ผู้เล่นบางคนมี Papa Cash ไม่พอสำหรับส่วนแบ่ง',
    'customRoom.lock.community': 'เฉพาะสมาชิกของ {{community}} เท่านั้นที่เข้าห้องนี้ได้',
    'customRoom.lock.vip': 'คุณต้องมีสถานะ VIP จึงจะเข้าห้องนี้ได้',
    'customRoom.lock.communityVip': 'เฉพาะสมาชิก VIP ของ {{community}} เท่านั้นที่เข้าห้องนี้ได้',
    'customRoom.lock.host': 'ชุมชนของเจ้าของห้อง',
    'customRoom.topUpRequired': 'เติมเงินอย่างน้อย {{amount}} เพื่อเล่นเกมกำหนดเองในชุมชนของคุณ',
    'customRoom.vipRequired': 'เกมกำหนดเองเป็นฟีเจอร์ VIP ของชุมชนคุณ',
    'customRoom.betShare': 'เดิมพัน: {{amount}}',
    'customRoom.joinUnavailable': 'ไม่ว่าง',
    'customRoom.betCommunityRequired':
      'เฉพาะสมาชิกของชุมชนโฮสต์เท่านั้นที่เข้าร่วมห้องที่มีเดิมพันได้',
    'customRoom.betShortTooltip':
      'ต้องมี {{amount}} จึงจะเล่นในห้องนี้ เกมจะเริ่มไม่ได้ถ้ายังมีคนขาดเงิน',
    'customRoom.vipGateTitle': 'ฟีเจอร์ VIP พิเศษ',
    'customRoom.vipGateHint':
      'เฉพาะสมาชิก VIP ที่ยังใช้งานอยู่เท่านั้นที่สร้างและเข้าร่วมเกมกำหนดเองได้',
    'customRoom.vipExpired': 'สมาชิกของคุณหมดอายุเมื่อ {{date}}',
    'customRoom.vipCreateTooltip': 'คุณต้องเป็น VIP ของ {{community}} จึงจะสร้างเกมกำหนดเองได้',
    'customRoom.vipJoinToast': 'คุณต้องเป็น VIP ของ {{community}} จึงจะเข้าร่วมเกมกำหนดเองได้',
    'customRoom.betShortTooltipSelf':
      'คุณต้องมี {{amount}} จึงจะเล่นในห้องนี้ ยอดคงเหลือ: {{balance}}'
  },
  id: {
    'customRoom.chooseBetForFormat':
      'Pilih taruhan di bawah untuk memainkan format ini. Tanpa taruhan memainkan Race to 5.',
    'customRoom.raceToFiveNeedsBet':
      'Race to 30 dan MR12 butuh taruhan. Race to 5 dimainkan tanpa taruhan.',
    'customRoom.saving': 'Menyimpan pengaturan ruang…',
    'customRoom.saved': 'Pengaturan ruang disimpan.',
    'customRoom.technicalTimeouts': 'Jeda teknis',
    'customRoom.technicalTimeoutHint':
      'Jika pemain terputus atau mengetik /pause, ronde berikutnya ditunda hingga 60 detik. Tiga kali per tim. Ketik /unpause untuk melanjutkan.',
    'customRoom.fadeToBlack': 'Layar gelap saat mati',
    'customRoom.fadeToBlackHint':
      'Pemain yang mati melihat layar hitam sampai ronde berikutnya, sehingga tidak bisa menonton atau memberi info ke rekan tim.',
    'customRoom.knifeRound': 'Ronde pisau',
    'customRoom.knifeRoundHint':
      'Pertandingan dibuka dengan ronde pisau: hanya pisau, tidak bisa membeli. Tidak dihitung, dan pemenangnya mulai sebagai Terrorist.',
    'customRoom.disableBreaks': 'Matikan istirahat',
    'customRoom.disableBreaksHint':
      'Secara default pemain bisa mengetik /break di dalam game untuk menjadi penonton dan /unbreak lagi untuk kembali. Centang untuk mematikan istirahat.',
    'customRoom.classicModeHint':
      'Semua pemain di pertandingan melihat model asli CS 1.6 tanpa skin. Cocok untuk turnamen yang tidak ingin memakai skin. Khusus CS 1.6. Nonaktif di setiap room baru.',
    'customRoom.friendlyFire': 'Tembakan teman',
    'customRoom.friendlyFireHint':
      'Izinkan kerusakan pada rekan satu tim. Tidak berpengaruh di FFA.',
    'customRoom.startingMoney': 'Uang awal',
    'customRoom.roundTime': 'Waktu ronde (menit)',
    'customRoom.roundTimeHint': '0.1–60 menit. Kosongkan untuk memakai bawaan mode dan peta.',
    'customRoom.freezeTime': 'Waktu freeze (detik)',
    'customRoom.freezeTimeHint':
      '0–20 detik sebelum setiap ronde dimulai. Kosongkan untuk memakai bawaan mode.',
    'customRoom.moneyHint': 'Bawaan: $800. Maksimum: $16.000.',
    'customRoom.settings': 'Pengaturan ruangan',
    'customRoom.description': 'Simpan perubahan sebelum memulai pemeriksaan kesiapan.',
    'customRoom.rules': 'Aturan',
    'customRoom.default': 'Bawaan',
    'customRoom.title': 'Nama ruangan',
    'customRoom.mode': 'Mode',
    'customRoom.map': 'Peta',
    'customRoom.password': 'Kata sandi',
    'customRoom.optionalPassword': 'Kata sandi opsional',
    'customRoom.replacePassword': 'Ganti kata sandi',
    'customRoom.passwordHint': 'Biarkan kosong untuk mempertahankan kata sandi saat ini.',
    'customRoom.cancel': 'Batal',
    'customRoom.save': 'Simpan perubahan',
    'customRoom.close': 'Tutup pengaturan ruangan',
    'customRoom.saveFailed': 'Tidak dapat menyimpan pengaturan. Periksa pilihan lalu coba lagi.',
    'customRoom.start': 'Mulai pemeriksaan kesiapan',
    'customRoom.mode.unrated': 'Tanpa peringkat',
    'customRoom.mode.2v2': '2v2',
    'customRoom.mode.legacy': 'Klasik',
    'customRoom.mode.legacy_3v3': 'Klasik 3v3',
    'customRoom.mode.cs13_3v3': 'CS13',
    'customRoom.mode.cs13_1v1': 'CS 1.3 1v1',
    'customRoom.mode.ffa': 'Semua lawan semua',
    'customRoom.mode.arena': 'Arena',
    'customRoom.betTitle': 'Taruhan game kustom',
    'customRoom.betPerTeam': 'Taruhan per tim',
    'customRoom.betHint':
      'Semua anggota tim membayar bagian yang sama. Yang kalah kehilangan bagiannya; tim pemenang membagi pot setelah potongan platform 20%.',
    'customRoom.betNoBet': 'Tanpa taruhan',
    'customRoom.betCustom': 'Kustom per tim',
    'customRoom.betCustomPlaceholder': 'mis. 150',
    'customRoom.betPcashValue': '{{amount}} PCash',
    'customRoom.betInsufficient': 'Beberapa pemain kekurangan Papa Cash untuk bagian mereka.',
    'customRoom.lock.community': 'Hanya anggota {{community}} yang dapat bergabung ke ruangan ini.',
    'customRoom.lock.vip': 'Anda perlu status VIP untuk bergabung ke ruangan ini.',
    'customRoom.lock.communityVip':
      'Hanya anggota VIP {{community}} yang dapat bergabung ke ruangan ini.',
    'customRoom.lock.host': 'komunitas tuan rumah',
    'customRoom.topUpRequired':
      'Isi saldo minimal {{amount}} untuk bermain game kustom di komunitas Anda.',
    'customRoom.vipRequired': 'Game kustom adalah fitur VIP di komunitas Anda.',
    'customRoom.betShare': 'TARUHAN: {{amount}}',
    'customRoom.joinUnavailable': 'Tidak tersedia',
    'customRoom.betCommunityRequired':
      'Hanya anggota komunitas host yang bisa bergabung ke room dengan taruhan.',
    'customRoom.betShortTooltip':
      'Butuh {{amount}} untuk bermain di room ini. Game tidak bisa dimulai selama ada pemain yang kekurangan.',
    'customRoom.vipGateTitle': 'Fitur VIP ekstra',
    'customRoom.vipGateHint':
      'Hanya anggota VIP aktif yang dapat membuat dan bergabung ke game kustom di komunitas ini.',
    'customRoom.vipExpired': 'Keanggotaan Anda berakhir pada {{date}}.',
    'customRoom.vipCreateTooltip':
      'Anda harus menjadi VIP {{community}} untuk membuat game kustom.',
    'customRoom.vipJoinToast':
      'Anda harus menjadi VIP {{community}} untuk bergabung ke game kustom.',
    'customRoom.betShortTooltipSelf':
      'Anda butuh {{amount}} untuk bermain di room ini. Saldo: {{balance}}.'
  },
  hi: {
    'customRoom.chooseBetForFormat':
      'इस फ़ॉर्मेट के लिए नीचे दांव चुनें। बिना दांव के Race to 5 खेला जाता है।',
    'customRoom.raceToFiveNeedsBet':
      'Race to 30 और MR12 के लिए दांव ज़रूरी है। Race to 5 बिना दांव के खेला जाता है।',
    'customRoom.saving': 'रूम सेटिंग सहेजी जा रही हैं…',
    'customRoom.saved': 'रूम सेटिंग सहेजी गईं।',
    'customRoom.technicalTimeouts': 'तकनीकी टाइमआउट',
    'customRoom.technicalTimeoutHint':
      'खिलाड़ी का कनेक्शन टूटने या /pause लिखने पर अगला राउंड 60 सेकंड तक रुकेगा। हर टीम को तीन मौके मिलेंगे। जारी रखने के लिए /unpause लिखें।',
    'customRoom.fadeToBlack': 'मरने पर काली स्क्रीन',
    'customRoom.fadeToBlackHint':
      'मरे हुए खिलाड़ी को अगले राउंड तक काली स्क्रीन दिखती है, इसलिए वह देख या टीम को बता नहीं सकता।',
    'customRoom.knifeRound': 'नाइफ राउंड',
    'customRoom.knifeRoundHint':
      'मैच नाइफ राउंड से शुरू होता है: केवल चाकू, खरीदारी नहीं। यह स्कोर में नहीं गिना जाता और जीतने वाले टेररिस्ट बनकर शुरू करते हैं।',
    'customRoom.disableBreaks': 'ब्रेक बंद करें',
    'customRoom.disableBreaksHint':
      'डिफ़ॉल्ट रूप से खिलाड़ी गेम में /break लिखकर दर्शक बन सकता है और फिर /unbreak लिखकर लौट सकता है। ब्रेक बंद करने के लिए इसे चुनें।',
    'customRoom.classicModeHint':
      'मैच में सभी को CS 1.6 के मूल मॉडल दिखते हैं, बिना स्किन के। उन टूर्नामेंट के लिए उपयोगी जहाँ खिलाड़ी स्किन नहीं चाहते। केवल CS 1.6 के लिए। हर नए रूम में बंद रहता है।',
    'customRoom.friendlyFire': 'साथियों को नुकसान',
    'customRoom.friendlyFireHint':
      'टीम के साथियों को नुकसान पहुँचाने दें। FFA में कोई प्रभाव नहीं।',
    'customRoom.startingMoney': 'शुरुआती पैसे',
    'customRoom.roundTime': 'राउंड समय (मिनट)',
    'customRoom.roundTimeHint': '0.1–60 मिनट। मोड और मैप का डिफ़ॉल्ट समय रखने के लिए खाली छोड़ें।',
    'customRoom.freezeTime': 'फ़्रीज़ समय (सेकंड)',
    'customRoom.freezeTimeHint':
      'हर राउंड शुरू होने से पहले 0–20 सेकंड। मोड का डिफ़ॉल्ट रखने के लिए खाली छोड़ें।',
    'customRoom.moneyHint': 'डिफ़ॉल्ट: $800। अधिकतम: $16,000।',
    'customRoom.settings': 'रूम सेटिंग',
    'customRoom.description': 'तैयारी जाँच शुरू करने से पहले बदलाव सहेजें।',
    'customRoom.rules': 'नियम',
    'customRoom.default': 'डिफ़ॉल्ट',
    'customRoom.title': 'रूम का नाम',
    'customRoom.mode': 'मोड',
    'customRoom.map': 'मैप',
    'customRoom.password': 'पासवर्ड',
    'customRoom.optionalPassword': 'वैकल्पिक पासवर्ड',
    'customRoom.replacePassword': 'पासवर्ड बदलें',
    'customRoom.passwordHint': 'मौजूदा पासवर्ड रखने के लिए खाली छोड़ें।',
    'customRoom.cancel': 'रद्द करें',
    'customRoom.save': 'बदलाव सहेजें',
    'customRoom.close': 'रूम सेटिंग बंद करें',
    'customRoom.saveFailed': 'रूम सेटिंग सहेजी नहीं जा सकीं। अपने विकल्प जाँचें और फिर कोशिश करें।',
    'customRoom.start': 'तैयारी जाँच शुरू करें',
    'customRoom.mode.unrated': 'बिना रैंक',
    'customRoom.mode.2v2': '2v2',
    'customRoom.mode.legacy': 'लेगेसी',
    'customRoom.mode.legacy_3v3': 'लेगेसी 3v3',
    'customRoom.mode.cs13_3v3': 'CS13',
    'customRoom.mode.cs13_1v1': 'CS 1.3 1v1',
    'customRoom.mode.ffa': 'सबके विरुद्ध सब',
    'customRoom.mode.arena': 'एरीना',
    'customRoom.betTitle': 'कस्टम गेम दाँव',
    'customRoom.betPerTeam': 'प्रति टीम दाँव',
    'customRoom.betHint':
      'टीम के सभी सदस्य बराबर हिस्सा चुकाते हैं। हारने वाले अपना हिस्सा खो देते हैं; जीतने वाली टीम 20% प्लेटफ़ॉर्म कटौती के बाद पॉट बाँटती है।',
    'customRoom.betNoBet': 'कोई दाँव नहीं',
    'customRoom.betCustom': 'प्रति टीम मनचाहा',
    'customRoom.betCustomPlaceholder': 'जैसे 150',
    'customRoom.betPcashValue': '{{amount}} PCash',
    'customRoom.betInsufficient': 'कुछ खिलाड़ियों के पास अपने हिस्से के लिए Papa Cash कम है।',
    'customRoom.lock.community': 'इस रूम में केवल {{community}} के सदस्य शामिल हो सकते हैं।',
    'customRoom.lock.vip': 'इस रूम में शामिल होने के लिए VIP सदस्यता चाहिए।',
    'customRoom.lock.communityVip': 'इस रूम में केवल {{community}} के VIP सदस्य शामिल हो सकते हैं।',
    'customRoom.lock.host': 'मेज़बान समुदाय',
    'customRoom.topUpRequired':
      'अपनी कम्युनिटी में कस्टम गेम खेलने के लिए कम से कम {{amount}} का टॉप-अप करें।',
    'customRoom.vipRequired': 'कस्टम गेम आपकी कम्युनिटी का VIP फीचर है।',
    'customRoom.betShare': 'दाँव: {{amount}}',
    'customRoom.joinUnavailable': 'अनुपलब्ध',
    'customRoom.betCommunityRequired':
      'दाँव वाले रूम में सिर्फ होस्ट की कम्युनिटी के सदस्य शामिल हो सकते हैं।',
    'customRoom.betShortTooltip':
      'इस रूम में खेलने के लिए {{amount}} चाहिए। जब तक कोई खिलाड़ी कम है, खेल शुरू नहीं हो सकता।',
    'customRoom.vipGateTitle': 'अतिरिक्त VIP फीचर',
    'customRoom.vipGateHint':
      'इस कम्युनिटी में सिर्फ सक्रिय VIP सदस्य ही कस्टम गेम बना और जॉइन कर सकते हैं।',
    'customRoom.vipExpired': 'आपकी सदस्यता {{date}} को समाप्त हुई।',
    'customRoom.vipCreateTooltip': 'कस्टम गेम बनाने के लिए आपको {{community}} का VIP होना चाहिए।',
    'customRoom.vipJoinToast': 'कस्टम गेम जॉइन करने के लिए आपको {{community}} का VIP होना चाहिए।',
    'customRoom.betShortTooltipSelf':
      'इस रूम में खेलने के लिए आपको {{amount}} चाहिए। शेष: {{balance}}।'
  },
  pt: {
    'customRoom.chooseBetForFormat':
      'Escolha uma aposta abaixo para jogar este formato. Sem aposta joga-se Race to 5.',
    'customRoom.raceToFiveNeedsBet':
      'Race to 30 e MR12 precisam de aposta. Race to 5 é jogado sem aposta.',
    'customRoom.saving': 'Salvando configurações da sala…',
    'customRoom.saved': 'Configurações da sala salvas.',
    'customRoom.technicalTimeouts': 'Pausas técnicas',
    'customRoom.technicalTimeoutHint':
      'Uma desconexão ou /pause adia a próxima rodada por até 60 segundos. Três pausas por equipe. Use /unpause para continuar.',
    'customRoom.fadeToBlack': 'Tela preta ao morrer',
    'customRoom.fadeToBlackHint':
      'Jogadores mortos veem a tela preta até a próxima rodada e não podem assistir nem avisar os colegas.',
    'customRoom.knifeRound': 'Rodada de faca',
    'customRoom.knifeRoundHint':
      'A partida começa com uma rodada de faca: só facas, sem compras. Não conta para o placar, e os vencedores começam como Terroristas.',
    'customRoom.disableBreaks': 'Desativar pausas',
    'customRoom.disableBreaksHint':
      'Por padrão, o jogador pode digitar /break no jogo para ficar como espectador e /unbreak de novo para voltar. Marque para desativar as pausas.',
    'customRoom.classicModeHint':
      'Todos na partida veem os modelos originais do CS 1.6, sem skins. Útil para torneios em que não se quer skins. Somente CS 1.6. Desativado em cada nova sala.',
    'customRoom.friendlyFire': 'Fogo amigo',
    'customRoom.friendlyFireHint': 'Permitir dano aos companheiros de equipe. Sem efeito no FFA.',
    'customRoom.startingMoney': 'Dinheiro inicial',
    'customRoom.roundTime': 'Tempo de rodada (minutos)',
    'customRoom.roundTimeHint': '0.1–60 minutos. Deixe em branco para usar o padrão do modo e mapa.',
    'customRoom.freezeTime': 'Tempo de congelamento (segundos)',
    'customRoom.freezeTimeHint':
      '0–20 segundos antes de cada rodada começar. Deixe em branco para usar o padrão do modo.',
    'customRoom.moneyHint': 'Padrão: $800. Máximo: $16.000.',
    'customRoom.settings': 'Configurações da sala',
    'customRoom.description': 'Salve as alterações antes de verificar se todos estão prontos.',
    'customRoom.rules': 'Regras',
    'customRoom.default': 'Padrão',
    'customRoom.title': 'Nome da sala',
    'customRoom.mode': 'Modo',
    'customRoom.map': 'Mapa',
    'customRoom.password': 'Senha',
    'customRoom.optionalPassword': 'Senha opcional',
    'customRoom.replacePassword': 'Substituir senha',
    'customRoom.passwordHint': 'Deixe em branco para manter a senha atual.',
    'customRoom.cancel': 'Cancelar',
    'customRoom.save': 'Salvar alterações',
    'customRoom.close': 'Fechar configurações da sala',
    'customRoom.saveFailed': 'Não foi possível salvar. Confira as opções e tente novamente.',
    'customRoom.start': 'Verificar prontidão',
    'customRoom.mode.unrated': 'Sem classificação',
    'customRoom.mode.2v2': '2v2',
    'customRoom.mode.legacy': 'Clássico',
    'customRoom.mode.legacy_3v3': 'Clássico 3v3',
    'customRoom.mode.cs13_3v3': 'CS13',
    'customRoom.mode.cs13_1v1': 'CS 1.3 1v1',
    'customRoom.mode.ffa': 'Todos contra todos',
    'customRoom.mode.arena': 'Arena',
    'customRoom.betTitle': 'Apostas em jogos próprios',
    'customRoom.betPerTeam': 'Aposta por equipe',
    'customRoom.betHint':
      'Todos da equipe pagam uma parte igual. Quem perde perde a parte; a equipe vencedora divide o pote após o corte de 20% da plataforma.',
    'customRoom.betNoBet': 'Sem aposta',
    'customRoom.betCustom': 'Valor por equipe',
    'customRoom.betCustomPlaceholder': 'ex.: 150',
    'customRoom.betPcashValue': '{{amount}} PCash',
    'customRoom.betInsufficient':
      'Alguns jogadores não têm Papa Cash suficiente para a parte deles.',
    'customRoom.lock.community': 'Somente membros de {{community}} podem entrar nesta sala.',
    'customRoom.lock.vip': 'Você precisa ser VIP para entrar nesta sala.',
    'customRoom.lock.communityVip': 'Somente membros VIP de {{community}} podem entrar nesta sala.',
    'customRoom.lock.host': 'quem organiza a sala',
    'customRoom.topUpRequired':
      'Recarregue pelo menos {{amount}} para jogar jogos próprios na sua comunidade.',
    'customRoom.vipRequired': 'Jogos próprios são um recurso VIP da sua comunidade.',
    'customRoom.betShare': 'APOSTA: {{amount}}',
    'customRoom.joinUnavailable': 'Indisponível',
    'customRoom.betCommunityRequired':
      'Somente membros da comunidade do anfitrião podem entrar em uma sala com aposta.',
    'customRoom.betShortTooltip':
      'É preciso {{amount}} para jogar nesta sala. A partida não começa enquanto houver alguém sem saldo.',
    'customRoom.vipGateTitle': 'Recursos VIP extras',
    'customRoom.vipGateHint':
      'Somente VIPs ativos podem criar e entrar em jogos próprios nesta comunidade.',
    'customRoom.vipExpired': 'Sua assinatura expirou em {{date}}.',
    'customRoom.vipCreateTooltip':
      'Você precisa ser VIP de {{community}} para criar jogos próprios.',
    'customRoom.vipJoinToast':
      'Você precisa ser VIP de {{community}} para entrar em jogos próprios.',
    'customRoom.betShortTooltipSelf':
      'Você precisa de {{amount}} para jogar nesta sala. Saldo: {{balance}}.'
  },
  ja: {
    'customRoom.chooseBetForFormat':
      'この形式でプレイするには下でベットを選んでください。ベットなしはRace to 5です。',
    'customRoom.raceToFiveNeedsBet':
      'Race to 30とMR12にはベットが必要です。Race to 5はベットなしでプレイします。',
    'customRoom.saving': 'ルーム設定を保存中…',
    'customRoom.saved': 'ルーム設定を保存しました。',
    'customRoom.technicalTimeouts': 'テクニカルタイムアウト',
    'customRoom.technicalTimeoutHint':
      '切断時または /pause で次のラウンドを最大60秒待機します。各チーム3回まで。/unpause で再開できます。',
    'customRoom.fadeToBlack': '死亡時に暗転',
    'customRoom.fadeToBlackHint':
      '死亡したプレイヤーは次のラウンドまで画面が暗転し、観戦や味方への報告ができません。',
    'customRoom.knifeRound': 'ナイフラウンド',
    'customRoom.knifeRoundHint':
      '試合はナイフラウンドで始まります。ナイフのみで購入はできません。スコアには含まれず、勝ったチームがテロリストで始めます。',
    'customRoom.disableBreaks': '休憩を無効にする',
    'customRoom.disableBreaksHint':
      '既定では、プレイヤーはゲーム内で /break と入力して観戦に回り、もう一度 /unbreak で戻れます。チェックすると休憩を無効にします。',
    'customRoom.classicModeHint':
      '試合の全員にCS 1.6の標準モデルが表示され、スキンは表示されません。スキンなしで行う大会に便利です。CS 1.6専用で、新しいルームでは毎回オフです。',
    'customRoom.friendlyFire': 'フレンドリーファイア',
    'customRoom.friendlyFireHint': '味方へのダメージを許可します。FFAでは効果がありません。',
    'customRoom.startingMoney': '開始資金',
    'customRoom.roundTime': 'ラウンド時間（分）',
    'customRoom.roundTimeHint': '0.1～60分。空欄にするとモードとマップの既定値を使用します。',
    'customRoom.freezeTime': 'フリーズタイム（秒）',
    'customRoom.freezeTimeHint':
      '各ラウンド開始前の0～20秒。空欄にするとモードの既定値を使用します。',
    'customRoom.moneyHint': '初期値：$800。上限：$16,000。',
    'customRoom.settings': 'ルーム設定',
    'customRoom.description': '準備確認を始める前に変更を保存してください。',
    'customRoom.rules': 'ルール',
    'customRoom.default': 'デフォルト',
    'customRoom.title': 'ルーム名',
    'customRoom.mode': 'モード',
    'customRoom.map': 'マップ',
    'customRoom.password': 'パスワード',
    'customRoom.optionalPassword': 'パスワード（任意）',
    'customRoom.replacePassword': 'パスワードを変更',
    'customRoom.passwordHint': '空欄にすると現在のパスワードを維持します。',
    'customRoom.cancel': 'キャンセル',
    'customRoom.save': '変更を保存',
    'customRoom.close': 'ルーム設定を閉じる',
    'customRoom.saveFailed': '設定を保存できませんでした。選択内容を確認して再試行してください。',
    'customRoom.start': '準備確認を開始',
    'customRoom.mode.unrated': 'ランクなし',
    'customRoom.mode.2v2': '2v2',
    'customRoom.mode.legacy': 'レガシー',
    'customRoom.mode.legacy_3v3': 'レガシー 3v3',
    'customRoom.mode.cs13_3v3': 'CS13',
    'customRoom.mode.cs13_1v1': 'CS 1.3 1v1',
    'customRoom.mode.ffa': '全員が敵',
    'customRoom.mode.arena': 'アリーナ',
    'customRoom.betTitle': 'カスタムゲームベット',
    'customRoom.betPerTeam': 'チームごとの賭け金',
    'customRoom.betHint':
      'チーム全員が均等に支払います。負けた側は賭け金を失い、勝った側がプラットフォーム手数料20%を差し引いたポットを分け合います。',
    'customRoom.betNoBet': 'ベットなし',
    'customRoom.betCustom': 'チームごとに指定',
    'customRoom.betCustomPlaceholder': '例: 150',
    'customRoom.betPcashValue': '{{amount}} PCash',
    'customRoom.betInsufficient': '一部のプレイヤーのPapa Cashが自分の分に足りません。',
    'customRoom.lock.community': 'このルームには{{community}}のメンバーのみ参加できます。',
    'customRoom.lock.vip': 'このルームに参加するにはVIP資格が必要です。',
    'customRoom.lock.communityVip': 'このルームには{{community}}のVIPメンバーのみ参加できます。',
    'customRoom.lock.host': 'ホストのコミュニティ',
    'customRoom.topUpRequired':
      'このコミュニティでカスタムゲームをプレイするには、{{amount}}以上チャージしてください。',
    'customRoom.vipRequired': 'カスタムゲームはこのコミュニティのVIP機能です。',
    'customRoom.betShare': 'BET: {{amount}}',
    'customRoom.joinUnavailable': '参加不可',
    'customRoom.betCommunityRequired':
      'ベットのある部屋にはホストのコミュニティのメンバーしか参加できません。',
    'customRoom.betShortTooltip':
      'この部屋でプレイするには{{amount}}必要です。足りないプレイヤーがいる間は開始できません。',
    'customRoom.vipGateTitle': '追加VIP機能',
    'customRoom.vipGateHint':
      'このコミュニティではアクティブなVIPメンバーだけがカスタムゲームの作成と参加ができます。',
    'customRoom.vipExpired': 'メンバーシップは{{date}}に期限切れです。',
    'customRoom.vipCreateTooltip':
      'カスタムゲームを作成するには{{community}}のVIPである必要があります。',
    'customRoom.vipJoinToast':
      'カスタムゲームに参加するには{{community}}のVIPである必要があります。',
    'customRoom.betShortTooltipSelf':
      'この部屋でプレイするには{{amount}}必要です。残高: {{balance}}。'
  },
  es: {
    'customRoom.chooseBetForFormat':
      'Elige una apuesta abajo para jugar este formato. Sin apuesta se juega Carrera a 5.',
    'customRoom.raceToFiveNeedsBet':
      'Carrera a 30 y MR12 necesitan una apuesta. Carrera a 5 se juega sin apuesta.',
    'customRoom.saving': 'Guardando la configuración de la sala…',
    'customRoom.saved': 'Configuración de la sala guardada.',
    'customRoom.technicalTimeouts': 'Tiempos técnicos',
    'customRoom.technicalTimeoutHint':
      'Una desconexión o /pause detiene la siguiente ronda hasta 60 segundos. Tres por equipo. Usa /unpause para continuar.',
    'customRoom.fadeToBlack': 'Fundido a negro',
    'customRoom.fadeToBlackHint':
      'Los jugadores muertos ven la pantalla en negro hasta la siguiente ronda, así no pueden observar ni dar información a sus compañeros.',
    'customRoom.knifeRound': 'Ronda de cuchillos',
    'customRoom.knifeRoundHint':
      'La partida empieza con una ronda de cuchillos: solo cuchillos, sin compras. No cuenta para el marcador y los ganadores empiezan como Terroristas.',
    'customRoom.disableBreaks': 'Desactivar descansos',
    'customRoom.disableBreaksHint':
      'Por defecto, un jugador puede escribir /break en el juego para descansar como espectador y /unbreak para volver. Marca esta opción para desactivar los descansos.',
    'customRoom.classicModeHint':
      'Todos en la partida ven los modelos originales de CS 1.6, sin skins. Útil para torneos donde los jugadores no quieren skins. Solo CS 1.6. Desactivado en cada sala nueva.',
    'customRoom.friendlyFire': 'Fuego amigo',
    'customRoom.friendlyFireHint':
      'Permite que los compañeros se hagan daño entre sí. No tiene efecto en FFA.',
    'customRoom.startingMoney': 'Dinero inicial',
    'customRoom.roundTime': 'Tiempo de ronda (minutos)',
    'customRoom.roundTimeHint':
      'De 0.1 a 60 minutos. Déjalo en blanco para usar el valor predeterminado del modo y del mapa.',
    'customRoom.freezeTime': 'Tiempo de congelación (segundos)',
    'customRoom.freezeTimeHint':
      'De 0 a 20 segundos antes de cada ronda. Déjalo en blanco para usar el valor predeterminado del modo.',
    'customRoom.moneyHint': 'Predeterminado: $800. Máximo: $16,000.',
    'customRoom.settings': 'Configuración de la sala',
    'customRoom.description': 'Guarda los cambios antes de iniciar la confirmación de partida.',
    'customRoom.rules': 'Reglas',
    'customRoom.default': 'Predeterminado',
    'customRoom.title': 'Título de la sala',
    'customRoom.mode': 'Modo',
    'customRoom.map': 'Mapa',
    'customRoom.password': 'Contraseña',
    'customRoom.optionalPassword': 'Contraseña opcional',
    'customRoom.replacePassword': 'Reemplazar contraseña',
    'customRoom.passwordHint': 'Déjalo en blanco para conservar la contraseña actual.',
    'customRoom.cancel': 'Cancelar',
    'customRoom.save': 'Guardar cambios',
    'customRoom.close': 'Cerrar la configuración de la sala',
    'customRoom.saveFailed':
      'No se pudo guardar la configuración de la sala. Revisa tus opciones e inténtalo de nuevo.',
    'customRoom.start': 'Iniciar confirmación de partida',
    'customRoom.mode.unrated': 'No clasificatoria',
    'customRoom.mode.2v2': '2v2',
    'customRoom.mode.legacy': 'Legacy',
    'customRoom.mode.legacy_3v3': 'Legacy 3v3',
    'customRoom.mode.cs13_3v3': 'CS13',
    'customRoom.mode.cs13_1v1': 'CS 1.3 1v1',
    'customRoom.mode.ffa': 'FFA',
    'customRoom.mode.arena': 'Arena',
    'customRoom.betTitle': 'Apuestas en partidas personalizadas',
    'customRoom.betPerTeam': 'Monto apostado por equipo',
    'customRoom.betHint':
      'Todos en un equipo pagan una parte igual. Los perdedores pierden su parte; el equipo ganador se reparte el pozo después de la comisión del 20% de la plataforma.',
    'customRoom.betNoBet': 'Sin apuesta',
    'customRoom.betCustom': 'Personalizado por equipo',
    'customRoom.betCustomPlaceholder': 'p. ej. 150',
    'customRoom.betPcashValue': '{{amount}} PCash',
    'customRoom.betInsufficient': 'Algunos jugadores no tienen suficiente Papa Cash para su parte.',
    'customRoom.lock.community': 'Solo los miembros de {{community}} pueden entrar en esta sala.',
    'customRoom.lock.vip': 'Necesitas VIP para entrar en esta sala.',
    'customRoom.lock.communityVip':
      'Solo los miembros VIP de {{community}} pueden entrar en esta sala.',
    'customRoom.lock.host': 'la comunidad anfitriona',
    'customRoom.topUpRequired':
      'Recarga al menos {{amount}} para jugar partidas personalizadas en tu comunidad.',
    'customRoom.vipRequired': 'Las partidas personalizadas son una función VIP en tu comunidad.',
    'customRoom.betShare': 'APUESTA: {{amount}}',
    'customRoom.joinUnavailable': 'No disponible',
    'customRoom.betCommunityRequired':
      'Solo los miembros de la comunidad del anfitrión pueden entrar en una sala con apuesta.',
    'customRoom.betShortTooltip':
      'Necesita {{amount}} para jugar en esta sala. La partida no puede empezar mientras a un jugador le falte saldo.',
    'customRoom.vipGateTitle': 'Funciones VIP adicionales',
    'customRoom.vipGateHint':
      'Solo los miembros VIP activos pueden crear partidas personalizadas y entrar en ellas en esta comunidad.',
    'customRoom.vipExpired': 'Tu membresía venció el {{date}}.',
    'customRoom.vipCreateTooltip':
      'Necesitas ser VIP de {{community}} para crear salas personalizadas.',
    'customRoom.vipJoinToast':
      'Necesitas ser VIP de {{community}} para entrar en salas personalizadas.',
    'customRoom.betShortTooltipSelf':
      'Necesitas {{amount}} para jugar en esta sala. Saldo: {{balance}}.'
  }
}
