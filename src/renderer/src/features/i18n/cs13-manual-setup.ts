import type { SupportedLanguageCode } from './i18n'

interface ManualSetupCopy {
  extract: string
  mac: string
  download: string
  downloading: string
  downloaded: string
  check: string
  checking: string
  found: string
  invalid: string
}

export const manualCs13Copy: Record<SupportedLanguageCode, ManualSetupCopy> = {
  en: {
    downloading: 'Downloading CS 1.3…',
    downloaded: 'CS 1.3 ZIP is ready to save.',
    extract:
      'Extract the ZIP into your Half-Life (WON) folder. The cstrk13 and valve folders should be side by side.',
    mac: 'Native Mac gameplay is still in development.',
    download: 'Download CS 1.3 ZIP',
    check: 'Check existing mod folder',
    checking: 'Checking CS 1.3 files…',
    found: 'CS 1.3 mod files found.',
    invalid: 'Choose the CS 1.3 mod folder containing liblist.gam and cl_dlls.'
  },
  ru: {
    downloading: 'Скачиваем CS 1.3…',
    downloaded: 'ZIP-архив CS 1.3 готов к сохранению.',
    extract:
      'Распакуйте ZIP-архив в папку Half-Life (WON). Папки cstrk13 и valve должны находиться рядом.',
    mac: 'Версия для игры на Mac пока в разработке.',
    download: 'Скачать ZIP-архив CS 1.3',
    check: 'Проверить папку мода',
    checking: 'Проверяем файлы CS 1.3…',
    found: 'Файлы мода CS 1.3 найдены.',
    invalid: 'Выберите папку мода CS 1.3 с файлом liblist.gam и папкой cl_dlls.'
  },
  tl: {
    downloading: 'Dina-download ang CS 1.3…',
    downloaded: 'Puwede nang i-save ang CS 1.3 ZIP.',
    extract:
      'I-extract ang ZIP sa Half-Life (WON) folder mo. Dapat magkatabi ang cstrk13 at valve sa folder na iyon.',
    mac: 'Ginagawa pa ang native na bersyon para sa Mac.',
    download: 'I-download ang CS 1.3 ZIP',
    check: 'Suriin ang kasalukuyang mod folder',
    checking: 'Sinusuri ang CS 1.3 files…',
    found: 'Nahanap ang CS 1.3 mod files.',
    invalid: 'Piliin ang CS 1.3 mod folder na may liblist.gam at cl_dlls.'
  },
  th: {
    downloading: 'กำลังดาวน์โหลด CS 1.3…',
    downloaded: 'ไฟล์ ZIP ของ CS 1.3 พร้อมให้บันทึกแล้ว',
    extract:
      'แตกไฟล์ ZIP ลงในโฟลเดอร์ Half-Life (WON) โดยให้โฟลเดอร์ cstrk13 และ valve อยู่ในระดับเดียวกัน',
    mac: 'เวอร์ชันสำหรับเล่นบน Mac โดยตรงยังอยู่ระหว่างการพัฒนา',
    download: 'ดาวน์โหลด ZIP ของ CS 1.3',
    check: 'ตรวจสอบโฟลเดอร์ม็อดที่มีอยู่',
    checking: 'กำลังตรวจสอบไฟล์ CS 1.3…',
    found: 'พบไฟล์ม็อด CS 1.3 แล้ว',
    invalid: 'เลือกโฟลเดอร์ม็อด CS 1.3 ที่มี liblist.gam และ cl_dlls'
  },
  id: {
    downloading: 'Mengunduh CS 1.3…',
    downloaded: 'ZIP CS 1.3 siap disimpan.',
    extract:
      'Ekstrak ZIP ke folder Half-Life (WON). Folder cstrk13 dan valve harus berada di dalam folder yang sama.',
    mac: 'Versi yang berjalan langsung di Mac masih dalam pengembangan.',
    download: 'Unduh ZIP CS 1.3',
    check: 'Periksa folder mod yang sudah ada',
    checking: 'Memeriksa berkas CS 1.3…',
    found: 'Berkas mod CS 1.3 ditemukan.',
    invalid: 'Pilih folder mod CS 1.3 yang berisi liblist.gam dan cl_dlls.'
  },
  hi: {
    downloading: 'CS 1.3 डाउनलोड हो रहा है…',
    downloaded: 'CS 1.3 ZIP सहेजने के लिए तैयार है।',
    extract:
      'ZIP को अपने Half-Life (WON) फ़ोल्डर में निकालें। cstrk13 और valve दोनों इसी फ़ोल्डर के अंदर होने चाहिए।',
    mac: 'Mac पर सीधे खेलने की सुविधा पर अभी काम चल रहा है।',
    download: 'CS 1.3 ZIP डाउनलोड करें',
    check: 'मौजूदा मॉड फ़ोल्डर जाँचें',
    checking: 'CS 1.3 फ़ाइलें जाँची जा रही हैं…',
    found: 'CS 1.3 मॉड फ़ाइलें मिल गईं।',
    invalid: 'वह CS 1.3 मॉड फ़ोल्डर चुनें जिसमें liblist.gam और cl_dlls हैं।'
  },
  pt: {
    downloading: 'Baixando o CS 1.3…',
    downloaded: 'O ZIP do CS 1.3 está pronto para salvar.',
    extract:
      'Extraia o ZIP na pasta do Half-Life (WON). As pastas cstrk13 e valve devem ficar lado a lado.',
    mac: 'A versão nativa para Mac ainda está em desenvolvimento.',
    download: 'Baixar ZIP do CS 1.3',
    check: 'Verificar pasta do mod existente',
    checking: 'Verificando arquivos do CS 1.3…',
    found: 'Arquivos do mod CS 1.3 encontrados.',
    invalid: 'Escolha a pasta do mod CS 1.3 que contém liblist.gam e cl_dlls.'
  },
  ja: {
    downloading: 'CS 1.3 をダウンロード中…',
    downloaded: 'CS 1.3 の ZIP ファイルを保存できます。',
    extract:
      'Half-Life (WON) のフォルダーに ZIP を展開してください。cstrk13 と valve が同じ階層にあれば完了です。',
    mac: 'Mac でネイティブにプレイできるバージョンは開発中です。',
    download: 'CS 1.3 の ZIP をダウンロード',
    check: '既存の MOD フォルダーを確認',
    checking: 'CS 1.3 のファイルを確認中…',
    found: 'CS 1.3 の MOD ファイルが見つかりました。',
    invalid: 'liblist.gam と cl_dlls がある CS 1.3 の MOD フォルダーを選んでください。'
  },
  es: {
    downloading: 'Descargando CS 1.3…',
    downloaded: 'El ZIP de CS 1.3 está listo para guardar.',
    extract:
      'Extrae el ZIP en tu carpeta de Half-Life (WON). Las carpetas cstrk13 y valve deben quedar una junto a la otra.',
    mac: 'El juego nativo en Mac aún está en desarrollo.',
    download: 'Descargar ZIP de CS 1.3',
    check: 'Comprobar carpeta del mod existente',
    checking: 'Comprobando archivos de CS 1.3…',
    found: 'Se encontraron los archivos del mod CS 1.3.',
    invalid: 'Elige la carpeta del mod CS 1.3 que contiene liblist.gam y cl_dlls.'
  }
}
