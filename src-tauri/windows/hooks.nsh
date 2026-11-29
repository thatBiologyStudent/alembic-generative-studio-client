; Installer hooks for Alembic Studio Local (Tauri NSIS bundle).

; The app keeps its data (data\) and the default project folder (projects\) next to the .exe and writes there
; while it runs. The installer runs without admin rights, so a folder like "Program Files" can't be used:
; test that the chosen folder is writable before copying anything, and explain instead of failing per file.
!macro NSIS_HOOK_PREINSTALL
  ClearErrors
  CreateDirectory "$INSTDIR"
  FileOpen $0 "$INSTDIR\.alembic-write-test" w
  IfErrors alembic_not_writable alembic_writable
  alembic_not_writable:
    MessageBox MB_ICONSTOP|MB_OK "Alembic Studio Local can't be installed in:$\r$\n$INSTDIR$\r$\n$\r$\nYour Windows account can't write to this folder (folders like $\"Program Files$\" need admin rights). The app also keeps its data and projects in its own folder, so it needs a folder you own.$\r$\n$\r$\nRun the installer again and choose another folder, for example the suggested one or D:\Apps\Alembic Studio Local." /SD IDOK
    Abort "The install folder is not writable. Choose another folder."
  alembic_writable:
    FileClose $0
    Delete "$INSTDIR\.alembic-write-test"
!macroend
