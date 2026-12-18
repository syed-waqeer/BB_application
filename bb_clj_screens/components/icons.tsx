// Inline SVG icons. All decorative (aria-hidden); the controls that use them carry their own accessible names.
type P = { size?: number; className?: string };
const svg = (size: number, className: string | undefined, children: React.ReactNode, vb = "0 0 24 24") => (
  <svg width={size} height={size} viewBox={vb} fill="none" stroke="currentColor" strokeWidth={1.8}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" className={className}>
    {children}
  </svg>
);

export const Tick = ({ size = 16, className }: P) => svg(size, className, <path d="M4 12.5l5 5L20 6.5" />);
export const Pencil = ({ size = 16, className }: P) => svg(size, className, <><path d="M4 20h16" /><path d="M14.5 5.5l3 3L9 17H6v-3z" /></>);
export const ChevronRight = ({ size = 16, className }: P) => svg(size, className, <path d="M9 5l7 7-7 7" />);
export const ChevronLeft = ({ size = 16, className }: P) => svg(size, className, <path d="M15 5l-7 7 7 7" />);
export const ChevronDown = ({ size = 16, className }: P) => svg(size, className, <path d="M5 9l7 7 7-7" />);
export const Search = ({ size = 20, className }: P) => svg(size, className, <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>);
export const User = ({ size = 20, className }: P) => svg(size, className, <><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4.5 4.5-6.5 8-6.5s7 2 8 6.5z" /></>);
export const Bell = ({ size = 18, className }: P) => svg(size, className, <><path d="M6 17V11a6 6 0 0112 0v6l1.5 1.5h-15z" /><path d="M10 20.5a2 2 0 004 0" /></>);
export const Info = ({ size = 14, className }: P) => svg(size, className, <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.5" /></>);
export const Plus = ({ size = 18, className }: P) => svg(size, className, <path d="M12 5v14M5 12h14" />);
export const Minus = ({ size = 18, className }: P) => svg(size, className, <path d="M5 12h14" />);
export const Close = ({ size = 20, className }: P) => svg(size, className, <path d="M6 6l12 12M18 6L6 18" />);
export const Alert = ({ size = 14, className }: P) => svg(size, className, <><circle cx="12" cy="12" r="9" /><path d="M12 7v6M12 16.5v.5" /></>);
export const Gift = ({ size = 16, className }: P) => svg(size, className, <><path d="M7 4h10v16H7z" /><path d="M10 9h4" /><circle cx="12" cy="14" r="1.5" /></>);
export const Compare = ({ size = 20, className }: P) => svg(size, className, <><rect x="2.5" y="6" width="7" height="5" rx="1" /><rect x="14.5" y="6" width="7" height="5" rx="1" /><path d="M6 14v3M18 14v3M10 17h4" /></>);
export const Features = ({ size = 18, className }: P) => svg(size, className, <><circle cx="12" cy="7" r="3.5" /><circle cx="7" cy="15" r="3.5" /><circle cx="17" cy="15" r="3.5" /></>);
export const Chat = ({ size = 24, className }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={className}>
    <path fill="currentColor" d="M4 4h16a1 1 0 011 1v11a1 1 0 01-1 1H8l-4 3.5V5a1 1 0 011-1zm3 5v1.6h10V9zm0 3.4V14h7v-1.6z" />
  </svg>
);
export const AppIcon = ({ size = 14, className }: P) => (
  // ASSUMED: generic app glyph (Webex/analytics logos are not in the captured image set)
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={className}>
    <circle cx="9" cy="12" r="6" fill="#00bceb" opacity="0.85" />
    <circle cx="15" cy="12" r="6" fill="#6a4cff" opacity="0.75" />
  </svg>
);
