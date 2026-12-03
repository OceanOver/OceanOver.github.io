---
title: "上下文工程:读懂 Claude Code 的底层逻辑,才知道怎么高效用它"
description: "同一个 Claude Code,不同人用出来效率差好几倍,差距多半不在提示词,而在上下文工程。这篇把 Anthropic 的上下文工程理论、Claude Code 的上下文构成与压缩机制拆开看一遍,再落到一套可以直接照做的高效实践。"
pubDatetime: 2026-12-03T12:00:00+08:00
tags: [ "Claude Code", "上下文工程", "AI Agent", "工程实践" ]
draft: false
---

同一个 Claude Code,不同人用出来效率差好几倍。差距多半不在"提示词写得好不好",而在每次推理时,上下文窗口里到底装了什么。

最近把 Anthropic 的《Effective context engineering for AI agents》和 Claude Code 的官方文档系统地啃了一遍,很多以前凭手感做的操作(`/clear`、开 subagent、写 CLAUDE.md)突然都有了理论依据。这篇是复盘:先讲清楚上下文工程是什么,再拆 Claude Code 在机制层面替你做了什么,最后落到一套可以照做的实践。

## 一、从 prompt engineering 到 context engineering

Anthropic 给的定义很精确:

> Context engineering refers to the set of strategies for curating and maintaining the optimal set of tokens (information) during LLM inference.

prompt engineering 关心"一条 prompt 怎么写好",context engineering 关心"每一次推理,整个上下文状态里该放什么"——system 指令、工具定义、MCP 描述、对话历史、检索到的文件,全都在内。Agent 每轮循环都会产生新的候选信息,上下文必须**逐轮精选**,而不是一次配置好就不管了。

为什么要精选?因为上下文是**有限资源**,而且边际收益递减。模型读上下文时,每个 token 都要和其他所有 token 逐对算一遍相关性,配对次数是 token 数的平方:上下文翻 10 倍,配对次数翻 100 倍,注意力被摊得越来越薄。Chroma 的研究把这叫 **context rot**(上下文腐化):token 越多,模型从上下文里准确召回信息的能力越差,所有模型都逃不掉,只是退化得快慢不同。

<img src="/assets/posts/claude-code-context-engineering/context-rot.png" width="700" height="568" align=center />

这直接推翻了一个直觉:"窗口够大,塞进去就行"。1M token 的窗口能装下一整个中型仓库,但**装得下不等于用得好**:长上下文的性能退化是梯度,不是悬崖,检索精度和长程推理照样往下走。

所以 Anthropic 给上下文工程下的操作性定义只有一句话:

> 找到能引出目标行为的、最小的那组高信号 token。

后面所有机制,都是在回答"怎么找到"。

## 二、四个策略:Write / Select / Compress / Isolate

这个四分法出自 LangChain 的 Lance Martin,Anthropic 官方文章里的所有机制都能干净地映射进来:

<img src="/assets/posts/claude-code-context-engineering/four-strategies.png" width="800" height="538" align=center />

**Write 写**:把信息持久化到上下文之外,之后随时取回。plan 文档落盘、todo list、auto memory 都是这个路数——上下文窗口放不下的状态,放在磁盘上,窗口里只留指针。Anthropic 的 Pokémon 实验是极端案例:agent 在几千步游戏里靠自己写的笔记维持精确计数,context 清空后读笔记接着干。

**Select 选**:在正确时机把正确信息拉进来。两种流派:预检索(embedding 先算好)和 just-in-time 检索(存轻量标识符,运行时用工具加载)。Claude Code 是混合模型:CLAUDE.md 启动时直接注入,其余靠 grep / glob 按需导航。

**Compress 压**:历史逼近上限时,摘要化后重启新窗口。要点是"先保召回,再提精度":过度压缩会丢掉那些**事后才显得重要**的上下文。

**Isolate 隔**:把高消耗的工作切进独立上下文。subagent 可以烧掉几万 token 做探索,只回传 1-2k 的蒸馏摘要。Anthropic 的多 agent 研究系统比单 agent 高 90.2%,代价是 15 倍 token——"搜索的本质是压缩",而压缩发生在子上下文里,主对话只见结论。

平台侧的数据佐证了组合价值:memory tool + context editing 组合比基线高 39%,100 轮 web search 评估里 token 消耗降 84%。

## 三、Claude Code 已经替你做了多少

你输入第一个字之前,上下文就已经不空了。

<img src="/assets/posts/claude-code-context-engineering/context-composition.png" width="800" height="582" align=center />

System prompt 和工具定义约 4.2k,CLAUDE.md 约 2.1k,auto memory、skill 描述、MCP 工具 stub、环境信息……常驻底座每时每刻都在分走注意力。这就是为什么官方对 CLAUDE.md 的第一纪律是**短**:

> every line in it takes a little of Claude's attention on *every* task, whether it's relevant or not.

每一行都会在**每个**任务上付 attention,不管相不相关。官方建议 200 行以内,判断标准是四问:代码里读得出来吗?Claude 真会去找吗?两个都 yes,就删掉。

机制上还有缓存分层:system prompt(全局缓存)→ CLAUDE.md(项目内缓存)→ 会话上下文 → 对话消息,静态在前、动态在后,让每次请求共享最长前缀。运行时信息(时间变化、文件变更)走 message 注入而不是改 system prompt,就是为了不打断缓存。`/compact` 的实现同理:压缩请求复用与父对话完全相同的 system prompt 和工具定义,从 API 视角看只多了压缩指令本身那点 token——**cache-safe forking**。

把三条压缩路径放在一起看,成本差异很清楚:

| 路径 | 做什么 | 成本 |
|---|---|---|
| `/clear` | 全部清零,token 计数归零 | 零 |
| `/rewind` | 回退到已缓存的旧前缀 | 低(吃旧缓存) |
| `/compact` | 摘要化重启(缓存冷时最贵) | 中高 |

配套的还有:工具结果超过 50K 自动落盘;MCP 工具描述超过上下文 10% 自动 defer 成 stub;压缩后自动重读最近 5 个文件、重注入用过的 skill body;plan 文件压缩后从磁盘恢复。**Claude Code 在机制层把压缩做成了默认行为**,你不开口它也在做。

Subagent 的定位这两年变了。2025 年的建议是"用 subagent 保护你的上下文窗口",2026 年官方把这条撤了——1M 窗口加自动压缩,装不下很少再是问题。现在用 subagent 的理由是:并行、把海量输出挡在主对话外、以及拿到一个**没见过你的推理过程**的评审者。新鲜上下文从缺陷变成了特性。注意它不免费:每个 subagent 要重新收集上下文,可能反而更慢。

## 四、认识之后,怎么高效实践

机制是 Claude Code 的事,选择是你的事。综合官方文档和 HumanLayer 的实践文章,落到一套日常可以照做的东西:

<img src="/assets/posts/claude-code-context-engineering/workflow.png" width="800" height="442" align=center />

**1. 探索外包给 subagent,产出落盘。** 宽泛搜索、读日志、跑测试这类重输出动作,派 Explore subagent 去做,要求只回摘要。产出 research / plan 文档写进磁盘——磁盘是免费的,上下文是要付费的。

**2. 人审 research 和 plan,比审 code 杠杆更高。** HumanLayer 有笔账:一行坏代码只是一行,一行坏 plan 会带来几百行坏代码,一行坏 research 是几千行。所以审查优先级是 research > plan > code,这也是"计划即合同"的经济学解释。

**3. 任务之间 `/clear`,先用 `/rename` 存档。** 这是官方 2026 年版文档的第一条建议,理由已经从"省窗口"变成"聚焦的上下文质量更好、更便宜"。延伸心法:两次纠正失败就 `/clear`,重写一个更好的 prompt——失败的尝试本身也是上下文污染。

**4. 压缩时机主动化。** 在任务的自然断点手动 `/compact keep the API changes and the test commands`,别等 auto-compact 在任务半途触发。彻底不要的路径用 `/rewind`,比 compact 便宜。

**5. CLAUDE.md 做减法。** 只写三类东西:怎么验证工作(测试/类型检查命令——官方称之为 CLAUDE.md 里最有用的一行)、代码里的误导性模式、团队决策。只对部分代码重要的规则移进 `.claude/rules/` 加 `paths:` 过滤;发布流程、runbook 这类**程序性知识**写成 skill——skill 的名字常驻上下文,正文按需加载,"一份很长的发布流程躺在 skill 里,不会像写在 CLAUDE.md 里那样压在你的每个 bug fix 上"。

**6. 强制的事交给 hooks。** CLAUDE.md 是上下文,不是配置,没有强制力。一条指令加了 IMPORTANT 还是老被忽略,说明它该变成 hook 了——官方给的例子是一个 PreToolUse hook 把测试输出截到最后 100 行,上下文从几万 token 降到几百。

**7. 缓存友好习惯。** 任务开头定好模型和 effort,中途别换(切换等于缓存重建);不用的 MCP server 关掉;长时间离开前考虑手动 compact,或让 idle compaction 兜底。

## 五、2026 年的口径变化

把时间线拉长看,官方叙事有个明显的转向。2025 年的话术是"context window is your main constraint, manage it aggressively";2026 年这条被移进了"What you can stop doing"——现行模型原生 1M 窗口,auto-compact 到阈值自动接管,压缩实现还是 cache-safe 的,"装不下"从主要约束降级成了兜底问题。

省上下文的理由从"怕装不下"变成了"质量加钱":聚焦的上下文能换来更好的答案,缓存命中能省下真金白银。

同样被撤回的还有几条:"指令里加 IMPORTANT / 全大写"(无效,该用 hooks)、"think hard 之类咒语"(已被 effort level 取代)、"用 subagent 省窗口"(理由变了,subagent 本身没变)。

## 六、一点冷静的观察

上下文工程不免费。Isolate 是四策略里最贵的:multi-agent 系统约 15 倍 token,agent teams 实验特性约 7 倍,HumanLayer 团队为这套工作流每月付 $12k 的 Opus 账单。它换回来的是 300k LOC 项目上 7 小时修完 35k LOC 的实绩。但这是复杂任务的定价,日常改动用不上这套。

我的使用边界:多文件 feature、拿不准的设计、要跨天接力的长活,走完整流程(探索外包、plan 落盘、人审后实现);两行的样式改动,直接说需求,别让流程绑架。官方建议的终点也是"do the simplest thing that works"。

上下文工程做的事只有一件:模型每轮推理只看窗口里的东西,你管理的是它能看到什么。窗口没变大之前如此,变大之后依然如此,只是约束从容量换成了信噪比。

## 参考

- [Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) — Anthropic Engineering
- [Claude Code Best Practices](https://code.claude.com/docs/en/best-practices) / [Context window](https://code.claude.com/docs/en/context-window) / [Memory](https://code.claude.com/docs/en/memory) / [Prompt caching](https://code.claude.com/docs/en/prompt-caching) — Claude Code 官方文档
- [Lessons from building Claude Code: Prompt caching is everything](https://claude.com/blog/lessons-from-building-claude-code-prompt-caching-is-everything) — Claude 官方博客
- [Advanced Context Engineering for Coding Agents](https://humanlayer.com/blog/advanced-context-engineering) — HumanLayer
- [Context rot](https://research.trychroma.com/context-rot) — Chroma Research
- [How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system) — Anthropic Engineering
- [Effective harnesses for long-running agents](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents) — Anthropic Research
