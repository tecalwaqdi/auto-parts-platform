import { BUBBLE_PATH, HEX_POINTS, WORD_AR, WORD_EN, WORD_WIDTH } from './logo-paths';

type LogoProps = {
  /** "light" for light surfaces, "night" for the dark brand ground. */
  tone?: 'light' | 'night';
  /** Show the قطعة / QITAA wordmark next to the mark. */
  withWord?: boolean;
  /** Height of the mark in px; the wordmark follows. */
  size?: number;
  /** Play the reveal (splash screens, video endings). Not for every page load. */
  animated?: boolean;
  /** Colour of the hole when tone="night" sits on something other than --night. */
  holeColor?: string;
  className?: string;
};

export function LogoMark({
  tone = 'light',
  size = 40,
  holeColor,
}: Pick<LogoProps, 'tone' | 'size' | 'holeColor'>) {
  const body = tone === 'night' ? '#2A4A7F' : 'var(--brand)';
  const hole = holeColor ?? (tone === 'night' ? 'var(--night)' : body);
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" focusable="false">
      <polygon
        className="m-hex"
        points={HEX_POINTS}
        fill={body}
        stroke={body}
        strokeWidth={12}
        strokeLinejoin="round"
      />
      <path className="m-bub" d={BUBBLE_PATH} fill="var(--accent)" />
      <circle className="m-hole" cx={50} cy={49} r={8.5} fill={hole} />
    </svg>
  );
}

export function Logo({
  tone = 'light',
  withWord = true,
  size = 40,
  animated = false,
  holeColor,
  className,
}: LogoProps) {
  const ink = tone === 'night' ? '#FFFFFF' : 'var(--ink)';
  const muted = tone === 'night' ? 'var(--night-ink)' : 'var(--ink-muted)';
  const cls = ['q-logo', animated && 'q-logo--animated', className].filter(Boolean).join(' ');
  return (
    <span className={cls} role="img" aria-label="قطعة QITAA">
      <LogoMark tone={tone} size={size} holeColor={holeColor} />
      {withWord && (
        <svg
          className="q-word"
          viewBox={`0 -8 ${WORD_WIDTH} 140`}
          height={size}
          aria-hidden="true"
          focusable="false"
        >
          <path d={WORD_AR} fill={ink} />
          <path d={WORD_EN} fill={muted} />
        </svg>
      )}
    </span>
  );
}
