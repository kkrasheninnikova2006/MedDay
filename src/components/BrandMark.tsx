interface BrandMarkProps {
  size?: number;
  className?: string;
}

/** Знак MedDay: солнце над линией горизонта — «день», а не медицинский крест. */
export default function BrandMark({ size = 32, className }: BrandMarkProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <rect className="brand-mark__tile" width="32" height="32" rx="9" />
      <path className="brand-mark__horizon" d="M8.5 22.5h15" />
      <path className="brand-mark__sun" d="M11 22.5a5 5 0 0 1 10 0Z" />
      <path className="brand-mark__rays" d="M16 9.5v3M9.8 12.6l2.1 2.1M22.2 12.6l-2.1 2.1" />
    </svg>
  );
}
