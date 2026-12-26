# Changelog

All notable changes are listed here. Versions follow [Semantic Versioning](https://semver.org). Before
1.0, the way sessions are stored may still change; if it does, the release says so and brings old
sessions along.

## 0.3.2, 2026-12-27

- **Claude Code works when it starts in its "auto" mode**, which is how it starts unless you set another one. Planaria
  switched it to the mode that asks, then read the old setting and refused to work with it.
- **OpenRouter's list without its bulk entries.** A fifth of the models there end in "(batch)", at half the price. They are
  for jobs that may take a day and cannot answer in a conversation, so the list of models leaves them out.

## 0.3.1, 2026-12-26

- **Your first words stay.** What you typed before the very first message was gone after a reload. In the light version
  that also happened when you signed in with OpenRouter in between.
- **Signing in with OpenRouter** is possible right in the list of models, too.
- **Your own machines from the light version.** Chrome now reaches them by a plain name such as `mac-mini`. While the
  browser asks whether the page may do that, Planaria waits for your answer. And if a machine cannot be reached, the
  message names the likely reason: Safari's rules, a permission that is missing, or the machine itself.
- Clicking a notification about a conversation that you have deleted since then no longer takes the page down.
- In a small window, the note at the start is no longer cut off while there is room left below it.
- Pulling down on a phone, or swiping past the end of wide code, no longer reloads or leaves the page.

## 0.3.0, 2026-12-26

- **A light version in the browser**, also on a phone: https://chinmayathakral.github.io/planaria/app/. There is nothing
  to install, and no server of ours is behind it. Models take turns in one conversation word for word, as in the app,
  and goals and teams work too. Folders, commands, plans and coding agents need the app or the command.
  [What it can do](https://github.com/ChinmayaThakral/planaria/blob/main/docs/web.md).
- **Take a conversation along.** Save it as a file, open that on another device and go on there. Every word, step and
  result is in it, and none of your keys. On the way back only what is new is added. If it went on in both places, both
  stay.
- **From the private workspace into a folder.** When you open a folder, the files that models wrote before can come along.
  Nothing that is there already is written over.
- When the work goes on in another folder, the models are told where, and which files came along. And while a model works,
  the folder can no longer be changed under it.
- **OpenRouter with one click**, in the app too. You agree on their page, and there is nothing to copy. The page suggests
  a limit of 10 dollars for the key, which you can change there.
- **Words that could not be saved stay.** A browser can be full, or cut the connection to its store, as phones do with
  pages in the background. Planaria saves again then. If the conversation went on in another window meanwhile, both
  versions stay. Before, the words of one of them could be lost. Where a browser keeps nothing at all, the page says so.
- The view follows an answer until you scroll up. On a slow computer it could jump back to the end while you were
  reading.
- The guides on the project page have a look of their own, also in the dark, and load nothing from other addresses.

## 0.2.0, 2026-12-26

- **An app for macOS and Windows.** It has a window of its own and brings what it needs, so neither
  Node.js nor a terminal has to be there. It is not signed: the README says what to click the first time.
- **Windows without WSL**, in the app and with the `planaria` command. Commands run in the bash of Git for
  Windows, and whatever a command started ends with it.
- **A goal.** `/goal` and what has to be true in the end. It belongs to the conversation, so every model
  works on until it is reached, whichever one is at work. If a plan has run out and nobody is left, the
  work waits and tries again by itself.
- **A team.** Up to six models work on parts of one job at the same time, and each of them has the whole
  conversation. Your main model hands out the parts, or `/team` asks all of them the same. Coding agents
  can lead a team and be on one.
- **Another main model in the middle of the work**, also while a coding agent is busy: it finishes its
  step, and the new one goes on from there.
- **A lost connection does not end the work.** A reply that breaks off is asked for again, also after the
  computer slept, and nothing of the half one stays or is handed on.
- **Small windows with nothing missing without a word.** Where something had no room, the model reads which
  steps stood there, that they are done and which files they changed, and it can look up every word of
  them in a log. A coding agent gets that log as a file. Before, old steps simply were not there.
- **Safe in several windows.** One conversation can be open in two tabs, or in the app and a browser. One
  works, the others look on, and each finds what was said in the other one.
- Commands written for PowerShell or cmd are looked at for risks as well, on every system.
- A [wiki](https://github.com/ChinmayaThakral/planaria/wiki) goes through everything step by step, and says what to do
  when something does not work.
- After an update, `planaria .` starts the new version by itself when nothing is at work in the old one, and
  `planaria restart` does it at once.
- When several agents of a team start in a folder with settings of its own, one yes is enough for all of them.
- A message that waited while the page was closed comes back into the box together with its pictures.

Fixed:

- When a coding agent asked to read outside of the folder, the app said yes without showing it. It asks you now. If you
  work with coding agents, please update.
- When a coding agent asked for two things at the same time, an OK could reach the wrong one of them, and a no could get
  lost. Each answer goes to the step it was given for now.
- OpenCode changed files and ran commands without asking, because that is how it comes. It has to ask here now. If an agent
  changes a file without a question all the same, a line says so, and one that insists on a mode without questions is
  not started.
- With "Results first", a coding agent was told that every step is in a log, but the log held only the first
  one. It holds all of them now, and long ones can be read to the last character.
- A coding agent that took over never saw the pictures from before. It gets them now, each at its place.
- When the browser had no room left, what was new was lost with the page. It goes to the copy on disk now.
- A model that writes its next step down in words, because it got the earlier ones that way, is understood.
- A reply that was cut off without an error message counted as finished.
- The first start shows what is on your computer already, such as Ollama or Claude Code, and one click connects it.
- Menus work with the arrow keys, and a screen reader hears when something waits for you and when an answer is there.
- Conversations with thousands of messages were slow to open, and with a small model each request could take seconds or
  longer to put together. Both take a moment now, and the page draws the latest messages first.
- An answer of the local server that was cut off counted as an empty one, and could end the page.
- When the disk was full, saving a file destroyed what was in it. The old text stays now.
- In a folder with more than 60,000 files, a search could say that nothing was found without having looked everywhere.
- One closed folder, such as the data of a database, made the whole list of files fail. Now it says so at that folder.
- Text files that are not in UTF-8 (UTF-16 and Windows-1252) can be read and changed, and stay what they are.
- Files with the line ends of Windows keep them when a model writes them anew or edits a few lines.
- A file pattern with many stars could stop the local server.
- After a power cut, a damaged file could hide a whole conversation. It is put together again from its messages.
- A sign-in with ChatGPT whose tab was closed could not be started again for ten minutes.
- When a service is closed for hours, such as a free model after its daily limit, the next model goes on at once.
- A key whose spending limit is used up no longer counts as a wrong key: the next model on your list goes on. Credit that
  OpenRouter holds back for requests that still run is waited for, which matters for teams.
- A copy on disk that had lost messages could take the place of a whole conversation. What it lacks is filled in from the
  browser now, and a copy only counts when every message is in it.
- One message that could not be drawn ended the whole page. Now only that one is shown as plain text.
- With two tabs open, the one that saved last could write over messages, typed text and keys of the other.
- Pictures of a waiting message were lost after Stop, and attached ones after a look at another session.
- A model that was picked during a turn was ignored when the stronger one could not step in.
- Some services refused to go on after Stop, because the conversation ended with a reply.
- When another model took over in the moment in which a coding agent began its next step, that step counted as done. What
  became of it is on record now, finished or cut off.
- A coding agent whose local server stopped in the middle ended without a word. Now there is an error, and Try again.
- A path that begins with `~/` made a folder with the name `~` in the project. It counts as outside of the folder now.
- Menus, the list of commands and the table of costs stay inside small windows, also when they are zoomed in or on a phone.

## 0.1.0, 2026-12-25

The first public release.

- One conversation for every kind of model: API models, models on your own machines, and coding agents
  through the Agent Client Protocol. It is handed over word for word, in any order.
- A line that says what the next model gets, before anything is sent.
- Conversations of any length, kept in the browser and as a copy on disk that brings them back.
- DeepSeek R1 on Ollama gets its tools, although its template drops them. Three ways in which DeepSeek
  models write tool calls are understood.
- **Get a model**: downloads on your own Ollama machines, DeepSeek without refusals first.
- Several models on one job: planner, rescue, rescue from a clean start, second look, results first,
  and a list for when a plan has run out or a machine is off.
- Three levels of loading, from only the conversation to the whole project.
- A bench with hidden checks, a cost guess and a spending cap.
- ChatGPT plans through OpenAI's own sign-in, other plans through the makers' own programs.
- Sessions from Claude Code and other agents can be continued here, and the other way round.
