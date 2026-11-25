# Campus Compass · NittanyAI_2026

校园信息导入、个性化呈现和行程建议的本地原型。主语言 TypeScript，正式入口为 Next.js App Router。

## 直接体验

**打开 `preview/index.html` 即可。** 这是可以离线运行的完整交互预览，不需要安装依赖，不连接学校账号或模型服务。

如果修改了源码，使用 Node.js **22.18 或更高版本**重新生成预览：

```sh
npm run preview:build
```

预览和 Next.js 入口共用界面、排序、校验和本地提取代码。离线预览使用浏览器内的本地提取器；Next.js 入口通过后端 API 提取。浏览器限制本地文件存储时，界面会提示无法持久化；可在 Sources 导出数据。

启动本地预览后，访问 `http://127.0.0.1:3000/?simulation=sample#activity` 可打开一个独立学生案例：两门示例课程、三项作业／小测和六个活动，包含讲座与攀岩的时间冲突。所有内容均标为虚构示例，按打开时的日期安排，单独保存在 `sample:` 命名空间，不导入真实邮件或 GroupMe，也不覆盖原工作区。

右下角 **Compass → Try the weekend example** 打开虚构的周末案例。发送预填的聚会问题后，助手会参考周日社团会议、作业截止和后续小测。点击依据可打开对应通知或日历日期。示例数据保存在独立的 `weekend:` 命名空间。

## 当前可用功能

- PSU 海军蓝／白色界面，左侧可收起。默认打开 Dashboard，分区显示今天的安排、重要变更和本周接下来要做的事；Calendar、Coursework、Activity 各有独立页面，其他工具在 More 菜单。
- 日历滚动显示未来 21 天，可切换周、按课程和类型筛选、查看当天详情和手动添加安排。课程、考试、截止事项直接显示；活动在主动添加后显示。
- 课程通知先保存到 All notices。日期、时间、地点、考试范围和变更状态可打开原文中的具体依据。同一事项的变更可比较前后安排，确认后更新 Dashboard、Coursework 和 Calendar，原安排保留在 Schedule history。
- Calendar 的 **Export selected notices (.ics)** 可预览并下载选定的事项。时刻明确的条目按 UTC 编码；仅日期条目按全天导出。时刻存疑、变更待确认的条目会提示核对。
- Grade What-if 在 Preferences 中自愿开启。可导入自选的成绩 CSV，再用实际成绩、各项权重和单独的假设计算目标分数。
- 作业和考试显示下一场考试／小测提醒；逾期作业保留到标记完成，支持撤销。
- Activity 支持 Focus 单卡翻页和 Grid 六卡总览：桌面三列两行，更多活动向下滚动；点小卡可展开。点 **Not now** 立即跳过，Focus 前往下一张，Grid 隐藏该卡片。可撤销或点 **Show skipped** 重看。点 **Add to calendar** 先看日期、时间、地点和原文，确认 **Add** 后才保存。已添加状态和浏览模式可持久化。添加时有飞向日历的动画，遵循减少动画偏好。
- 活动保留原文和来源颜色，示例配图标注 Example，真实导入无照片时使用中性封面。有原始报名链接时显示 RSVP 提示，在新标签页打开；添加日历不代表报名成功。
- 右下角 Compass 助手支持中英文明确日期、每周重复安排；先预览和修改，再确认加入日历。可在后续周继续显示，可编辑、设置结束日期或移除。
- 可以向 Compass 询问行程和取舍，例如「这周六晚上要不要去聚会？」。本地检查使用已保存的课程、日历、作业和测验，返回可点开的依据。配置模型后，可以主动开启 **Use AI** 预览将发送的问题和匿名日程摘要。
- 浏览器原生语音输入支持中文／英文；不支持时禁用麦克风按钮。浏览器可能在线处理音频，需用户主动启动并授权麦克风；尚未进行真实麦克风验证。
- 偏好初始化先描述理想的大学生活，再回答五道冲突题。可选“看情况”、回看、清除和撤销；选择会影响后续活动排序。
- Activity 添加时会检查已知时间冲突：保留现有、切换活动或保留两项。可选择记住偏好；切换不删除原通知，课程与个人重复安排不会被自动移除。缺少结束时间时不假定时长，只对有时间依据的重叠提示“可能冲突”。
- 左侧 Preferences 支持重新编辑描述、兴趣和默认活动浏览方式。课程与时区可展开查看，恢复默认偏好支持撤销。
- 未来两天内的 deadline 优先保留；活动过期后退出活跃信息流，已收藏的历史信息仍可查看。
- 粘贴通知或打开 `.txt`、`.md`、`.ics` 文件。系统保存原文，再显示可选择和校正的条目。Canvas 日历文件里的作业和小测截止会进入 Coursework，确认的日历事件会进入 Calendar。
- 保留原文与来源链接，去重，搜索、分类筛选、收藏、隐藏与撤销。
- 当前浏览器的 localStorage 保存日历、偏好、收藏和侧栏状态；兼容旧版数据，支持 JSON 导出与二次确认重置。
- 示例身份保留在详情、悬停提示和无障碍标签中，首页不再重复显示说明横幅与小徽标；点击 Try an example 导入的示例继续保留示例身份。

## 设置偏好与可选成绩指导

在 **Preferences** 先打字或使用浏览器语音输入，描述你希望怎样分配学业、作业、社团和生活的时间，也可写下 GPA 目标。继续回答五道时间冲突题完成初始化。原型默认在本地提取明确的比例、GPA 目标和兴趣。配置 AI 服务后，可勾选 **Use AI to interpret my description**，确认后仅提交脱敏的描述。请求失败时会使用本地结果。

可在第一步或偏好总结中开启成绩指导。完成设置后，从 **Preferences → Open Grade What-if → Import grade CSV** 选择或粘贴成绩，预览并确认后再设课程总评分数目标。GPA 目标作为偏好记录，课程 What-if 使用单独的百分制目标。样例格式如下，尚未评分的 `actual` 留空。

```csv
assessment,weight,actual
Completed work,80,90
Final exam,20,
```

## 来源原型演示

打开 **More → Sources → Open source demo**，或在本地服务打开 `/?simulation=sources#sources`。这里有学校资讯网页、Instagram、Teams、Outlook、Gmail、163 邮箱、GroupMe 和 Canvas 的虚构样本。可预览单个来源或全部八个，再确认保存。样本在独立浏览器工作区，回到自己的工作区时仍可看到原来的数据。

点 **Preview Gmail** 可看到 5 封虚构邮件的筛选结果。校园标签与发件域白名单都通过才可进入预览，明确的私人、家庭、交易或账号安全标签会先排除。演示保留 1 封小测通知，另外 4 封只显示分类计数。筛选发生在读取正文、保存和提取之前，Outlook 和 163 邮箱样本也走同一规则。

确认后，课程通知进入 Coursework 和 Calendar，活动进入 Activity，校园消息进入 Campus updates。Instagram 与 GroupMe 的同一场活动合成一项，保留两个来源的原文。所有来源卡片均可查看原型覆盖范围，真实连接状态在普通 Sources 页显示。

## 本地提取格式

本地规则提取器不会推断不明确的时间、地点。推荐格式：

```text
Title: Embedded sensor workshop
Date: 2026-11-18
Time: 6 PM
Location: Engineering studio, Room 101

Bring a microcontroller and an idea you want to try.
```

截止事项可使用 `Deadline: YYYY-MM-DD` 和 `Deadline time: 11:59 PM`。
多个通知之间放一行 `---`。支持对应中文字段：标题、日期、时间、地点、截止日期、截止时间。导入页面的 **Course, section & source publication** 可补充课程、section、发布时间和来源时区。课程通知中的 `tomorrow`、`this Friday` 等相对日期按来源发布时间解析；日期依据不足时会提示核对。界面统一显示美东时间。没有另行标明时区的结构化 `Date` / `Time` 字段按美东时间解释。

`.ics` 为一次性导入，适用于 Canvas 或日历应用下载的文件。一次可读取 100 KB、预览最多 120 条一次性日历事件。原始文件内容保存在 All notices，预览会报出重复规则、无法读取的日期时区和超出预览上限的条目。

## Next.js 开发

在网络可以访问 npm 时执行：

```sh
npm ci
npm run dev
```

访问终端显示的 `http://127.0.0.1:3000`。

```sh
npm run typecheck
npm test
npm run test:dom
npm run build
npm run test:browser
npm run evaluate:notices
```

另提供不依赖第三方包的 HTTP 预览（同一套 UI 和 API）：

```sh
npm run preview:local
```

浏览器测试默认使用已安装的 Chrome。也可以通过 `CAMPUSOS_CHROMIUM_EXECUTABLE` 指定 Chromium 可执行文件。它启动本地 Next.js 生产版，使用独立浏览器上下文与虚构数据，下载结果保存在 `test-results/`。验证结果和真实日历客户端的复现步骤见 `docs/VALIDATION.md`。

## 复现课程改期

在独立浏览器配置中运行应用。通过 **Import** 导入两条通知，每次勾选 **Mark as a fictional example**。在 **Course, section & source publication** 填课程 `DEMO 101`、section `001` 和时区 `America/New_York`。

| 来源 | 发布时间 | 粘贴原文 |
| --- | --- | --- |
| 原通知 | 2026-12-04 10:00 | `Quiz 3 for Section 001 is Monday, December 14, at 6:00 p.m. in Room 210.` |
| 改期通知 | 2026-12-07 09:00 | `Quiz 3 for Section 001 moved to Friday, December 11, at 7:00 p.m. The room is TBD.` |

在 Dashboard 点 **Review change**，核对两条原文并确认。刷新后可在 Coursework 与 Calendar 查看 12 月 11 日 19:00 的安排，旧教室在 **Schedule history**。打开 Calendar 的导出区，选中 Quiz 预览并保存。浏览器测试把应用时间固定在 2026-12-09，便于重复观察同一日历窗口。更多样本见 `tests/fixtures/notice-evaluation.json`。

## 可选在线 AI

1. 复制 `.env.example` 为 `.env.local`。将 `AI_PROVIDER` 设为 `openai`、`deepseek` 或 `gemini`，填写对应的服务端 API key。每次启动只使用选定的提供商，可以按需覆盖默认模型。
2. 启动 `npm run dev` 或 `npm run preview:local`。
3. 在 Compass、偏好设置或手动通知导入中开启在线 AI。点 **Send to AI** 前先核对发送预览，也可以选 **Use local** 在设备上继续。

Compass 向模型发送脱敏后的问题、相关追问、编号的日程类型及时间和少量偏好标签。日程标题、课程名、场地、原始邮件和聊天、附件、成绩表及选择历史均不进入行程建议。手动通知提取只分享经确认的脱敏片段及发布时间信息，原始内容仍供本地核对。自动规则处理常见邮箱、电话号码、链接、学号和明确标注的身份及成绩字段。自由文本可能含有规则识别不到的名字或私人描述，发送预览支持改走本地处理。

模型可补充通知的重要性信号，关键日程字段照常核对本地原文。三家服务均校验返回值，未配置、服务失败或返回无效内容时使用本地结果。API key 保留在服务端。

偏好由学生描述、兴趣以及五道快速选择初始化。日程冲突中勾选记住的取舍也会影响推荐，重复选择同一组冲突时更新原记录。用于个性化的是浏览器里的偏好记录。Compass 在每次建议时重新计算选择倾向，在线模型只收到汇总标签。Preferences 的 **What shapes your suggestions** 显示已学到的倾向，支持清除。普通的 **Not now** 不会降低同类活动推荐权重。

## 当前边界

| 模块 | 当前状态 |
| --- | --- |
| 手动导入、偏好、推荐、收藏 | 已实现；数据保存在浏览器 |
| 在线 AI | 支持 OpenAI、DeepSeek 和 Gemini；带发送预览和本地回退。接口通过模拟响应验证 |
| Canvas / 日历 | 支持本地 `.ics` 文件导入与选中事项的一次性导出 |
| 八个平台来源 | 独立工作区可运行虚构数据演示，包含邮箱筛选。真实连接均待授权与验证。 |
| Supabase | 已准备 SQL schema 和 RLS；登录、repository adapter 和云端同步未接入 |
| 学校购买的 AI | 待确认是否存在可授权使用的开发者 API |
| 显式选择学习 | 已实现；场景答案和用户同意记住的冲突选择调整排序和 Compass 建议 |
| 隐式行为学习、社交、自动报名 | 后续范围，当前未实现 |

当前 API **只接受同源 localhost 请求**，开发服务器只监听 loopback；此版本没有登录，不能直接作为公网多用户服务。公开部署前需完成身份认证、用户数据归属、限流与数据库集成；不能简单移除本地限制。学校来源试点、远程模型和后续部署由实际授权与测试环境决定。

## 目录

| 路径 | 职责 |
| --- | --- |
| `src/app/` | Next.js 页面、样式和 API Route Handlers |
| `src/components/CampusApp.tsx` | React host 与交互模块生命周期 |
| `src/client/` | 浏览器交互、渲染和图标 |
| `src/client/planner-ui.ts` | 三周日历、作业考试、活动选择与助手界面 |
| `src/lib/planner.ts` | 日历投影、每周重复安排、本地中英文指令与校验 |
| `src/lib/advice.ts` | 行程建议所需的日期、日历依据和本地回答 |
| `src/lib/` | 共用类型、日期、校验、去重、推荐与示例数据 |
| `src/server/` | API 校验、本地导入 adapter、LLM adapter |
| `supabase/migrations/` | 待接入的 PostgreSQL schema 与用户隔离策略 |
| `scripts/` | 无依赖 HTTP 预览与离线 HTML 打包 |
| `tests/` | 数据处理、API、存储、XSS、日期与推荐测试 |

具体实现范围与后续步骤见 `docs/ARCHITECTURE.md`。
