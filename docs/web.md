# The light version, in your browser

**[Open it](https://chinmayathakral.github.io/planaria/app/)**

There is nothing to install, and it works on a phone too. It is the same program without the part that needs a computer behind it. Use it to try Planaria, or to go on with a conversation while you are away from your desk.

| | App and command | Light version |
|---|---|---|
| Change the model in the middle, with every word | yes | yes |
| Goals and teams | yes | yes |
| Where the files are | in your folders | in a private workspace in the browser |
| Preview of a page, scripts in a sealed frame | yes | yes |
| Models behind a key, your own machines | yes | yes, [with more to set up](#your-own-machines) |
| Commands, looking things up on the web | yes | no |
| Your plans, and agents such as Claude Code | yes | no |
| A copy of each conversation on your disk | yes | no, you save a file |

No server of ours is behind it. The page is a handful of files, and what you write goes straight from your browser to the service you chose.

## Start

1. Press **Sign in with OpenRouter**. You agree on their page and come back connected, with nothing to copy. This makes a key of its own for Planaria. Their page suggests a limit of 10 dollars for it, which you can change there, and you can delete the key at any time in your OpenRouter settings.
2. Or open **Settings** and paste a key for OpenRouter, Venice or Abliteration.

The same button is in the app.

## Take a conversation along

1. Where the conversation is, click the dots next to its name, then **Save as a file, to go on elsewhere**.
2. Bring the file to the other device in any way you like: AirDrop, a cloud folder, a message to yourself.
3. There, click the file button next to **New session**, or drop the file on the window.

This works in every direction: from the app to a phone and back, or between two browsers.

- **Every word comes along**: messages, steps, results, and the files of a private workspace. The next model goes on as if nothing had happened.
- **No keys are in it.** The ones you typed into Planaria are covered wherever they appeared. Everything else can be read by whoever has the file.
- **A project in a folder stays on your computer.** In the light version the models know everything that was said, read and changed, and that nobody can reach the folder at the moment. So you can ask, plan and decide there, and the work in the folder goes on at your computer.
- **From the browser into a folder of yours:** open the file in the app, then choose a folder with the button under the message box. The app offers to copy the files there. The models are told where the work goes on, and files that are in the folder already stay as they are.
- **On the way back** the first place gets what is new, and nothing twice. If it went on in both places, both stay, and the second one gets a (2) behind its name.
- **A file from somebody else** brings no permissions along. It opens in **Ask before changes**, and it gets into a folder of yours only when you say so.

## On a phone

Return makes a new line there, and the arrow sends.

Put it on the home screen: on an iPhone with the share button and **Add to Home Screen**, on Android in the menu of the browser.

That is more than an icon. Safari deletes what a website has stored when you have used the browser for seven days without visiting it. [Web apps on the home screen are exempt](https://webkit.org/tracking-prevention/). Save what matters to you as a file all the same, because a browser can lose what it holds.

## Your own machines

At a computer, take the app. It reaches your machines without any of this. For a page from the internet, browsers have rules:

| Your browser | What it can reach |
|---|---|
| Chrome, on a computer or Android | Ollama on the same computer (`http://localhost:11434`), and machines in your own network or in Tailscale by their name or address, such as `http://mac-mini:11434` or `http://192.168.1.20:11434`. [Chrome asks you first](https://developer.chrome.com/blog/local-network-access) |
| Firefox | Ollama on the same computer. Newer versions ask you first |
| Safari, and every browser on an iPhone | Only addresses that begin with `https://` |

The server has to let the page in as well:

- **Ollama:** set `OLLAMA_ORIGINS` to `https://chinmayathakral.github.io`, then quit and reopen it. On a Mac that is `launchctl setenv OLLAMA_ORIGINS https://chinmayathakral.github.io` in the Terminal. On Linux and Windows it goes [to the same place as `OLLAMA_HOST`](models.md#machines-in-other-places). For other devices, also set `OLLAMA_HOST` to `0.0.0.0`. Everybody in the same network can use that machine then.
- **LM Studio:** switch on "Enable CORS" and "Serve on local network".
- **vLLM:** start it with `--allowed-origins '["https://chinmayathakral.github.io"]'`.

For an `https://` address that only your own devices can open, [Tailscale](https://tailscale.com/docs/features/tailscale-serve) has a command: `tailscale serve --bg 11434` on the machine with Ollama. Then add the address it shows. Ollama needs `OLLAMA_HOST=0.0.0.0` for this too, because otherwise it only answers to names of its own computer.

We have tried `localhost` from the published page in Chrome's engine, Firefox and Safari's engine, and names and addresses in a network, also those of Tailscale, in Chrome's engine. That was with a pretend machine on one computer. The rest follows from the documentation of the browsers, of Tailscale and the code of Ollama, and has not been tried. [Tell us](https://github.com/ChinmayaThakral/planaria/issues) if something is different for you.

## What is different for your safety

- **Keys and conversations are in the storage of this browser**, not encrypted, as with the app. Give the key a low limit.
- **The address is shared.** Every page under `chinmayathakral.github.io` counts as the same site for a browser, so each of them could read what the light version has stored. They all belong to the author of Planaria. If you would rather not rely on that, use the app or put it on an address of your own.
- **Nobody can put it into another page.** It refuses to start there, so no site can lay something over it to catch your clicks.
- **Pages and scripts a model writes** run in a sealed frame, as in the app.
- **To remove everything**, use **Reset everything** in Settings. It empties this browser. Your key at OpenRouter stays until you delete it there.

[More about safety](safety.md).

## On an address of your own

```bash
git clone https://github.com/ChinmayaThakral/planaria.git && cd planaria
npm ci
npm run web -- /
```

This writes plain files into the folder `web`. Put them on any host that serves files over https. For an address with a path, such as `https://example.com/tools/planaria/`, use that path: `npm run web -- /tools/planaria`.
