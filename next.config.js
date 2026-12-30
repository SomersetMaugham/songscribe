/** @type {import('next').NextConfig} */
const nextConfig = {
  // `next dev`가 AGENTS.md에 에이전트 지시문을 써넣지 못하게 한다. 이 파일의 내용은 우리가 정한다
  agentRules: false,
  experimental: { agentUpgrade: false },
};

module.exports = nextConfig;
