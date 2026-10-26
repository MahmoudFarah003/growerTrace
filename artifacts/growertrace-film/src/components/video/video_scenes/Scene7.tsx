import { useState } from 'react';
import { motion } from 'framer-motion';
import { useSceneTimer } from '@/lib/video';
import { C, EASE, Leaf } from '../kit';

const WORDS = ['للمكتب.', 'للميزان.', 'للشحنة.'];

export function Scene7() {
  const [phase, setPhase] = useState(0);
  useSceneTimer([
    { time: 2400, callback: () => setPhase(1) },
    { time: 6600, callback: () => setPhase(2) },
  ]);
  return (
    <motion.section dir="rtl" className="absolute inset-0 overflow-hidden" style={{ background: C.green }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
      <motion.div style={{ position: 'absolute', inset: 0, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '5vmin' }}
        animate={phase >= 1 ? { opacity: 0, scale: 0.85, filter: 'blur(6px)' } : {}} transition={{ duration: 0.5 }}>
        {WORDS.map((w, i) => (
          <motion.div key={w} className="display" style={{ fontSize: '14vmin', color: i === 2 ? C.wheat : C.paper }}
            initial={{ opacity: 0, y: 60, scale: 1.3 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ delay: 0.2 + i * 0.5, type: 'spring', stiffness: 280, damping: 20 }}>
            {w}
          </motion.div>
        ))}
      </motion.div>
      {phase >= 1 && (
        <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
          <motion.div initial={{ scale: 0, rotate: 40 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.2, type: 'spring', stiffness: 240, damping: 16 }}>
            <Leaf size="16vmin" bg={C.paper} fg={C.green} />
          </motion.div>
          <motion.div dir="ltr" className="display" style={{ fontSize: '18vmin', color: C.paper, lineHeight: 1.1 }}
            initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.7, ease: EASE }}>
            GrowerTrace
          </motion.div>
          <motion.div style={{ fontSize: '5vmin', fontWeight: 800, color: C.wheat }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6, duration: 0.5 }}>
            تعاونية تل الرمانة
          </motion.div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '2vmin', marginTop: '3.5vmin' }}>
            <motion.span style={{ height: '0.3vmin', width: '10vmin', background: C.wheat, transformOrigin: 'left' }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 1.4, duration: 0.6 }} />
            <motion.div style={{ fontSize: '3.2vmin', color: C.paper }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.4, duration: 0.6 }}>
              من لحظة التسليم إلى إثبات المصدر
            </motion.div>
            <motion.span style={{ height: '0.3vmin', width: '10vmin', background: C.wheat, transformOrigin: 'right' }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 1.4, duration: 0.6 }} />
          </div>
        </div>
      )}
      <motion.div style={{ position: 'absolute', inset: 0, background: C.cream, transformOrigin: 'bottom' }}
        initial={{ scaleY: 0 }} animate={{ scaleY: phase === 2 ? 1 : 0 }} transition={{ duration: 0.9, ease: [0.6, 0, 0.3, 1] }} />
    </motion.section>
  );
}
