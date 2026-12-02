// 웹 배포 경로 (GitHub Pages: /budget-app). 미리보기 빌드는 빈 값.
module.exports = ({ config }) => ({
  ...config,
  experiments: { ...(config.experiments || {}), baseUrl: process.env.EXPO_BASE_URL || '' },
});
