// The Quiz section's little drawings.
export const RobotIcon = ({ size = 28 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
    <rect x="15" y="2" width="2" height="5" fill="#18181b" />
    <circle cx="16" cy="3" r="2.2" fill="#ff4fa3" />
    <rect x="5" y="7" width="22" height="17" rx="6" fill="#3b82f6" />
    <rect x="9" y="11" width="14" height="8" rx="4" fill="#fff" />
    <circle cx="13" cy="15" r="2" fill="#18181b" />
    <circle cx="19" cy="15" r="2" fill="#18181b" />
    <rect x="2" y="12" width="3" height="6" rx="1.5" fill="#3b82f6" />
    <rect x="27" y="12" width="3" height="6" rx="1.5" fill="#3b82f6" />
    <rect x="10" y="25" width="12" height="4" rx="2" fill="#2563eb" />
  </svg>
);

export const HandIcon = ({ size = 28 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
    <circle cx="16" cy="11" r="9" fill="none" stroke="#3b82f6" strokeWidth="2.5" />
    <path d="m11.5 11 3 3 6-6" fill="none" stroke="#3b82f6" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M14 30v-9a2 2 0 0 1 4 0v4l5 1.2c1.6.4 2.4 1.8 2 3.4L24.5 31" fill="#ffd23f" stroke="#18181b" strokeWidth="1.6" strokeLinejoin="round" />
  </svg>
);

export const DumbbellIcon = ({ size = 28, color = "#e03e3e" }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
    <g transform="rotate(-35 16 16)">
      <rect x="3" y="10" width="5" height="12" rx="2" fill={color} />
      <rect x="8" y="12" width="3" height="8" rx="1" fill={color} />
      <rect x="24" y="10" width="5" height="12" rx="2" fill={color} />
      <rect x="21" y="12" width="3" height="8" rx="1" fill={color} />
      <rect x="11" y="14.5" width="10" height="3" fill="#18181b" />
    </g>
  </svg>
);

export const ShuffleIcon = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#18181b" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 7h3c4 0 6 10 10 10h5M18 14l3 3-3 3M3 17h3c1.6 0 2.8-1.6 3.8-3.4M14.2 9.4C15 8 16 7 17 7h4M18 4l3 3-3 3" />
  </svg>
);

export const TargetIcon = ({ size = 16, color = "#fff" }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2.4" aria-hidden>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="12" cy="12" r=".8" fill={color} />
  </svg>
);

export const PlayIcon = ({ size = 14, color = "#fff" }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
    <path d="M7 4.5v15l12.5-7.5z" fill={color} />
  </svg>
);

export const ClockIcon = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
    <circle cx="12" cy="13" r="8" />
    <path d="M12 9v4l2.5 2M9 2.5h6" />
  </svg>
);

// Two fanned cards: a subject's folder.
export function Deck({ back, front, label, size = 1 }: { back: string; front: string; label: React.ReactNode; size?: number }) {
  return (
    <span className="relative block" style={{ width: 150 * size, height: 124 * size }} aria-hidden>
      <i className="absolute rounded-xl shadow-[inset_0_-6px_0_rgba(0,0,0,.14),0_6px_14px_rgba(0,0,0,.18)] transition-transform group-hover:-rotate-[16deg]" style={{ left: 14 * size, top: 2 * size, width: 92 * size, height: 116 * size, background: back, transform: "rotate(-12deg)" }} />
      <i
        className="absolute flex items-end rounded-xl p-2.5 not-italic shadow-[inset_0_-6px_0_rgba(0,0,0,.14),0_6px_14px_rgba(0,0,0,.18)] transition-transform group-hover:rotate-[10deg]"
        style={{ left: 46 * size, top: 6 * size, width: 92 * size, height: 116 * size, background: front, transform: "rotate(6deg)", fontSize: 17 * size }}
      >
        {label}
      </i>
    </span>
  );
}
