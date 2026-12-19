import type { SVGProps } from 'react';

export type IconName =
  | 'home'
  | 'inbox'
  | 'orders'
  | 'price'
  | 'backup'
  | 'plus'
  | 'close'
  | 'search'
  | 'trash'
  | 'edit'
  | 'pin'
  | 'check'
  | 'clock'
  | 'external'
  | 'refresh'
  | 'up'
  | 'down'
  | 'copy'
  | 'upload'
  | 'download'
  | 'globe'
  | 'menu'
  | 'alert'
  | 'chevronRight'
  | 'arrowLeft'
  | 'eye'
  | 'lock'
  | 'note';

const PATHS: Record<IconName, string[]> = {
  home: ['M3 10.5 12 3l9 7.5', 'M5 9.5V21h14V9.5', 'M9.5 21v-6h5v6'],
  inbox: ['M4 5h16v14H4z', 'M4 13h4l2 3h4l2-3h4'],
  orders: ['M7 3h10v18H7z', 'M10 8h4', 'M10 12h4', 'M10 16h4'],
  price: ['M4 5h16v14H4z', 'M4 10h16', 'M10 10v9', 'M13 14h4', 'M13 17h4'],
  backup: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 8v8', 'M8.5 12.5 12 16l3.5-3.5'],
  plus: ['M12 5v14', 'M5 12h14'],
  close: ['M6 6l12 12', 'M18 6 6 18'],
  search: ['M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', 'M20 20l-4-4'],
  trash: ['M4 7h16', 'M9 7V4h6v3', 'M6 7l1 13h10l1-13', 'M10 11v6', 'M14 11v6'],
  edit: ['M4 20h4L20 8l-4-4L4 16z', 'M13.5 6.5l4 4'],
  pin: ['M12 17v5', 'M8 3h8l-1 7 3 3H6l3-3z'],
  check: ['M5 12.5l4.5 4.5L19 7'],
  clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7v5l3.5 2'],
  external: ['M14 4h6v6', 'M20 4 10 14', 'M18 14v5H5V6h5'],
  refresh: ['M20 11a8 8 0 0 0-14.5-4', 'M4 4v4h4', 'M4 13a8 8 0 0 0 14.5 4', 'M20 20v-4h-4'],
  up: ['M6 14l6-6 6 6'],
  down: ['M6 10l6 6 6-6'],
  copy: ['M9 9h11v11H9z', 'M5 15H4V4h11v1'],
  upload: ['M12 20V6', 'M6.5 11.5 12 6l5.5 5.5'],
  download: ['M12 4v14', 'M6.5 12.5 12 18l5.5-5.5'],
  globe: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M3 12h18', 'M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z'],
  menu: ['M4 7h16', 'M4 12h16', 'M4 17h16'],
  alert: ['M12 4 3 20h18z', 'M12 10v4', 'M12 17h.01'],
  chevronRight: ['M9 6l6 6-6 6'],
  arrowLeft: ['M19 12H5', 'M11 6l-6 6 6 6'],
  eye: ['M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'],
  lock: ['M6 11h12v9H6z', 'M8.5 11V8a3.5 3.5 0 0 1 7 0v3'],
  note: ['M5 4h14v16H5z', 'M8 9h8', 'M8 13h8', 'M8 17h5'],
};

interface IconProps extends SVGProps<SVGSVGElement> {
  name: IconName;
  size?: number;
}

export function Icon({ name, size = 18, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {PATHS[name].map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
