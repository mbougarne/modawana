import type { SVGProps } from 'react';

// Line icons: 24px grid, 1.8px stroke, round caps, currentColor. Add new ones in the same style.
const PATHS = {
  generate: <path d="M20 7v5h-5M4 17v-5h5M6 8a7 7 0 0 1 11-2l3 3M4 15l3 3a7 7 0 0 0 11-2" />,
  up: <path d="m6 14 6-6 6 6" />,
  down: <path d="m6 10 6 6 6-6" />,
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </>
  ),
  moon: <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  github: (
    <path d="M9 19c-4 1.5-4-2-6-2.5M15 21v-3.5a3 3 0 0 0-.9-2.4c3-.3 6-1.4 6-6.5a5 5 0 0 0-1.4-3.5 4.7 4.7 0 0 0-.1-3.5s-1.1-.3-3.6 1.4a12 12 0 0 0-6.4 0C6.1 1.3 5 1.6 5 1.6a4.7 4.7 0 0 0-.1 3.5A5 5 0 0 0 3.5 8.6c0 5 3 6.2 6 6.5a3 3 0 0 0-.9 2.4V21" />
  ),
  linkedin: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d="M8 10v7M8 7v.01M12 17v-4a2 2 0 0 1 4 0v4M12 10v7" />
    </>
  ),
  rss: (
    <>
      <path d="M5 11a8 8 0 0 1 8 8M5 5a14 14 0 0 1 14 14" />
      <circle cx="6" cy="18" r="1" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  upload: <path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />,
  eye: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  bold: <path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" />,
  italic: <path d="M14 5h-4M14 19h-4M14 5l-4 14" />,
  strike: (
    <path d="M5 12h14M16 7.5C15.4 5.6 13.9 5 12 5c-2.2 0-4 1.1-4 3 0 1.3.8 2.2 2.2 2.8M8 16.5c.6 1.8 2.1 2.5 4 2.5 2.2 0 4-1.1 4-3 0-.7-.2-1.3-.6-1.8" />
  ),
  code: <path d="m9 8-4 4 4 4M15 8l4 4-4 4" />,
  codeblock: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="m10 10-2 2 2 2M14 10l2 2-2 2" />
    </>
  ),
  link: (
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  ),
  quote: <path d="M7 7h4v4c0 3-1.5 5-4 6M14 7h4v4c0 3-1.5 5-4 6" />,
  ul: (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <circle cx="4.5" cy="6" r="1" />
      <circle cx="4.5" cy="12" r="1" />
      <circle cx="4.5" cy="18" r="1" />
    </>
  ),
  ol: (
    <path d="M10 6h10M10 12h10M10 18h10M4 5l1.5-1V9M3.5 14.5a1.5 1.5 0 0 1 3 .5c0 1-3 2.5-3 3.5h3" />
  ),
  table: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M3 15h18M9 4v16M15 4v16" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="m21 16-5-5-9 9" />
    </>
  ),
  video: (
    <>
      <rect x="3" y="5" width="13" height="14" rx="2" />
      <path d="m16 10 5-3v10l-5-3z" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  page: <path d="M5 3h10l4 4v14H5zM14 3v5h5M8 12h8m-8 4h6" />,
  folder: <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9H3z" />,
  tag: (
    <>
      <path d="M3 4h8l10 10-7 7L3 10z" />
      <circle cx="7.5" cy="8.5" r="1" />
    </>
  ),
  settings: (
    <>
      <path d="M5 6h14M5 12h14M5 18h14" />
      <path d="M9 4v4M15 10v4M9 16v4" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20v-2a7 7 0 0 1 14 0v2z" />
    </>
  ),
  plug: <path d="M9 3v5m6-5v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4" />,
  hr: <path d="M4 12h16" />,
  split: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M12 4v16" />
    </>
  ),
  trash: <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  home: <path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z" />,
  article: <path d="M6 4h9l3 3v13H6zM9 9h6M9 13h6M9 17h4" />,
  learn: <path d="M3 9l9-4 9 4-9 4-9-4Zm4 2v5c3 2 7 2 10 0v-5" />,
  palette: (
    <path d="M12 4a8 8 0 1 0 0 16c1.1 0 1.6-.8 1.6-1.6 0-1.2-1-1.5-1-2.6 0-.9.7-1.6 1.6-1.6H16a4 4 0 0 0 4-4C20 6.9 16.4 4 12 4Z" />
  ),
  builder: <path d="M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z" />,
  translate: <path d="M4 6h9M8.5 4v2M6 6c1 4 4 6 6 7M11 6c-1 4-4 7-7 8M13 20l4-9 4 9M14.5 17h5" />,
  bag: <path d="M5 8h14l-1 12H6L5 8ZM9 8V6.5a3 3 0 0 1 6 0V8" />,
  forms: <path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" />,
  calendar: <path d="M4 6h16v14H4zM8 3v5M16 3v5M4 10h16" />,
  chart: <path d="M4 19h16M7 16v-5M12 16V8M17 16v-8" />,
  share: (
    <path d="M17 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM7 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm10 7a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM9.6 13.5l4.8 3M14.4 6.5l-4.8 3" />
  ),
  sparkle: (
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" />
  ),
  shield: <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3Z" />,
  key: <path d="M14 10a4 4 0 1 1-1.2-2.9L21 15v3h-3v-2h-2v-2l-2.2-2.2" />,
  transfer: <path d="M7 7h12l-3-3M17 17H5l3 3" />,
  layout: <path d="M4 4h16v16H4zM4 10h16M10 10v10" />,
  chevron: <path d="m9 6 6 6-6 6" />,
  external: <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />,
  logout: <path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  alert: <path d="M12 4 2.5 20h19L12 4Zm0 6v4m0 3h.01" />,
  mail: <path d="M4 6h16v12H4zM4 7l8 6 8-6" />,
  globe: (
    <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c2.5 2.7 3.5 5.7 3.5 9s-1 6.3-3.5 9c-2.5-2.7-3.5-5.7-3.5-9s1-6.3 3.5-9Z" />
  ),
  sun: (
    <path d="M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  ),
  updown: <path d="m7 10 5-5 5 5M7 14l5 5 5-5" />,
  arrowUp: <path d="M12 19V5M6 11l6-6 6 6" />,
  arrowDown: <path d="M12 5v14M6 13l6 6 6-6" />,
  indent: <path d="M4 5h16M11 10h9M11 14h9M4 19h16M4 9l3 3-3 3" />,
  outdent: <path d="M4 5h16M11 10h9M11 14h9M4 19h16M7 9l-3 3 3 3" />,
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />,
  modeLight: (
    <path d="M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />
  ),
  modeDark: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />,
  modeSystem: <path d="M4 5h16v11H4zM9 20h6M12 16v4" />,
  tablet: <path d="M5 3h14v18H5zM12 18h.01" />,
  phone: <path d="M8 3h8v18H8zM12 18h.01" />,
  undo: <path d="m9 7-4 4 4 4m-4-4h9a5 5 0 0 1 0 10h-2" />,
  redo: <path d="m15 7 4 4-4 4m4-4h-9a5 5 0 0 0 0 10h2" />,
  copy: <path d="M8 8h12v12H8zM16 4H4v12" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  eyeOff: (
    <path d="M3 3l18 18M10.6 5.1A9.8 9.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  ),
  keyboard: <path d="M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10" />,
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 18,
  ...rest
}: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}
