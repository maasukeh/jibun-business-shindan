// ブラウザテスト・お試し版用の next/* 代替
export const useRouter = () => ({
  refresh: () => {
    (window as any).__refreshed = ((window as any).__refreshed || 0) + 1;
    window.dispatchEvent(new Event("demo-refresh"));
  },
  push: () => {},
});
export const usePathname = () => location.pathname;
export default function Link(props: any) {
  return <a {...props} />;
}
