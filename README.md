# Podwork

> **This app was written by AI.** This app's code was written by Claude, Anthropic's AI, at lost-monarch's request. It may contain mistakes, so check important inputs and results yourself. It isn't an official ORCA or Anthropic product.

Mac app for submitting ORCA quantum chemistry jobs to your own PC and viewing the results. Unofficial. It needs an Apple silicon Mac with macOS 13 or later, and a Windows PC that runs ORCA 7 in Ubuntu (WSL).

## Updating
From version 1.2 on, the app checks for new versions when it opens. Press **Update** and it does the rest. Your settings, key, presets and jobs are kept.

Up to version 1.1 this app was called ORCA Jobs. To get from there to Podwork, quit it and follow step 1 below once. The installer replaces the old app. macOS may ask again about your local network. Choose **Allow**.

The PC's job receiver comes with the app too. When the PC has an older one, **Connections** offers to update it, and only does so when no job is running. A PC set up before version 1.2 needs `pc-setup.ps1` run once more first. **Connections** has a button that shows the setup files.

## 1. Install it on the Mac
1. Download the newest zip from the `downloads` folder and unzip it.
2. Open Terminal, type `bash ` with a space after it, drag `install.sh` into the window and press Return.

It downloads about 120 MB and opens the app when it's done.

## 2. Make the key
In the app, open **Connections** and press **Create the key**, then **Copy**.

## 3. Let the Mac into the PC
Copy the `app/pc` folder from this download to the PC. In PowerShell as administrator, in that folder:

    powershell -ExecutionPolicy Bypass -File .\pc-setup.ps1 -MacIP MAC_ADDRESS -MacKey "PASTE THE KEY HERE"

`MAC_ADDRESS` is the Mac's IP address, from System Settings > Network > Details. If it changes now and then, set a fixed address for the Mac in your router, or use a range such as `192.168.0.0/24`.

## 4. Connect
Back in **Connections**, fill in the PC's address and your Ubuntu username, then press **Test the PC**. The first time, it shows the PC's fingerprint for you to compare.

On macOS 15 and later, the Mac asks if the app may find devices on your local network. Choose **Allow**. If you missed it, turn on Podwork in System Settings > Privacy & Security > Local Network.

## 5. Try it
In **New jobs**, press **Add water, to test with**, then **Review and send**.

## Good to know
- Time estimates come from your own finished jobs of the same method and type, so new kinds of job have none at first. They are rough.
- While a job runs, the app notes once a minute how much of the PC other programs use. A job that ran while they used 25% or more is left out of the time estimates when there are better ones to go by.
- If a file holds separate pieces, such as a salt or stray waters, the app asks what to run. It never removes anything on its own.
- The first time you open a result, the app asks which app to use, such as Avogadro. It opens ORCA's `.out` file, so Avogadro can play the vibrations.
- Podwork is released under the MIT License. The parts it includes are listed in `NOTICES.txt`.
- Results go to the `ORCA Jobs` folder in your home folder. Settings are in `~/Library/Application Support/ORCA Jobs`.
- Jobs keep running on the PC with the Mac closed. The results come back the next time the app is open.
- To uninstall, drag the app to the Trash.
- The app can wake the PC if you give it the PC's MAC address, but it doesn't put it back to sleep.
- ORCA itself isn't included. Get it from its makers, under their license.
- Sending through the server and running chains come in later versions.
