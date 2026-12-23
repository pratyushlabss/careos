/**
 * Icons from the Figma style sheet (2:45): 24 px, 2 px stroke, round caps and joins.
 * Paths copied from the exported SVGs in public/icons/. They take currentColor so they follow tokens.
 */
const PATHS = {
  home: ["M4 11L12 4L20 11V20H15V14H9V20H4V11Z"],
  upload: ["M12 16V4M17 9L12 4L7 9M4 16V20H20V16"],
  trends: ["M4 4V20H20M7 15L11 10L14 13L19 6"],
  ask: ["M4 5H20V16H11L6 20V16H4V5Z"],
  more: ["M4 7H20M4 12H20M4 17H20"],
  check: ["M5 12L10 17L19 7"],
  alert: ["M12 10V14M12 17V17.5M12 4L21 20H3L12 4Z"],
  high: ["M12 20V5M18 11L12 5L6 11"],
  next: ["M9 5L16 12L9 19"],
  back: ["M15 5L8 12L15 19"],
  calendar: ["M4 10H20M8 3V7M16 3V7M4 6H20V20H4V6Z"],
  pill: [
    "M9 9L15 15M10.5 19.5C9.70435 20.2957 8.62522 20.7426 7.5 20.7426C6.37478 20.7426 5.29565 20.2957 4.5 19.5C3.70435 18.7044 3.25736 17.6252 3.25736 16.5C3.25736 15.3748 3.70435 14.2956 4.5 13.5L13.5 4.5C14.2956 3.70435 15.3748 3.25736 16.5 3.25736C17.6252 3.25736 18.7044 3.70435 19.5 4.5C20.2957 5.29565 20.7426 6.37478 20.7426 7.5C20.7426 8.62522 20.2957 9.70435 19.5 10.5L10.5 19.5Z",
  ],
  share: ["M4 12V20H20V12M12 15V4M16 8L12 4L8 8"],
  file: ["M19 8L14 3H6V21H19V8ZM14 3V8H19M9 13H16M9 17H14"],
  camera: [
    "M4 8H8L10 5H14L16 8H20V19H4V8Z",
    "M15.5 13C15.5 14.933 13.933 16.5 12 16.5C10.067 16.5 8.5 14.933 8.5 13C8.5 11.067 10.067 9.5 12 9.5C13.933 9.5 15.5 11.067 15.5 13Z",
  ],
  lock: [
    "M8 11V8C8 6.93913 8.42143 5.92172 9.17157 5.17157C9.92172 4.42143 10.9391 4 12 4C13.0609 4 14.0783 4.42143 14.8284 5.17157C15.5786 5.92172 16 6.93913 16 8V11M6 11H18V20H6V11Z",
  ],
  "out-of-range": ["M12 8V13M12 16V16.5M8 3H16L21 8V16L16 21H8L3 16V8L8 3Z"],
  // Added for app needs, drawn in the same style.
  low: ["M12 4V19M6 13L12 19L18 13"],
  close: ["M6 6L18 18M18 6L6 18"],
  plus: ["M12 5V19M5 12H19"],
  heart: ["M12 20S4 15 4 9.5C4 7 6 5 8.5 5C10 5 11.3 5.8 12 7C12.7 5.8 14 5 15.5 5C18 5 20 7 20 9.5C20 15 12 20 12 20Z"],
  people: ["M9 11A3 3 0 1 0 9 5A3 3 0 0 0 9 11ZM3 20C3 16.7 5.7 14 9 14C12.3 14 15 16.7 15 20M16 11A2.5 2.5 0 1 0 16 6M17 14C19.2 14.4 21 16.4 21 19"],
  link: ["M10 14L14 10M8.5 11.5L6.5 13.5C5.1 14.9 5.1 17.1 6.5 18.5S10.1 19.9 11.5 18.5L13.5 16.5M10.5 7.5L12.5 5.5C13.9 4.1 16.1 4.1 17.5 5.5S18.9 9.1 17.5 10.5L15.5 12.5"],
  copy: ["M9 9H19V19H9V9ZM5 15V5H15"],
  trash: ["M5 7H19M10 11V17M14 11V17M6 7L7 20H17L18 7M9 7V4H15V7"],
  download: ["M12 4V16M7 11L12 16L17 11M4 20H20"],
  send: ["M4 12L20 4L14 20L11 13L4 12Z"],
  signout: ["M14 4H20V20H14M10 8L6 12L10 16M6 12H16"],
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24, className, title }: { name: IconName; size?: number; className?: string; title?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${className ?? ""}`}
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
    >
      {title ? <title>{title}</title> : null}
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
