; The uninstaller build never calls customInstall. Do not emit unused installer functions.
!ifndef BUILD_UNINSTALLER
!include "WinVer.nsh"

; Reject unsupported Windows before installing files, even if Electron cannot start.
!macro customInit
  ; WinVer can see a compatibility/manifest version instead of the installed OS.
  ; Accept positive evidence from any probe, just like launcher startup.
  ; Compatibility shims can affect both WinVer and the native version query.
  ; Windows 10 and 11 both have installed major version 10.
  StrCpy $3 0
  ${If} ${AtLeastWin10}
    StrCpy $3 1
  ${EndIf}
  StrCpy $4 $3 ; retain WinVer result for diagnostics
  StrCpy $5 -1 ; native major, -1 if unavailable
  StrCpy $6 "" ; installed major, empty if unavailable
  ; electron-builder selects the native registry view before customInit.
  ClearErrors
  ReadRegDWORD $6 HKLM "SOFTWARE\Microsoft\Windows NT\CurrentVersion" "CurrentMajorVersionNumber"
  ${IfNot} ${Errors}
    ${If} $6 >= 10
      StrCpy $3 1
    ${EndIf}
  ${EndIf}
  ClearErrors
  System::Alloc 276 ; sizeof(RTL_OSVERSIONINFOW), including 128 WCHARs
  Pop $0
  ${If} $0 != 0
    System::Call '*$0(i 276)'
    StrCpy $1 -1
    System::Call 'ntdll::RtlGetVersion(p r0) i .r1'
    ${If} $1 == 0
      System::Call '*$0(i, i .r2)'
      StrCpy $5 $2
      ${If} $2 >= 10
        StrCpy $3 1
      ${EndIf}
    ${EndIf}
    System::Free $0
  ${EndIf}
  ${If} $3 == 0
    System::Call 'kernel32::GetUserDefaultUILanguage() i .r0'
    IntOp $0 $0 & 0x3ff
    StrCpy $1 "Windows 10 or later is required. Windows 7, Windows 8, and Windows 8.1 are not supported. Upgrade Windows to use 1.6 Competitive."
    ${If} $0 == 25
      StrCpy $1 "Требуется Windows 10 или новее. Windows 7, Windows 8 и Windows 8.1 не поддерживаются. Обновите Windows для использования 1.6 Competitive."
    ${EndIf}
    ${If} $0 == 100
      StrCpy $1 "Kailangan ang Windows 10 o mas bago. Hindi suportado ang Windows 7, Windows 8, at Windows 8.1. I-upgrade ang Windows para magamit ang 1.6 Competitive."
    ${EndIf}
    ${If} $0 == 30
      StrCpy $1 "ต้องใช้ Windows 10 หรือใหม่กว่า ไม่รองรับ Windows 7, Windows 8 และ Windows 8.1 โปรดอัปเกรด Windows เพื่อใช้ 1.6 Competitive"
    ${EndIf}
    ${If} $0 == 33
      StrCpy $1 "Memerlukan Windows 10 atau yang lebih baru. Windows 7, Windows 8, dan Windows 8.1 tidak didukung. Tingkatkan Windows untuk menggunakan 1.6 Competitive."
    ${EndIf}
    ${If} $0 == 22
      StrCpy $1 "É necessário Windows 10 ou posterior. Windows 7, Windows 8 e Windows 8.1 não são compatíveis. Atualize o Windows para usar o 1.6 Competitive."
    ${EndIf}
    ${If} $0 == 17
      StrCpy $1 "Windows 10 以降が必要です。Windows 7、Windows 8、Windows 8.1 はサポートされていません。1.6 Competitive を使用するには Windows をアップグレードしてください。"
    ${EndIf}
    ${If} $0 == 10
      StrCpy $1 "Se requiere Windows 10 o posterior. Windows 7, Windows 8 y Windows 8.1 no son compatibles. Actualiza Windows para usar 1.6 Competitive."
    ${EndIf}
    ${If} $0 == 57
      StrCpy $1 "Windows 10 या उसके बाद का संस्करण आवश्यक है। Windows 7, Windows 8 और Windows 8.1 समर्थित नहीं हैं। 1.6 Competitive का उपयोग करने के लिए Windows अपग्रेड करें।"
    ${EndIf}
    MessageBox MB_OK|MB_ICONSTOP "$1$\r$\n$\r$\nWinVer>=10: $4$\r$\nRtlGetVersion.major: $5$\r$\nCurrentMajorVersionNumber: $6$\r$\n1.6 Competitive: ${VERSION}"
    SetErrorLevel 1
    Quit
  ${EndIf}
!macroend

!include "StrFunc.nsh"
${StrStr}

!macro customInstall
  ; Downloads from the 1.3 Competitive page are named ...--game-cs13[--partner-<id>].exe.
  ; The launcher reads this file to put Counter-Strike 1.3 first in onboarding.
  ${StrStr} $R1 "$EXEFILE" "--game-cs13"
  StrCmp $R1 "" preferred_game_done
  ClearErrors
  FileOpen $R3 "$INSTDIR\resources\install-preference.json" w
  IfErrors preferred_game_done
  FileWrite $R3 '{"game":"cs13"}'
  FileClose $R3
  preferred_game_done:
  ; Content remains signed. Only the public referral ID is carried in the filename.
  ${StrStr} $R1 "$EXEFILE" "--partner-"
  StrCmp $R1 "" partner_attribution_done
  StrCpy $R2 $R1 36 10
  FileOpen $R3 "$INSTDIR\resources\partner-attribution.json" w
  IfErrors partner_attribution_done
  FileWrite $R3 '{"partnerId":"$R2"}'
  FileClose $R3
  partner_attribution_done:
!macroend
!endif

!ifdef BUILD_UNINSTALLER
; Offer to remove launcher data when a player uninstalls. Electron keeps userData
; under the package name, which also holds the Counter-Strike 1.3 and NextClient
; copies the launcher downloaded. Updates run this uninstaller with --updated and
; /S, and an explicit /S uninstall cannot answer, so both keep the data.
Var clearLocalData

; Asked here because the one-click uninstaller turns silent mode on right after
; its own confirmation, and NSIS skips message boxes in silent mode.
!macro customUnInit
  StrCpy $clearLocalData 0
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/S" $R1
  ${If} ${Errors}
  ${AndIfNot} ${isUpdated}
    SetSilent normal
    System::Call 'kernel32::GetUserDefaultUILanguage() i .r0'
    IntOp $0 $0 & 0x3ff
    StrCpy $1 "Also delete 1.6 Competitive's local data?$\r$\n$\r$\nThis removes your launcher settings, your saved sign-in and the game files the launcher downloaded, such as Counter-Strike 1.3, NextClient and skins. Your own Counter-Strike installation is not touched."
    ${If} $0 == 25
      StrCpy $1 "Удалить также локальные данные 1.6 Competitive?$\r$\n$\r$\nБудут удалены настройки лаунчера, сохранённый вход и игровые файлы, которые скачал лаунчер, например Counter-Strike 1.3, NextClient и скины. Ваша собственная установка Counter-Strike не затрагивается."
    ${EndIf}
    ${If} $0 == 100
      StrCpy $1 "Burahin din ang lokal na data ng 1.6 Competitive?$\r$\n$\r$\nMabubura ang settings ng launcher, ang naka-save na sign-in at ang mga game file na na-download ng launcher, gaya ng Counter-Strike 1.3, NextClient at mga skin. Hindi gagalawin ang sarili mong Counter-Strike installation."
    ${EndIf}
    ${If} $0 == 30
      StrCpy $1 "ลบข้อมูลในเครื่องของ 1.6 Competitive ด้วยหรือไม่?$\r$\n$\r$\nการตั้งค่าตัวเปิดเกม การลงชื่อเข้าใช้ที่บันทึกไว้ และไฟล์เกมที่ตัวเปิดเกมดาวน์โหลด เช่น Counter-Strike 1.3, NextClient และสกิน จะถูกลบ Counter-Strike ที่คุณติดตั้งเองจะไม่ถูกแตะต้อง"
    ${EndIf}
    ${If} $0 == 33
      StrCpy $1 "Hapus juga data lokal 1.6 Competitive?$\r$\n$\r$\nPengaturan launcher, login yang tersimpan, dan file game yang diunduh launcher, seperti Counter-Strike 1.3, NextClient, dan skin, akan dihapus. Instalasi Counter-Strike milik Anda sendiri tidak diubah."
    ${EndIf}
    ${If} $0 == 22
      StrCpy $1 "Excluir também os dados locais do 1.6 Competitive?$\r$\n$\r$\nIsso remove as configurações do launcher, o login salvo e os arquivos de jogo que o launcher baixou, como Counter-Strike 1.3, NextClient e skins. Sua própria instalação do Counter-Strike não é alterada."
    ${EndIf}
    ${If} $0 == 17
      StrCpy $1 "1.6 Competitive のローカルデータも削除しますか？$\r$\n$\r$\nランチャーの設定、保存されたログイン、ランチャーがダウンロードしたゲームファイル (Counter-Strike 1.3、NextClient、スキンなど) が削除されます。ご自身でインストールした Counter-Strike は変更されません。"
    ${EndIf}
    ${If} $0 == 10
      StrCpy $1 "¿Eliminar también los datos locales de 1.6 Competitive?$\r$\n$\r$\nSe borrarán los ajustes del launcher, tu sesión guardada y los archivos del juego que descargó el launcher, como Counter-Strike 1.3, NextClient y las skins. Tu propia instalación de Counter-Strike no se toca."
    ${EndIf}
    ${If} $0 == 57
      StrCpy $1 "क्या 1.6 Competitive का लोकल डेटा भी हटाना है?$\r$\n$\r$\nइससे लॉन्चर की सेटिंग्स, सेव किया गया साइन-इन और लॉन्चर द्वारा डाउनलोड की गई गेम फ़ाइलें, जैसे Counter-Strike 1.3, NextClient और स्किन, हट जाएँगी। आपका अपना Counter-Strike इंस्टॉलेशन नहीं बदला जाएगा।"
    ${EndIf}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "$1" IDNO +2
    StrCpy $clearLocalData 1
    SetSilent silent
  ${EndIf}
!macroend

!macro customUnInstall
  ${If} $clearLocalData == 1
    ${If} $installMode == "all"
      SetShellVarContext current
    ${EndIf}
    ; Not RMDir /r: NSIS follows directory junctions and would delete what they
    ; point to. The launcher links models folders inside game copies this way.
    ; cmd's rmdir removes a junction without entering it.
    nsExec::Exec '"$SYSDIR\cmd.exe" /d /c rmdir /s /q "$APPDATA\${APP_PACKAGE_NAME}"'
    Pop $0
    nsExec::Exec '"$SYSDIR\cmd.exe" /d /c rmdir /s /q "$LOCALAPPDATA\${APP_PACKAGE_NAME}-updater"'
    Pop $0
    ${If} $installMode == "all"
      SetShellVarContext all
    ${EndIf}
  ${EndIf}
!macroend
!endif
