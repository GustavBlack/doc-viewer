; Doc Viewer NSIS hooks.
;
; Upgrade safety: Tauri runs the previous version's uninstaller silently during an
; upgrade. This hook only offers to delete user data when the uninstaller runs
; interactively. A silent uninstall (upgrade, managed deployment) preserves
; settings, themes, history, and highlights. Users who want a clean wipe run the
; uninstaller from Windows Settings and confirm the prompt.

!macro NSIS_HOOK_PREUNINSTALL
  IfSilent docviewer_skip_purge

  MessageBox MB_YESNO|MB_ICONEXCLAMATION "Uninstalling Doc Viewer will permanently delete your settings, themes, reading history, and highlights.$\r$\n$\r$\nExport a snapshot first from Preferences > Data if you want to keep them.$\r$\n$\r$\nDelete all Doc Viewer data?" IDYES docviewer_purge IDNO docviewer_skip_purge

  docviewer_purge:
    RMDir /r "$APPDATA\com.dayfornite.docviewer"
    RMDir /r "$LOCALAPPDATA\com.dayfornite.docviewer"
    Goto docviewer_done

  docviewer_skip_purge:
    ; Keep user data intact.

  docviewer_done:
!macroend
