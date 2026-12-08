export function PalmIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M16 30c0-7 .5-12 0-17" />
      <path d="M16 13c-2-4-6-6-11-5 3 1 5 3 6 6" />
      <path d="M16 13c2-4 6-6 11-5-3 1-5 3-6 6" />
      <path d="M16 13c-1-4-1-8 2-11 0 3 1 5 3 7" />
      <path d="M16 13c-4-2-8-1-11 3 3-1 6-1 8 0" />
      <path d="M16 13c4-2 8-1 11 3-3-1-6-1-8 0" />
    </svg>
  );
}
