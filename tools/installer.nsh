; Remove the logon task on a real uninstall (not when an update replaces the app).
!macro customUnInstall
  ${ifNot} ${isUpdated}
    ReadEnvStr $0 USERNAME
    nsExec::Exec 'schtasks.exe /delete /tn "S.A.G.E. startup ($0)" /f'
    Pop $0
  ${endIf}
!macroend