import { WeaponId } from '../game/types';

export type WeaponGlyphKind = WeaponId | 'grenade' | 'flare';

interface WeaponGlyphProps {
  kind: WeaponGlyphKind;
  className?: string;
}

export function WeaponGlyph({ kind, className = 'w-14 h-5' }: WeaponGlyphProps) {
  switch (kind) {
    case 'rifle':
      return (
        <svg
          viewBox="0 0 96 32"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M4 13H17L22 11H44L47 8H58L60 11H76V12.5H92V15H76V16.5H62L59 20H54L56 27H50L48 19H38L34 26H29L31 19H21L15 24H4V13Z"
            fill="currentColor"
          />
          <rect x="44" y="6.5" width="12" height="2" rx="0.5" fill="currentColor" opacity="0.7" />
        </svg>
      );
    case 'shotgun':
      return (
        <svg
          viewBox="0 0 96 32"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M4 15L18 12H88V15.5H62V18.5H42L36 24H30L33 18.5H20L12 24H4V15Z"
            fill="currentColor"
          />
          <rect x="48" y="16.5" width="18" height="3" rx="1" fill="currentColor" opacity="0.65" />
        </svg>
      );
    case 'pistol':
      return (
        <svg
          viewBox="0 0 64 32"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M12 8H50V14H36L34 18H28L23 27H14L18 15H12V8Z"
            fill="currentColor"
          />
          <rect x="26" y="14.5" width="7" height="4.5" rx="1" stroke="currentColor" strokeWidth="1.4" opacity="0.7" />
        </svg>
      );
    case 'smg':
      return (
        <svg
          viewBox="0 0 80 32"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M6 12H18L22 10H54V12H72V15H54V17H45L47 28H41L39 17H28L25 25H19L21 17H10L6 20V12Z"
            fill="currentColor"
          />
          <rect x="31" y="7.5" width="11" height="2" rx="0.5" fill="currentColor" opacity="0.7" />
        </svg>
      );
    case 'grenade':
      return (
        <svg
          viewBox="0 0 32 32"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M13 4H19V7H22L24 9L22 10H19V11.5C22.5 12.6 24.5 15.8 24.5 19.5C24.5 24 21 27.5 16 27.5C11 27.5 7.5 24 7.5 19.5C7.5 15.8 9.5 12.6 13 11.5V4Z"
            fill="currentColor"
          />
          <path
            d="M9.5 19.5H22.5M12 15.5H20M12 23.5H20"
            stroke="#0f1419"
            strokeWidth="1.5"
          />
        </svg>
      );
    case 'flare':
      return (
        <svg
          viewBox="0 0 32 32"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <path
            d="M15.5 3L17.2 7.2L21.5 5.5L18.8 9.2L22.5 11.5H18L16 14L14 11.5H9.5L13.2 9.2L10.5 5.5L14.8 7.2L15.5 3Z"
            fill="currentColor"
          />
          <rect x="12.5" y="13.5" width="7" height="14" rx="1.6" fill="currentColor" />
          <rect x="12.5" y="16" width="7" height="2.4" fill="#0f1419" opacity="0.65" />
          <rect x="12.5" y="21.5" width="7" height="1.8" fill="#0f1419" opacity="0.45" />
        </svg>
      );
  }
}
