import { useState } from 'react';
import { motion } from 'framer-motion';
import { useSceneTimer } from '@/lib/video';
import { C, EASE, Eyebrow, Fade, Sample } from '../kit';

const KPIS = [
  { l: 'تسليمات الموسم', v: '312' },
  { l: 'متوسط مدة الدفع', v: '23 يوماً' },
  { l: 'دفعات غير مدفوعة', v: '17' },
];
const BARS = [42, 67, 55, 81, 73, 38, 60];
const PROFIT = ['مبيعات الشحنات — يدخلها الموظفون', 'سعر الصرف — يدوي (EUR ← ₪)', 'التكاليف المسجَّلة', 'مستحقات المزارعين الرسمية'];

const POSES = [
  { scale: 0.7, rotateX: 24, y: '12%', x: '0%' },
  { scale: 0.92, rotateX: 8, y: '2%', x: '0%' },
  { scale: 1.35, rotateX: 0, y: '-4%', x: '-24%' },
  { scale: 0.85, rotateX: 4, y: '0%', x: '0%' },
];

export function Scene6() {
  const [pose, setPose] = useState(0);
  const [fill, setFill] = useState(false);
  useSceneTimer([
    { time: 100, callback: () => setPose(1) },
    { time: 2600, callback: () => setPose(2) },
    { time: 5800, callback: () => setPose(3) },
    { time: 6900, callback: () => setFill(true) },
  ]);
  return (
    <motion.section dir="rtl" className="absolute inset-0 overflow-hidden" style={{ background: C.pom, perspective: '120vmin' }} exit={{ opacity: 0 }} transition={{ duration: 0.3, delay: 0.3 }}>
      <div style={{ position: 'absolute', right: '5%', top: '5%', zIndex: 2 }}><Eyebrow n="05" label="لوحة المتابعة" color={C.paper} /></div>
      <motion.div style={{ position: 'absolute', left: '8%', right: '8%', top: '12%', bottom: '10%', background: C.cream, borderRadius: '2.4vmin', padding: '3vmin', display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: '2.4vmin', boxShadow: '0 4vmin 8vmin -3vmin rgba(40,10,15,.5)' }}
        initial={POSES[0]} animate={POSES[pose]} transition={{ duration: pose === 1 ? 1 : 0.9, ease: EASE }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2.4vmin' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '1.6vmin' }}>
            {KPIS.map((k, i) => (
              <Fade key={k.l} delay={0.6 + i * 0.2} style={{ background: C.paper, borderRadius: '1.4vmin', padding: '1.8vmin 2vmin', borderTop: `0.6vmin solid ${C.green}` }}>
                <div style={{ fontSize: '1.9vmin', color: C.muted }}>{k.l}</div>
                <div className="display" style={{ fontSize: '4.4vmin', color: C.ink }}>{k.v}</div>
              </Fade>
            ))}
          </div>
          <div style={{ flex: 1, background: C.paper, borderRadius: '1.4vmin', padding: '2vmin', display: 'flex', flexDirection: 'column' }}>
            <div style={{ fontSize: '2.2vmin', fontWeight: 700, color: C.ink }}>الوزن المسلَّم أسبوعياً</div>
            <div dir="ltr" style={{ flex: 1, display: 'flex', alignItems: 'flex-end', gap: '1.4vmin', marginTop: '1.4vmin' }}>
              {BARS.map((b, i) => (
                <motion.div key={i} style={{ flex: 1, height: `${b}%`, background: i === 3 ? C.green : C.sage, borderRadius: '0.8vmin 0.8vmin 0 0', transformOrigin: 'bottom' }}
                  initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 1.4 + i * 0.08, duration: 0.6, ease: EASE }} />
              ))}
            </div>
          </div>
        </div>
        <div style={{ background: C.paper, borderRadius: '1.4vmin', padding: '2.4vmin', border: `0.3vmin solid ${C.green}` }}>
          <div className="display" style={{ fontSize: '3.6vmin', color: C.green }}>ربحية أولية</div>
          {PROFIT.map((p, i) => (
            <Fade key={p} delay={3 + i * 0.3} y={8} style={{ display: 'flex', alignItems: 'center', gap: '1.2vmin', fontSize: '2.2vmin', color: C.ink, padding: '1.3vmin 0', borderBottom: `0.15vmin dashed ${C.sage}` }}>
              <span style={{ width: '1.2vmin', height: '1.2vmin', borderRadius: '50%', background: i === 3 ? C.green : C.pom }} />{p}
            </Fade>
          ))}
          <motion.div style={{ marginTop: '2vmin', background: '#F7E3A6', color: '#5A3E0B', borderRadius: '1vmin', padding: '1.2vmin 1.6vmin', fontSize: '2.1vmin', fontWeight: 700 }}
            initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 4.4, type: 'spring', stiffness: 300, damping: 18 }}>
            تقدير أولي — ليس ربحاً نهائياً
          </motion.div>
        </div>
      </motion.div>
      <Sample color={C.paper} />
      <motion.div style={{ position: 'absolute', left: '50%', top: '50%', width: '20vmin', height: '20vmin', margin: '-10vmin', borderRadius: '50%', background: C.green, zIndex: 5 }}
        initial={{ scale: 0 }} animate={{ scale: fill ? 12 : 0 }} transition={{ duration: 0.85, ease: [0.5, 0, 0.3, 1] }} />
    </motion.section>
  );
}
