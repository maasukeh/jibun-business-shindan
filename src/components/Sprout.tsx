// 成長をイメージした若葉のモチーフ（線画・装飾用）
export function Sprout({ size = 64, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={className} focusable="false">
      <path d="M32 58V30" stroke="#6f8f78" strokeWidth="2.5" strokeLinecap="round" fill="none" />
      <path d="M32 34C32 22 22 14 10 14c0 12 9 20 22 20z" fill="#cfe0d2" stroke="#6f8f78" strokeWidth="2" />
      <path d="M32 30c0-11 9-19 22-19 0 12-9 19-22 19z" fill="#f3e1de" stroke="#b98f87" strokeWidth="2" />
      <path d="M18 58h28" stroke="#d9c9b0" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

export function LeafDivider() {
  return (
    <div aria-hidden="true" style={{ display: "flex", justifyContent: "center", margin: "28px 0" }}>
      <svg width="120" height="16" viewBox="0 0 120 16">
        <path d="M0 8h48M72 8h48" stroke="#d9c9b0" strokeWidth="1.5" />
        <path d="M60 2c-6 0-9 3-9 6 6 0 9-3 9-6zM60 2c6 0 9 3 9 6-6 0-9-3-9-6z" fill="#cfe0d2" stroke="#8aa892" />
      </svg>
    </div>
  );
}
