# Agent Trajectory Visualizer

A React application to browse server-side SFT JSON/JSONL data and ATIF evaluation logs.

## Features

- **Server Data Loading**: Read JSON / JSONL files or evaluation directories configured at startup. Browser drag-and-drop and file-picker uploads are temporarily disabled.
- **Compact Light UI**: Text, icons and spacing use 80% of the previous size. Keep browser zoom at 100%.
- **Comparison**: Pin the current server trajectory on the right, then browse another on the left. JSONL rows can be selected independently in both panes.
- **Evaluation Collections**: Recursively discover existing Harbor trajectories and browse them by run name with search, previous/next navigation, and refresh.
- **Rich Message Visualization**:
  - Distinguishes **System** (yellow), **User** (blue), and **Assistant** (purple) messages; all start collapsed.
  - Collapsed rows preview message text, falling back to reasoning when no text is present. Harbor / ATIF rows also show the recorded step interval when available.
  - Renders Markdown content with syntax highlighting.
  - Collapsible messages.
- **Coherent Tool Execution**:
  - Displays tool calls with their arguments and outputs grouped together.
  - Collapsible tool details.
- **Git Patch Viewer**:
  - Shows the final result git patch in a dedicated, syntax-highlighted folded panel.
- **Tools Count Display**:
  - Shows the number of tools available in the trajectory at the top of the viewer.
  - Hover over the tools count to see a tooltip with tool names and descriptions.
  - Automatically extracts tool information from the `tools` field in your trajectory JSON.

## 启动方式

### 准备环境

首次使用先安装依赖，后续命令都在项目目录执行：

```bash
cd /mnt/huawei/users/computing_group/wufangwen/agent-trajectory-visualizer
npm install
```

如果出现 `ENOENT ... /wufangwen/package.json`，说明命令在项目的上一级目录执行了。先执行上面的 `cd`，或使用下面的 `--prefix` 写法指定项目目录。

| 使用场景 | 数据源参数 | 页面行为 |
| --- | --- | --- |
| 未指定服务器数据源 | 不传数据源参数 | 显示数据源提示页，本地上传已关闭 |
| 服务器上的单个文件 | `--data-path /path/to/train.jsonl` | 自动打开文件，JSONL 按行切换 |
| 服务器上的普通数据目录 | `--data-path /path/to/sft-data` | 递归列出 JSON / JSONL，在顶部切换文件 |
| Harbor 测评结果目录 | `--eval-dir /path/to/evaluation-results` | 递归列出已有轨迹，在侧栏按 run 切换 |

`--data-dir` 是 `--data-path` 的别名。普通数据源与测评数据源互斥，不能同时配置；环境变量也参与检查。如果当前终端曾设置过数据源变量，切换模式或取消数据源配置前先清除：

```bash
unset TRAJECTORY_DATA_PATH TRAJECTORY_EVAL_DIR
```

### 1. 不指定数据源（仅显示提示页）

```bash
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

打开 [http://127.0.0.1:5173](http://127.0.0.1:5173) 后显示“未配置数据源”。当前不提供拖拽或点击上传入口；要浏览实际轨迹，请使用下面的服务器文件、目录或测评目录启动命令。

### 2. 直接读取服务器上的单个文件

将示例路径替换为实际 JSON 或 JSONL 文件：

```bash
npm run dev -- \
  --data-path /absolute/path/to/train.jsonl \
  --host 127.0.0.1 --port 5173 --strictPort
```

### 3. 直接读取服务器上的普通数据目录

```bash
npm run dev -- \
  --data-path /absolute/path/to/sft-data \
  --host 127.0.0.1 --port 5173 --strictPort
```

也可以把 `--data-path` 写成 `--data-dir`。目录下所有 JSON / JSONL 文件都会被递归发现，默认打开最近修改的文件；顶部选择文件，JSONL 侧栏选择行。

### 4. 浏览 Harbor 测评结果目录

直接传最顶层目录，例如：

```bash
npm run dev -- \
  --eval-dir /mnt/huawei/users/computing_group/wufangwen/results/evaluation/terminal-bench-2-1/jobs-harbor0180-oh-dsv4pro0813-20260910 \
  --host 127.0.0.1 --port 5173 --strictPort
```

只递归收集 `trajectory.json` 和 `recovered_trajectory.json`。侧栏展示 run 名称及“原始 / 恢复”标记，没有这两种文件的 run 不显示；点击条目时才读取该文件全文。

Harbor 轨迹页顶部同时显示所属 run 的 `result.json` 中的
`verifier_result.rewards.reward`：`reward=1` 为绿色，`reward=0` 为红色。
结果缺失、不可读或尚未记录 reward 时显示 `reward=未知`，不将其视为 0。
原始 / 恢复轨迹均使用同一 run 的结果；重新选择轨迹或刷新列表会重读结果，
右侧固定的对比轨迹保留固定时的 reward。此功能仅用于 `--eval-dir` 下的
Harbor/ATIF 轨迹，普通 JSONL/SFT 不显示 reward。

### 5. 使用环境变量指定数据源

下面两种方式任选一种，效果与对应的命令行参数相同；`dev` 和 `preview` 都支持。

**普通文件或目录：**

```bash
TRAJECTORY_DATA_PATH=/absolute/path/to/sft-data \
  npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

**测评目录：**

```bash
TRAJECTORY_EVAL_DIR=/absolute/path/to/evaluation-results \
  npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

同一种数据源的命令行参数优先于环境变量；另一种数据源的环境变量仍会造成互斥冲突，需要先清除。

### 6. 构建后启动预览服务

先构建；源码更新后需要重新构建：

```bash
npm run build
```

然后根据需要选择**一条**预览命令：

**仅启动提示页（未配置数据源）：**

```bash
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

**服务器文件或普通目录：**

```bash
npm run preview -- \
  --data-path /absolute/path/to/sft-data \
  --host 127.0.0.1 --port 4173 --strictPort
```

**测评目录：**

```bash
npm run preview -- \
  --eval-dir /absolute/path/to/evaluation-results \
  --host 127.0.0.1 --port 4173 --strictPort
```

打开 [http://127.0.0.1:4173](http://127.0.0.1:4173)。预览服务同样提供服务器数据读取接口。纯静态 Nginx / Docker / GitHub Pages 不包含该接口，在本地上传关闭时只会显示数据源提示页；浏览实际数据请使用带数据源参数的 dev / preview 服务。

### 7. 远程服务器访问

以上命令都监听服务器本机地址。在自己的电脑上另开终端，通过 SSH 转发对应端口，将 `user@server` 替换为实际登录信息。

**开发服务（5173）：**

```bash
ssh -N -L 5173:127.0.0.1:5173 user@server
```

随后在自己电脑的浏览器打开 [http://127.0.0.1:5173](http://127.0.0.1:5173)。

**预览服务（4173）：**

```bash
ssh -N -L 4173:127.0.0.1:4173 user@server
```

随后打开 [http://127.0.0.1:4173](http://127.0.0.1:4173)。访问期间保持服务和 SSH 转发终端运行，停止时按 `Ctrl+C`。

### 从任意目录启动（无需先 cd）

用 `npm --prefix` 指定项目目录，可以在任意工作目录直接启动。例如浏览上述测评结果：

```bash
npm --prefix /mnt/huawei/users/computing_group/wufangwen/agent-trajectory-visualizer run dev -- \
  --eval-dir /mnt/huawei/users/computing_group/wufangwen/results/evaluation/terminal-bench-2-1/jobs-harbor0180-oh-dsv4pro0813-20260910 \
  --host 127.0.0.1 --port 5173 --strictPort
```

`--prefix` 指向含有 `package.json` 的项目目录，`--eval-dir` 指向测评数据目录。其他启动方式也可以将 `npm run` 替换为 `npm --prefix /mnt/huawei/users/computing_group/wufangwen/agent-trajectory-visualizer run`，其余参数保持一致；数据源互斥规则仍然适用。

### 参数说明

- `npm run dev -- ...` / `npm run preview -- ...` 中的 `--` 用于向启动脚本传参。
- 数据路径支持 `--eval-dir /path` 和 `--eval-dir=/path` 两种写法，其他数据源参数同理；路径含空格时加引号。
- 示例用 `--strictPort` 固定端口，端口被占用时会报错。需要换端口时，同时调整 `--port`、SSH 转发命令和浏览器地址。
- 查看启动帮助：`npm run dev -- --help` 或 `npm run preview -- --help`。

## Load Data Directly From the Server

The development and preview servers can expose one server-side JSON/JSONL file,
or recursively discover all JSON/JSONL files in a directory. The newest file is
loaded automatically when the page opens, and the source selector at the top of
the page can switch between files.

The data API is read-only and only serves `.json` and `.jsonl` files within the
configured path. Nested symbolic links are not followed. Browser uploads are
temporarily disabled, including the replace-file controls in both panes.

## Browse Evaluation Trajectories

The index includes only existing regular files named `trajectory.json` or
`recovered_trajectory.json`, recursively below the configured directory.
Runs without these files are absent. The viewer does not recover trajectories,
create placeholders, or count missing runs. Other JSON files, including
`config.json` and `result.json`, are not indexed in evaluation mode.

For `.../<run>/agent/trajectory.json`, the sidebar displays `<run>`. Files directly
inside a run directory use that directory's name. Each relative file path is a
distinct entry: original and recovered files are both retained and labeled
“原始” and “恢复”. Entries use natural directory order, with original files first
within each run. The original session ID remains visible in the detail view.

The sidebar shows the complete index immediately. Only the selected file is
downloaded and parsed; the 20 most recently viewed files are cached. Search by
run name or path, then use previous/next to navigate matching entries. Searching
does not change the current detail view.

Refresh rescans the directory, preserves the selected file when it still exists,
and invalidates cached files whose size or modification time changed. If the
selected file was removed, the first remaining file is selected. An unreadable
or malformed file displays an error while the rest of the list remains usable.

Use the comparison button to pin the currently displayed trajectory on the
right. Selecting another evaluation file on the left leaves the pinned
trajectory unchanged. The pin button in the comparison header replaces it with
the current left trajectory. Pinning uses the already loaded data and does not
read an extra file. Server-loaded JSONL collections retain independent row
navigation in both panes.

## Interface Defaults

Local uploads are temporarily disabled through `LOCAL_UPLOADS_ENABLED = false`
in `src/uiConfig.js`; the upload implementation is retained for later reopening.
File drops are blocked so they cannot replace a trajectory or navigate the
browser to a dropped file.

`UI_SCALE = 0.8` in the same file sets the default interface size. Text, icons,
sidebar dimensions and spacing scale together using relative units; scrolling
and comparison resizing use normal page coordinates. Use 100% browser zoom.
Rebuild with `npm run build` after changing these defaults when using preview.

SFT and Harbor messages start collapsed in both panes. Each collapsed row shows
the beginning of its message text, or its `reasoning_content` when message text
is empty. Whitespace is condensed and long previews are truncated; tool-only
rows keep the preview empty. Click a row (or focus it and press Enter / Space)
to expand the full content with its original paragraphs and code line breaks.
On narrow panels the preview moves below the role and controls.
The upper-right “全部展开” / “全部折叠” button toggles all messages in the current
trajectory and remains accessible while scrolling. Individual rows can still
be toggled separately. Comparison panes have independent controls, and switching
trajectories starts collapsed again.

Both SFT and Harbor trajectories provide tool filter buttons below the summary.
“全部” shows the normal view. Selecting a tool keeps turns that call that tool
at normal opacity and dims other messages without hiding them or changing turn
numbers. A turn calling multiple tools matches any one of those tool filters.
Dimmed messages remain expandable and become fully readable while focused.
Tool choices include declared definitions and any additional names found in
actual calls; tools that were declared but never called show zero matching turns.
Filtering preserves expansion state, works independently in comparison panes,
and resets to “全部” when switching trajectories. Trajectories with no tools
omit the filter bar.

## ATIF Support and Light Theme

JSON, JSONL and server-loaded files share the same ATIF conversion. ATIF
v1.5–v1.8 text trajectories are displayed through the existing message viewer,
including reasoning, tool definitions, tool arguments, tool outputs and
independent observations. Tool IDs are scoped to their step and multiple outputs
for one call are preserved. Text parts are extracted from content arrays;
image and audio attachments are not rendered.

Harbor / ATIF trajectories also show the agent name and version, model, recorded
start time and duration below the existing tool / turn counts, followed by
Prompt, Completion and Cached token totals from `final_metrics`. Duration is
the difference between the first and last valid step timestamps, not the full
Harbor job runtime. Timestamps without a timezone retain their recorded clock
time. Unavailable run fields are omitted; missing token totals appear as “—”
when other totals are available, while a recorded zero is displayed as zero.

Each ATIF message header marks the content it contains: a speech bubble for
message text, a light bulb for reasoning, and a wrench with the number of tool
calls. These indicators remain visible when a message is collapsed. The format
is detected per trajectory, including in mixed JSONL collections and comparison
panels; ordinary SFT `messages` records do not show these indicators.

Harbor / ATIF rows show elapsed time on the right, calculated from the current
step timestamp minus the immediately preceding step timestamp (the same basis
as the ATIF Visualizer extension). This includes the recorded interval between
steps, rather than just model inference time. The first step and steps with
missing, invalid, reversed or incompatible timestamps have no duration label;
gaps are not filled by looking further back. Merged tool outputs do not add rows
or shift the timing to another step. SFT rows never show a duration label.

The application uses a light theme throughout, including Markdown code,
tool output, ANSI colors, tool descriptions, comparison panels and git patches.
There is no theme toggle. ANSI terminal control sequences are cleaned and output
text is HTML-escaped.

The ATIF adapter and ANSI support build on
[the upstream ATIF contribution](https://github.com/lyuwen/agent-trajectory-visualizer/commit/f29283a62019671e315955dcfc2b423980f1c3a2).

## Trajectory JSON Format

Your trajectory JSON file should follow this structure:

```json
{
  "instance_id": "example-123",
  "tools": [
    {
      "type": "function",
      "function": {
        "name": "bash",
        "description": "Execute bash commands in the terminal"
      }
    },
    {
      "type": "function",
      "function": {
        "name": "str_replace_editor",
        "description": "Edit files using string replacement"
      }
    }
  ],
  "messages": [
    {
      "role": "system",
      "content": "You are a helpful assistant..."
    },
    {
      "role": "user",
      "content": "Please help me with..."
    }
  ]
}
```

**Key Fields:**
- `instance_id` (optional): Identifier for the trajectory, displayed in the header.
- `tools` (optional): Array of tool definitions. Each tool should have a `type` and `function` object with `name` and `description`.
- `messages` (required): Array of conversation messages with `role` and `content`.

## Technologies

- **Vite** + **React**
- **React Dropzone**
- **React Markdown** + **Prism Syntax Highlighter**
- **Lucide React** (Icons)
- **CSS Modules / Variables** for styling

## Docker Deployment

The bundled Docker image serves static files only. With local uploads disabled,
it displays the data-source guidance page; use the dev / preview server with
`--data-path` or `--eval-dir` to browse trajectories.

1.  **Build the Image**:
    ```bash
    docker build -t agent-visualizer .
    ```

2.  **Run the Container**:
    ```bash
    docker run -p 8080:80 agent-visualizer
    ```

3.  **Access**:
    Open `http://localhost:8080` in your browser.
