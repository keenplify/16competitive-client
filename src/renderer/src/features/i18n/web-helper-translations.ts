import type { SupportedLanguageCode } from './i18n'

const en = {
  'webHelper.discordJoined': 'Joined party from Discord.',
  'webHelper.discordInviteFailed': 'The Discord party invite is no longer available.',
  'webHelper.perkLaunch': 'Launch your installed Counter-Strike 1.3 or 1.6 from the browser.',
  'webHelper.perkSettings': 'Choose game folders and display settings on this device.',
  'webHelper.perkEnhancements': 'Use supported in-game enhancements in Counter-Strike 1.6.',
  'webHelper.perkUpdates': 'Keep the native helper up to date automatically.',
  'webHelper.managedInstallations':
    'Your partner manages these folders. Reinstall their game package if a game is missing.',
  'webHelper.localSettings':
    'Saved by the native helper on this computer. Installation paths stay on your device.',
  'webHelper.folder16': 'Counter-Strike 1.6 installation folder',
  'webHelper.choose16': 'Choose 1.6 folder',
  'webHelper.enhancements': 'In-game enhancements',
  'webHelper.killCards': 'Kill cards',
  'webHelper.invalidFolder':
    'That folder does not contain a complete installation of the selected Counter-Strike version. Choose its game folder with the executable and cstrike or cstrk13 files. A 1.6 installation cannot be used for 1.3.',
  'webHelper.settingsError':
    'Could not access helper settings or validate the selected folder. Reconnect the helper and try again.',
  'webHelper.settingsLoading': 'Loading helper settings…',
  'webHelper.settingsSaving': 'Saving helper settings…',
  'webHelper.retry': 'Retry',
  'webHelper.steamLaunchHint':
    'For Steam launch, close Counter-Strike first. If it is already running, use Copy connection and paste the command into the game console.',
  'webHelper.steamCredentialFallback':
    'Steam cannot safely pass this match’s credentials. Use Copy connection and paste the command into the Counter-Strike console.',
  'webHelperRequired.title': 'Web Helper Required',
  'webHelperRequired.searching':
    'Looking for your Web Helper… If your browser asks, choose Open and tick Always allow.',
  'webHelperRequired.missing': 'Web Helper was not found on this device.',
  'webHelperRequired.check': 'Check again',
  'webHelperRequired.howTo': 'Game not starting yet?',
  'webHelperRequired.download': 'Fix Now',
  'webHelperRequired.openFile': 'Open {{file}} in Downloads.',
  'webHelperRequired.close': 'Close',
  'webHelper.title': 'Optional Web Helper',
  'webHelper.description':
    'Use Web Helper for managed game launch, supported in-game enhancements, and pGuard in CS 1.6.',
  'pguard.protected': 'Protected with pGuard',
  'pguard.require': 'Require pGuard',
  'pguard.hostHelper': 'Connect Web Helper to require pGuard.',
  'pguard.roomSetup': 'This room requires pGuard. Connect or install Web Helper to join.',
  'pguard.join': 'Join room',
  'pguard.joined': 'Joined room.',
  'webHelper.cs13Required': 'CS 1.3 needs Web Helper to download the game files for this server.',
  'webHelper.check': 'Check local launcher (desktop app)',
  'webHelper.checkDesktop': 'Check desktop app',
  'webHelper.checkRust': 'Check standalone helper',
  'webHelper.linuxTitle': 'Run the helper on Linux',
  'webHelper.linuxDescription':
    'After the download finishes, open a terminal and run these commands. If your browser saved it elsewhere, use that folder instead of Downloads.',
  'webHelper.linuxAfter':
    'Run the full command below. This window closes automatically when setup is verified.',
  'webHelper.copyCommand': 'Copy command',
  'webHelper.commandCopied': 'Command copied.',
  'webHelper.copyFailed': 'Could not copy. Try again.',
  'webHelper.download': 'Download native helper',
  'webHelper.viewSourceCode': 'View Source Code',
  'webHelper.update': 'Update native helper',
  'webHelper.checking':
    'Checking native helper… If your browser asks, choose Open and tick Always allow.',
  'webHelper.updating': 'Updating the Web Helper… This can take up to a minute.',
  'webHelper.updated': 'Web Helper updated.',
  'webHelper.updateSkipped': 'The Web Helper could not update, so the installed version is used.',
  'webHelper.updateTimedOut': 'The Web Helper update is taking too long. Try again in a minute.',
  'webHelper.success': 'Helper setup successfully',
  'webHelper.electronReady': 'Desktop app is ready.',
  'webHelper.rustReady': 'Native helper is ready.',
  'webHelper.installedVersion': 'Installed: {{version}}',
  'webHelper.latestVersion': 'Latest: {{version}}',
  'webHelper.olderVersion': 'Older version',
  'webHelper.updateAvailable': 'Update available',
  'webHelper.upToDate': 'Up to date',
  'webHelper.versionUnavailable': 'Helper version unavailable',
  'webHelper.electronOutdated':
    'This desktop app is outdated. Update it, or check the native helper below.',
  'webHelper.rustOutdated':
    'This native helper is outdated. Download and open the current helper once, then check again.',
  'webHelper.unavailable':
    'The native helper did not respond. Download it, or continue with Steam where supported.',
  'webHelper.launchBlockedTitle': 'The Web Helper did not open',
  'webHelper.launchBlockedBody':
    'Your browser may have blocked it, or it is still asking. Press Open game, choose Open, and tick Always allow so the game opens by itself next time.',
  'webHelper.launchBlockedRetry': 'Open game',
  'webHelper.launchBlockedClose': 'Close',
  'webHelper.launchBlockedOpening': 'Opening the Web Helper…',
  'webHelper.launchBlockedOpened': 'Sent to the Web Helper.',
  'webHelper.launchBlockedFailed':
    'Could not open the game. Refresh the page and press Launch on the match.',
  'webHelper.notNow': 'Not now',
  'webHelper.never': 'Never show again',
  'webHelper.back': 'Back',
  'webHelper.close': 'Close setup'
} as const

export const webHelperTranslations: Record<
  SupportedLanguageCode,
  Record<keyof typeof en, string>
> = {
  en,
  ru: {
    'webHelper.discordJoined': 'Вы присоединились к группе через Discord.',
    'webHelper.discordInviteFailed': 'Приглашение в группу Discord больше недоступно.',
    'webHelper.perkLaunch': 'Запускайте установленную Counter-Strike 1.3 или 1.6 из браузера.',
    'webHelper.perkSettings': 'Выбирайте папки игры и параметры экрана на этом устройстве.',
    'webHelper.perkEnhancements': 'Используйте поддерживаемые улучшения в Counter-Strike 1.6.',
    'webHelper.perkUpdates': 'Помощник обновляется автоматически.',
    'webHelper.managedInstallations':
      'Партнёр управляет этими папками. Если игры нет, переустановите его игровой пакет.',
    'webHelper.localSettings':
      'Помощник сохраняет настройки на этом компьютере. Пути установки остаются на устройстве.',
    'webHelper.folder16': 'Папка установки Counter-Strike 1.6',
    'webHelper.choose16': 'Выбрать папку 1.6',
    'webHelper.enhancements': 'Улучшения в игре',
    'webHelper.killCards': 'Карточки убийств',
    'webHelper.invalidFolder':
      'В этой папке нет полной установки выбранной версии Counter-Strike. Выберите папку игры с исполняемым файлом и файлами cstrike или cstrk13. Установка 1.6 не подходит для 1.3.',
    'webHelper.settingsError':
      'Не удалось открыть настройки помощника или проверить папку. Подключите помощник и повторите попытку.',
    'webHelper.settingsLoading': 'Загрузка настроек помощника…',
    'webHelper.settingsSaving': 'Сохранение настроек помощника…',
    'webHelper.retry': 'Повторить',
    'webHelper.steamLaunchHint':
      'Перед запуском через Steam закройте Counter-Strike. Если игра уже запущена, нажмите «Копировать подключение» и вставьте команду в консоль игры.',
    'webHelper.steamCredentialFallback':
      'Steam не может корректно передать данные подключения этого матча. Нажмите «Копировать подключение» и вставьте команду в консоль Counter-Strike.',
    'webHelperRequired.title': 'Требуется Web Helper',
    'webHelperRequired.searching':
      'Ищем ваш Web Helper… Если браузер спросит, нажмите «Открыть» и отметьте «Всегда разрешать».',
    'webHelperRequired.missing': 'Web Helper не найден на этом устройстве.',
    'webHelperRequired.check': 'Проверить снова',
    'webHelperRequired.howTo': 'Игра не запускается?',
    'webHelperRequired.download': 'Исправить',
    'webHelperRequired.openFile': 'Откройте {{file}} в загрузках.',
    'webHelperRequired.close': 'Закрыть',
    'webHelper.title': 'Web Helper (необязательно)',
    'webHelper.description':
      'Web Helper запускает игру и включает поддерживаемые улучшения и pGuard в CS 1.6.',
    'pguard.protected': 'Под защитой pGuard',
    'pguard.require': 'Требовать pGuard',
    'pguard.hostHelper': 'Подключите Web Helper, чтобы сделать pGuard обязательным.',
    'pguard.roomSetup': 'Для входа нужен pGuard. Подключите или установите Web Helper.',
    'pguard.join': 'Войти в комнату',
    'pguard.joined': 'Вы вошли в комнату.',
    'webHelper.cs13Required': 'Для загрузки файлов этого сервера CS 1.3 нужен Web Helper.',
    'webHelper.check': 'Проверить запуск',
    'webHelper.checking':
      'Проверка нативного помощника… Если браузер спросит, нажмите «Открыть» и отметьте «Всегда разрешать».',
    'webHelper.updating': 'Web Helper обновляется… Это может занять до минуты.',
    'webHelper.updated': 'Web Helper обновлён.',
    'webHelper.updateSkipped': 'Не удалось обновить Web Helper, используется установленная версия.',
    'webHelper.updateTimedOut':
      'Обновление Web Helper занимает слишком много времени. Попробуйте ещё раз через минуту.',
    'webHelper.success': 'Помощник успешно настроен',
    'webHelper.checkDesktop': 'Проверить приложение',
    'webHelper.checkRust': 'Проверить помощник',
    'webHelper.linuxTitle': 'Запуск помощника в Linux',
    'webHelper.linuxDescription':
      'После загрузки откройте терминал и выполните команды. Если файл сохранён в другом месте, укажите эту папку вместо Downloads.',
    'webHelper.linuxAfter':
      'Выполните полную команду ниже. После проверки настройки это окно закроется автоматически.',
    'webHelper.copyCommand': 'Копировать команду',
    'webHelper.commandCopied': 'Команда скопирована.',
    'webHelper.copyFailed': 'Не удалось скопировать. Повторите попытку.',
    'webHelper.download': 'Скачать помощник',
    'webHelper.viewSourceCode': 'Посмотреть исходный код',
    'webHelper.update': 'Обновить помощник',
    'webHelper.electronReady': 'Приложение готово.',
    'webHelper.rustReady': 'Помощник готов.',
    'webHelper.installedVersion': 'Установлено: {{version}}',
    'webHelper.latestVersion': 'Последняя версия: {{version}}',
    'webHelper.olderVersion': 'Старая версия',
    'webHelper.updateAvailable': 'Доступно обновление',
    'webHelper.upToDate': 'Актуальная версия',
    'webHelper.versionUnavailable': 'Версия помощника недоступна',
    'webHelper.electronOutdated': 'Приложение устарело. Обновите его или проверьте помощник ниже.',
    'webHelper.rustOutdated':
      'Помощник устарел. Скачайте и один раз откройте новую версию, затем проверьте снова.',
    'webHelper.unavailable':
      'Нативный помощник не ответил. Скачайте его или продолжите через Steam, где это поддерживается.',
    'webHelper.launchBlockedTitle': 'Web Helper не открылся',
    'webHelper.launchBlockedBody':
      'Браузер мог заблокировать его или всё ещё ждёт ответа. Нажмите «Открыть игру», выберите «Открыть» и отметьте «Всегда разрешать», чтобы в следующий раз игра открылась сама.',
    'webHelper.launchBlockedRetry': 'Открыть игру',
    'webHelper.launchBlockedClose': 'Закрыть',
    'webHelper.launchBlockedOpening': 'Открываем Web Helper…',
    'webHelper.launchBlockedOpened': 'Отправлено в Web Helper.',
    'webHelper.launchBlockedFailed':
      'Не удалось открыть игру. Обновите страницу и нажмите «Запустить» в матче.',
    'webHelper.notNow': 'Не сейчас',
    'webHelper.never': 'Больше не показывать',
    'webHelper.back': 'Назад',
    'webHelper.close': 'Закрыть настройку'
  },
  tl: {
    'webHelper.discordJoined': 'Sumali sa party mula sa Discord.',
    'webHelper.discordInviteFailed': 'Hindi na magagamit ang imbitasyon sa party sa Discord.',
    'webHelper.perkLaunch': 'Buksan ang naka-install na Counter-Strike 1.3 o 1.6 mula sa browser.',
    'webHelper.perkSettings': 'Pumili ng game folder at display settings sa device na ito.',
    'webHelper.perkEnhancements':
      'Gamitin ang suportadong in-game enhancements sa Counter-Strike 1.6.',
    'webHelper.perkUpdates': 'Awtomatikong panatilihing updated ang native helper.',
    'webHelper.managedInstallations':
      'Partner ang namamahala sa mga folder. I-install muli ang game package nila kung wala ang laro.',
    'webHelper.localSettings':
      'Sine-save ng native helper sa computer na ito. Nananatili sa device mo ang mga installation path.',
    'webHelper.folder16': 'Folder ng Counter-Strike 1.6',
    'webHelper.choose16': 'Pumili ng folder ng 1.6',
    'webHelper.enhancements': 'In-game enhancements',
    'webHelper.killCards': 'Kill cards',
    'webHelper.invalidFolder':
      'Walang kumpletong instalasyon ng napiling bersyon ng Counter-Strike sa folder na ito. Piliin ang game folder na may executable at mga file ng cstrike o cstrk13. Hindi puwedeng gamitin ang instalasyon ng 1.6 para sa 1.3.',
    'webHelper.settingsError':
      'Hindi mabuksan ang helper settings o ma-validate ang folder. Ikonekta muli ang helper at subukan ulit.',
    'webHelper.settingsLoading': 'Nilo-load ang helper settings…',
    'webHelper.settingsSaving': 'Sine-save ang helper settings…',
    'webHelper.retry': 'Subukan ulit',
    'webHelper.steamLaunchHint':
      'Isara muna ang Counter-Strike bago mag-launch sa Steam. Kung bukas na ito, gamitin ang Copy connection at i-paste ang command sa game console.',
    'webHelper.steamCredentialFallback':
      'Hindi maipapasa nang tama ng Steam ang credentials ng match na ito. Gamitin ang Copy connection at i-paste ang command sa Counter-Strike console.',
    'webHelperRequired.title': 'Kailangan ang Web Helper',
    'webHelperRequired.searching':
      'Hinahanap ang Web Helper mo… Kung magtanong ang browser, piliin ang Open at i-check ang Always allow.',
    'webHelperRequired.missing': 'Walang nakitang Web Helper sa device na ito.',
    'webHelperRequired.check': 'Suriin ulit',
    'webHelperRequired.howTo': 'Hindi pa rin nagsisimula ang laro?',
    'webHelperRequired.download': 'Ayusin ngayon',
    'webHelperRequired.openFile': 'Buksan ang {{file}} sa Downloads.',
    'webHelperRequired.close': 'Isara',
    'webHelper.title': 'Opsyonal na Web Helper',
    'webHelper.description':
      'Gamitin ang Web Helper para buksan ang laro at gamitin ang mga suportadong enhancement at pGuard sa CS 1.6.',
    'pguard.protected': 'Protektado ng pGuard',
    'pguard.require': 'Kailangan ang pGuard',
    'pguard.hostHelper': 'Ikonekta ang Web Helper para gawing kailangan ang pGuard.',
    'pguard.roomSetup':
      'Kailangan ng pGuard sa room na ito. Ikonekta o i-install ang Web Helper para makasali.',
    'pguard.join': 'Sumali sa room',
    'pguard.joined': 'Nakasali ka na sa room.',
    'webHelper.cs13Required':
      'Kailangan ng CS 1.3 ang Web Helper para i-download ang game files ng server na ito.',
    'webHelper.check': 'Suriin ang launcher',
    'webHelper.checking':
      'Sinusuri ang native helper… Kung magtanong ang browser, piliin ang Open at i-check ang Always allow.',
    'webHelper.updating': 'Ina-update ang Web Helper… Maaaring umabot ng isang minuto.',
    'webHelper.updated': 'Na-update na ang Web Helper.',
    'webHelper.updateSkipped':
      'Hindi na-update ang Web Helper, kaya ang naka-install na version ang ginagamit.',
    'webHelper.updateTimedOut':
      'Masyadong matagal ang update ng Web Helper. Subukan ulit pagkalipas ng isang minuto.',
    'webHelper.success': 'Matagumpay ang setup ng helper',
    'webHelper.checkDesktop': 'Suriin ang desktop app',
    'webHelper.checkRust': 'Suriin ang helper',
    'webHelper.linuxTitle': 'Patakbuhin ang helper sa Linux',
    'webHelper.linuxDescription':
      'Pagkatapos mag-download, buksan ang terminal at patakbuhin ang mga command. Kung sa ibang folder na-save, gamitin iyon sa halip na Downloads.',
    'webHelper.linuxAfter':
      'Patakbuhin ang buong command sa ibaba. Awtomatikong magsasara ang window kapag na-verify ang setup.',
    'webHelper.copyCommand': 'Kopyahin ang command',
    'webHelper.commandCopied': 'Nakopya ang command.',
    'webHelper.copyFailed': 'Hindi makopya. Subukan muli.',
    'webHelper.download': 'I-download ang helper',
    'webHelper.viewSourceCode': 'Tingnan ang source code',
    'webHelper.update': 'I-update ang helper',
    'webHelper.electronReady': 'Handa ang desktop app.',
    'webHelper.rustReady': 'Handa ang native helper.',
    'webHelper.installedVersion': 'Naka-install: {{version}}',
    'webHelper.latestVersion': 'Pinakabago: {{version}}',
    'webHelper.olderVersion': 'Lumang bersyon',
    'webHelper.updateAvailable': 'May update',
    'webHelper.upToDate': 'Napapanahon',
    'webHelper.versionUnavailable': 'Hindi makita ang bersyon ng helper',
    'webHelper.electronOutdated':
      'Luma na ang desktop app. I-update ito o suriin ang native helper sa ibaba.',
    'webHelper.rustOutdated':
      'Luma na ang native helper. I-download at buksan nang isang beses ang bago, saka suriin muli.',
    'webHelper.unavailable':
      'Hindi tumugon ang native helper. I-download ito o magpatuloy sa Steam kung suportado.',
    'webHelper.launchBlockedTitle': 'Hindi nag-open ang Web Helper',
    'webHelper.launchBlockedBody':
      'Baka na-block ng browser mo, o nagtatanong pa ito. Pindutin ang Open game, piliin ang Open, at i-check ang Always allow para kusa nang mag-open ang game sa susunod.',
    'webHelper.launchBlockedRetry': 'Open game',
    'webHelper.launchBlockedClose': 'Isara',
    'webHelper.launchBlockedOpening': 'Binubuksan ang Web Helper…',
    'webHelper.launchBlockedOpened': 'Naipadala na sa Web Helper.',
    'webHelper.launchBlockedFailed':
      'Hindi ma-open ang game. I-refresh ang page at pindutin ang Launch sa match.',
    'webHelper.notNow': 'Huwag muna',
    'webHelper.never': 'Huwag nang ipakita',
    'webHelper.back': 'Bumalik',
    'webHelper.close': 'Isara ang setup'
  },
  th: {
    'webHelper.discordJoined': 'เข้าร่วมปาร์ตี้จาก Discord แล้ว',
    'webHelper.discordInviteFailed': 'คำเชิญปาร์ตี้ Discord นี้ใช้ไม่ได้แล้ว',
    'webHelper.perkLaunch': 'เปิด Counter-Strike 1.3 หรือ 1.6 ที่ติดตั้งไว้จากเบราว์เซอร์',
    'webHelper.perkSettings': 'เลือกโฟลเดอร์เกมและการตั้งค่าจอแสดงผลบนอุปกรณ์นี้',
    'webHelper.perkEnhancements': 'ใช้การปรับปรุงภายในเกมที่รองรับใน Counter-Strike 1.6',
    'webHelper.perkUpdates': 'อัปเดตตัวช่วยเนทีฟโดยอัตโนมัติ',
    'webHelper.managedInstallations':
      'พาร์ทเนอร์จัดการโฟลเดอร์เหล่านี้ หากไม่มีเกมให้ติดตั้งแพ็กเกจเกมของพาร์ทเนอร์ใหม่',
    'webHelper.localSettings':
      'ตัวช่วยเนทีฟบันทึกบนคอมพิวเตอร์นี้ เส้นทางการติดตั้งจะอยู่บนอุปกรณ์ของคุณ',
    'webHelper.folder16': 'โฟลเดอร์ติดตั้ง Counter-Strike 1.6',
    'webHelper.choose16': 'เลือกโฟลเดอร์ 1.6',
    'webHelper.enhancements': 'การปรับปรุงภายในเกม',
    'webHelper.killCards': 'การ์ดการสังหาร',
    'webHelper.invalidFolder':
      'โฟลเดอร์นี้ไม่มี Counter-Strike เวอร์ชันที่เลือกครบถ้วน โปรดเลือกโฟลเดอร์เกมที่มีไฟล์เปิดเกมและไฟล์ cstrike หรือ cstrk13 ไม่สามารถใช้ไฟล์ติดตั้ง 1.6 สำหรับ 1.3 ได้',
    'webHelper.settingsError':
      'เข้าถึงการตั้งค่าหรือตรวจสอบโฟลเดอร์ไม่ได้ เชื่อมต่อตัวช่วยอีกครั้งแล้วลองใหม่',
    'webHelper.settingsLoading': 'กำลังโหลดการตั้งค่าตัวช่วย…',
    'webHelper.settingsSaving': 'กำลังบันทึกการตั้งค่าตัวช่วย…',
    'webHelper.retry': 'ลองใหม่',
    'webHelper.steamLaunchHint':
      'ปิด Counter-Strike ก่อนเปิดผ่าน Steam หากเกมเปิดอยู่แล้ว ให้ใช้คัดลอกการเชื่อมต่อแล้ววางคำสั่งในคอนโซลเกม',
    'webHelper.steamCredentialFallback':
      'Steam ไม่สามารถส่งข้อมูลการเชื่อมต่อของแมตช์นี้ได้อย่างถูกต้อง ใช้คัดลอกการเชื่อมต่อแล้ววางคำสั่งในคอนโซล Counter-Strike',
    'webHelperRequired.title': 'ต้องใช้ Web Helper',
    'webHelperRequired.searching':
      'กำลังค้นหา Web Helper ของคุณ… หากเบราว์เซอร์ถาม ให้เลือก เปิด และติ๊ก อนุญาตเสมอ',
    'webHelperRequired.missing': 'ไม่พบ Web Helper บนอุปกรณ์นี้',
    'webHelperRequired.check': 'ตรวจสอบอีกครั้ง',
    'webHelperRequired.howTo': 'เกมยังไม่เริ่มใช่ไหม',
    'webHelperRequired.download': 'แก้ไขเลย',
    'webHelperRequired.openFile': 'เปิด {{file}} ในดาวน์โหลด',
    'webHelperRequired.close': 'ปิด',
    'webHelper.title': 'Web Helper (ตัวเลือกเสริม)',
    'webHelper.description':
      'ใช้ Web Helper เพื่อเปิดเกม ใช้ฟีเจอร์เสริมที่รองรับ และเปิด pGuard ใน CS 1.6',
    'pguard.protected': 'ปกป้องด้วย pGuard',
    'pguard.require': 'ต้องใช้ pGuard',
    'pguard.hostHelper': 'เชื่อมต่อ Web Helper เพื่อกำหนดให้ต้องใช้ pGuard',
    'pguard.roomSetup': 'ห้องนี้ต้องใช้ pGuard เชื่อมต่อหรือติดตั้ง Web Helper เพื่อเข้าร่วม',
    'pguard.join': 'เข้าร่วมห้อง',
    'pguard.joined': 'เข้าร่วมห้องแล้ว',
    'webHelper.cs13Required': 'CS 1.3 ต้องใช้ Web Helper เพื่อดาวน์โหลดไฟล์เกมของเซิร์ฟเวอร์นี้',
    'webHelper.check': 'ตรวจสอบตัวเปิดเกม',
    'webHelper.checking':
      'กำลังตรวจสอบตัวช่วยเนทีฟ… หากเบราว์เซอร์ถาม ให้เลือก เปิด และติ๊ก อนุญาตเสมอ',
    'webHelper.updating': 'กำลังอัปเดต Web Helper… อาจใช้เวลาถึงหนึ่งนาที',
    'webHelper.updated': 'อัปเดต Web Helper แล้ว',
    'webHelper.updateSkipped': 'อัปเดต Web Helper ไม่สำเร็จ จึงใช้เวอร์ชันที่ติดตั้งอยู่',
    'webHelper.updateTimedOut': 'การอัปเดต Web Helper ใช้เวลานานเกินไป ลองอีกครั้งในหนึ่งนาที',
    'webHelper.success': 'ตั้งค่าตัวช่วยสำเร็จแล้ว',
    'webHelper.checkDesktop': 'ตรวจสอบแอปเดสก์ท็อป',
    'webHelper.checkRust': 'ตรวจสอบตัวช่วย',
    'webHelper.linuxTitle': 'เรียกใช้ตัวช่วยบน Linux',
    'webHelper.linuxDescription':
      'เมื่อดาวน์โหลดเสร็จ เปิดเทอร์มินัลและเรียกใช้คำสั่งเหล่านี้ หากบันทึกไว้ที่อื่น ให้ใช้โฟลเดอร์นั้นแทน Downloads',
    'webHelper.linuxAfter':
      'เรียกใช้คำสั่งทั้งหมดด้านล่าง หน้าต่างนี้จะปิดอัตโนมัติเมื่อตรวจสอบการตั้งค่าสำเร็จ',
    'webHelper.copyCommand': 'คัดลอกคำสั่ง',
    'webHelper.commandCopied': 'คัดลอกคำสั่งแล้ว',
    'webHelper.copyFailed': 'คัดลอกไม่ได้ โปรดลองอีกครั้ง',
    'webHelper.download': 'ดาวน์โหลดตัวช่วย',
    'webHelper.viewSourceCode': 'ดูซอร์สโค้ด',
    'webHelper.update': 'อัปเดตตัวช่วย',
    'webHelper.electronReady': 'แอปเดสก์ท็อปพร้อมแล้ว',
    'webHelper.rustReady': 'ตัวช่วยพร้อมแล้ว',
    'webHelper.installedVersion': 'ติดตั้งแล้ว: {{version}}',
    'webHelper.latestVersion': 'ล่าสุด: {{version}}',
    'webHelper.olderVersion': 'เวอร์ชันเก่า',
    'webHelper.updateAvailable': 'มีอัปเดต',
    'webHelper.upToDate': 'เป็นเวอร์ชันล่าสุด',
    'webHelper.versionUnavailable': 'ไม่พบเวอร์ชันตัวช่วย',
    'webHelper.electronOutdated': 'แอปเดสก์ท็อปล้าสมัยแล้ว อัปเดตแอปหรือตรวจสอบตัวช่วยด้านล่าง',
    'webHelper.rustOutdated':
      'ตัวช่วยล้าสมัยแล้ว ดาวน์โหลดและเปิดรุ่นใหม่หนึ่งครั้ง แล้วตรวจสอบอีกครั้ง',
    'webHelper.unavailable': 'ตัวช่วยเนทีฟไม่ตอบสนอง ดาวน์โหลดตัวช่วยหรือใช้ Steam เมื่อรองรับ',
    'webHelper.launchBlockedTitle': 'Web Helper ไม่ได้เปิด',
    'webHelper.launchBlockedBody':
      'เบราว์เซอร์อาจบล็อกไว้ หรือยังรอให้คุณตอบอยู่ กด เปิดเกม แล้วเลือก เปิด และติ๊ก อนุญาตเสมอ เพื่อให้ครั้งต่อไปเกมเปิดเอง',
    'webHelper.launchBlockedRetry': 'เปิดเกม',
    'webHelper.launchBlockedClose': 'ปิด',
    'webHelper.launchBlockedOpening': 'กำลังเปิด Web Helper…',
    'webHelper.launchBlockedOpened': 'ส่งไปยัง Web Helper แล้ว',
    'webHelper.launchBlockedFailed': 'เปิดเกมไม่ได้ รีเฟรชหน้าแล้วกดเปิดเกมในแมตช์',
    'webHelper.notNow': 'ยังไม่ตอนนี้',
    'webHelper.never': 'ไม่ต้องแสดงอีก',
    'webHelper.back': 'ย้อนกลับ',
    'webHelper.close': 'ปิดการตั้งค่า'
  },
  id: {
    'webHelper.discordJoined': 'Bergabung ke party dari Discord.',
    'webHelper.discordInviteFailed': 'Undangan party Discord ini tidak tersedia lagi.',
    'webHelper.perkLaunch': 'Buka Counter-Strike 1.3 atau 1.6 yang terpasang dari browser.',
    'webHelper.perkSettings': 'Pilih folder game dan pengaturan tampilan di perangkat ini.',
    'webHelper.perkEnhancements':
      'Gunakan peningkatan dalam game yang didukung di Counter-Strike 1.6.',
    'webHelper.perkUpdates': 'Perbarui helper native secara otomatis.',
    'webHelper.managedInstallations':
      'Mitra mengelola folder ini. Instal ulang paket game mereka jika game tidak ditemukan.',
    'webHelper.localSettings':
      'Disimpan helper native di komputer ini. Jalur instalasi tetap berada di perangkat Anda.',
    'webHelper.folder16': 'Folder instalasi Counter-Strike 1.6',
    'webHelper.choose16': 'Pilih folder 1.6',
    'webHelper.enhancements': 'Peningkatan dalam game',
    'webHelper.killCards': 'Kartu kill',
    'webHelper.invalidFolder':
      'Folder ini tidak berisi instalasi lengkap versi Counter-Strike yang dipilih. Pilih folder game dengan berkas executable dan berkas cstrike atau cstrk13. Instalasi 1.6 tidak dapat digunakan untuk 1.3.',
    'webHelper.settingsError':
      'Tidak dapat mengakses pengaturan helper atau memvalidasi folder. Hubungkan ulang helper dan coba lagi.',
    'webHelper.settingsLoading': 'Memuat pengaturan helper…',
    'webHelper.settingsSaving': 'Menyimpan pengaturan helper…',
    'webHelper.retry': 'Coba lagi',
    'webHelper.steamLaunchHint':
      'Tutup Counter-Strike sebelum membuka lewat Steam. Jika sudah berjalan, gunakan Salin koneksi dan tempel perintah di konsol game.',
    'webHelper.steamCredentialFallback':
      'Steam tidak dapat meneruskan kredensial pertandingan ini dengan benar. Gunakan Salin koneksi dan tempel perintah di konsol Counter-Strike.',
    'webHelperRequired.title': 'Web Helper diperlukan',
    'webHelperRequired.searching':
      'Mencari Web Helper Anda… Jika browser bertanya, pilih Buka dan centang Selalu izinkan.',
    'webHelperRequired.missing': 'Web Helper tidak ditemukan di perangkat ini.',
    'webHelperRequired.check': 'Periksa lagi',
    'webHelperRequired.howTo': 'Game belum dimulai?',
    'webHelperRequired.download': 'Perbaiki sekarang',
    'webHelperRequired.openFile': 'Buka {{file}} di Unduhan.',
    'webHelperRequired.close': 'Tutup',
    'webHelper.title': 'Web Helper opsional',
    'webHelper.description':
      'Gunakan Web Helper untuk menjalankan game, mengaktifkan fitur tambahan yang didukung, dan memakai pGuard di CS 1.6.',
    'pguard.protected': 'Dilindungi pGuard',
    'pguard.require': 'Wajibkan pGuard',
    'pguard.hostHelper': 'Hubungkan Web Helper untuk mewajibkan pGuard.',
    'pguard.roomSetup':
      'Ruangan ini memerlukan pGuard. Hubungkan atau instal Web Helper untuk bergabung.',
    'pguard.join': 'Gabung ruangan',
    'pguard.joined': 'Berhasil bergabung.',
    'webHelper.cs13Required':
      'CS 1.3 memerlukan Web Helper untuk mengunduh berkas game server ini.',
    'webHelper.check': 'Periksa peluncur',
    'webHelper.checking':
      'Memeriksa helper native… Jika browser bertanya, pilih Buka dan centang Selalu izinkan.',
    'webHelper.updating': 'Memperbarui Web Helper… Ini bisa memakan waktu hingga satu menit.',
    'webHelper.updated': 'Web Helper sudah diperbarui.',
    'webHelper.updateSkipped':
      'Web Helper tidak dapat diperbarui, jadi versi yang terpasang digunakan.',
    'webHelper.updateTimedOut': 'Pembaruan Web Helper terlalu lama. Coba lagi dalam satu menit.',
    'webHelper.success': 'Helper berhasil disiapkan',
    'webHelper.checkDesktop': 'Periksa aplikasi desktop',
    'webHelper.checkRust': 'Periksa helper',
    'webHelper.linuxTitle': 'Jalankan helper di Linux',
    'webHelper.linuxDescription':
      'Setelah unduhan selesai, buka terminal dan jalankan perintah ini. Jika file tersimpan di tempat lain, gunakan folder tersebut sebagai ganti Downloads.',
    'webHelper.linuxAfter':
      'Jalankan perintah lengkap di bawah. Jendela ini akan menutup otomatis setelah penyiapan diverifikasi.',
    'webHelper.copyCommand': 'Salin perintah',
    'webHelper.commandCopied': 'Perintah disalin.',
    'webHelper.copyFailed': 'Tidak dapat menyalin. Coba lagi.',
    'webHelper.download': 'Unduh helper',
    'webHelper.viewSourceCode': 'Lihat Kode Sumber',
    'webHelper.update': 'Perbarui helper',
    'webHelper.electronReady': 'Aplikasi desktop siap.',
    'webHelper.rustReady': 'Helper siap.',
    'webHelper.installedVersion': 'Terpasang: {{version}}',
    'webHelper.latestVersion': 'Terbaru: {{version}}',
    'webHelper.olderVersion': 'Versi lama',
    'webHelper.updateAvailable': 'Pembaruan tersedia',
    'webHelper.upToDate': 'Sudah terbaru',
    'webHelper.versionUnavailable': 'Versi helper tidak tersedia',
    'webHelper.electronOutdated':
      'Aplikasi desktop sudah lama. Perbarui atau periksa helper di bawah.',
    'webHelper.rustOutdated':
      'Helper sudah lama. Unduh dan buka versi terbaru sekali, lalu periksa lagi.',
    'webHelper.unavailable':
      'Helper native tidak merespons. Unduh helper atau lanjutkan dengan Steam jika didukung.',
    'webHelper.launchBlockedTitle': 'Web Helper tidak terbuka',
    'webHelper.launchBlockedBody':
      'Browser mungkin memblokirnya, atau masih menunggu jawaban. Tekan Buka game, pilih Buka, lalu centang Selalu izinkan agar game terbuka sendiri lain kali.',
    'webHelper.launchBlockedRetry': 'Buka game',
    'webHelper.launchBlockedClose': 'Tutup',
    'webHelper.launchBlockedOpening': 'Membuka Web Helper…',
    'webHelper.launchBlockedOpened': 'Terkirim ke Web Helper.',
    'webHelper.launchBlockedFailed':
      'Tidak dapat membuka game. Muat ulang halaman lalu tekan Luncurkan di pertandingan.',
    'webHelper.notNow': 'Jangan sekarang',
    'webHelper.never': 'Jangan tampilkan lagi',
    'webHelper.back': 'Kembali',
    'webHelper.close': 'Tutup pengaturan'
  },
  pt: {
    'webHelper.discordJoined': 'Você entrou no grupo pelo Discord.',
    'webHelper.discordInviteFailed': 'O convite de grupo do Discord não está mais disponível.',
    'webHelper.perkLaunch': 'Abra o Counter-Strike 1.3 ou 1.6 instalado pelo navegador.',
    'webHelper.perkSettings': 'Escolha pastas do jogo e configurações de vídeo neste dispositivo.',
    'webHelper.perkEnhancements': 'Use melhorias compatíveis dentro do Counter-Strike 1.6.',
    'webHelper.perkUpdates': 'Mantenha o helper nativo atualizado automaticamente.',
    'webHelper.managedInstallations':
      'Seu parceiro gerencia estas pastas. Reinstale o pacote dele se um jogo estiver ausente.',
    'webHelper.localSettings':
      'Salvo pelo helper nativo neste computador. Os caminhos de instalação ficam no seu dispositivo.',
    'webHelper.folder16': 'Pasta de instalação do Counter-Strike 1.6',
    'webHelper.choose16': 'Escolher pasta do 1.6',
    'webHelper.enhancements': 'Melhorias no jogo',
    'webHelper.killCards': 'Cartões de eliminação',
    'webHelper.invalidFolder':
      'Esta pasta não contém uma instalação completa da versão selecionada do Counter-Strike. Escolha a pasta do jogo com o executável e os arquivos cstrike ou cstrk13. Uma instalação 1.6 não pode ser usada para 1.3.',
    'webHelper.settingsError':
      'Não foi possível acessar as configurações ou validar a pasta. Reconecte o helper e tente novamente.',
    'webHelper.settingsLoading': 'Carregando configurações do helper…',
    'webHelper.settingsSaving': 'Salvando configurações do helper…',
    'webHelper.retry': 'Tentar novamente',
    'webHelper.steamLaunchHint':
      'Feche o Counter-Strike antes de iniciar pelo Steam. Se já estiver aberto, use Copiar conexão e cole o comando no console do jogo.',
    'webHelper.steamCredentialFallback':
      'O Steam não consegue transmitir corretamente as credenciais desta partida. Use Copiar conexão e cole o comando no console do Counter-Strike.',
    'webHelperRequired.title': 'Web Helper obrigatório',
    'webHelperRequired.searching':
      'Procurando seu Web Helper… Se o navegador perguntar, escolha Abrir e marque Sempre permitir.',
    'webHelperRequired.missing': 'O Web Helper não foi encontrado neste dispositivo.',
    'webHelperRequired.check': 'Verificar novamente',
    'webHelperRequired.howTo': 'O jogo ainda não iniciou?',
    'webHelperRequired.download': 'Corrigir agora',
    'webHelperRequired.openFile': 'Abra {{file}} em Downloads.',
    'webHelperRequired.close': 'Fechar',
    'webHelper.title': 'Web Helper opcional',
    'webHelper.description':
      'Use o Web Helper para iniciar o jogo e ativar os recursos extras compatíveis e o pGuard no CS 1.6.',
    'pguard.protected': 'Protegida pelo pGuard',
    'pguard.require': 'Exigir pGuard',
    'pguard.hostHelper': 'Conecte o Web Helper para exigir o pGuard.',
    'pguard.roomSetup': 'Esta sala exige pGuard. Conecte ou instale o Web Helper para entrar.',
    'pguard.join': 'Entrar na sala',
    'pguard.joined': 'Você entrou na sala.',
    'webHelper.cs13Required':
      'O CS 1.3 precisa do Web Helper para baixar os arquivos deste servidor.',
    'webHelper.check': 'Verificar iniciador',
    'webHelper.checking':
      'Verificando o helper nativo… Se o navegador perguntar, escolha Abrir e marque Sempre permitir.',
    'webHelper.updating': 'Atualizando o Web Helper… Isso pode levar até um minuto.',
    'webHelper.updated': 'Web Helper atualizado.',
    'webHelper.updateSkipped':
      'Não foi possível atualizar o Web Helper, então a versão instalada será usada.',
    'webHelper.updateTimedOut':
      'A atualização do Web Helper está demorando demais. Tente novamente em um minuto.',
    'webHelper.success': 'Helper configurado com sucesso',
    'webHelper.checkDesktop': 'Verificar aplicativo',
    'webHelper.checkRust': 'Verificar auxiliar',
    'webHelper.linuxTitle': 'Executar o auxiliar no Linux',
    'webHelper.linuxDescription':
      'Após o download, abra um terminal e execute estes comandos. Se o arquivo estiver em outra pasta, use essa pasta no lugar de Downloads.',
    'webHelper.linuxAfter':
      'Execute o comando completo abaixo. Esta janela fechará automaticamente quando a configuração for verificada.',
    'webHelper.copyCommand': 'Copiar comando',
    'webHelper.commandCopied': 'Comando copiado.',
    'webHelper.copyFailed': 'Não foi possível copiar. Tente novamente.',
    'webHelper.download': 'Baixar auxiliar',
    'webHelper.viewSourceCode': 'Ver código-fonte',
    'webHelper.update': 'Atualizar auxiliar',
    'webHelper.electronReady': 'Aplicativo pronto.',
    'webHelper.rustReady': 'Auxiliar pronto.',
    'webHelper.installedVersion': 'Instalado: {{version}}',
    'webHelper.latestVersion': 'Mais recente: {{version}}',
    'webHelper.olderVersion': 'Versão antiga',
    'webHelper.updateAvailable': 'Atualização disponível',
    'webHelper.upToDate': 'Atualizado',
    'webHelper.versionUnavailable': 'Versão do auxiliar indisponível',
    'webHelper.electronOutdated':
      'O aplicativo está desatualizado. Atualize-o ou verifique o auxiliar abaixo.',
    'webHelper.rustOutdated':
      'O auxiliar está desatualizado. Baixe e abra a versão atual uma vez, depois verifique novamente.',
    'webHelper.unavailable':
      'O helper nativo não respondeu. Baixe-o ou continue com o Steam quando disponível.',
    'webHelper.launchBlockedTitle': 'O Web Helper não abriu',
    'webHelper.launchBlockedBody':
      'O navegador pode ter bloqueado ou ainda está perguntando. Clique em Abrir jogo, escolha Abrir e marque Sempre permitir para o jogo abrir sozinho da próxima vez.',
    'webHelper.launchBlockedRetry': 'Abrir jogo',
    'webHelper.launchBlockedClose': 'Fechar',
    'webHelper.launchBlockedOpening': 'Abrindo o Web Helper…',
    'webHelper.launchBlockedOpened': 'Enviado ao Web Helper.',
    'webHelper.launchBlockedFailed':
      'Não foi possível abrir o jogo. Atualize a página e clique em Iniciar na partida.',
    'webHelper.notNow': 'Agora não',
    'webHelper.never': 'Não mostrar novamente',
    'webHelper.back': 'Voltar',
    'webHelper.close': 'Fechar configuração'
  },
  ja: {
    'webHelper.discordJoined': 'Discord からパーティーに参加しました。',
    'webHelper.discordInviteFailed': 'この Discord パーティー招待は利用できなくなりました。',
    'webHelper.perkLaunch': 'インストール済みのCounter-Strike 1.3または1.6をブラウザーから起動。',
    'webHelper.perkSettings': 'この端末でゲームフォルダーと画面設定を選択。',
    'webHelper.perkEnhancements': 'Counter-Strike 1.6で対応するゲーム内拡張機能を利用。',
    'webHelper.perkUpdates': 'ネイティブヘルパーを自動更新。',
    'webHelper.managedInstallations':
      'これらのフォルダーはパートナーが管理します。ゲームがない場合はゲームパッケージを再インストールしてください。',
    'webHelper.localSettings':
      'ネイティブヘルパーがこのPCに保存します。インストール先のパスは端末内に保持されます。',
    'webHelper.folder16': 'Counter-Strike 1.6のインストールフォルダー',
    'webHelper.choose16': '1.6のフォルダーを選択',
    'webHelper.enhancements': 'ゲーム内の拡張機能',
    'webHelper.killCards': 'キルカード',
    'webHelper.invalidFolder':
      'このフォルダーには、選択したバージョンの Counter-Strike が完全にインストールされていません。実行ファイルと cstrike または cstrk13 のファイルを含むゲームフォルダーを選択してください。1.6 のインストールは 1.3 には使用できません。',
    'webHelper.settingsError':
      'ヘルパー設定にアクセスできないか、フォルダーを確認できません。再接続して再試行してください。',
    'webHelper.settingsLoading': 'ヘルパー設定を読み込み中…',
    'webHelper.settingsSaving': 'ヘルパー設定を保存中…',
    'webHelper.retry': '再試行',
    'webHelper.steamLaunchHint':
      'Steam から起動する前に Counter-Strike を終了してください。起動済みの場合は「接続をコピー」でコピーしたコマンドをゲームのコンソールに貼り付けてください。',
    'webHelper.steamCredentialFallback':
      'Steam はこのマッチの接続情報を正しく渡せません。「接続をコピー」でコピーしたコマンドを Counter-Strike のコンソールに貼り付けてください。',
    'webHelperRequired.title': 'Web Helper が必要です',
    'webHelperRequired.searching':
      'Web Helper を探しています… ブラウザーに確認されたら「開く」を選び、「常に許可」にチェックしてください。',
    'webHelperRequired.missing': 'このデバイスで Web Helper が見つかりませんでした。',
    'webHelperRequired.check': 'もう一度確認',
    'webHelperRequired.howTo': 'ゲームが起動しませんか？',
    'webHelperRequired.download': '今すぐ修正',
    'webHelperRequired.openFile': 'ダウンロードから {{file}} を開いてください。',
    'webHelperRequired.close': '閉じる',
    'webHelper.title': 'Web Helper（任意）',
    'webHelper.description':
      'Web Helper で CS 1.6 を起動し、対応するゲーム内拡張機能と pGuard を利用できます。',
    'pguard.protected': 'pGuard で保護されています',
    'pguard.require': 'pGuard を必須にする',
    'pguard.hostHelper': 'pGuard を必須にするには Web Helper を接続してください。',
    'pguard.roomSetup':
      'このルームには pGuard が必要です。Web Helper を接続またはインストールして参加してください。',
    'pguard.join': 'ルームに参加',
    'pguard.joined': 'ルームに参加しました。',
    'webHelper.cs13Required':
      'CS 1.3 でこのサーバーのゲームファイルをダウンロードするには Web Helper が必要です。',
    'webHelper.check': 'ランチャーを確認',
    'webHelper.checking':
      'ネイティブヘルパーを確認中… ブラウザーに確認されたら「開く」を選び、「常に許可」にチェックしてください。',
    'webHelper.updating': 'Web Helper を更新しています… 1分ほどかかることがあります。',
    'webHelper.updated': 'Web Helper を更新しました。',
    'webHelper.updateSkipped': 'Web Helper を更新できなかったため、インストール済みのバージョンを使用します。',
    'webHelper.updateTimedOut': 'Web Helper の更新に時間がかかりすぎています。1分後にもう一度お試しください。',
    'webHelper.success': 'ヘルパーの設定が完了しました',
    'webHelper.checkDesktop': 'デスクトップアプリを確認',
    'webHelper.checkRust': 'ヘルパーを確認',
    'webHelper.linuxTitle': 'Linux でヘルパーを実行',
    'webHelper.linuxDescription':
      'ダウンロード後、端末で次のコマンドを実行してください。別の場所に保存した場合は Downloads をそのフォルダーに変更してください。',
    'webHelper.linuxAfter':
      '以下のコマンド全体を実行してください。設定が確認されると、このウィンドウは自動的に閉じます。',
    'webHelper.copyCommand': 'コマンドをコピー',
    'webHelper.commandCopied': 'コマンドをコピーしました。',
    'webHelper.copyFailed': 'コピーできませんでした。もう一度お試しください。',
    'webHelper.download': 'ヘルパーをダウンロード',
    'webHelper.viewSourceCode': 'ソースコードを見る',
    'webHelper.update': 'ヘルパーを更新',
    'webHelper.electronReady': 'デスクトップアプリを利用できます。',
    'webHelper.rustReady': 'ヘルパーを利用できます。',
    'webHelper.installedVersion': 'インストール済み: {{version}}',
    'webHelper.latestVersion': '最新版: {{version}}',
    'webHelper.olderVersion': '古いバージョン',
    'webHelper.updateAvailable': '更新できます',
    'webHelper.upToDate': '最新です',
    'webHelper.versionUnavailable': 'ヘルパーのバージョンを確認できません',
    'webHelper.electronOutdated':
      'デスクトップアプリが古いです。更新するか、下のヘルパーを確認してください。',
    'webHelper.rustOutdated':
      'ヘルパーが古いです。最新版をダウンロードして一度開き、再確認してください。',
    'webHelper.unavailable':
      'ネイティブヘルパーから応答がありません。ダウンロードするか、対応している場合はSteamで続行してください。',
    'webHelper.launchBlockedTitle': 'Web Helper が開きませんでした',
    'webHelper.launchBlockedBody':
      'ブラウザーがブロックしたか、まだ確認中の可能性があります。「ゲームを開く」を押して「開く」を選び、「常に許可」にチェックすると、次回からは自動で開きます。',
    'webHelper.launchBlockedRetry': 'ゲームを開く',
    'webHelper.launchBlockedClose': '閉じる',
    'webHelper.launchBlockedOpening': 'Web Helper を開いています…',
    'webHelper.launchBlockedOpened': 'Web Helper に送りました。',
    'webHelper.launchBlockedFailed':
      'ゲームを開けませんでした。ページを更新して、試合画面から起動してください。',
    'webHelper.notNow': '今はしない',
    'webHelper.never': '今後表示しない',
    'webHelper.back': '戻る',
    'webHelper.close': '設定を閉じる'
  },
  hi: {
    'webHelper.discordJoined': 'Discord से पार्टी में शामिल हुए।',
    'webHelper.discordInviteFailed': 'Discord पार्टी का निमंत्रण अब उपलब्ध नहीं है।',
    'webHelper.perkLaunch': 'ब्राउज़र से इंस्टॉल किए गए Counter-Strike 1.3 या 1.6 को खोलें।',
    'webHelper.perkSettings': 'इस डिवाइस पर गेम फ़ोल्डर और डिस्प्ले सेटिंग चुनें।',
    'webHelper.perkEnhancements': 'Counter-Strike 1.6 में समर्थित गेम सुधारों का उपयोग करें।',
    'webHelper.perkUpdates': 'नेटिव हेल्पर को अपने आप अपडेट रखें।',
    'webHelper.managedInstallations':
      'ये फ़ोल्डर पार्टनर प्रबंधित करता है। गेम न होने पर उनका गेम पैकेज फिर इंस्टॉल करें।',
    'webHelper.localSettings':
      'नेटिव हेल्पर इस कंप्यूटर पर सेटिंग सहेजता है। इंस्टॉलेशन पथ आपके डिवाइस पर रहते हैं।',
    'webHelper.folder16': 'Counter-Strike 1.6 इंस्टॉलेशन फ़ोल्डर',
    'webHelper.choose16': '1.6 फ़ोल्डर चुनें',
    'webHelper.enhancements': 'गेम के अंदर सुधार',
    'webHelper.killCards': 'किल कार्ड',
    'webHelper.invalidFolder':
      'इस फ़ोल्डर में Counter-Strike के चुने गए संस्करण की पूरी स्थापना नहीं है। गेम की निष्पादन योग्य फ़ाइल और cstrike या cstrk13 फ़ाइलों वाला गेम फ़ोल्डर चुनें। 1.6 की स्थापना को 1.3 के लिए इस्तेमाल नहीं किया जा सकता।',
    'webHelper.settingsError':
      'हेल्पर सेटिंग नहीं खुलीं या फ़ोल्डर अमान्य है। हेल्पर दोबारा कनेक्ट करके प्रयास करें।',
    'webHelper.settingsLoading': 'हेल्पर सेटिंग लोड हो रही हैं…',
    'webHelper.settingsSaving': 'हेल्पर सेटिंग सहेजी जा रही हैं…',
    'webHelper.retry': 'फिर कोशिश करें',
    'webHelper.steamLaunchHint':
      'Steam से शुरू करने से पहले Counter-Strike बंद करें। यदि गेम पहले से चल रहा है, तो कनेक्शन कॉपी करें और कमांड को गेम कंसोल में पेस्ट करें।',
    'webHelper.steamCredentialFallback':
      'Steam इस मैच के कनेक्शन विवरण सही तरह से नहीं भेज सकता। कनेक्शन कॉपी करें और कमांड को Counter-Strike कंसोल में पेस्ट करें।',
    'webHelperRequired.title': 'Web Helper ज़रूरी है',
    'webHelperRequired.searching':
      'आपका Web Helper खोजा जा रहा है… अगर ब्राउज़र पूछे, तो Open चुनें और Always allow पर टिक करें।',
    'webHelperRequired.missing': 'इस डिवाइस पर Web Helper नहीं मिला।',
    'webHelperRequired.check': 'फिर से जाँचें',
    'webHelperRequired.howTo': 'गेम अभी तक शुरू नहीं हुआ?',
    'webHelperRequired.download': 'अभी ठीक करें',
    'webHelperRequired.openFile': 'डाउनलोड में {{file}} खोलें।',
    'webHelperRequired.close': 'बंद करें',
    'webHelper.title': 'वैकल्पिक Web Helper',
    'webHelper.description':
      'CS 1.6 शुरू करने और समर्थित इन-गेम सुविधाएँ और pGuard इस्तेमाल करने के लिए Web Helper चुनें।',
    'pguard.protected': 'pGuard से सुरक्षित',
    'pguard.require': 'pGuard अनिवार्य करें',
    'pguard.hostHelper': 'pGuard अनिवार्य करने के लिए Web Helper कनेक्ट करें।',
    'pguard.roomSetup':
      'इस रूम के लिए pGuard ज़रूरी है। जुड़ने के लिए Web Helper कनेक्ट या इंस्टॉल करें।',
    'pguard.join': 'रूम में शामिल हों',
    'pguard.joined': 'रूम में शामिल हो गए।',
    'webHelper.cs13Required':
      'इस सर्वर की गेम फ़ाइलें डाउनलोड करने के लिए CS 1.3 को Web Helper चाहिए।',
    'webHelper.check': 'लॉन्चर जाँचें',
    'webHelper.checking':
      'नेटिव हेल्पर की जाँच हो रही है… अगर ब्राउज़र पूछे, तो Open चुनें और Always allow पर टिक करें।',
    'webHelper.updating': 'Web Helper अपडेट हो रहा है… इसमें एक मिनट तक लग सकता है।',
    'webHelper.updated': 'Web Helper अपडेट हो गया।',
    'webHelper.updateSkipped':
      'Web Helper अपडेट नहीं हो सका, इसलिए इंस्टॉल किया हुआ वर्शन इस्तेमाल हो रहा है।',
    'webHelper.updateTimedOut':
      'Web Helper के अपडेट में बहुत समय लग रहा है। एक मिनट बाद फिर कोशिश करें।',
    'webHelper.success': 'हेल्पर सफलतापूर्वक सेट हो गया',
    'webHelper.checkDesktop': 'डेस्कटॉप ऐप जाँचें',
    'webHelper.checkRust': 'हेल्पर जाँचें',
    'webHelper.linuxTitle': 'Linux पर हेल्पर चलाएँ',
    'webHelper.linuxDescription':
      'डाउनलोड के बाद टर्मिनल खोलकर ये कमांड चलाएँ। फ़ाइल कहीं और सहेजी हो तो Downloads की जगह उस फ़ोल्डर का उपयोग करें।',
    'webHelper.linuxAfter':
      'नीचे दी गई पूरी कमांड चलाएँ। सेटअप सत्यापित होने पर यह विंडो अपने आप बंद हो जाएगी।',
    'webHelper.copyCommand': 'कमांड कॉपी करें',
    'webHelper.commandCopied': 'कमांड कॉपी हो गई।',
    'webHelper.copyFailed': 'कॉपी नहीं हो सकी। फिर से कोशिश करें।',
    'webHelper.download': 'हेल्पर डाउनलोड करें',
    'webHelper.viewSourceCode': 'सोर्स कोड देखें',
    'webHelper.update': 'हेल्पर अपडेट करें',
    'webHelper.electronReady': 'डेस्कटॉप ऐप तैयार है।',
    'webHelper.rustReady': 'हेल्पर तैयार है।',
    'webHelper.installedVersion': 'इंस्टॉल: {{version}}',
    'webHelper.latestVersion': 'नवीनतम: {{version}}',
    'webHelper.olderVersion': 'पुराना संस्करण',
    'webHelper.updateAvailable': 'अपडेट उपलब्ध है',
    'webHelper.upToDate': 'नवीनतम संस्करण',
    'webHelper.versionUnavailable': 'हेल्पर संस्करण उपलब्ध नहीं है',
    'webHelper.electronOutdated': 'डेस्कटॉप ऐप पुराना है। इसे अपडेट करें या नीचे हेल्पर जाँचें।',
    'webHelper.rustOutdated':
      'हेल्पर पुराना है। नया संस्करण डाउनलोड करके एक बार खोलें, फिर दोबारा जाँचें।',
    'webHelper.unavailable':
      'नेटिव हेल्पर ने जवाब नहीं दिया। इसे डाउनलोड करें या जहाँ समर्थित हो वहाँ Steam से जारी रखें।',
    'webHelper.launchBlockedTitle': 'Web Helper नहीं खुला',
    'webHelper.launchBlockedBody':
      'हो सकता है ब्राउज़र ने इसे रोक दिया हो, या वह अभी भी पूछ रहा हो। Open game दबाएँ, Open चुनें और Always allow पर टिक करें, ताकि अगली बार गेम अपने आप खुले।',
    'webHelper.launchBlockedRetry': 'Open game',
    'webHelper.launchBlockedClose': 'बंद करें',
    'webHelper.launchBlockedOpening': 'Web Helper खोला जा रहा है…',
    'webHelper.launchBlockedOpened': 'Web Helper को भेज दिया गया।',
    'webHelper.launchBlockedFailed': 'गेम नहीं खुल सका। पेज रीफ़्रेश करें और मैच में Launch दबाएँ।',
    'webHelper.notNow': 'अभी नहीं',
    'webHelper.never': 'फिर कभी न दिखाएँ',
    'webHelper.back': 'वापस',
    'webHelper.close': 'सेटअप बंद करें'
  },
  es: {
    'webHelper.discordJoined': 'Entraste en el grupo desde Discord.',
    'webHelper.discordInviteFailed': 'La invitación al grupo de Discord ya no está disponible.',
    'webHelper.perkLaunch': 'Abre tu Counter-Strike 1.3 o 1.6 instalado desde el navegador.',
    'webHelper.perkSettings':
      'Elige las carpetas del juego y la configuración de pantalla en este dispositivo.',
    'webHelper.perkEnhancements':
      'Usa las mejoras compatibles dentro del juego en Counter-Strike 1.6.',
    'webHelper.perkUpdates': 'Mantén el helper nativo actualizado automáticamente.',
    'webHelper.managedInstallations':
      'Tu socio administra estas carpetas. Reinstala su paquete del juego si falta alguno.',
    'webHelper.localSettings':
      'Guardado por el helper nativo en esta computadora. Las rutas de instalación se quedan en tu dispositivo.',
    'webHelper.folder16': 'Carpeta de instalación de Counter-Strike 1.6',
    'webHelper.choose16': 'Elegir carpeta de 1.6',
    'webHelper.enhancements': 'Mejoras dentro del juego',
    'webHelper.killCards': 'Tarjetas de baja',
    'webHelper.invalidFolder':
      'Esa carpeta no contiene una instalación completa de la versión de Counter-Strike seleccionada. Elige la carpeta del juego que tiene el ejecutable y los archivos cstrike o cstrk13. Una instalación de 1.6 no sirve para 1.3.',
    'webHelper.settingsError':
      'No se pudo acceder a la configuración del helper o validar la carpeta seleccionada. Reconecta el helper e inténtalo de nuevo.',
    'webHelper.settingsLoading': 'Cargando la configuración del helper…',
    'webHelper.settingsSaving': 'Guardando la configuración del helper…',
    'webHelper.retry': 'Reintentar',
    'webHelper.steamLaunchHint':
      'Para abrirlo con Steam, primero cierra Counter-Strike. Si ya está abierto, usa Copiar conexión y pega el comando en la consola del juego.',
    'webHelper.steamCredentialFallback':
      'Steam no puede pasar de forma segura las credenciales de esta partida. Usa Copiar conexión y pega el comando en la consola de Counter-Strike.',
    'webHelperRequired.title': 'Se requiere Web Helper',
    'webHelperRequired.searching':
      'Buscando tu Web Helper… Si tu navegador pregunta, elige Abrir y marca Permitir siempre.',
    'webHelperRequired.missing': 'No se encontró Web Helper en este dispositivo.',
    'webHelperRequired.check': 'Comprobar de nuevo',
    'webHelperRequired.howTo': '¿El juego aún no abre?',
    'webHelperRequired.download': 'Solucionar ahora',
    'webHelperRequired.openFile': 'Abre {{file}} en Descargas.',
    'webHelperRequired.close': 'Cerrar',
    'webHelper.title': 'Web Helper opcional',
    'webHelper.description':
      'Usa Web Helper para abrir el juego de forma administrada, las mejoras compatibles dentro del juego y pGuard en CS 1.6.',
    'pguard.protected': 'Protegido con pGuard',
    'pguard.require': 'Requerir pGuard',
    'pguard.hostHelper': 'Conecta Web Helper para requerir pGuard.',
    'pguard.roomSetup': 'Esta sala requiere pGuard. Conecta o instala Web Helper para entrar.',
    'pguard.join': 'Entrar en la sala',
    'pguard.joined': 'Entraste en la sala.',
    'webHelper.cs13Required':
      'CS 1.3 necesita Web Helper para descargar los archivos del juego de este servidor.',
    'webHelper.check': 'Comprobar launcher local (app de escritorio)',
    'webHelper.checkDesktop': 'Comprobar app de escritorio',
    'webHelper.checkRust': 'Comprobar helper independiente',
    'webHelper.linuxTitle': 'Ejecutar el helper en Linux',
    'webHelper.linuxDescription':
      'Cuando termine la descarga, abre una terminal y ejecuta estos comandos. Si tu navegador lo guardó en otro lugar, usa esa carpeta en vez de Descargas.',
    'webHelper.linuxAfter':
      'Ejecuta el comando completo de abajo. Esta ventana se cierra automáticamente cuando se verifica la instalación.',
    'webHelper.copyCommand': 'Copiar comando',
    'webHelper.commandCopied': 'Comando copiado.',
    'webHelper.copyFailed': 'No se pudo copiar. Inténtalo de nuevo.',
    'webHelper.download': 'Descargar helper nativo',
    'webHelper.viewSourceCode': 'Ver código fuente',
    'webHelper.update': 'Actualizar helper nativo',
    'webHelper.checking':
      'Comprobando el helper nativo… Si tu navegador pregunta, elige Abrir y marca Permitir siempre.',
    'webHelper.updating': 'Actualizando el Web Helper… Puede tardar hasta un minuto.',
    'webHelper.updated': 'Web Helper actualizado.',
    'webHelper.updateSkipped':
      'No se pudo actualizar el Web Helper, así que se usa la versión instalada.',
    'webHelper.updateTimedOut':
      'La actualización del Web Helper está tardando demasiado. Inténtalo de nuevo en un minuto.',
    'webHelper.success': 'Helper configurado correctamente',
    'webHelper.electronReady': 'La app de escritorio está lista.',
    'webHelper.rustReady': 'El helper nativo está listo.',
    'webHelper.installedVersion': 'Instalada: {{version}}',
    'webHelper.latestVersion': 'Más reciente: {{version}}',
    'webHelper.olderVersion': 'Versión anterior',
    'webHelper.updateAvailable': 'Actualización disponible',
    'webHelper.upToDate': 'Actualizado',
    'webHelper.versionUnavailable': 'Versión del helper no disponible',
    'webHelper.electronOutdated':
      'Esta app de escritorio está desactualizada. Actualízala o comprueba el helper nativo abajo.',
    'webHelper.rustOutdated':
      'Este helper nativo está desactualizado. Descarga y abre el helper actual una vez, y luego comprueba de nuevo.',
    'webHelper.unavailable':
      'El helper nativo no respondió. Descárgalo o continúa con Steam donde sea compatible.',
    'webHelper.launchBlockedTitle': 'El Web Helper no se abrió',
    'webHelper.launchBlockedBody':
      'Es posible que tu navegador lo haya bloqueado o que siga preguntando. Presiona Abrir juego, elige Abrir y marca Permitir siempre para que la próxima vez el juego se abra solo.',
    'webHelper.launchBlockedRetry': 'Abrir juego',
    'webHelper.launchBlockedClose': 'Cerrar',
    'webHelper.launchBlockedOpening': 'Abriendo el Web Helper…',
    'webHelper.launchBlockedOpened': 'Enviado al Web Helper.',
    'webHelper.launchBlockedFailed':
      'No se pudo abrir el juego. Actualiza la página y presiona Abrir en la partida.',
    'webHelper.notNow': 'Ahora no',
    'webHelper.never': 'No volver a mostrar',
    'webHelper.back': 'Volver',
    'webHelper.close': 'Cerrar instalación'
  }
}
