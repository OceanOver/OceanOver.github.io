export type Project = {
  title: string;
  desc: string;
  url: string;
};

export const PROJECTS: Project[] = [
  {
    title: "Tomechat",
    desc: "基于 LangChain 的 RAG 知识库问答应用 — FAISS 向量检索、FastAPI 后端、Next.js WebUI",
    url: "https://github.com/OceanOver/Tomechat",
  },
  {
    title: "TomeCal",
    desc: "日历优先的 SaaS 应用：对话式 AI 创建日程与任务，CalDAV 同步、通知引擎、Creem 订阅计费",
    url: "https://github.com/OceanOver/TomeCal",
  },
];
