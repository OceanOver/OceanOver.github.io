---
title: "Git worktree:一个仓库,开几个工作台"
description: "分支切来切去,stash 和重装依赖把心流切碎。worktree 把仓库和工作区解耦:一份 .git,挂出多个目录,每条分支各占一个,cd 一下就是切分支。这篇讲清楚它是什么、磁盘上长什么样、我常用它做哪几件事,以及几个坑。"
pubDatetime: 2026-12-01T12:00:00+08:00
tags: [ "Git", "工程实践", "命令行" ]
draft: false
---

先还原一个上周的场景:feature-a 的改动散在十几个文件里,凑不成一个完整的 commit,线上突然报了个 bug 要马上修。敲下 `git checkout main` 的瞬间:stash、重装依赖、等重新编译,心流碎了一地。修完切回来,`stash pop`,再把刚才的上下文一点点捡起来。

我以前的土办法是把仓库重新 clone 一份出来,改个名接着用。能用,但两份历史,fetch 要跑两次,同步的时候还得互相追。

其实 git 早就内置了正解:worktree。之前[拆解 Superpowers](/posts/superpowers-seven-loop/) 时提过一嘴,它把 worktree 当作 agent 并行开发的标配。这篇把它掰开讲清楚。

## worktree 是什么

一句话:一个仓库,多个工作目录。

传统模式里,"仓库"和"工作区"是捆死的:一个 `.git` 配一个目录,目录里同一时刻只能检出一条分支,想换分支就得在这个目录里做切换。worktree 把两者解耦:`.git` 还是唯一一份,工作区可以挂好几个,每个目录检出一条不同的分支:

<img src="/assets/posts/git-worktree-parallel-workspace/worktree-single-vs-multi.png" width="800" height="548" align=center />

所谓"切分支",变成了 `cd` 到另一个目录。原来目录里的未提交改动、编译缓存、IDE 状态,原样躺在那里等你回来。

worktree 不是新东西,Git 2.5(2013 年)就有了。一直不算火,大概是多数人一个目录确实够用。但只要你在"开发到一半"和"必须切走"之间挣扎过,它就值得五分钟。

## 基本命令

```bash
# 新建一个工作区,挂在 ../my-app-fix,检出新分支 hotfix/login
git worktree add ../my-app-fix -b hotfix/login

# 检出已有的本地分支(比如同事推上来的 feature 分支)
git worktree add ../my-app-review feature-x

# 看看现在挂了几个,各在什么路径、什么分支
git worktree list

# 用完删掉(工作区得是干净的,或者加 --force)
git worktree remove ../my-app-review

# 手动 rm -rf 了目录之后,清掉残留的登记信息
git worktree prune
```

`list` 的输出长这样:

```bash
$ git worktree list
/Users/yt/code/my-app       abc1234 [main]
/Users/yt/code/my-app-fix   def5678 [hotfix/login]
```

## 磁盘上长什么样

第二个工作区里没有第二份仓库。看目录结构:

<img src="/assets/posts/git-worktree-parallel-workspace/worktree-internal.png" width="800" height="586" align=center />

主工作区的 `.git` 是目录,真正的仓库;新工作区的 `.git` 是个只有一行的文本文件,内容指回主仓库的 `.git/worktrees/fix-login/`:那里登记着这个工作区的 HEAD、暂存区,还有一个指回自己的 `gitdir` 文件。

所以提交历史、分支、tag、remote 配置全局只有一份,在任何工作区 commit,push,其他工作区立刻可见;每个工作区只私有三样东西:HEAD 指向、暂存区、未提交的改动。

## 我用它做的四件事

1. **hotfix 不打断开发**。主目录继续写 feature-a,worktree 里修 bug、发版,完事 `git worktree remove`,一条命令清场。
2. **两个版本并排跑**。怀疑某个 bug 是新版引入的?开两个 worktree,一个检出 v1.2,一个检出 v2.0,同时跑起来肉眼对比,省掉来回 checkout 的等待。
3. **长任务挂机时开新摊**。测试套件或构建在一个工作区跑着,空出来的几分钟我在另一个工作区继续写。
4. **多 agent 并行开发**。给每个 AI agent 发一个 worktree 加一条独立分支,各改各的,谁也不踩谁的脚。Superpowers 的七环流程就是这么隔离实验场的。

## 几个坑

- **同一条分支不能同时挂两个工作区**。git 会直接拒绝,因为两边的 HEAD 没法各自独立地指向同一条分支。想在两个目录看同一分支,得再开一条分支,或者 `checkout --detach`。
- **依赖和构建产物不共享**。`node_modules`、`dist` 各目录各一份,新工作区要重新 install。用 pnpm 的话全局存储能省不少时间,npm 就老老实实等。
- **IDE 把它当独立项目**。最省事的姿势是把 worktree 目录当一个独立项目打开,别指望在一个窗口里两个工作区来回跳。
- **手动删目录后要 prune**。`rm -rf` 掉工作区目录之后,`git worktree list` 里还挂着登记,跑一下 `git worktree prune` 清掉。
- **未提交改动不跟着走**。改动属于它所在的工作区,`cd` 到另一个目录不会带走任何东西;想带走,先 commit。

## 什么时候不用

活儿小,几分钟就完事,`stash` 一下或者随手 commit 到 WIP 分支更快。worktree 的价值随任务时长和并行度增长:任务要跑半小时以上,或者你需要同时踩住两条分支,它才开始回本。

我的判断标准就一条:接下来要切分支吗?要,而且切走之后还想回来,就开个 worktree。
