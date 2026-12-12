/** The app mark: the month's money strip with a "today" tick (same drawing as the app icon). */
export default function BrandMark({ size = 32, className = '' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 1024 1024" className={className} aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="brandmark-pill">
          <rect x="162" y="472" width="700" height="150" rx="75" />
        </clipPath>
      </defs>
      <rect width="1024" height="1024" rx="232" fill="#172026" />
      <rect x="162" y="472" width="700" height="150" rx="75" fill="#2B3631" />
      <g clipPath="url(#brandmark-pill)">
        <rect x="162" y="472" width="198" height="150" fill="#EA620C" />
        <rect x="372" y="472" width="107" height="150" fill="#5E9A35" />
        <rect x="491" y="472" width="65" height="150" fill="#2D7FB8" />
      </g>
      <rect x="613" y="362" width="22" height="300" rx="11" fill="#F4F5F2" />
    </svg>
  )
}
