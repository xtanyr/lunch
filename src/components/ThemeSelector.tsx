import React, { useState, useRef, useEffect } from 'react';
import { useTheme } from '../theme/ThemeContext';
import type { ColorPalette } from '../theme/palettes';

function swatch(palette: ColorPalette) {
  const { primary, secondary, background, accent } = palette.colors;
  if (palette.id === 'andre') return `linear-gradient(90deg, ${primary} 50%, ${secondary} 50%)`;
  return palette.omskOnly ? `linear-gradient(90deg, ${background} 50%, ${accent} 50%)` : primary;
}

const ThemeSelector: React.FC = () => {
  const { palette, paletteId, setPalette, palettes } = useTheme();
  const [isOpen, setIsOpen] = useState(false);

  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [isOpen]);

  return (
    <div ref={root} className="theme-picker relative" onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget)) setIsOpen(false);
    }} onKeyDown={e => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        root.current?.querySelector('button')?.focus();
      }
    }}>
      <button
        aria-label={'Цветовая тема · ' + palette.name}
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-1.5 rounded border border-[var(--color-border)] bg-[var(--color-card-bg)] hover:bg-[var(--color-background)] transition-colors"
        style={{ color: 'var(--color-text)' }}
      >
        <div
          className="w-4 h-4 rounded-full"
          style={{ background: swatch(palette) }}
        />
        <span className="text-sm">{palette.name}</span>
        <svg
          className={`w-4 h-4 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div 
          className="absolute right-0 mt-1 w-40 rounded-md shadow-lg z-50 overflow-hidden"
          style={{ 
            backgroundColor: 'var(--color-card-bg)',
            border: '1px solid var(--color-border)'
          }}
        >
          {palettes.map((p) => (
            <button
              key={p.id}
              aria-pressed={paletteId === p.id}
              onClick={() => {
                setPalette(p.id);
                setIsOpen(false);
              }}
              className={`w-full text-left px-4 py-2 flex items-center gap-2 transition-colors ${
                paletteId === p.id ? 'bg-[var(--color-primary)] text-white' : 'hover:bg-[var(--color-background)]'
              }`}
              style={paletteId !== p.id ? { color: 'var(--color-text)' } : {}}
            >
              <div
                className="w-4 h-4 rounded-full"
                style={{ background: swatch(p) }}
              />
              <span className="text-sm">{p.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default ThemeSelector;
