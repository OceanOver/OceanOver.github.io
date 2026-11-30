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
    title: "DjangoTodo",
    desc: "Django REST Framework Todo demo（Docker Compose 部署）",
    url: "https://github.com/OceanOver/DjangoTodo",
  },
  {
    title: "ReactTodo",
    desc: "React + TypeScript + UmiJS Todo demo",
    url: "https://github.com/OceanOver/ReactTodo",
  },
];
