import './globals.css';
export const metadata = { title: '운영안내서 전자책', description: '운영안내서 PDF를 책장처럼 넘겨 보는 전자책으로 만들어 부모님께 QR로 전해요.' };
export const viewport = { width: 'device-width', initialScale: 1 };
export default function RootLayout({ children }) {
  return (<html lang="ko"><body>{children}</body></html>);
}
