# BP Master as a Windows and Android app

Both apps are installed apps (own icon and window) that open the live BP Master, so every update to the website reaches them without reinstalling.
Folders: `desktop/` (Windows, Electron) and `mobile/` (Android, Capacitor). They are built by GitHub: Actions > **build-apps** > Run workflow, then download
**BP-Master-Windows** (`BP Master Setup 1.0.0.exe`) and **BP-Master-Android** (`BP-Master.apk`) from the run's Artifacts.

- Windows: double-click the .exe (Windows may show "Windows protected your PC": More info > Run anyway; the installer is not code-signed yet). Folder sync and the Microsoft sign-in work as in Chrome.
- Android: copy the .apk to the phone, open it and allow "Install unknown apps" for the app you opened it from. It is a debug-signed build for your team; Google Play needs a signing key and a developer account.
- Android sync: the app has its own file-access plugin (`mobile/native/`). Switch on "Allow access to all files" for BP Master once (Sync opens the screen); after that the Documents, Download, Desktop, OneDrive and WhatsApp-documents folders are searched automatically.

**Saving files in the apps.** Windows: Excel, PowerPoint and PNG downloads work as in Chrome. Android: the app writes the file to its cache and opens the share sheet (Save to Files, Drive, WhatsApp, Open). This needs the Filesystem and Share plugins, which are included in the Android build, so rebuild and reinstall the APK once (Actions > build-apps) to get PNG/Excel/PowerPoint saving. Web changes (cache, Sync button, dashboards) reach both apps without reinstalling.
**Sync in the apps.** Windows (Chromium) can choose a folder like Chrome. Android has no folder access: Sync opens the file picker, choose the workbook (e.g. VF Hatchery Masterfile.xlsx) from Files / OneDrive.
- Windows: downloads (PNG, Excel, PowerPoint) go straight to the Downloads folder and the folder opens with the file selected (needs the rebuilt installer).

**Automatic file sync (both apps).** No folder is chosen and nothing is uploaded by hand. Windows app: Desktop, Documents, Downloads and OneDrive / SharePoint-synced folders are scanned (`desktop/main.js`, `preload.js`). Android app: see above. Files are picked by the `BPM_` name marker first, then by the known audit workbook names; every file's content fingerprint is shared, so the phone and the PC never load the same file twice. Runs 20 s after opening the app and then every 10 minutes (administrator accounts). Rebuild both apps once (Actions > build-apps) to get it.

**Saved files.** In the Windows app every PNG graph, MP4 video, PDF and text file made in the app is saved straight into `Documents\BP-Master` (no dialog; an existing file is never overwritten). In the Android app files go to `Documents/BP-Master` on the phone. Finished videos are saved to the device automatically; in a plain browser the normal download is used. Reinstall the Windows app (build-apps) for this.
