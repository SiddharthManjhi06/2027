import type { ReactNode, SVGProps } from 'react';

export type IconName =
  | 'today'
  | 'goals'
  | 'calendar'
  | 'habits'
  | 'year'
  | 'moon'
  | 'sun'
  | 'plus'
  | 'close'
  | 'check'
  | 'star'
  | 'trash'
  | 'play'
  | 'pause'
  | 'reset'
  | 'drop'
  | 'activity'
  | 'target'
  | 'pencil'
  | 'arrow'
  | 'spark'
  | 'clock'
  | 'gift'
  | 'receipt'
  | 'chevron'
  | 'book'
  | 'leaf'
  | 'bed'
  | 'pen'
  | 'phone'
  | 'flame'
  | 'search'
  | 'archive'
  | 'print'
  | 'routine'
  | 'insights'
  | 'settings'
  | 'bell'
  | 'download'
  | 'upload'
  | 'flask';

const shapes: Record<IconName, ReactNode> = {
  today: (
    <>
      <path d="M3 19h18" />
      <path d="M6.5 19a5.5 5.5 0 0 1 11 0" />
      <path d="M12 4.5V7" />
      <path d="M5.2 9l1.6 1.6" />
      <path d="M18.8 9l-1.6 1.6" />
    </>
  ),
  goals: (
    <>
      <path d="M6 21V4" />
      <path d="M6 5c3.8-2.3 7.6 2.2 12 .2v8.4c-4.4 2-8.2-2.5-12-.2" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </>
  ),
  habits: (
    <>
      <path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.4" />
      <path d="M4 20v-4.6h4.6" />
      <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.6" />
      <path d="M20 4v4.6h-4.6" />
    </>
  ),
  year: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <path d="M3.5 9.5h17M9 9.5v10M15 9.5v10M3.5 14.5h17" />
    </>
  ),
  moon: <path d="M20.5 14.8A8.6 8.6 0 0 1 9.2 3.5a8.6 8.6 0 1 0 11.3 11.3Z" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M18.5 5.5l-1.6 1.6M7.1 16.9l-1.6 1.6" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M4.5 12.5l5 5 10-11" />,
  star: <path d="M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8L12 3.6Z" />,
  trash: (
    <>
      <path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.8 12.2h9.4L17.5 7" />
      <path d="M10 11v4.5M14 11v4.5" />
    </>
  ),
  play: <path d="M8 5.5l10.5 6.5L8 18.5v-13Z" />,
  pause: <path d="M8.5 5.5v13M15.5 5.5v13" />,
  reset: (
    <>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5L4.5 8.8" />
      <path d="M4.5 4.5v4.5H9" />
    </>
  ),
  drop: <path d="M12 3.2c3.2 3.4 5.8 6.6 5.8 9.8a5.8 5.8 0 0 1-11.6 0c0-3.2 2.6-6.4 5.8-9.8Z" />,
  activity: <path d="M3 12.5h4l2.5-6 4 12 2.5-6H21" />,
  target: (
    <>
      <circle cx="12" cy="12" r="8.2" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="0.7" fill="currentColor" stroke="none" />
    </>
  ),
  pencil: (
    <>
      <path d="M4 20l1-4.2L16.6 4.2a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.2 19 4 20Z" />
      <path d="M14.5 6.3l3.2 3.2" />
    </>
  ),
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  spark: <path d="M12 3l1.9 5.4L19.3 10l-5.4 1.9L12 17.3l-1.9-5.4L4.7 10l5.4-1.6L12 3Z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 7.5V12l3 2" />
    </>
  ),
  gift: (
    <>
      <path d="M4.5 10.2h15v9.3a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1v-9.3Z" />
      <path d="M3.5 6.8h17v3.4h-17zM12 6.8v13.7" />
      <path d="M12 6.8C10.8 4.2 7.2 4.2 7.2 6.2c0 1.4 2.7.9 4.8.6ZM12 6.8c1.2-2.6 4.8-2.6 4.8-.6 0 1.4-2.7.9-4.8.6Z" />
    </>
  ),
  receipt: (
    <>
      <path d="M6 3.5h12v17.2l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5V3.5Z" />
      <path d="M9 8.2h6M9 11.7h6M9 15.2h3.5" />
    </>
  ),
  chevron: <path d="M9 5.5l6.5 6.5L9 18.5" />,
  book: (
    <>
      <path d="M4 5.5c2.8-1 5.4-.7 8 .9 2.6-1.6 5.2-1.9 8-.9v12.6c-2.8-1-5.4-.7-8 .9-2.6-1.6-5.2-1.9-8-.9V5.5Z" />
      <path d="M12 6.4v12.6" />
    </>
  ),
  leaf: (
    <>
      <path d="M5 19c0-8 5-13 14-14 .6 8.6-4.4 14.4-12.4 14.4" />
      <path d="M5 19c2.4-4.2 5.8-7.4 9.6-9.4" />
    </>
  ),
  bed: (
    <>
      <path d="M3.5 18.5v-9M3.5 14h17v4.5M3.5 14c0-2 1.4-3 3.4-3h4.2v3M14 11h3.2c2 0 3.3 1.2 3.3 3" />
      <path d="M7 8.2h2.2" />
    </>
  ),
  pen: (
    <>
      <path d="M4 20l1-4.2L16.6 4.2a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.2 19 4 20Z" />
      <path d="M14.5 6.3l3.2 3.2" />
    </>
  ),
  phone: (
    <>
      <rect x="6.5" y="2.8" width="11" height="18.4" rx="2.6" />
      <path d="M10.5 18.2h3" />
    </>
  ),
  flame: <path d="M12 3.2c.7 3.2 4.8 5 4.8 9.6a4.8 4.8 0 0 1-9.6 0c0-1.9.9-3.4 2-4.6.2 1.5.8 2.4 1.6 2.8-.2-2.8.2-5.4 1.2-7.8Z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.2 4.2" />
    </>
  ),
  archive: (
    <>
      <rect x="3.5" y="4.5" width="17" height="4.4" rx="1.2" />
      <path d="M5 8.9v9.4a1.4 1.4 0 0 0 1.4 1.4h11.2a1.4 1.4 0 0 0 1.4-1.4V8.9M9.8 13h4.4" />
    </>
  ),
  print: (
    <>
      <path d="M7 9V4h10v5M7 17.5H4.8A1.3 1.3 0 0 1 3.5 16v-5.2A1.3 1.3 0 0 1 4.8 9.5h14.4a1.3 1.3 0 0 1 1.3 1.3V16a1.3 1.3 0 0 1-1.3 1.5H17" />
      <rect x="7" y="14" width="10" height="6" rx="1" />
    </>
  ),
  routine: (
    <>
      <path d="M9.5 6.5h10M9.5 12h10M9.5 17.5h10" />
      <path d="M4 6.5l1.3 1.3L7.6 5.4M4 12l1.3 1.3 2.3-2.4M4 17.5l1.3 1.3 2.3-2.4" />
    </>
  ),
  insights: (
    <>
      <path d="M4 20h16" />
      <path d="M7 20v-7M12 20V6M17 20v-10" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
      <circle cx="15" cy="7" r="2" />
      <circle cx="9" cy="12" r="2" />
      <circle cx="17" cy="17" r="2" />
    </>
  ),
  bell: (
    <>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5Z" />
      <path d="M10 20.2a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v11M7.5 10.8L12 15.3l4.5-4.5" />
      <path d="M4.5 19.5h15" />
    </>
  ),
  upload: (
    <>
      <path d="M12 15.5v-11M7.5 8.7L12 4.2l4.5 4.5" />
      <path d="M4.5 19.5h15" />
    </>
  ),
  flask: (
    <>
      <path d="M9 3.5h6M10 3.5v6L5 18.2a1.8 1.8 0 0 0 1.6 2.6h10.8a1.8 1.8 0 0 0 1.6-2.6L14 9.5v-6" />
      <path d="M7.6 15h8.8" />
    </>
  ),
};

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 20, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {shapes[name]}
    </svg>
  );
}
