import type { ReactNode } from 'react';

/**
 * In-repo icon set. One 24px grid, round caps and joins, 2.5px strokes.
 *  - Utility glyphs inherit `currentColor`.
 *  - Reward icons are flat multi-colour and take their colours from the design tokens.
 * Icons are decorative by default (aria-hidden); pass `title` when an icon stands alone.
 */
export interface IconProps {
  size?: number;
  className?: string;
  title?: string;
}

function Svg({
  size = 24,
  className,
  title,
  children,
  filled,
}: IconProps & { children: ReactNode; filled?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={'icon' + (className ? ' ' + className : '')}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

const glyph = (children: ReactNode) => (props: IconProps) => <Svg {...props}>{children}</Svg>;

/* ───────────── Utility glyphs (currentColor) ───────────── */

export const IconClose = glyph(<path d="M6 6l12 12M18 6L6 18" />);
export const IconBack = glyph(<path d="M20 12H5M11 5l-7 7 7 7" />);
export const IconChevronDown = glyph(<path d="M6 9.5l6 6 6-6" />);
export const IconArrowUp = glyph(<path d="M6 14.5l6-6 6 6" />);
export const IconArrowDown = glyph(<path d="M6 9.5l6 6 6-6" />);
export const IconArrowLeft = glyph(<path d="M14.5 6l-6 6 6 6" />);
export const IconArrowRight = glyph(<path d="M9.5 6l6 6-6 6" />);
export const IconPlus = glyph(<path d="M12 5v14M5 12h14" />);
export const IconCheck = glyph(<path d="M5 12.5l4.5 4.5L19 7.5" />);

export function IconGear(props: IconProps) {
  return (
    <Svg {...props} filled>
      <path
        fillRule="evenodd"
        stroke="currentColor"
        strokeWidth={1.4}
        d="M9.99 4.67L10.28 2.15L13.72 2.15L14.01 4.67L15.77 5.40L17.75 3.82L20.18 6.25L18.60 8.23L19.33 9.99L21.85 10.28L21.85 13.72L19.33 14.01L18.60 15.77L20.18 17.75L17.75 20.18L15.77 18.60L14.01 19.33L13.72 21.85L10.28 21.85L9.99 19.33L8.23 18.60L6.25 20.18L3.82 17.75L5.40 15.77L4.67 14.01L2.15 13.72L2.15 10.28L4.67 9.99L5.40 8.23L3.82 6.25L6.25 3.82L8.23 5.40ZM12 8.6a3.4 3.4 0 1 0 0 6.8a3.4 3.4 0 0 0 0-6.8Z"
      />
    </Svg>
  );
}

export const IconSpeaker = glyph(
  <>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18.3 6.3a8 8 0 0 1 0 11.4" />
  </>
);
/** Speech bubble: "read the question aloud". */
export const IconSpeech = glyph(
  <path d="M4.5 5h15a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H12l-4.5 4v-4h-3A1.5 1.5 0 0 1 3 14.5v-8A1.5 1.5 0 0 1 4.5 5zM8 9.5h8M8 12.5h5" />
);
export const IconSpeakerOff = glyph(
  <>
    <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
    <path d="M16 9.5l5 5M21 9.5l-5 5" />
  </>
);
const cameraBody = (
  <path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1z" />
);
export const IconCamera = glyph(
  <>
    {cameraBody}
    <circle cx="12" cy="13.5" r="3.3" />
  </>
);
export const IconCameraOff = glyph(
  <>
    {cameraBody}
    <path d="M4 4l16 17" />
  </>
);
export const IconSwitchCamera = glyph(
  <path d="M20 4v4h-4M4 10.5a8 8 0 0 1 14.5-3.6L20 8M4 20v-4h4M20 13.5a8 8 0 0 1-14.5 3.6L4 16" />
);
export const IconFullscreen = glyph(
  <path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />
);
export const IconFullscreenExit = glyph(
  <path d="M9 4v4a1 1 0 0 1-1 1H4M20 9h-4a1 1 0 0 1-1-1V4M15 20v-4a1 1 0 0 1 1-1h4M4 15h4a1 1 0 0 1 1 1v4" />
);
export function IconPlay(props: IconProps) {
  return (
    <Svg {...props} filled>
      <path d="M8 5.5v13l11-6.5z" stroke="currentColor" strokeWidth={2.5} />
    </Svg>
  );
}
export function IconSkip(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5.5 6v12l8.5-6z" fill="currentColor" />
      <path d="M18.5 6v12" />
    </Svg>
  );
}
export const IconLock = glyph(
  <>
    <rect x="5" y="10.5" width="14" height="9.5" rx="2.5" />
    <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
  </>
);
export const IconChart = glyph(<path d="M5 20v-8M12 20V5M19 20v-5" strokeWidth={3.2} />);
export const IconPencil = glyph(
  <path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8.5 19 4 20zM14.5 6.5l3 3" />
);
export const IconTrash = glyph(
  <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6.5 7l1 12a1.5 1.5 0 0 0 1.5 1.4h6a1.5 1.5 0 0 0 1.5-1.4l1-12M10 11v5.5M14 11v5.5" />
);
export const IconUser = glyph(
  <>
    <circle cx="12" cy="8" r="3.8" />
    <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
  </>
);
export const IconLogout = glyph(
  <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9" />
);
export const IconBulb = glyph(
  <path d="M9.5 17.5h5M10.5 20.5h3M12 3.5a6 6 0 0 0-3.6 10.8c.6.5 1 1.1 1.1 1.9h5c.1-.8.5-1.4 1.1-1.9A6 6 0 0 0 12 3.5z" />
);
/** Half the circle is filled: the 50/50 lifeline. */
export function IconFiftyFifty(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor" />
    </Svg>
  );
}
export const IconHand = glyph(
  <path d="M8 13V6a1.5 1.5 0 0 1 3 0v5M11 10.5v-6a1.5 1.5 0 0 1 3 0v6M14 10.5V6a1.5 1.5 0 0 1 3 0v8.5a6 6 0 0 1-6 6h-.8a5 5 0 0 1-4.2-2.3l-1.8-3.3a1.5 1.5 0 0 1 2.5-1.7L8 14" />
);
export const IconBody = glyph(
  <>
    <circle cx="12" cy="5" r="2.3" />
    <path d="M12 9v6M12 15l-3.5 5.5M12 15l3.5 5.5M12 10.5l-5.5-4M12 10.5l5.5-4" />
  </>
);
export const IconWheel = glyph(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="2" />
    <path d="M12 14v6.5M10.2 11.2L4 9.5M13.8 11.2L20 9.5" />
  </>
);
export function IconMusic(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M9 18V6l10-2v12" />
      <circle cx="6.5" cy="18" r="2.5" fill="currentColor" />
      <circle cx="16.5" cy="16" r="2.5" fill="currentColor" />
    </Svg>
  );
}
export const IconClock = glyph(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </>
);
export const IconHouse = glyph(<path d="M4 11.5l8-7 8 7M6 10v9.5h12V10M10 19.5v-5h4v5" />);
export const IconSword = glyph(<path d="M19.5 4.5h-4L7 13l4 4 8.5-8.5zM5.5 13.5l5 5M7 17l-3 3" />);
export const IconShirt = glyph(
  <path d="M8.5 4L4 6.5l-1.5 4L6 11.7V20h12v-8.3l3.5-1.2-1.5-4L15.5 4a3.5 3.5 0 0 1-7 0z" />
);
export const IconCar = glyph(
  <path d="M3 13l2-5.5A2 2 0 0 1 6.9 6h10.2a2 2 0 0 1 1.9 1.5l2 5.5v5.5H3zM7 15.5h.01M17 15.5h.01M5.5 18.5V20M18.5 18.5V20M3.5 12.5h17" />
);
export const IconPalette = glyph(
  <path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-.9 2-1.8 0-1.4-1-1.7-1-2.9 0-1 .8-1.8 2-1.8h2.2a3.3 3.3 0 0 0 3.3-3.3c0-4-3.8-7.2-8.5-7.2zM8 11h.01M11.5 7.6h.01M15.6 9.2h.01" />
);
export const IconRefresh = glyph(
  <path d="M20 5v5h-5M4 12a8 8 0 0 1 14.2-5L20 10M4 12a8 8 0 0 0 13.5 5.8" />
);
export const IconTv = glyph(
  <>
    <rect x="3" y="5" width="18" height="12" rx="2" />
    <path d="M8 20.5h8" />
  </>
);
export const IconInfo = glyph(
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5.5M12 7.6h.01" />
  </>
);
export const IconWarning = glyph(<path d="M12 4l9 15.5H3zM12 10v4.5M12 17.2h.01" />);
export const IconPin = glyph(
  <>
    <path d="M12 21s6.5-5.6 6.5-11a6.5 6.5 0 0 0-13 0c0 5.4 6.5 11 6.5 11z" />
    <circle cx="12" cy="10" r="2.3" />
  </>
);
export const IconGauge = glyph(<path d="M4.5 17a8.5 8.5 0 1 1 15 0M12 13.5l3.5-4.5" />);
export const IconCopy = glyph(
  <>
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </>
);
export const IconKey = glyph(
  <>
    <circle cx="8" cy="15.5" r="4" />
    <path d="M11 12.5L19.5 4M16 7.5l2.5 2.5" />
  </>
);
export const IconDrop = glyph(
  <path d="M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z" />
);
export const IconMoon = glyph(<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z" />);
export const IconBook = glyph(
  <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 21H20v-3" />
);
export const IconShield = glyph(<path d="M12 3.5l7.5 3v5.5c0 4.3-3.1 7.4-7.5 8.5-4.4-1.1-7.5-4.2-7.5-8.5V6.5z" />);

/** Three bars; `level` (1–3) of them are solid. Used for the question difficulty. */
export function IconLevel({ level = 1, ...props }: IconProps & { level?: number }) {
  return (
    <Svg {...props}>
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          d={`M${6 + i * 6} 19.5v-${4 + i * 5}`}
          strokeWidth={3.4}
          opacity={i < level ? 1 : 0.28}
        />
      ))}
    </Svg>
  );
}

/** A hand showing `count` raised fingers (1–4): the finger answer A–D. */
export function IconFingers({count=1,...props}:IconProps & {count?:number}){
 const raised=Math.max(1,Math.min(4,Math.floor(count)));
 return <Svg {...props}>{[{x:6.2,y:4.8},{x:10.2,y:2.2},{x:14.2,y:3.6},{x:18.2,y:6.2}].map(({x,y},i)=><rect key={i} x={x-1.7} y={i<raised?y:10.9} width="3.4" height={i<raised?15-y:5.6} rx="1.7" fill="#ffd39c" stroke="#9b5b35" strokeWidth=".85"/>)}<path d="M5.3 13.8 3.5 11.4C2.3 10.2.9 11.8 1.8 13.2l3.5 6.2c.8 1.5 2.4 2.2 4.1 2.2h7c2.4 0 4-1.9 4-4.1v-3.2c0-1.3-1-2.2-2.2-2.2H7.4Z" fill="#ffd39c" stroke="#9b5b35" strokeWidth=".9"/><path d="M7.7 16.5c1.6-.9 3.7-.7 4.9.7M8.2 20h7.6" stroke="#df9d67" strokeWidth=".8" fill="none"/></Svg>;
}

export type PoseName =
  | 'stand'
  | 'left'
  | 'right'
  | 'both'
  | 'cross'
  | 'clap'
  | 'leanLeft'
  | 'leanRight'
  | 'punch';

const POSE_ARMS: Record<PoseName, string> = {
  stand: 'M12 10l-4 4.5M12 10l4 4.5',
  // Drawn as a mirror, like the camera preview: the child's left arm is on the left.
  left: 'M12 10L7 5M12 10l4.5 4',
  right: 'M12 10l5-5M12 10l-4.5 4',
  both: 'M12 10L7 5M12 10l5-5',
  cross: 'M8.5 9l7 5M15.5 9l-7 5',
  clap: 'M12 10l5-1.6M12 12.4l5-4M19.6 5.2l.9-1.2M20.8 8.2l1.4-.3',
  leanLeft: 'M12 10l-5.2 1.2M12 10l5.2 1.2',
  leanRight: 'M12 10l-5.2 1.2M12 10l5.2 1.2',
  punch: 'M12 10h7.2M12 10l-3.4 2.6 1.6 2',
};

/** Stick figure striking a pose: whole-body answers, dance moves, tutorial steps. */
export function IconPose({ pose = 'stand', ...props }: IconProps & { pose?: PoseName }) {
  const lean = pose === 'leanLeft' ? -16 : pose === 'leanRight' ? 16 : 0;
  return (
    <Svg {...props}>
      <g transform={lean ? `rotate(${lean} 12 20)` : undefined}>
        <circle cx="12" cy="5" r="2.2" />
        <path d="M12 8.6V15M12 15l-3 5.5M12 15l3 5.5" />
        <path d={POSE_ARMS[pose]} />
        {pose === 'punch' && <circle cx="20" cy="10" r="1.3" fill="currentColor" />}
      </g>
    </Svg>
  );
}

/* ───────────── Reward icons (flat multi-colour) ───────────── */

function Art({ size = 24, className, title, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={'icon icon-art' + (className ? ' ' + className : '')}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}

export function IconFlame(props: IconProps) {
  return (
    <Art {...props}>
      <path
        d="M12.2 2.2c.5 3 2.5 4.7 4.2 6.8 1.5 1.8 2.4 3.6 2.4 5.9a6.8 6.8 0 0 1-13.6 0c0-1.9.7-3.5 1.8-4.8.4 1.3 1.2 2.1 2.1 2.4-.5-3.7.6-7.5 3.1-10.3z"
        fill="#ff8a1f"
      />
      <path
        d="M12 12.4c1.6 1.6 2.9 3 2.9 4.7a2.9 2.9 0 0 1-5.8 0c0-1.7 1.3-3.1 2.9-4.7z"
        fill="var(--yellow-500)"
      />
    </Art>
  );
}

export function IconCoin(props: IconProps) {
  return (
    <Art {...props}>
      <circle cx="12" cy="12" r="9" fill="var(--yellow-500)" stroke="var(--yellow-600)" strokeWidth="2" />
      <circle cx="12" cy="12" r="4.6" fill="var(--yellow-300)" stroke="var(--yellow-600)" strokeWidth="1.6" />
    </Art>
  );
}

export function IconStar({ dim, ...props }: IconProps & { dim?: boolean }) {
  return (
    <Art {...props}>
      <path
        d="M12 2.8l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1-5.4-2.9-5.4 2.9 1.1-6.1-4.5-4.3 6.1-.8z"
        fill={dim ? 'var(--line)' : 'var(--yellow-500)'}
        stroke={dim ? 'var(--line-strong)' : 'var(--yellow-600)'}
        strokeWidth="1.8"
      />
    </Art>
  );
}

export function IconBolt(props: IconProps) {
  return (
    <Art {...props}>
      <path
        d="M13.6 2.6L5 13.4h5.4l-1 8 8.6-11h-5.4z"
        fill="var(--yellow-500)"
        stroke="var(--yellow-600)"
        strokeWidth="1.8"
      />
    </Art>
  );
}

export function IconTrophy(props: IconProps) {
  return (
    <Art {...props}>
      <path
        d="M7 6H4.4v1.6A3.2 3.2 0 0 0 7.6 10.8M17 6h2.6v1.6a3.2 3.2 0 0 1-3.2 3.2"
        fill="none"
        stroke="var(--yellow-600)"
        strokeWidth="2"
      />
      <path d="M7 3.8h10v5.4a5 5 0 0 1-10 0z" fill="var(--yellow-500)" stroke="var(--yellow-600)" strokeWidth="1.8" />
      <path d="M12 14.4v3" stroke="var(--yellow-600)" strokeWidth="2.6" />
      <rect x="7.4" y="17.2" width="9.2" height="3.2" rx="1.2" fill="var(--yellow-600)" />
    </Art>
  );
}

export function IconTarget(props: IconProps) {
  return (
    <Art {...props}>
      <circle cx="12" cy="12" r="9" fill="var(--red-500)" />
      <circle cx="12" cy="12" r="5.8" fill="var(--surface)" />
      <circle cx="12" cy="12" r="2.6" fill="var(--red-500)" />
    </Art>
  );
}

export function IconHeart({ lost, ...props }: IconProps & { lost?: boolean }) {
  return (
    <Art {...props}>
      <path
        d="M12 20.4S3.6 15.3 3.6 9.3A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 8.4 2.5c0 6-8.4 11.1-8.4 11.1z"
        fill={lost ? 'var(--line)' : 'var(--red-500)'}
        stroke={lost ? 'var(--line-strong)' : 'var(--red-700)'}
        strokeWidth="1.8"
      />
    </Art>
  );
}

export function IconRunner(props: IconProps) {
  return (
    <Art {...props}>
      <circle cx="15.4" cy="4.6" r="2.4" fill="var(--green-600)" />
      <path
        d="M13.6 8.6l-3 4.6 3.6 2.4-1 5M13.6 8.6L9 9.6l-2 2.6M13.8 9.2l3.2 2.4 2.6-.6M10.6 13.2l-2.4 4-3.6.4"
        fill="none"
        stroke="var(--green-600)"
        strokeWidth="2.6"
      />
    </Art>
  );
}

/** Friendly boss blob; `color` comes from the world theme. */
export function IconMonster({ color = 'var(--purple-500)', ...props }: IconProps & { color?: string }) {
  return (
    <Art {...props}>
      <path d="M6 6.5L4.2 3.2M18 6.5l1.8-3.3" stroke={color} strokeWidth="2.4" fill="none" />
      <path d="M12 4.6c4.6 0 8 3.2 8 7.8v4.2a3.4 3.4 0 0 1-3.4 3.4H7.4A3.4 3.4 0 0 1 4 16.6v-4.2c0-4.6 3.4-7.8 8-7.8z" fill={color} />
      <circle cx="9" cy="11.4" r="2.2" fill="#fff" />
      <circle cx="15" cy="11.4" r="2.2" fill="#fff" />
      <circle cx="9.4" cy="11.7" r="1" fill="var(--ink-900)" />
      <circle cx="15.4" cy="11.7" r="1" fill="var(--ink-900)" />
      <path d="M9 16h6l-1 1.6h-1l-1-1.2-1 1.2h-1z" fill="#fff" />
    </Art>
  );
}

export function IconChest(props: IconProps) {
  return (
    <Art {...props}>
      <path d="M3.5 11V9a5 5 0 0 1 5-5h7a5 5 0 0 1 5 5v2z" fill="#b8742a" />
      <rect x="3.5" y="11" width="17" height="8.5" rx="1.6" fill="#99591b" />
      <path d="M3.5 11h17" stroke="var(--yellow-500)" strokeWidth="2.2" />
      <rect x="10.2" y="9.4" width="3.6" height="4.6" rx="1" fill="var(--yellow-500)" stroke="var(--yellow-600)" strokeWidth="1.2" />
    </Art>
  );
}

/** Hero outfit swatch: suit and cape in the outfit's own colours. */
export function IconOutfit({ suit, cape, ...props }: IconProps & { suit: string; cape: string }) {
  return (
    <Art {...props}>
      <path d="M6.5 6.5L3.6 20.4h16.8L17.5 6.5z" fill={cape} />
      <path d="M8.5 4L4.6 6.4l-1.2 3.8 3 1V20h11.2v-8.8l3-1-1.2-3.8L15.5 4a3.5 3.5 0 0 1-7 0z" fill={suit} />
      <path d="M12 10.2l.9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3z" fill="#fff" />
    </Art>
  );
}

/** Car swatch in the car's own body and accent colours. */
export function IconCarArt({ body, accent, ...props }: IconProps & { body: string; accent: string }) {
  return (
    <Art {...props}>
      <path d="M2.5 13.2l2.2-5.6A2.4 2.4 0 0 1 7 6h10a2.4 2.4 0 0 1 2.3 1.6l2.2 5.6V18a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1z" fill={body} />
      <path d="M6.2 11.4l1.2-3.2h9.2l1.2 3.2z" fill="#fff" opacity="0.9" />
      <rect x="2.5" y="13.4" width="19" height="2" fill={accent} />
      <circle cx="7" cy="19" r="2.2" fill="var(--ink-900)" />
      <circle cx="17" cy="19" r="2.2" fill="var(--ink-900)" />
      <circle cx="7" cy="19" r="0.8" fill="#fff" />
      <circle cx="17" cy="19" r="0.8" fill="#fff" />
    </Art>
  );
}

/** Icons for the four game modes, keyed by mode / city-zone id. */
export const MODE_ICONS = {
  arena: IconSword,
  builder: IconHouse,
  dance: IconMusic,
  driving: IconWheel,
  football: IconTarget,
  market: IconCoin,
  cooking: IconHouse,
  farm: IconHouse,
  detective: IconTarget,
  space: IconBolt,
} as const;
