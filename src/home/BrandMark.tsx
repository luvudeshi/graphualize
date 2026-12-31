/** The app's mark: three points joined, one in each of the figure inks. */
export const BrandMark = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 26 26" className="gz-home-mark" aria-hidden="true">
    <path d="M5 6.5L21 9.5L11.5 21Z" className="gz-home-mark-edges" />
    <circle cx="5" cy="6.5" r="3.6" data-ink="red" />
    <circle cx="21" cy="9.5" r="3.6" data-ink="blue" />
    <circle cx="11.5" cy="21" r="3.6" data-ink="yellow" />
  </svg>
)
