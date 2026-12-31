# agent-channel（npm）

[agent-channel](https://github.com/gambn/agent-channel) 的命令行入口。首次运行会下载当前平台的官方产物并校验 SHA-256，之后缓存在本机、离线可用。

## 安装

```bash
npm install -g @gambn/agent-channel
```

或直接试用：

```bash
npx @gambn/agent-channel
```

支持 Windows x64、Linux x64、macOS x64 / Apple 芯片。需要 Node.js 18 及以上。

## 用法

```bash
agent-channel                  # 桌面模式：Windows 托盘 / macOS 窗口 / Linux 面板
agent-channel ui               # 只启动控制面板
agent-channel status           # 查看通道状态
agent-channel start            # 按已保存配置启动通道
agent-channel stop             # 停止通道
agent-channel --help           # 全部命令
```

数据目录与原生包一致（`~/.agent_channel`），已有配置可直接复用。卸载 npm 包不会删除该目录。

## 首次运行的网络

第一次运行会从 GitHub Releases 下载对应平台的包（约 30 MB），校验通过后解包到系统缓存目录：

- Linux：`~/.cache/agent-channel/npm`（或 `$XDG_CACHE_HOME`）
- macOS：`~/Library/Caches/agent-channel/npm`
- Windows：`%LOCALAPPDATA%\agent-channel\npm`

之后启动不再联网。若下载失败，可检查网络或改用 GitHub Releases 页的原生安装包。
