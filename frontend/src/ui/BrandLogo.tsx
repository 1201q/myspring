type Props = {
  className?: string;
};

/** On동네 심볼 로고 (개업 민트 원 · 폐업 오렌지 링, 테마·색약 팔레트 자동 연동). */
export default function BrandLogo({ className }: Props) {
  return (
    <svg
      className={className}
      viewBox="0 0 20 14"
      role="img"
      aria-label="On동네"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <circle cx="6.15" cy="7" r="6" fill="var(--open)" />
      <circle cx="13.85" cy="7" r="4.925" stroke="var(--close)" strokeWidth="2.15" />
    </svg>
  );
}
