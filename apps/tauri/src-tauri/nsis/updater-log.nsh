; Installer events for `logs/updater-installer.log`, which collect_logs puts into the diagnostics archive.
; Only the installer writes this file and caps its size; the app writes and trims `logs/updater.log`.
;
; Tauri includes this file before it defines BUNDLEID, VERSIONWITHBUILD and MAINBINARYNAME, and
; before it declares $UpdateMode: a Function body here must not use them. NSIS_HOOK_PREINSTALL
; expands inside `Section Install`, after the defines, and copies what the later events need into
; the variables below.

Var GxLogDir
Var GxExePath
Var GxVersion
Var GxAttempt
Var GxAppPid

!define GX_INSTALLER_LOG "updater-installer.log"
!define GX_ATTEMPT_FILE_PREFIX "updater-attempt-"
!define GX_INSTALLER_LOG_MAX_BYTES 262144

; Keeps the installer's error flag as it was around a helper.
!macro GxPushErrors
  ${If} ${Errors}
    Push 1
  ${Else}
    Push 0
  ${EndIf}
  ClearErrors
!macroend

!macro GxPopErrors
  Exch $0
  ClearErrors
  ${If} $0 = 1
    SetErrors
  ${EndIf}
  Pop $0
!macroend

; In: the bundle id on the stack. Sets $GxLogDir to %APPDATA%\<bundle id>\logs, the app's log folder.
Function GxInitLogDir
  Exch $0
  Push $1
  Push $2
  !insertmacro GxPushErrors

  ; CSIDL_APPDATA (26) follows the executing user's profile regardless of NSIS shell context.
  System::Call 'shell32::SHGetFolderPathW(p 0, i 26, p 0, i 0, w .r1) i.r2'
  ${If} $2 = 0
    StrCpy $GxLogDir "$1\$0\logs"
  ${Else}
    StrCpy $GxLogDir ""
  ${EndIf}

  !insertmacro GxPopErrors
  Pop $2
  Pop $1
  Pop $0
FunctionEnd

; Out: on the stack, the pid of the process that launched this installer, or 0.
Function GxParentPid
  Push $0
  Push $1
  Push $2
  Push $3
  !insertmacro GxPushErrors

  StrCpy $3 0
  ; PROCESS_BASIC_INFORMATION is six pointer-sized fields; the parent pid is the last one.
  IntOp $1 ${NSIS_PTR_SIZE} * 6
  System::Call '*(p,p,p,p,p,p) p.r0'
  ${If} $0 P<> 0
    System::Call 'kernel32::GetCurrentProcess() p.r2'
    ; ProcessBasicInformation (0)
    System::Call 'ntdll::NtQueryInformationProcess(p r2, i 0, p r0, i r1, p 0) i.r2'
    ${If} $2 = 0
      System::Call '*$0(p,p,p,p,p,p .r3)'
      IntOp $3 $3 + 0
    ${EndIf}
    System::Free $0
  ${EndIf}

  !insertmacro GxPopErrors
  StrCpy $0 $3
  Pop $3
  Pop $2
  Pop $1
  Exch $0
FunctionEnd

; Reads and deletes the attempt id the app that launched this installer handed over in
; updater-attempt-<its pid>; another attempt's handoff carries another pid and stays untouched.
Function GxReadAttempt
  Push $0
  Push $1
  Push $2
  !insertmacro GxPushErrors

  StrCpy $GxAttempt "none"
  StrCpy $GxAppPid 0
  Call GxParentPid
  Pop $2
  ${If} $GxLogDir != ""
  ${AndIf} $2 <> 0
    ClearErrors
    FileOpen $0 "$GxLogDir\${GX_ATTEMPT_FILE_PREFIX}$2" r
    ${IfNot} ${Errors}
      StrCpy $GxAppPid $2
      FileRead $0 $1
      ${If} $1 != ""
        StrCpy $GxAttempt $1
      ${EndIf}
      FileClose $0
      Delete "$GxLogDir\${GX_ATTEMPT_FILE_PREFIX}$2"
    ${EndIf}
  ${EndIf}

  !insertmacro GxPopErrors
  Pop $2
  Pop $1
  Pop $0
FunctionEnd

; Empties the installer log once it is over the cap. Called only before the first line of an install,
; so a later line of the same attempt never drops the earlier ones.
Function GxRotateLog
  Push $0
  Push $1
  !insertmacro GxPushErrors

  ${If} $GxLogDir != ""
    ClearErrors
    FileOpen $0 "$GxLogDir\${GX_INSTALLER_LOG}" r
    ${IfNot} ${Errors}
      FileSeek $0 0 END $1
      FileClose $0
      ${If} $1 > ${GX_INSTALLER_LOG_MAX_BYTES}
        Delete "$GxLogDir\${GX_INSTALLER_LOG}"
      ${EndIf}
    ${EndIf}
  ${EndIf}

  !insertmacro GxPopErrors
  Pop $1
  Pop $0
FunctionEnd

; Out: on the stack, a separate check made by this hook, not the installer's own copy:
; whether the app that launched the update still runs, and whether the main EXE opens for writing
; now (CreateFileW with the access and sharing NSIS uses to overwrite a file; the Windows error code otherwise).
Function GxProbe
  Push $0
  Push $1
  Push $2
  Push $3
  !insertmacro GxPushErrors

  ${If} $GxAppPid = 0
    StrCpy $0 "probe app=unknown"
  ${Else}
    ; SYNCHRONIZE | PROCESS_QUERY_LIMITED_INFORMATION
    System::Call 'kernel32::OpenProcess(i 0x00101000, i 0, i $GxAppPid) p.r1 ?e'
    Pop $2
    ${If} $1 P= 0
      StrCpy $0 "probe app-pid=$GxAppPid app=not-found code=$2"
    ${Else}
      System::Call 'kernel32::WaitForSingleObject(p r1, i 0) i.r2'
      System::Call 'kernel32::CloseHandle(p r1)'
      ${If} $2 = 258
        StrCpy $0 "probe app-pid=$GxAppPid app=running"
      ${ElseIf} $2 = 0
        StrCpy $0 "probe app-pid=$GxAppPid app=exited"
      ${Else}
        StrCpy $0 "probe app-pid=$GxAppPid app=unknown wait=$2"
      ${EndIf}
    ${EndIf}
  ${EndIf}

  ; GENERIC_WRITE, FILE_SHARE_READ, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL: opens without changing the file.
  System::Call 'kernel32::CreateFileW(w "$GxExePath", i 0x40000000, i 1, p 0, i 3, i 0x80, p 0) p.r1 ?e'
  Pop $2
  ${If} $1 P= -1
    StrCpy $0 "$0 exe-write=error code=$2"
  ${Else}
    System::Call 'kernel32::GetFileSize(p r1, p 0) i.r3'
    System::Call 'kernel32::CloseHandle(p r1)'
    StrCpy $0 "$0 exe-write=ok size=$3"
  ${EndIf}

  !insertmacro GxPopErrors
  Pop $3
  Pop $2
  Pop $1
  Exch $0
FunctionEnd

; In: the event text on the stack. Appends one UTC-stamped line to the installer log.
Function GxAppendLog
  Exch $0
  Push $1
  Push $2
  Push $3
  Push $4
  Push $5
  Push $6
  Push $7
  Push $8
  Push $9
  !insertmacro GxPushErrors

  ${If} $GxLogDir != ""
    CreateDirectory "$GxLogDir"
    ClearErrors
    FileOpen $2 "$GxLogDir\${GX_INSTALLER_LOG}" a
    ${IfNot} ${Errors}
      FileSeek $2 0 END
      ${IfNot} ${Errors}
        System::Call '*(i,i,i,i) p.r3'
        ${If} $3 P<> 0
          System::Call 'kernel32::GetSystemTime(p r3)'
          System::Call '*$3(&i2 .r4, &i2 .r5, &i2, &i2 .r6, &i2 .r7, &i2 .r8, &i2 .r9)'
          System::Free $3
          IntFmt $4 "%04u" $4
          IntFmt $5 "%02u" $5
          IntFmt $6 "%02u" $6
          IntFmt $7 "%02u" $7
          IntFmt $8 "%02u" $8
          IntFmt $9 "%02u" $9
          FileWrite $2 "$4-$5-$6T$7:$8:$9Z [nsis] $0$\r$\n"
        ${Else}
          FileWrite $2 "0000-00-00T00:00:00Z [nsis] $0$\r$\n"
        ${EndIf}
        FileClose $2
      ${EndIf}
    ${EndIf}
  ${EndIf}

  !insertmacro GxPopErrors
  Pop $9
  Pop $8
  Pop $7
  Pop $6
  Pop $5
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
FunctionEnd

; In: the event text on the stack. Logs it with the version, the attempt and a fresh probe.
Function GxLogWithProbe
  Exch $0
  Push $1
  Call GxProbe
  Pop $1
  Push "$0 version=$GxVersion attempt=$GxAttempt $1"
  Call GxAppendLog
  Pop $1
  Pop $0
FunctionEnd

; Runs before the installer checks for a running Gramax and before it copies any file.
!macro NSIS_HOOK_PREINSTALL
  StrCpy $GxVersion "${VERSIONWITHBUILD}"
  StrCpy $GxExePath "$INSTDIR\${MAINBINARYNAME}.exe"
  Push "${BUNDLEID}"
  Call GxInitLogDir
  Call GxRotateLog
  StrCpy $GxAttempt "none"
  StrCpy $GxAppPid 0
  ${If} $UpdateMode = 1
    Call GxReadAttempt
    Push "preinstall mode=update"
  ${Else}
    Push "preinstall mode=standalone"
  ${EndIf}
  Call GxLogWithProbe
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Push "postinstall version=$GxVersion attempt=$GxAttempt"
  Call GxAppendLog
!macroend

; Called after a failed copy is aborted; the probe shows the EXE and the app at that moment.
Function .onInstFailed
  Push "install-failed"
  Call GxLogWithProbe
FunctionEnd
