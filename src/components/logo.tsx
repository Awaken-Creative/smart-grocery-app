export function Logo({ withTagline = false }: { withTagline?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 40 40" className="h-9 w-9" aria-hidden>
        <rect width="40" height="40" rx="10" fill="var(--brand)" />
        <path d="M8.5 11.5h3.2l2.4 10.2h12.6l2.6-7.4H13.3" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M16.6 17.6l2.3 2 4.4-3.9" fill="none" stroke="#bfe8cf" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="16.4" cy="27" r="1.9" fill="#fff" />
        <circle cx="25" cy="27" r="1.9" fill="#fff" />
      </svg>
      <div className="leading-tight">
        <div className="text-xl font-bold tracking-tight">Cartwise</div>
        {withTagline && <div className="text-xs text-muted">Intelligent grocery shopping</div>}
      </div>
    </div>
  );
}
