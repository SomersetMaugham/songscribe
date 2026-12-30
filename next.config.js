/** @type {import('next').NextConfig} */
const nextConfig = {
  // Next 14의 빌드 중 검사는 ESLint 9 설정을 읽지 못한다. 검사는 `npm run lint`로 한다
  eslint: { ignoreDuringBuilds: true },
};

module.exports = nextConfig;
