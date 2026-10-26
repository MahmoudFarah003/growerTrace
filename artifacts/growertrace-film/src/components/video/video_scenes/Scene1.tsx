import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSceneTimer } from '@/lib/video';
import { C, EASE, Leaf } from '../kit';

const WORDS = ['تسليم', 'تقييم', 'دفع', 'شحن'];

export function Scene1() {
  const [beat, setBeat] = useState(-1);
  useSceneTimer([
    { time: 250, callback: () => setBeat(0) },
    { time: 750, callback: () => setBeat(1) },
    { time: 1250, callback: () => setBeat(2) },
    { time: 1750, callback: () => setBeat(3) },
    { time: 2400, callback: () => setBeat(4) },
    { time: 4500, callback: () => setBeat(5) },
    { time: 6700, callback: () => setBeat(6) },
  ]);
  return (
    <motion.section dir="rtl" className="absolute inset-0 overflow-hidden seed" style={{ background: C.cream }}
      exit={{ opacity: 0 }} transition={{ duration: 0.4, delay: 0.3 }}>
      {/* punch words */}
      <AnimatePresence>
        {beat >= 0 && beat <= 3 && (
          <motion.div key={beat} className="display" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: '30vmin', color: beat % 2 ? C.pom : C.green, lineHeight: 1 }}
            initial={{ scale: 1.5, opacity: 0, filter: 'blur(8px)' }} animate={{ scale: 1, opacity: 1, filter: 'blur(0px)' }}
            exit={{ scale: 0.7, opacity: 0 }} transition={{ type: 'spring', stiffness: 320, damping: 24 }}>
            {WORDS[beat]}
          </motion.div>
        )}
      </AnimatePresence>

      {/* chain */}
      {beat === 4 && (
        <motion.div style={{ position: 'absolute', inset: 0 }} exit={{ opacity: 0 }}>
          <div style={{ position: 'absolute', top: '36%', left: '8%', right: '8%', display: 'flex', justifyContent: 'space-between' }}>
            {WORDS.map((w, i) => (
              <motion.div key={w} className="display" style={{ fontSize: '9vmin', color: C.ink, textAlign: 'center', width: '20%' }}
                initial={{ opacity: 0, y: 30, scale: 1.4 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ delay: i * 0.08, type: 'spring', stiffness: 260, damping: 22 }}>
                {w}
                <motion.div style={{ margin: '2vmin auto 0', width: '2.4vmin', height: '2.4vmin', borderRadius: '50%', background: C.green }}
                  initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.3 + i * 0.25 }} />
              </motion.div>
            ))}
          </div>
          <svg viewBox="0 0 100 10" preserveAspectRatio="none" style={{ position: 'absolute', top: 'calc(36% + 14.5vmin)', left: '18%', width: '64%', height: '2vmin' }}>
            <motion.path d="M100 5 L0 5" stroke={C.green} strokeWidth={0.6} fill="none" vectorEffect="non-scaling-stroke"
              style={{ strokeWidth: 4 }} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.1, duration: 1.1, ease: EASE }} />
          </svg>
          <motion.div style={{ position: 'absolute', top: 'calc(36% + 14.3vmin)', width: '3.2vmin', height: '3.2vmin', borderRadius: '50%', background: C.pom, marginTop: '-0.6vmin' }}
            initial={{ right: '18%' }} animate={{ right: '80%' }} transition={{ delay: 0.6, duration: 1.3, ease: 'easeInOut' }} />
          <motion.div className="display" style={{ position: 'absolute', top: '64%', width: '100%', textAlign: 'center', fontSize: '8vmin', color: C.green }}
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.5, duration: 0.6, ease: EASE }}>
            في سجلٍّ واحد.
          </motion.div>
        </motion.div>
      )}

      {/* lockup */}
      {beat >= 5 && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <motion.div initial={{ scale: 0, rotate: -30 }} animate={beat === 6 ? { scale: 4, opacity: 0, filter: 'blur(12px)' } : { scale: 1, rotate: 0 }}
            transition={beat === 6 ? { duration: 0.8, ease: [0.6, 0, 0.8, 0.3] } : { type: 'spring', stiffness: 260, damping: 18 }}>
            <Leaf size="14vmin" />
          </motion.div>
          <motion.div dir="ltr" className="display" style={{ fontSize: '14vmin', color: C.ink, lineHeight: 1.1, marginTop: '2vmin' }}
            initial={{ opacity: 0, letterSpacing: '0.2em' }} animate={beat === 6 ? { opacity: 0, y: -40 } : { opacity: 1, letterSpacing: '-0.01em' }} transition={{ duration: 0.7, ease: EASE }}>
            GrowerTrace
          </motion.div>
          <motion.div style={{ fontSize: '4vmin', color: C.green, fontWeight: 700 }} initial={{ opacity: 0, y: 12 }} animate={beat === 6 ? { opacity: 0 } : { opacity: 1, y: 0 }} transition={{ delay: beat === 6 ? 0 : 0.5, duration: 0.5 }}>
            تعاونية تل الرمانة
          </motion.div>
          <motion.div style={{ fontSize: '3vmin', color: C.muted, marginTop: '2.5vmin' }} initial={{ opacity: 0 }} animate={beat === 6 ? { opacity: 0 } : { opacity: 1 }} transition={{ delay: beat === 6 ? 0 : 1.2, duration: 0.5 }}>
            نظام داخلي لفريق المكتب والمنشأة
          </motion.div>
        </div>
      )}
    </motion.section>
  );
}
