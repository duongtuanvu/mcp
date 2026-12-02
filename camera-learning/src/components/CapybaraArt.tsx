import { useId, useState } from 'react';
import { CapybaraVectorFallback } from './CapybaraVectorFallback';

/**
 * The hero is an actual isolated illustration from the art direction, not a
 * screenshot of the interface. Existing movement/animation and outfit tokens
 * still operate on the SVG wrapper; the vector version is an offline fallback.
 */
export function CapybaraArt({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, '');
  const [failed, setFailed] = useState(false);
  if (failed) return <CapybaraVectorFallback className={className} />;
  return (
    <svg viewBox="0 0 144 148" className={className} role="img" aria-label="Capybara Thám Hiểm" focusable="false">
      <defs>
        <clipPath id={uid+'scarf'}><path d="M35 63Q44 67 56 66L74 67 89 66 107 60 114 68 112 79 104 95 95 94 78 86 74 74 52 72 39 77 29 72Z"/></clipPath>
        <clipPath id={uid+'book'}><path d="M40 77L70 67 75 69 85 101 81 107 53 118 48 111 43 95 54 95 57 101 61 99 57 88 44 91Z"/></clipPath>
      </defs>
      <g style={{isolation:'isolate'}}>
        <image href="/art/capybara-hero.webp" width="144" height="148" onError={() => setFailed(true)} />
        <path d="M0 0H144V148H0Z" clipPath={'url(#'+uid+'scarf)'} fill="var(--buddy-scarf, #f04749)" className="premium-scarf-tint"/>
        <path d="M0 0H144V148H0Z" clipPath={'url(#'+uid+'book)'} fill="var(--buddy-suit, #356fce)" className="premium-book-tint"/>
      </g>
    </svg>
  );
}
