Not here? [Open an issue](https://github.com/ChinmayaThakral/planaria/issues/new/choose). The last lines the server wrote often say what went wrong: `planaria log` shows them. The app keeps them in `server.log`, in `~/Library/Application Support/Planaria` on a Mac and in `%APPDATA%\Planaria` on Windows. Read them before you paste them.

## Starting

| What you see | What to do |
|---|---|
| macOS could not check the app, or Windows protected your PC | That is expected, because the app is not signed. [What to click](https://github.com/ChinmayaThakral/planaria/wiki/Install#the-app-on-a-mac) |
| On Windows there is no **Run anyway** | Smart App Control lets no unsigned app in. Use [the command](https://github.com/ChinmayaThakral/planaria/wiki/Install#the-command) |
| *This browser cannot use files and commands yet* | You opened the address by hand. Type `planaria` in a terminal once: it opens the page with access |
| *Port 8766 is already used*, or *Another program uses port 8769* | Close the program that uses it. 8766 belongs to the command, 8769 to the app |
| `planaria: command not found` | Open a new terminal. If that does not help, install it again and read what npm says |
| The page is broken after an update | `planaria restart` |

## Models

| What you see | What to do |
|---|---|
| Ollama is not answering | Start it. On another computer it also has to listen there: [the steps](https://github.com/ChinmayaThakral/planaria/blob/main/docs/models.md#machines-in-other-places) |
| LM Studio is not answering | Switch on its server, "Enable CORS" and "Serve on local network" |
| vLLM or another server is not answering | It has to accept requests from a browser. Allow the addresses `http://localhost:8766` and `http://localhost:8769` |
| *did not accept the key* | Type the key again in Settings. A new key may need a minute, and some services want money on the account first |
| *Nothing came back from OpenRouter*, or *OpenRouter was not connected* | Press **Sign in with OpenRouter** again, and agree on the page that opens. Or make a key in your OpenRouter settings and paste it |
| *No host for this model meets your privacy setting* | Some free models on OpenRouter are only offered by hosts that keep your data. Take another one, or change that setting |
| *is limiting requests*, or *has nothing left right now* | The limit of your plan or key. Wait, or pick another model and go on. A list for this is in the **Context** tab |
| The connection was lost | It is asked again by itself for about a minute. After that press **Try again** |

## The light version

| What you see | What to do |
|---|---|
| It does not reach your machine | Browsers have rules for pages from the internet, and the machine has to let the page in. [What to set up](https://github.com/ChinmayaThakral/planaria/blob/main/docs/web.md#your-own-machines) |
| *The folder of this conversation is on your computer* | It came from there. Ask and plan here, and go on with the files at that computer |
| Your conversations are gone | The browser has deleted what the page had stored. Safari does that after seven days of use without a visit. [How to prevent it](https://github.com/ChinmayaThakral/planaria/wiki/Light-version#put-it-on-your-phone) |
| *This browser keeps nothing for this page* | Allow cookies and site data for the page in the settings of the browser, then reload it |
| *This browser could not open what it keeps* | Reload the page. If that does not help, close the browser and open it again. Your conversations are not touched by this |
| *... is not a conversation from Planaria* | Take the file from **Save as a file, to go on elsewhere**. The one from `/export` is only for reading |

## Claude Code, Codex and other agents

| What you see | What to do |
|---|---|
| It is not found | Install it, then run it once in a terminal. If the app was open meanwhile, close it and open it again |
| It is not signed in | Open a terminal, run it there and sign in. Planaria never sees that sign-in |
| The connector could not be downloaded | It comes from npm, so you need a connection. With the command, npm has to be there. It comes with Node.js |
| *did not ask before it changed* a file | You have allowed that in its own settings. Look there, or choose **Accept edits** here if you want it that way |
| *works in its mode ... and did not leave it* | In that mode it asks for nothing, so Planaria does not start it. Choose another one in its own settings |

## The work

| What you see | What to do |
|---|---|
| The model describes a change and does not make it | Small models do that. Take a larger one, or choose who helps under **When your model gets stuck** in the **Context** tab |
| DeepSeek R1 invents code and never opens a file | Its version on Ollama never sees the tools. Planaria notices and helps. If it happens all the same, [read this](https://github.com/ChinmayaThakral/planaria/blob/main/docs/deepseek.md#the-trap-tools-that-never-arrive) |
| It is slow before the first word | It reads everything that is loaded. Type `/context off` for less, or `/context balanced` |
| It forgets things from the beginning | Look at the strip in the **Context** tab. If the window is full, give that machine a larger one in Settings, or take another model |
| Commands do not run on Windows | Install [Git for Windows](https://git-scm.com/downloads/win) |
| A command was stopped after a while | Every command has a time limit, 2 minutes if the model does not ask for more. Ask it to run servers and other long things in the background |
| *has no room left* | The browser is full. The conversation is safe in the copy on your disk. Free some space, then reload |
| Something looks broken | Reload the page. Nothing is lost by that. If it stays, **Open a new session** and tell us |
