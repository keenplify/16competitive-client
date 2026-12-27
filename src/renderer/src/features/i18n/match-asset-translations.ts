export const matchAssetTranslations = {
  en: {
    'assets.sync.authFailed': 'Sign in again, then retry downloading game assets.',
    'assets.sync.networkFailed':
      'Could not reach the asset server. Check your connection and retry.',
    'assets.sync.serviceFailed':
      'Could not download or verify game assets. Retry, or submit an issue report with the failed filename.',

    'match.launch.adminRequired':
      'Windows requires administrator approval to start Half-Life. Retry from the installed launcher and approve the Windows prompt, or turn off “Run this program as an administrator” in hl.exe Properties → Compatibility.',
    'match.launch.adminCancelled':
      'Administrator approval was cancelled. The game was not started. Retry and approve the Windows prompt.',
    'match.launch.adminFailed':
      'Could not restart the launcher as administrator. Close it, use “Run as administrator”, then retry joining.',
    'match.launch.adminRestarting':
      'Restarting the launcher as administrator. Press Join again after it opens.',
    'match.launch.closeFailed':
      'Could not close the existing Counter-Strike process. Close it in Task Manager (or your system monitor), then reconnect.',
    'match.launch.alreadyRunning':
      'Counter-Strike started again while the launcher was preparing. Close the game, then reconnect.',
    'assets.sync.downloading': 'Downloading assets — {{percent}}%',
    'assets.sync.files': '{{completed}} / {{total}} files',
    'assets.sync.checking': 'Checking cached files…',
    'match.assets.storageDenied':
      'Cannot write required game files. On Windows, click Reconnect in the installed launcher to request administrator approval, or choose a writable installation in Settings. On Linux, check folder permissions and that the drive is mounted read-write.',
    'match.assets.checking': 'Checking assets…',
    'match.assets.downloading': 'Downloading required skins · {{completed}} / {{total}}',
    'match.assets.fastdl': 'Counter-Strike will download missing skins in game',
    'match.launch.processing': 'Preparing Counter-Strike…',
    'match.launch.requested': 'Counter-Strike launch requested.'
  },
  ru: {
    'assets.sync.authFailed': 'Войдите снова и повторите загрузку файлов игры.',
    'assets.sync.networkFailed':
      'Сервер ресурсов недоступен. Проверьте подключение и повторите попытку.',
    'assets.sync.serviceFailed':
      'Не удалось загрузить или проверить файлы игры. Повторите попытку или отправьте отчёт с именем файла.',

    'match.launch.adminRequired':
      'Windows требует права администратора для Half-Life. Повторите запуск из установленного лаунчера и подтвердите запрос Windows или отключите запуск от администратора в свойствах hl.exe → Совместимость.',
    'match.launch.adminCancelled':
      'Запрос прав администратора отменён. Игра не запущена. Повторите попытку и подтвердите запрос Windows.',
    'match.launch.adminFailed':
      'Не удалось перезапустить лаунчер с правами администратора. Закройте его, выберите «Запуск от имени администратора» и повторите подключение.',
    'match.launch.adminRestarting':
      'Лаунчер перезапускается с правами администратора. После открытия нажмите «Играть» снова.',
    'match.launch.closeFailed':
      'Не удалось завершить запущенный процесс Counter-Strike. Закройте его в диспетчере задач или системном мониторе и подключитесь снова.',
    'match.launch.alreadyRunning':
      'Counter-Strike снова запустился во время подготовки. Закройте игру и подключитесь снова.',
    'assets.sync.downloading': 'Загрузка ресурсов — {{percent}}%',
    'assets.sync.files': '{{completed}} / {{total}} файлов',
    'assets.sync.checking': 'Проверка файлов в кэше…',
    'match.assets.storageDenied':
      'Невозможно записать необходимые файлы игры. В Windows нажмите «Переподключиться» в установленном лаунчере, чтобы запросить права администратора, или выберите доступную для записи установку в настройках. В Linux проверьте права папки и режим чтения и записи диска.',
    'match.assets.checking': 'Проверка необходимых скинов…',
    'match.assets.downloading': 'Загрузка необходимых скинов · {{completed}} / {{total}}',
    'match.assets.fastdl': 'Counter-Strike загрузит недостающие скины в игре',
    'match.launch.processing': 'Подготовка Counter-Strike…',
    'match.launch.requested': 'Запуск Counter-Strike запрошен.'
  },
  tl: {
    'assets.sync.authFailed': 'Mag-sign in muli, saka subukang i-download ulit ang game assets.',
    'assets.sync.networkFailed':
      'Hindi makakonekta sa asset server. Tingnan ang koneksyon at subukan muli.',
    'assets.sync.serviceFailed':
      'Hindi ma-download o ma-verify ang game assets. Subukan muli o magsumite ng ulat kasama ang pangalan ng file.',

    'match.launch.adminRequired':
      'Kailangan ng Windows ang pahintulot ng administrator para simulan ang Half-Life. Subukan ulit sa naka-install na launcher at payagan ang Windows prompt, o i-off ang “Run this program as an administrator” sa hl.exe Properties → Compatibility.',
    'match.launch.adminCancelled':
      'Kinansela ang pahintulot ng administrator. Hindi nagsimula ang laro. Subukan ulit at payagan ang Windows prompt.',
    'match.launch.adminFailed':
      'Hindi ma-restart ang launcher bilang administrator. Isara ito, piliin ang “Run as administrator”, at subukang sumali ulit.',
    'match.launch.adminRestarting':
      'Nire-restart ang launcher bilang administrator. Pindutin ulit ang Join pagkabukas nito.',
    'match.launch.closeFailed':
      'Hindi maisara ang tumatakbong Counter-Strike process. Isara ito sa Task Manager (o system monitor), saka kumonekta ulit.',
    'match.launch.alreadyRunning':
      'Nagbukas ulit ang Counter-Strike habang naghahanda ang launcher. Isara ang laro, saka kumonekta ulit.',
    'assets.sync.downloading': 'Dina-download ang assets — {{percent}}%',
    'assets.sync.files': '{{completed}} / {{total}} file',
    'assets.sync.checking': 'Tinitingnan ang mga naka-cache na file…',
    'match.assets.storageDenied':
      'Hindi maisulat ang mga kailangang game file. Sa Windows, pindutin ang Reconnect sa naka-install na launcher para humingi ng pahintulot ng administrator, o pumili ng writable na instalasyon sa Settings. Sa Linux, tingnan ang folder permissions at kung read-write ang drive.',
    'match.assets.checking': 'Tinitingnan ang mga kailangang skin…',
    'match.assets.downloading': 'Dina-download ang mga kailangang skin · {{completed}} / {{total}}',
    'match.assets.fastdl': 'Ida-download ng Counter-Strike ang mga kulang na skin sa laro',
    'match.launch.processing': 'Inihahanda ang Counter-Strike…',
    'match.launch.requested': 'Hiniling ang pagbukas ng Counter-Strike.'
  },
  th: {
    'assets.sync.authFailed': 'เข้าสู่ระบบอีกครั้งแล้วลองดาวน์โหลดไฟล์เกมใหม่',
    'assets.sync.networkFailed': 'เชื่อมต่อเซิร์ฟเวอร์ไฟล์ไม่ได้ ตรวจสอบการเชื่อมต่อแล้วลองใหม่',
    'assets.sync.serviceFailed':
      'ดาวน์โหลดหรือตรวจสอบไฟล์เกมไม่สำเร็จ ลองใหม่หรือส่งรายงานพร้อมชื่อไฟล์ที่มีปัญหา',

    'match.launch.adminRequired':
      'Windows ต้องการสิทธิ์ผู้ดูแลระบบเพื่อเริ่ม Half-Life ลองอีกครั้งจากลอนเชอร์ที่ติดตั้งและอนุมัติคำขอ Windows หรือปิด “Run this program as an administrator” ใน hl.exe Properties → Compatibility',
    'match.launch.adminCancelled':
      'ยกเลิกการอนุมัติสิทธิ์ผู้ดูแลระบบแล้ว เกมยังไม่เริ่ม ลองอีกครั้งและอนุมัติคำขอ Windows',
    'match.launch.adminFailed':
      'ไม่สามารถเริ่มลอนเชอร์ใหม่ด้วยสิทธิ์ผู้ดูแลระบบ ปิดลอนเชอร์ เลือก “Run as administrator” แล้วลองเข้าร่วมอีกครั้ง',
    'match.launch.adminRestarting':
      'กำลังเริ่มลอนเชอร์ใหม่ด้วยสิทธิ์ผู้ดูแลระบบ กดเข้าร่วมอีกครั้งหลังเปิด',
    'match.launch.closeFailed':
      'ไม่สามารถปิดโปรเซส Counter-Strike ที่ทำงานอยู่ได้ ปิดใน Task Manager หรือตัวตรวจสอบระบบ แล้วเชื่อมต่อใหม่',
    'match.launch.alreadyRunning':
      'Counter-Strike เริ่มทำงานอีกครั้งระหว่างเตรียมเกม ปิดเกมแล้วเชื่อมต่อใหม่',
    'assets.sync.downloading': 'กำลังดาวน์โหลดไฟล์ — {{percent}}%',
    'assets.sync.files': '{{completed}} / {{total}} ไฟล์',
    'assets.sync.checking': 'กำลังตรวจสอบไฟล์ในแคช…',
    'match.assets.storageDenied':
      'ไม่สามารถเขียนไฟล์เกมที่จำเป็นได้ บน Windows ให้กดเชื่อมต่อใหม่ในตัวเปิดเกมที่ติดตั้งเพื่อขอสิทธิ์ผู้ดูแลระบบ หรือเลือกโฟลเดอร์เกมที่เขียนได้ในการตั้งค่า บน Linux ให้ตรวจสอบสิทธิ์โฟลเดอร์และการเมานต์ไดรฟ์แบบอ่านและเขียน',
    'match.assets.checking': 'กำลังตรวจสอบสกินที่จำเป็น…',
    'match.assets.downloading': 'กำลังดาวน์โหลดสกินที่จำเป็น · {{completed}} / {{total}}',
    'match.assets.fastdl': 'Counter-Strike จะดาวน์โหลดสกินที่ขาดภายในเกม',
    'match.launch.processing': 'กำลังเตรียม Counter-Strike…',
    'match.launch.requested': 'ส่งคำขอเปิด Counter-Strike แล้ว'
  },
  id: {
    'assets.sync.authFailed': 'Masuk kembali, lalu coba unduh aset game lagi.',
    'assets.sync.networkFailed':
      'Tidak dapat menghubungi server aset. Periksa koneksi dan coba lagi.',
    'assets.sync.serviceFailed':
      'Tidak dapat mengunduh atau memverifikasi aset game. Coba lagi atau kirim laporan dengan nama file yang gagal.',

    'match.launch.adminRequired':
      'Windows memerlukan izin administrator untuk memulai Half-Life. Coba lagi dari launcher terpasang dan setujui permintaan Windows, atau nonaktifkan “Run this program as an administrator” di hl.exe Properties → Compatibility.',
    'match.launch.adminCancelled':
      'Izin administrator dibatalkan. Game belum dimulai. Coba lagi dan setujui permintaan Windows.',
    'match.launch.adminFailed':
      'Tidak dapat memulai ulang launcher sebagai administrator. Tutup, pilih “Run as administrator”, lalu coba bergabung lagi.',
    'match.launch.adminRestarting':
      'Memulai ulang launcher sebagai administrator. Tekan Gabung lagi setelah terbuka.',
    'match.launch.closeFailed':
      'Proses Counter-Strike yang sedang berjalan tidak dapat ditutup. Tutup melalui Task Manager atau monitor sistem, lalu sambungkan kembali.',
    'match.launch.alreadyRunning':
      'Counter-Strike terbuka lagi saat launcher menyiapkan permainan. Tutup game, lalu sambungkan kembali.',
    'assets.sync.downloading': 'Mengunduh aset — {{percent}}%',
    'assets.sync.files': '{{completed}} / {{total}} file',
    'assets.sync.checking': 'Memeriksa file dalam cache…',
    'match.assets.storageDenied':
      'Tidak dapat menulis file game yang diperlukan. Di Windows, klik Sambungkan kembali di launcher terpasang untuk meminta izin administrator, atau pilih instalasi yang dapat ditulis di Pengaturan. Di Linux, periksa izin folder dan pastikan drive dipasang dengan akses baca-tulis.',
    'match.assets.checking': 'Memeriksa skin yang diperlukan…',
    'match.assets.downloading': 'Mengunduh skin yang diperlukan · {{completed}} / {{total}}',
    'match.assets.fastdl': 'Counter-Strike akan mengunduh skin yang belum tersedia di dalam game',
    'match.launch.processing': 'Menyiapkan Counter-Strike…',
    'match.launch.requested': 'Peluncuran Counter-Strike telah diminta.'
  },
  hi: {
    'assets.sync.authFailed': 'फिर से साइन इन करें और गेम फ़ाइलें दोबारा डाउनलोड करें।',
    'assets.sync.networkFailed':
      'फ़ाइल सर्वर से संपर्क नहीं हो सका। कनेक्शन जाँचें और फिर कोशिश करें।',
    'assets.sync.serviceFailed':
      'गेम फ़ाइलें डाउनलोड या सत्यापित नहीं हो सकीं। फिर कोशिश करें या विफल फ़ाइल के नाम के साथ रिपोर्ट भेजें।',

    'match.launch.adminRequired':
      'Half-Life शुरू करने के लिए Windows को व्यवस्थापक अनुमति चाहिए। इंस्टॉल किए गए लॉन्चर से फिर कोशिश करें और Windows अनुरोध स्वीकार करें, या hl.exe Properties → Compatibility में “Run this program as an administrator” बंद करें।',
    'match.launch.adminCancelled':
      'व्यवस्थापक अनुमति रद्द की गई। गेम शुरू नहीं हुआ। फिर कोशिश करें और Windows अनुरोध स्वीकार करें।',
    'match.launch.adminFailed':
      'लॉन्चर को व्यवस्थापक के रूप में फिर शुरू नहीं कर सके। उसे बंद करें, “Run as administrator” चुनें और फिर जुड़ें।',
    'match.launch.adminRestarting':
      'लॉन्चर व्यवस्थापक के रूप में फिर शुरू हो रहा है। खुलने पर फिर जुड़ें दबाएँ।',
    'match.launch.closeFailed':
      'चल रही Counter-Strike प्रक्रिया बंद नहीं हो सकी। उसे Task Manager या सिस्टम मॉनिटर में बंद करें, फिर दोबारा कनेक्ट करें।',
    'match.launch.alreadyRunning':
      'लॉन्चर की तैयारी के दौरान Counter-Strike फिर शुरू हो गया। गेम बंद करें, फिर दोबारा कनेक्ट करें।',
    'assets.sync.downloading': 'एसेट्स डाउनलोड हो रहे हैं — {{percent}}%',
    'assets.sync.files': '{{completed}} / {{total}} फ़ाइलें',
    'assets.sync.checking': 'कैश की गई फ़ाइलें जाँची जा रही हैं…',
    'match.assets.storageDenied':
      'ज़रूरी गेम फ़ाइलें नहीं लिखी जा सकीं। Windows पर प्रशासक की अनुमति माँगने के लिए इंस्टॉल किए गए लॉन्चर में फिर से कनेक्ट करें दबाएँ, या सेटिंग्स में लिखने योग्य इंस्टॉलेशन चुनें। Linux पर फ़ोल्डर की अनुमतियाँ और ड्राइव का पढ़ने-लिखने वाला माउंट जाँचें।',
    'match.assets.checking': 'ज़रूरी स्किन जाँची जा रही हैं…',
    'match.assets.downloading': 'ज़रूरी स्किन डाउनलोड हो रही हैं · {{completed}} / {{total}}',
    'match.assets.fastdl': 'Counter-Strike खेल में अनुपलब्ध स्किन डाउनलोड करेगा',
    'match.launch.processing': 'Counter-Strike तैयार हो रहा है…',
    'match.launch.requested': 'Counter-Strike शुरू करने का अनुरोध भेजा गया।'
  },
  pt: {
    'assets.sync.authFailed': 'Entre novamente e tente baixar os arquivos do jogo.',
    'assets.sync.networkFailed':
      'Não foi possível acessar o servidor de arquivos. Verifique a conexão e tente novamente.',
    'assets.sync.serviceFailed':
      'Não foi possível baixar ou verificar os arquivos do jogo. Tente novamente ou envie um relatório com o nome do arquivo.',

    'match.launch.adminRequired':
      'O Windows exige aprovação de administrador para iniciar o Half-Life. Tente novamente pelo launcher instalado e aprove a solicitação do Windows, ou desative “Executar este programa como administrador” em hl.exe Propriedades → Compatibilidade.',
    'match.launch.adminCancelled':
      'A aprovação de administrador foi cancelada. O jogo não iniciou. Tente novamente e aprove a solicitação do Windows.',
    'match.launch.adminFailed':
      'Não foi possível reiniciar o launcher como administrador. Feche-o, escolha “Executar como administrador” e tente entrar novamente.',
    'match.launch.adminRestarting':
      'Reiniciando o launcher como administrador. Clique em Entrar novamente após abrir.',
    'match.launch.closeFailed':
      'Não foi possível encerrar o processo do Counter-Strike. Feche-o no Gerenciador de Tarefas ou monitor do sistema e reconecte.',
    'match.launch.alreadyRunning':
      'O Counter-Strike abriu novamente durante a preparação. Feche o jogo e reconecte.',
    'assets.sync.downloading': 'Baixando arquivos — {{percent}}%',
    'assets.sync.files': '{{completed}} / {{total}} arquivos',
    'assets.sync.checking': 'Verificando arquivos em cache…',
    'match.assets.storageDenied':
      'Não foi possível gravar os arquivos necessários. No Windows, clique em Reconectar no launcher instalado para solicitar aprovação de administrador ou escolha uma instalação gravável nas Configurações. No Linux, verifique as permissões da pasta e se a unidade está montada para leitura e escrita.',
    'match.assets.checking': 'Verificando skins necessárias…',
    'match.assets.downloading': 'Baixando skins necessárias · {{completed}} / {{total}}',
    'match.assets.fastdl': 'O Counter-Strike baixará as skins ausentes no jogo',
    'match.launch.processing': 'Preparando Counter-Strike…',
    'match.launch.requested': 'Inicialização do Counter-Strike solicitada.'
  },
  ja: {
    'assets.sync.authFailed':
      '再度ログインしてからゲームファイルのダウンロードを再試行してください。',
    'assets.sync.networkFailed':
      'ファイルサーバーに接続できません。接続を確認して再試行してください。',
    'assets.sync.serviceFailed':
      'ゲームファイルをダウンロードまたは検証できませんでした。再試行するか、失敗したファイル名を添えて問題を報告してください。',

    'match.launch.adminRequired':
      'Half-Lifeの起動にはWindowsの管理者承認が必要です。インストール済みランチャーで再試行してWindowsの確認を承認するか、hl.exeのプロパティ → 互換性で「管理者としてこのプログラムを実行する」を解除してください。',
    'match.launch.adminCancelled':
      '管理者承認がキャンセルされました。ゲームは起動していません。再試行してWindowsの確認を承認してください。',
    'match.launch.adminFailed':
      'ランチャーを管理者として再起動できませんでした。閉じて「管理者として実行」を選び、再度参加してください。',
    'match.launch.adminRestarting':
      'ランチャーを管理者として再起動しています。開いたら再度参加してください。',
    'match.launch.closeFailed':
      '実行中のCounter-Strikeを終了できませんでした。タスクマネージャーまたはシステムモニターで終了してから再接続してください。',
    'match.launch.alreadyRunning':
      '準備中にCounter-Strikeが再び起動しました。ゲームを終了してから再接続してください。',
    'assets.sync.downloading': 'アセットをダウンロード中 — {{percent}}%',
    'assets.sync.files': '{{completed}} / {{total}} ファイル',
    'assets.sync.checking': 'キャッシュ済みファイルを確認中…',
    'match.assets.storageDenied':
      '必要なゲームファイルを書き込めません。Windowsではインストール済みランチャーで再接続を押して管理者承認を要求するか、設定で書き込み可能なインストール先を選んでください。Linuxではフォルダーの権限とドライブの読み書き可能なマウント状態を確認してください。',
    'match.assets.checking': '必要なスキンを確認中…',
    'match.assets.downloading': '必要なスキンをダウンロード中 · {{completed}} / {{total}}',
    'match.assets.fastdl': '不足しているスキンはCounter-Strikeがゲーム内でダウンロードします',
    'match.launch.processing': 'Counter-Strikeを準備中…',
    'match.launch.requested': 'Counter-Strikeの起動を要求しました。'
  },
  es: {
    'assets.sync.authFailed':
      'Vuelve a iniciar sesión y luego reintenta descargar los recursos del juego.',
    'assets.sync.networkFailed':
      'No se pudo contactar al servidor de recursos. Revisa tu conexión y reintenta.',
    'assets.sync.serviceFailed':
      'No se pudieron descargar o verificar los recursos del juego. Reintenta o envía un reporte de problema con el nombre del archivo que falló.',

    'match.launch.adminRequired':
      'Windows requiere aprobación de administrador para iniciar Half-Life. Reintenta desde el launcher instalado y aprueba el aviso de Windows, o desactiva “Ejecutar este programa como administrador” en hl.exe Propiedades → Compatibilidad.',
    'match.launch.adminCancelled':
      'Se canceló la aprobación de administrador. El juego no se inició. Reintenta y aprueba el aviso de Windows.',
    'match.launch.adminFailed':
      'No se pudo reiniciar el launcher como administrador. Ciérralo, usa “Ejecutar como administrador” y luego reintenta unirte.',
    'match.launch.adminRestarting':
      'Reiniciando el launcher como administrador. Presiona Unirse otra vez cuando se abra.',
    'match.launch.closeFailed':
      'No se pudo cerrar el proceso de Counter-Strike existente. Ciérralo en el Administrador de tareas (o en el monitor de tu sistema) y luego reconéctate.',
    'match.launch.alreadyRunning':
      'Counter-Strike se volvió a iniciar mientras el launcher se preparaba. Cierra el juego y luego reconéctate.',
    'assets.sync.downloading': 'Descargando recursos — {{percent}}%',
    'assets.sync.files': '{{completed}} / {{total}} archivos',
    'assets.sync.checking': 'Comprobando archivos en caché…',
    'match.assets.storageDenied':
      'No se pueden escribir archivos requeridos del juego. En Windows, haz clic en Reconectar en el launcher instalado para pedir aprobación de administrador, o elige en Configuración una instalación con permiso de escritura. En Linux, revisa los permisos de la carpeta y que la unidad esté montada con lectura y escritura.',
    'match.assets.checking': 'Comprobando recursos…',
    'match.assets.downloading': 'Descargando skins requeridas · {{completed}} / {{total}}',
    'match.assets.fastdl': 'Counter-Strike descargará las skins que falten dentro del juego',
    'match.launch.processing': 'Preparando Counter-Strike…',
    'match.launch.requested': 'Se solicitó iniciar Counter-Strike.'
  }
} as const
