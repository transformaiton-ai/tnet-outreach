# TNet Outreach desktop setup

When the user asks to set up this repository, install the desktop app on their computer. If you are in an isolated cloud session, say where you can run it. Do not describe an installation on a cloud host as a local desktop installation.

1. Use the root of this checkout. Read tnet.json and inspect the installer for the current platform. Confirm that the tool ID is tnet-outreach.
2. Use the normal user account. On Windows run `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1`. On macOS or Linux run `bash ./install.sh`. These scripts reuse the TNet Electron runtime or download and verify the official release. No npm build is needed.
3. Check the shortcut and whether the app started. Report any failure accurately. If the user needs only an installation with no window, use -NoLaunch on Windows or --no-launch on macOS and Linux.
4. Explain that the example campaign is fictional. Suggest creating a campaign, then using Find leads. For a US dental practice search choose US healthcare registry and enter the city and state code.
5. Keep Sellbird setup, any account connections and live processing separate from desktop setup. Never start live campaigns or send messages as part of the installation.
