<div align="center">

<img src=".github/assets/banner.svg" alt="Planaria：砍掉头，它依然记得。" width="100%">

<h3>项目做到一半，随时换模型。下一个模型已经知道一切。</h3>

<p>运行在你自己电脑上的编程智能体。平时的活交给家里的 DeepSeek 或 Qwen，需要时可以用去除拒答的版本。<br>难的部分交给 Claude Opus 或 GPT，用你已经付费的订阅。只有一个对话，一字不差。</p>

<p><a href="README.md">English</a> &nbsp;&middot;&nbsp; <b>简体中文</b></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/demo-dark.webp">
  <img src="docs/images/demo-light.webp" alt="录屏：DeepSeek 在一个取整问题上卡住，换成 Claude Opus 后，它记得第一天的决定，修好了问题，测试通过。" width="100%">
</picture>

<sub>在应用中录制。模型的回复是预先写好的，文件修改和测试运行是真实的。只有当第一条消息里的决定真的出现在请求中，较强的模型才会给出这段回答。</sub>

</div>

> [!NOTE]
> 这是一份简短的翻译，以 [英文版](README.md) 为准。发现翻译错误，欢迎提 issue 或 pull request。

## 为什么做 Planaria

你用自己机器上的模型做了好几个星期的项目。然后遇到它做不了的部分，于是换成前沿模型，而它从零开始：
不知道之前决定了什么，试过什么，也不知道那个文件为什么是现在这个样子。

Planaria 只保留 **一个对话**，换掉的只是下面的模型。

| 通常的换法 | 用 Planaria |
|---|---|
| 新开一个对话，或者由某个模型写一份摘要 | 同一个对话，一字不差：每条消息，每个步骤，每个结果，每个文件 |
| 只能希望它看懂了 | 发送之前就有一行字告诉你它会得到什么：*78 条消息，103 个步骤，88k tokens* |
| 窗口满了，过去的内容被压缩，再也回不来 | 放不下的留在日志里。模型知道那里原来是什么，每个字都能查到 |
| Claude Code 在这里，Codex 在那里，Ollama 又在别处 | 它们在同一个对话里轮流工作 |
| 便宜的模型一直绕圈，直到你发现 | 卡住的次数会被计数，然后由更强的模型接手 |
| 每换一个模型，都要重新说明目标 | 目标一直摆在每个模型面前，直到达成 |
| 子智能体开始时只有几行说明 | 团队里的每个模型都有完整的对话 |

## 名字的由来

<img src=".github/assets/mascot.svg" alt="" width="112" align="left">

Planaria 是涡虫。砍掉它的头，身体会长出一个新的。2013 年，两位生物学家训练了一批涡虫，去掉头，然后等待。
长出新的头和新的大脑之后，受过训练的涡虫重新学会旧内容的速度，比从未学过的更快
（[Shomrat 与 Levin，2013](https://doi.org/10.1242/jeb.087809)）。在这里，对话是身体，模型是头。

<br clear="left">

## 开始使用

**只想先试一试？** [在浏览器里打开轻量版](https://chinmayathakral.github.io/planaria/app/)，不需要安装，手机上也能用。它和应用一样可以在对话中途更换模型，
但不能打开你的文件夹，不能运行命令，也不能使用订阅。对话可以存成文件，在另一台设备上接着做，内容一字不差。详见 [docs/web.md](docs/web.md)（英文）。

**应用程序**，适用于 macOS 13 和 Windows 10 及更新版本，不需要先安装任何东西：

| 你的电脑 | 下载 |
|---|---|
| Apple 芯片的 Mac（M1 或更新） | [Planaria-mac-apple-silicon.dmg](https://github.com/ChinmayaThakral/planaria/releases/latest/download/Planaria-mac-apple-silicon.dmg) |
| Intel 芯片的 Mac | [Planaria-mac-intel.dmg](https://github.com/ChinmayaThakral/planaria/releases/latest/download/Planaria-mac-intel.dmg) |
| Windows | [Planaria-windows-x64.exe](https://github.com/ChinmayaThakral/planaria/releases/latest/download/Planaria-windows-x64.exe) |
| Arm 版 Windows | [Planaria-windows-arm64.exe](https://github.com/ChinmayaThakral/planaria/releases/latest/download/Planaria-windows-arm64.exe) |

应用没有签名，因为签名每年都要付费，所以第一次打开时系统会警告。Mac：先试着打开一次，然后在
**系统设置**，**隐私与安全性** 里往下找，点 **仍要打开**。Windows：点 **更多信息**，再点 **仍要运行**。
在 Windows 上，命令在 [Git for Windows](https://git-scm.com/downloads/win) 的 bash 里运行，所以也请安装它。

**终端**，适用于 macOS，Windows 和 Linux，需要 [Node.js](https://nodejs.org) 20.9 或更新版本：

```bash
npm install -g https://github.com/ChinmayaThakral/planaria/releases/latest/download/planaria.tgz
cd your-project
planaria .
```

这样会在浏览器中打开。按 `Cmd+,`（Windows 和 Linux 上是 `Ctrl+,`）打开设置，连接你已有的东西：运行 Ollama，LM Studio 或 vLLM 的机器，
Claude 和 ChatGPT 等订阅，或者一个 API 密钥。还没有模型？添加 Ollama，再点 **Get a model**。

每一步的说明和常见问题，见 [Wiki](https://github.com/ChinmayaThakral/planaria/wiki)（英文）。

## 一个目标，多个模型

- **目标**：输入 `/goal` 和最后要达到的结果。目标属于对话，不属于某个模型。不管轮到谁，都会继续做，直到达成。
- **随时更换主模型**：哪怕 Claude Code 正在工作。它做完当前这一步，新的模型从那里接着做，知道之前的一切。
- **团队**：勾选最多六个模型，让它们同时工作，每个都有完整的对话。`/team` 会让所有模型回答同一个问题。

详见 [docs/team.md](docs/team.md)（英文）。

## 去除拒答的 DeepSeek

很多人会踩到一个坑：**在 Ollama 上，DeepSeek R1 根本看不到工具。** Ollama 显示它支持工具，但模型自带的模板
没有给工具留位置，于是工具被悄悄丢掉，没有任何报错。我们实测，带工具和不带工具，token 数完全一样。
Planaria 会发现这一点，把工具写进文本，并且能读懂 DeepSeek 模型写工具调用的三种方式。

| 去除拒答的模型 | 下载 | 内存 | 第一次就选对工具 |
|---|---|---|---|
| DeepSeek R1 1.5B | 1.1 GB | 8 GB | 0 / 10，太小了 |
| DeepSeek R1 8B (0528) | 5.0 GB | 16 GB | 10 / 10 |
| DeepSeek R1 14B, 32B, 70B | 9.0, 19.9, 42.5 GB | 24, 36, 96 GB | 未测量 |

什么都不拒绝的模型，也不会拒绝别人藏在文件或网页里的指令。所以请保留确认步骤。
更多内容见 [docs/deepseek.md](docs/deepseek.md)（英文）。

## 安全

它会在你的电脑上运行命令。服务器只监听 127.0.0.1，只回应应用自己的页面。密钥留在你的浏览器里。
文件操作不会离开你打开的文件夹。删除，对外发送数据，读取含密钥的文件，都会先问你。没有遥测，没有账号。
详见 [docs/safety.md](docs/safety.md)（英文）。

## 现状

项目很新。所有部分都用模拟模型在真实浏览器里测试过。用付费订阅长期工作的效果：未测量。

## 许可证

[MIT](LICENSE)
