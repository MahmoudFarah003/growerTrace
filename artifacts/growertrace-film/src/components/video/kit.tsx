import type { CSSProperties, ReactNode } from 'react';
import { motion } from 'framer-motion';

export const EASE = [0.22, 1, 0.36, 1] as const;
export const C = {
  cream: '#F5F1E6',
  paper: '#FBF8F0',
  green: '#247349',
  greenDeep: '#123D28',
  ink: '#18261E',
  muted: '#5E6B63',
  pom: '#B3303E',
  wheat: '#E8D9B4',
  sage: '#DCE8DA',
};

export function Leaf({ size, bg = C.green, fg = C.paper }: { size: string; bg?: string; fg?: string }) {
  return (
    <div style={{ width: size, height: size, background: bg, borderRadius: '24%', display: 'grid', placeItems: 'center' }}>
      <svg viewBox="0 0 24 24" width="60%" height="60%" fill="none" stroke={fg} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
        <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
      </svg>
    </div>
  );
}

/** Upward reveal through a mask. */
export function Rise({ children, delay = 0, style, dur = 0.6 }: { children: ReactNode; delay?: number; style?: CSSProperties; dur?: number }) {
  return (
    <div style={{ overflow: 'hidden', paddingBottom: '0.12em', ...style }}>
      <motion.div initial={{ y: '110%' }} animate={{ y: '0%' }} transition={{ delay, duration: dur, ease: EASE }}>
        {children}
      </motion.div>
    </div>
  );
}

export function Fade({ children, delay = 0, style, y = 14 }: { children: ReactNode; delay?: number; style?: CSSProperties; y?: number }) {
  return (
    <motion.div style={style} initial={{ opacity: 0, y }} animate={{ opacity: 1, y: 0 }} transition={{ delay, duration: 0.5, ease: EASE }}>
      {children}
    </motion.div>
  );
}

export function Eyebrow({ n, label, color = C.green }: { n: string; label: string; color?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '1.4vmin', color, fontSize: '2.2vmin', fontWeight: 700 }}>
      <span className="mono" style={{ fontSize: '2vmin' }}>{n}</span>
      <span style={{ width: '5vmin', height: '0.3vmin', background: color }} />
      <span>{label}</span>
    </div>
  );
}

export function Sample({ color = C.muted }: { color?: string }) {
  return <div style={{ position: 'absolute', left: '4%', bottom: '4%', fontSize: '1.7vmin', color, opacity: 0.8 }}>مثال توضيحي — ليست بيانات التعاونية</div>;
}
