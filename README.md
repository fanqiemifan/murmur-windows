# Murmur for Windows

> 按住快捷键说话，文字直接落进光标处；随口一句没想对谁说，就存成「碎碎念」留给未来的自己或你的 Agent。

Murmur for Windows 是 [murmur](https://github.com/joyehuang/murmur)（macOS / Swift + MLX）的 **Windows 移植版**。
上游客户端使用 macOS 原生框架、本地语音识别依赖 Apple MLX，无法在 Windows 上运行；本仓库保留并适配了它的 Python 本地服务，新增 **Electron 客户端**，并把本地识别引擎换成 **faster-whisper（CTranslate2，CPU / NVIDIA CUDA）**。

> 本项目基于 GPLv3 上游代码修改，同样以 **GPL-3.0-or-later** 发布。上游为 VoiceInk 的修改版，详见 [NOTICE.md](NOTICE.md)。

![首页](docs/images/home.png)

| 录音浮层 | 碎碎念 | 设置 |
| --- | --- | --- |
| ![overlay](docs/images/overlay.png) | ![碎碎念](docs/images/murmurs.png) | ![设置](docs/images/settings.png) |

## 特性

- **全局听写**：按住右侧 `Shift`（可改）说话、松开自动识别并粘贴到原来的窗口；也支持按一下开始、再按一下结束。`Esc` 随时取消。
- **实时预览浮层**：录音时在屏幕底部悬浮显示音量波形、计时与边说边出的文字；浮层不抢焦点。可点「存为碎碎念」把这次听写直接收进碎碎念。
- **碎碎念**：`Ctrl+Alt+M` 直接记录一条碎碎念，保存到本地 SQLite，支持标签、搜索、编辑、删除、复制。
- **LLM 润色**：默认 DeepSeek（任意 OpenAI 兼容接口），清理口头禅、同音错字和标点；支持随性 / 正式标点风格，可关闭。没有 Key 也能听写，只是输出识别原文。
- **自学习词典**：在「历史」里修正被听错的文字（「修正并教会它」），会学习为纠错或专有名词；也可以在「词典」里手动添加、停用、删除。
- **历史**：最近的听写记录、识别原文、耗时、来源应用，支持全文搜索。
- **Agent 提问**：coding agent 可以通过 `POST /v1/agent/ask` 把问题或权限请求发到本地；应用轮询并在首页显示卡片，可以点「允许 / 拒绝」，也可以「语音回答」（说「可以」/ 其它内容）。
- **三种碎碎念出口**（可选）：Markdown 文件夹、Webhook、Agent Handoff（本机命令或 SSH，使用 Windows 自带 OpenSSH）。
- **本地优先的语音识别**：faster-whisper `small` 模型，CPU int8 可直接跑；有 NVIDIA 显卡时可安装可选的 CUDA 12 运行时 wheel，自动检测并切换 GPU（`WHISPER_DEVICE=auto` 只在 cuBLAS 真正可加载时选 CUDA）。
- **云端识别可选**：可切换到 Cohere Transcribe 2（OpenRouter / Cohere 官方 API）。
- **MCP**：`server\murmur-mcp.cmd install` 把 murmur 接入 Claude Code、Codex、Cursor、Pi。
- **托盘常驻**：关闭主窗口最小化到托盘；支持登录 Windows 后自动启动（`--hidden`）。
- **无账号、无遥测、无更新检查**。录音与文本默认只保存在本机。

## 架构

```text
┌──────────────────────────────┐         ┌──────────────────────────────────────────────┐
│  Murmur.exe (Electron 客户端) │  HTTP   │  server\run_server.py (FastAPI, 127.0.0.1:8765)│
│  app\                        │◀───────▶│                                              │
│   ├─ 托盘 / 全局快捷键        │  WS     │  /v1/live        边说边识别（PCM 流）           │
│   ├─ 录音浮层 + 麦克风采集    │◀───────▶│  /v1/audio/transcriptions  WAV → 文本         │
│   ├─ Win32 粘贴（koffi）     │         │  faster-whisper (CTranslate2, CPU/CUDA)       │
│   ├─ 历史 / 碎碎念 / 词典 / 设置│         │  润色（OpenAI 兼容 LLM）+ 自学习词典            │
│   └─ Agent 提问轮询          │         │  SQLite: 听写、碎碎念、词典                     │
└──────────────────────────────┘         │  Markdown / Webhook / 本机命令 / SSH 导出      │
                                         │  MCP server（stdio）                          │
                                         └──────────────────────────────────────────────┘
```

- **客户端**：Electron 45，无构建步骤的原生 HTML/CSS/JS；`koffi` 调用 Win32 API（读取当前窗口、切回目标窗口、`Ctrl+V`），`uiohook-napi` 监听全局按下/松开；麦克风采集在渲染进程用 AudioWorklet 完成，重采样为 16 kHz 单声道 PCM，边录边通过主进程 WebSocket 发到 `/v1/live`，结束时上传同一份 PCM 的 WAV。所有 HTTP 请求由主进程代理，不暴露 CORS，也不让网页有权限调用本地服务。
- **服务端**：沿用上游 FastAPI 服务与全部数据格式/接口，针对 Windows 做了兼容改造（见 [Windows 适配说明](#windows-适配说明)）。本地识别引擎由 MLX 换成 faster-whisper。

## 目录结构

```text
murmur-windows/
├─ app/                     Electron 客户端
│  ├─ main.js               主进程：窗口/托盘/快捷键/录音状态机/粘贴/服务管理/Agent 轮询
│  ├─ preload*.js           受限 IPC 桥
│  ├─ lib/                  config、server 管理、HTTP 客户端、Win32(koffi)、快捷键(uiohook)
│  ├─ renderer/             主界面与录音浮层（HTML/CSS/JS + AudioWorklet）
│  └─ assets/               应用图标
├─ server/                  Python 本地服务（Windows 适配）
│  ├─ run_server.py         Windows 入口：加载 .env、启动 uvicorn
│  ├─ asr_local.py          faster-whisper 本地识别封装（Windows 新增）
│  ├─ server.py             原有 API + Windows 适配 + /v1/settings/keys 等
│  ├─ tests/                pytest 测试（159 passed / 3 skipped / 1 xfailed）
│  └─ ...
├─ scripts/
│  ├─ setup.ps1             首次安装（Python venv + 依赖 + npm install；-Cuda 安装 GPU 运行时）
│  ├─ dev.ps1               启动服务并运行 Electron
│  └─ build.ps1             electron-builder 打包
├─ integrations/            上游 Claude Code / Pi 提问 hooks 示例
├─ docs/images/             截图
├─ LICENSE                  GPL-3.0
└─ NOTICE.md                上游署名与本仓库修改说明
```

## 快速开始（源码运行）

### 环境要求

- Windows 10 / 11 x64
- **Python 3.10+**（推荐 3.12；安装时勾选 *Add python.exe to PATH*）
- **Node.js 20+**（含 npm）
- 首次安装依赖和首次使用模型需要网络（PyPI / npm / Hugging Face）
- 可选：NVIDIA 显卡 + 驱动（安装 CUDA wheel 后可获得 10 倍以上识别速度）

### 一键安装与启动

```powershell
git clone https://github.com/fanqiemifan/murmur-windows.git
cd murmur-windows

# 安装 Python 服务依赖与 Electron 依赖；复制 server\.env.example → server\.env
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1

# NVIDIA 显卡用户：顺便装 CUDA 12 运行时 wheel（约 1 GB，识别会快很多）
# powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Cuda

# 启动 Electron（应用会自动拉起本地服务；也可先手动启动 server）
powershell -ExecutionPolicy Bypass -File scripts\dev.ps1
```

也可以双击根目录的 `start.cmd`，或手动执行：

```powershell
cd server
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
# 可选 GPU：.venv\Scripts\python.exe -m pip install -r requirements-cuda.txt
copy .env.example .env

cd ..\app
npm install
npm start
```

### 第一次使用

1. 启动后客户端会自动在 `127.0.0.1:8765` 启动本地服务（左下角显示「本地服务已连接」）。
2. 本地模型预加载在服务启动时开始：首次会从 Hugging Face 下载 faster-whisper 模型（默认 `small`，约 460 MB）到 `%USERPROFILE%\.cache\murmur-whisper`。下载/加载期间首页会有提示，首次听写会稍慢。
3. 可选：在 **设置 → 文本润色 / 语音识别** 填入 API Key（保存在 `%USERPROFILE%\personal-input\settings.json`，也可写在 `server\.env`），或者直接使用 `server\.env`。
4. 把光标放到任意输入框，按住右侧 `Shift` 说话，松开后文字会粘贴到原窗口。
   - 按 `Ctrl+Alt+M` 说一句碎碎念，不会粘贴，直接存入「碎碎念」。
   - 录音中按 `Esc` 取消；也可以在浮层上点「存为碎碎念」或「完成」。

> 本地识别不需要任何 API Key。只有开启润色或云端识别、并配置了对应 Key 时，文本/录音才会离开本机。

## 使用说明

### 快捷键（设置 → 快捷键）

| 快捷键 | 作用 |
| --- | --- |
| `右 Shift` | 开始听写（默认按住说话、松开完成；可改为按一下开始/结束；也可改成其他组合键） |
| `Ctrl+Alt+M` | 记录碎碎念（直接存入碎碎念，不粘贴） |
| `Esc` | 录音/识别过程中取消 |

点击输入框后直接按下新的组合键即可修改（至少包含 Ctrl / Alt / Shift / Win 之一），也可以单独按右侧 `Shift` / `Ctrl` / `Alt` / `Win` 作为热键。快捷键由全局键盘钩子（`uiohook-napi`）监听；如果钩子启动失败会自动退回 Electron `globalShortcut`（仅「按一下开始/结束」）。

### 设置页

- **语音识别**：本地 faster-whisper ↔ 云端 Cohere Transcribe 2（OpenRouter / Cohere）；显示模型、设备（CPU/CUDA）、精度、内存与加载耗时；填写云端 Key。
- **文本润色**：开关 LLM 润色、润色程度（自动 / 轻度 / 中度 / 重构）、标点风格、润色 Key（DeepSeek 或兼容接口）、可选的 Gemini 决策 Key。
- **听写与隐私**：听写语言、附带剪贴板文本（默认关闭）、粘贴后恢复剪贴板、碎碎念默认标签。
- **碎碎念导出**：Markdown 文件夹（每日文件 / 单文件）、Webhook、Handoff（本机命令 / SSH）及测试按钮。
- **本地服务**：服务地址、`server` 目录、自动启动、重启服务、打开日志/数据目录；缺少虚拟环境时可一键「自动初始化（CPU / 带 CUDA）」。
- **外观与系统**：主题、关闭到托盘、开机自启、版本信息。

### API Key 与 `.env`

`.env`（位于 `server\.env`，已 gitignore）常用变量：

| 变量 | 说明 |
| --- | --- |
| `POLISH_API_KEY` | 润色模型 Key；默认 DeepSeek（也可 `POLISH_API_URL` / `POLISH_MODEL` 指向任意 OpenAI 兼容接口） |
| `GEMINI_API_KEY` | 可选决策模型，用于判断哪些话值得存为碎碎念 |
| `WHISPER_MODEL` | 本地模型：`small`（默认）/ `medium` / `large-v3` / `large-v3-turbo`，或本地模型目录 |
| `WHISPER_DEVICE` | `auto`（默认）/ `cpu` / `cuda` |
| `WHISPER_COMPUTE_TYPE` | `auto`（默认：CUDA→float16，CPU→int8） |
| `WHISPER_MODEL_DIR` | 模型缓存目录（默认 `%USERPROFILE%\.cache\murmur-whisper`） |
| `ASR_BACKEND` | `local`（默认）或 `cloud` |
| `OPENROUTER_API_KEY` / `COHERE_API_KEY` | 云端识别 Key（也可在设置页保存） |
| `ASR_PREWARM_ON_START` | 启动时预加载/下载模型（默认 `1`） |
| `IDLE_UNLOAD_SEC` | 空闲多少秒后卸载模型（默认 3600） |
| `MURMURS_MARKDOWN_DIR`、`MURMURS_WEBHOOK_URL` 等 | 导出配置（应用设置页里保存的值优先） |
| `PERSONAL_INPUT_DIR` | 数据目录（默认 `%USERPROFILE%\personal-input`） |

完整示例与注释见 [server/.env.example](server/.env.example)。应用设置页保存的 Key 写入数据目录的 `settings.json`；优先级：环境变量 > `settings.json` > 密钥文件（`~/.config/...`）。

### GPU 加速（可选）

```powershell
server\.venv\Scripts\python.exe -m pip install -r server\requirements-cuda.txt
# 或重新运行：powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Cuda
```

安装 `nvidia-cublas-cu12` 与 `nvidia-cudnn-cu12`（含 CUDA 12 运行时 DLL）后重启服务。`WHISPER_DEVICE=auto` 会检查 `cublas64_12.dll` 是否可加载，可加载才使用 `cuda / float16`，否则使用 `cpu / int8`；CUDA 初始化偶发失败也会自动回退 CPU。首次 CUDA 推理有数秒的 kernel 预热，服务启动时的预加载会提前完成它。

> 开发机实测（GeForce RTX 5060 8 GB，faster-whisper `small` float16）：4.3 秒中文录音从松键到粘贴完成约 **0.3 秒**；同一段在 CPU int8 上约 3–6 秒（取决于实时分片与尾段重识别）。准确率要求更高时可在 `server\.env` 设 `WHISPER_MODEL=large-v3-turbo`（GPU 推荐）。

### 碎碎念导出与 Agent

- **Markdown**：开启后新碎碎念写入指定目录（`YYYY-MM-DD.md` 或 `murmurs.md`）。
- **Webhook**：POST JSON，可带 Bearer Token。
- **Handoff**：在「碎碎念」卡片点「发给 Agent」时执行本机命令（`cmd.exe /c ...`，JSON 从 stdin 传入，退出码 0 视为成功）或 SSH 远程命令（使用 Windows 自带 OpenSSH，免密密钥登录；不支持 ControlMaster 复用）。
- **Agent 提问 / 语音回答**：`POST /v1/agent/ask` 挂起问题，客户端轮询显示并支持允许/拒绝或语音回答；`integrations/` 提供 Claude Code / Pi hooks 示例。
- **MCP**：

  ```powershell
  cd server
  .\murmur-mcp.cmd install --dry-run   # 预览会改哪些配置
  .\murmur-mcp.cmd install             # 写入 Claude Code / Codex / Cursor / Pi 配置
  ```

- **切换识别后端**：

  ```powershell
  cd server
  .\murmur-asr.cmd status
  .\murmur-asr.cmd local
  .\murmur-asr.cmd cloud openrouter   # 或 cohere
  ```

- **粘贴前脚本（post-transcribe hook）**：把脚本放到 `%USERPROFILE%\.config\murmur\hooks\post-transcribe{,.exe,.cmd,.bat,.ps1,.py}`（Windows 按后缀选择解释器：`.py` 用当前 Python、`.ps1` 用 PowerShell、`.cmd/.bat` 用 cmd、其它按可执行文件）；stdin 收到 JSON，stdout 输出新文本或 `{"text": ..., "route": "paste"|"murmur"|"none"}`。超时会用 `taskkill /T` 结束整个进程树，失败则保留原文。

### 启动方式与打包

- **开机自启（应用）**：设置 → 外观与系统 → 登录 Windows 后自动启动（以 `--hidden` 启动到托盘）。
- **仅服务开机自启（供 MCP / 命令行使用）**：

  ```powershell
  cd server
  powershell -ExecutionPolicy Bypass -File .\install-service.ps1
  # 移除： .\install-service.ps1 -Remove
  ```

  在当前用户「启动」文件夹创建快捷方式，用 `pythonw.exe` 无窗口运行 `run_server.py`，日志写入 `%USERPROFILE%\personal-input\logs\server.log`。

- **打包安装程序**：

  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts\build.ps1
  # 仅生成解包目录： scripts\build.ps1 -Dir
  ```

  产物在 `app\dist\`。安装包内置 `server\` 源码（不含 `.venv`）；首次运行时应用会把服务复制到 `%APPDATA%\Murmur\server` 并可在首页/设置页一键初始化虚拟环境（要求系统已安装 Python 3.10+，需要联网安装依赖）。安装包未做代码签名，Windows SmartScreen 可能提示。

## Windows 适配说明

相对上游 [joyehuang/murmur](https://github.com/joyehuang/murmur) 的主要改动：

**新增（Windows 专属）**

- `app/`：Electron 客户端（上游为 Swift / macOS 原生应用，无法在 Windows 编译）。包含托盘、全局按住/切换快捷键、录音浮层与 Real-time 预览、Win32 粘贴（切回目标窗口 + `Ctrl+V`、可选恢复剪贴板）、设置/历史/碎碎念/词典 UI、Agent 提问轮询与语音回答、服务自动发现与拉起、首次运行自动初始化。
- `server/asr_local.py`：faster-whisper（CTranslate2）本地识别封装：自动设备/精度选择、CUDA 失败回退、模型缓存检测、PyAV 解码（绕过 faster-whisper 的 `decode_audio` 与 PyAV 19 的不兼容）、`zhconv` 繁转简。
- `server/run_server.py`、`server/murmur-asr.cmd`、`server/murmur-mcp.cmd`、`server/start-server.cmd`、`server/install-service.ps1`、`scripts/*.ps1`、`start.cmd`。
- `server/settings_store.py` 与 `GET/POST /v1/settings/keys`：应用设置页保存/清除 API Key；`gatekeeper.py`、`asr_cloud.py`、`server.py` 读取 `settings.json` 中的 Key（环境变量优先）。
- `server/requirements-cuda.txt`：可选 CUDA 12 wheel。

**修改**

- `server.py`：`resource` 模块改为可选（Windows 无此模块，改用 ctypes 统计句柄与进程内存峰值）；`/usr/bin/afconvert` 音频转换改为 PyAV + soundfile 回退（并保留 16 kHz PCM 快路径）；`ASRManager` 换用 `WhisperRuntime`；新增 `/v1/settings/keys`。
- `live_asr.py`：结束录音时若已有未提交的 tail 识别结果，只重识别其后新增的音频，避免在较慢的 CPU 上把数秒音频识别两遍；`run_server.py` 在 Windows 上把实时分片提交阈值调小（4 s / 0.3 s / 10 s）。
- `post_transcribe.py`：支持 `.exe/.cmd/.bat/.ps1/.py` hook；Windows 用 `taskkill /PID /T /F` 结束超时进程树；无法解码的乱码输出视为无效并保留原文。
- `murmur_export.py`：SSH 用 `shutil.which("ssh")`（Windows 自带 OpenSSH），Windows 上不传 ControlMaster 选项；本机命令统一用 `shell=True`（兼容带空格/引号的命令）。
- `murmur_mcp.py`：Windows 虚拟环境 Python 路径（`.venv\Scripts\python.exe`）。
- `server.py` 默认设备名改为 `windows`（macOS 上仍为 `mac`）。

**测试**

- `cd server && .venv\Scripts\python.exe -m pytest tests -q` → `159 passed, 3 skipped, 1 xfailed`。
- 跳过项为 POSIX 专属（`/dev/fd` 句柄统计、Windows 上需管理员权限的符号链接测试、Windows `terminate()` 无法触发 hook 清理的测试）；`xfail` 为上游在本环境（pypinyin 版本/依赖）下同样失败的用例。
- 新增 `tests/test_windows_port.py`（重采样解码、模型缓存检测、繁转简）与 Windows post-transcribe hook 测试。
- 已在开发机上完成端到端验证：Electron 录假麦克风 WAV → `/v1/live` 实时预览 → 最终上传 → 识别 → 粘贴到外部 WinForms 窗口；全局按住快捷键（`keybd_event` 模拟）；碎碎念快捷键；`Ctrl+Alt+Space` / `Ctrl+Alt+M`；Agent 提问的允许与语音回答；设置项与 Key 保存；导出配置与 Markdown 测试；打包后首次运行从内置源码创建 venv 并启动服务。

## 已知限制 / 暂未移植

- 上游 macOS 客户端的一些功能没有对应 UI：屏幕选区/窗口文本读取（依赖 macOS 辅助功能权限；Windows 版只支持可选的剪贴板上下文）、系统级回声消除（当前用浏览器 `echoCancellation`，外放时可能录进扬声器声音）、听写后自动检测用户修改并学习（Windows 版改为在历史里手动「修正并教会它」）、内置 whisper.cpp / Parakeet 等多引擎切换、模型库管理、内联编辑等。
- 实时预览的质量：faster-whisper 的 pause 分片在 CPU 上比 MLX 慢，长句的最终结果可能在松键后需要 1–3 秒；GPU 下通常在 0.3 秒内。可在 `server\.env` 调小 `WHISPER_MODEL` 或安装 CUDA wheel。
- 安装包未签名；打包版首次初始化依赖系统 Python 3.10+ 与网络。
- 仅支持 Windows 10/11 x64（未测试 ARM64）。
- 第二个服务器 / iPhone 同步、PEER_SYNC 等上游服务端功能代码仍在，但客户端没有对应 UI；`integrations/claude-code/murmur-ask` 为 Python 文件（Windows 上需用 `python` 调用或复制为 `.py`，`settings.example.json` 中的命令路径请按 Windows 调整）。

## 隐私

- 录音、识别文本、碎碎念、词典、设置默认全部保存在本机（`%USERPROFILE%\personal-input`、`%APPDATA%\Murmur`、模型缓存 `%USERPROFILE%\.cache\murmur-whisper`）。
- 本地服务只监听 `127.0.0.1:8765`，没有登录鉴权，请不要直接暴露到公网；客户端请求全部走主进程，服务端对带 `Origin` 的敏感请求返回 403。
- 以下情况内容会离开本机：配置并启用了 LLM 润色（文本 + 上下文发送到 `POLISH_API_URL`，默认 DeepSeek；可选 Gemini 决策）、切换到云端语音识别（录音发送到 OpenRouter/Cohere）、启用 Webhook/Markdown 导出（目标路径/接口）、使用 Agent Handoff、使用 MCP 时查询结果会交给你的 Agent 的模型提供方。
- 剪贴板附带文本默认关闭；密码框/隐私文本请勿开启此选项。

## 开发与测试

```powershell
# 服务端测试
cd server
.venv\Scripts\python.exe -m pip install pytest
.venv\Scripts\python.exe -m pytest tests -q

# 单独运行服务（调试）
cd server
.venv\Scripts\python.exe run_server.py

# 客户端调试（可加 --remote-debugging-port=9223 配合 CDP）
cd app
npm start
```

- 开发/测试可用环境变量 `MURMUR_USER_DATA` 指定 Electron 用户数据目录，`PERSONAL_INPUT_DIR` 指定服务数据目录，互不干扰。
- 修改 `asr_local.py` / `server.py` 后重启服务；修改 `app/main.js` / `preload*.js` 后重启 Electron。

## 许可证与致谢

- 本仓库：**GPL-3.0-or-later**，见 [LICENSE](LICENSE) 与 [NOTICE.md](NOTICE.md)。
- 上游 [joyehuang/murmur](https://github.com/joyehuang/murmur)（Copyright © 2026 Joye Huang），其基于 [VoiceInk](https://github.com/Beingpax/VoiceInk)（Copyright © Prakash Joshi Pax），同为 GPLv3。
- 主要依赖：faster-whisper / CTranslate2（MIT）、PyAV（BSD）、zhconv（MIT）、FastAPI（MIT）、Electron（MIT）、uiohook-napi（MIT）、koffi（MIT）、ws（MIT）等；模型与第三方服务遵循各自的许可与条款。
