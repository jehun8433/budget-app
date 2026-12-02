import { Redirect } from 'expo-router';

// 모르는 주소로 들어오면 홈으로 (미리보기 링크·예전 주소 대비)
export default function NotFound() {
  return <Redirect href="/" />;
}
