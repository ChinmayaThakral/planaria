There are two ways, and you can have both at once. They show the same conversations.

| | The app | The command |
|---|---|---|
| For | macOS 13 or Windows 10, and everything newer | macOS, Windows and Linux |
| Needs | Nothing on a Mac. On Windows, [Git for Windows](https://git-scm.com/downloads/win) to run commands | [Node.js](https://nodejs.org) 20.9 or newer. On Windows, Git for Windows too |
| Opens in | A window of its own | Your browser |

Keys and machines are kept by the app or the browser you typed them into. If you use both, enter them in both.

## The app on a Mac

1. Download the one for your chip: [Apple chip, M1 or newer](https://github.com/ChinmayaThakral/planaria/releases/latest/download/Planaria-mac-apple-silicon.dmg) or [Intel chip](https://github.com/ChinmayaThakral/planaria/releases/latest/download/Planaria-mac-intel.dmg). Which one you have is under the Apple menu, **About This Mac**.
2. Open the file and drag Planaria into Applications.
3. Open Planaria. macOS says that it could not check the app. Close that message.
4. Open **System Settings**, then **Privacy & Security**. Scroll down and click **Open Anyway**.

Steps 3 and 4 come once for each version you install. The reason is that the app is not signed, because a signature costs money every year.

## The app on Windows

1. Download [the one for most computers](https://github.com/ChinmayaThakral/planaria/releases/latest/download/Planaria-windows-x64.exe), or [the one for Windows on Arm](https://github.com/ChinmayaThakral/planaria/releases/latest/download/Planaria-windows-arm64.exe).
2. Open it. Windows says that it protected your PC. Click **More info**, then **Run anyway**.
3. If you like, tick **Add "Open with Planaria" to the menu of folders**.
4. Install [Git for Windows](https://git-scm.com/downloads/win) if you do not have it. Models run their commands in the bash that comes with it.

If there is no **Run anyway**, Smart App Control is on. It lets no unsigned app in. Use the command instead.

## The command

```bash
npm install -g https://github.com/ChinmayaThakral/planaria/releases/latest/download/planaria.tgz
cd your-project
planaria .
```

It starts a small server on your computer and opens the app in your browser. The server stays until you type `planaria stop`. All its commands are on [Commands and shortcuts](https://github.com/ChinmayaThakral/planaria/wiki/Commands-and-shortcuts#in-the-terminal).

To try it without installing anything:

```bash
npx https://github.com/ChinmayaThakral/planaria/releases/latest/download/planaria.tgz .
```

## Check what you downloaded

GitHub builds every file from the code of the release and lists the fingerprints in [SHA256SUMS.txt](https://github.com/ChinmayaThakral/planaria/releases/latest/download/SHA256SUMS.txt). Compare yours:

```bash
shasum -a 256 Planaria-mac-apple-silicon.dmg            # Mac
certutil -hashfile Planaria-windows-x64.exe SHA256      # Windows
```

## Update

Nothing updates itself, and nothing asks in the background whether there is something newer. Your conversations stay when you update.

- **App:** menu **Help**, then **Look for a Newer Version**. On a Mac, quit Planaria and drag the new one over the old one. On Windows, open the new installer. If Planaria is open, it asks first and then closes it. On Windows the menu shows up when you press Alt.
- **Command:** type the same `npm install` line again. The next `planaria .` starts the new version. If a command or an agent is still at work in the old one, it tells you, and `planaria restart` switches at once.

You can see your version at the bottom of **Settings**. [What changed in each version](https://github.com/ChinmayaThakral/planaria/blob/main/CHANGELOG.md).

## Remove

1. If your conversations, settings and keys should go too, press **Reset everything** at the bottom of Settings first. If you signed in with ChatGPT, sign out there as well.
2. Remove the program. Mac: drag Planaria from Applications to the Trash. Windows: **Settings**, **Apps**, Planaria, **Uninstall**. Command: `planaria stop`, then `npm uninstall -g planaria-code`.
3. What is left are two folders you can delete: `.planaria` in your home folder and, if you had the app, `~/Library/Application Support/Planaria` on a Mac or `%APPDATA%\Planaria` on Windows.
