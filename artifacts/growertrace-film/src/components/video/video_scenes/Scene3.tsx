import { useState } from 'react';
import { motion } from 'framer-motion';
import { useSceneTimer } from '@/lib/video';
import { C, EASE, Eyebrow, Fade, Rise } from '../kit';

const GRADES = ['A', 'B', 'C'];

export function Scene3() {
  const [pick, setPick] = useState(-1);
  const [out, setOut] = useState(false);
  useSceneTimer([
    { time: 1200, callback: () => setPick(0) },
    { time: 1900, callback: () => setPick(1) },
    { time: 2100, callback: () => setPick(11) },
    { time: 6600, callback: () => setOut(true) },
  ]);
  const chosen = pick === 11;
  const cursorX = pick <= 0 ? 72 : 50;
  return (
    <motion.section dir="rtl" className="absolute inset-0 overflow-hidden" style={{ background: C.greenDeep }} exit={{ opacity: 0 }} transition={{ duration: 0.3, delay: 0.2 }}>
      <div style={{ position: 'absolute', top: '8%', right: '6%', left: '6%', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <Fade delay={0.2}><Eyebrow n="02" label="التقييم" color={C.wheat} /></Fade>
          <div className="display" style={{ fontSize: '7vmin', color: C.paper, marginTop: '2vmin', lineHeight: 1.15 }}>
            <Rise delay={2.6}>درجة الجودة يختارها المقيّم.</Rise>
          </div>
        </div>
        <Fade delay={3.4} style={{ fontSize: '3.4vmin', color: C.wheat, fontWeight: 700, marginTop: '5vmin' }}>لا تقييم آلي. لا إعادة حكم.</Fade>
      </div>

      <div dir="ltr" style={{ position: 'absolute', top: '30%', left: 0, right: 0, display: 'flex', justifyContent: 'center', gap: '8vmin' }}>
        {GRADES.map((g, i) => (
          <div key={g} style={{ overflow: 'hidden', padding: '0 1vmin' }}>
            <motion.div className="display outline" style={{ fontSize: '34vmin', lineHeight: 1, ['--outline-color' as string]: C.wheat }}
              initial={{ y: '100%' }}
              animate={out && i === 1 ? { scale: 6, opacity: 0 } : { y: 0, opacity: chosen && i !== 1 ? 0.25 : 1 }}
              transition={out ? { duration: 0.9, ease: [0.6, 0, 0.8, 0.3] } : { delay: i * 0.15, duration: 0.7, ease: EASE }}>
              <motion.span style={{ display: 'inline-block' }} animate={{ color: chosen && i === 1 ? C.wheat : 'rgba(0,0,0,0)' }} transition={{ duration: 0.25 }}>
                {g}
              </motion.span>
            </motion.div>
          </div>
        ))}
      </div>
      {/* evaluator cursor */}
      <motion.div style={{ position: 'absolute', top: '58%', width: '6vmin', height: '6vmin', borderRadius: '50%', border: `0.6vmin solid ${C.pom}`, background: 'rgba(179,48,62,.25)', marginLeft: '-3vmin' }}
        initial={{ opacity: 0, left: '85%' }} animate={pick >= 0 ? { opacity: out ? 0 : 1, left: `${cursorX}%`, scale: chosen ? [1, 0.7, 1] : 1 } : {}} transition={{ duration: 0.55, ease: EASE }} />

      <motion.div style={{ position: 'absolute', bottom: '9%', left: '6%', right: '6%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }} animate={out ? { opacity: 0 } : {}}>
        <Fade delay={4.4} style={{ display: 'flex', gap: '3vmin', alignItems: 'center', background: 'rgba(245,241,230,.1)', border: `0.2vmin solid rgba(232,217,180,.4)`, borderRadius: '1.6vmin', padding: '1.6vmin 3vmin', color: C.paper, fontSize: '2.8vmin' }}>
          <span style={{ fontWeight: 700 }}>المقيّم: رامي خليل</span>
          <span className="mono" style={{ color: C.wheat }}>14/03 · 09:42</span>
        </Fade>
        <Fade delay={5.6} style={{ fontSize: '2.8vmin', color: C.sage }}>أي تعديل لاحق يُوثَّق مع سببه.</Fade>
      </motion.div>
      <motion.div style={{ position: 'absolute', left: '50%', top: '50%', width: '20vmin', height: '20vmin', margin: '-10vmin', borderRadius: '50%', background: C.wheat }}
        initial={{ scale: 0 }} animate={out ? { scale: 12 } : { scale: 0 }} transition={{ delay: 0.35, duration: 0.9, ease: [0.5, 0, 0.3, 1] }} />
    </motion.section>
  );
}
