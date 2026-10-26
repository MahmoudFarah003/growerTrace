import { useState } from 'react';
import { motion } from 'framer-motion';
import { useSceneTimer } from '@/lib/video';
import { C, EASE, Eyebrow, Fade, Rise, Sample } from '../kit';

const DELIV = ['D-0398', 'D-0405', 'D-0411', 'D-0417', 'D-0423'];
const CHECKS = ['المزارع', 'التاريخ', 'الوزن القائم', 'درجة الجودة', 'المقيّم', 'مقروء'];
// card centres in a 100x100 box (ltr coords): cards on the right
const YS = [22, 36, 50, 64, 78];

export function Scene5() {
  const [out, setOut] = useState(false);
  useSceneTimer([{ time: 8600, callback: () => setOut(true) }]);
  return (
    <motion.section dir="rtl" className="absolute inset-0 overflow-hidden seed" style={{ background: C.cream }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}>
      <motion.div style={{ position: 'absolute', inset: 0 }} animate={out ? { scale: 1.12 } : {}} transition={{ duration: 0.8 }}>
        <div style={{ position: 'absolute', right: '6%', top: '6%' }}>
          <Fade delay={0.1}><Eyebrow n="04" label="التتبّع" /></Fade>
        </div>
        <div className="display" style={{ position: 'absolute', left: '6%', top: '5%', fontSize: '6.5vmin', color: C.ink }}>
          <Rise delay={6.4}>كل شحنة تعرف مصدرها.</Rise>
        </div>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
          {YS.map((y, i) => (
            <motion.path key={y} d={`M 72 ${y} C 58 ${y}, 52 50, 40 50`} fill="none" stroke={C.green} strokeWidth={0.35} strokeDasharray="1.2 0.8"
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 1.2 + i * 0.25, duration: 0.9, ease: EASE }} />
          ))}
        </svg>
        {DELIV.map((d, i) => (
          <motion.div key={d} style={{ position: 'absolute', right: '7%', top: `${YS[i]}%`, marginTop: '-4vmin', height: '8vmin', width: '21%', background: C.paper, borderRadius: '1.4vmin', borderRight: `0.9vmin solid ${C.green}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 2.4vmin', boxShadow: '0 1vmin 2vmin -1vmin rgba(18,61,40,.3)' }}
            initial={{ opacity: 0, x: 60 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.2, type: 'spring', stiffness: 260, damping: 22 }}>
            <span style={{ fontSize: '2.2vmin', color: C.muted }}>تسليم</span>
            <span className="mono" dir="ltr" style={{ fontSize: '3vmin', fontWeight: 700, color: C.ink }}>{d}</span>
          </motion.div>
        ))}
        {/* shipment */}
        <motion.div style={{ position: 'absolute', left: '6%', top: '22%', width: '34%', background: C.greenDeep, color: C.paper, borderRadius: '2vmin', padding: '3vmin 3.4vmin', boxShadow: '0 3vmin 5vmin -2vmin rgba(18,61,40,.45)' }}
          initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.5, type: 'spring', stiffness: 200, damping: 20 }}>
          <div style={{ fontSize: '2.2vmin', color: C.wheat }}>شحنة تصدير</div>
          <div className="mono" dir="ltr" style={{ fontSize: '5.2vmin', fontWeight: 700, textAlign: 'right' }}>EX-2207</div>
          <div style={{ fontSize: '2.4vmin', opacity: 0.85 }}>المشتري: روتردام · 5 تسليمات مرتبطة</div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1vmin 2vmin', marginTop: '2.4vmin' }}>
            {CHECKS.map((c, i) => (
              <motion.div key={c} style={{ display: 'flex', alignItems: 'center', gap: '1vmin', fontSize: '2.3vmin' }}
                initial={{ opacity: 0.25 }} animate={{ opacity: 1 }} transition={{ delay: 3 + i * 0.25 }}>
                <motion.span style={{ width: '2.4vmin', height: '2.4vmin', borderRadius: '0.6vmin', background: C.green, display: 'grid', placeItems: 'center', fontSize: '1.8vmin' }}
                  initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 3 + i * 0.25, type: 'spring', stiffness: 400, damping: 15 }}>✓</motion.span>
                {c}
              </motion.div>
            ))}
          </div>
          <motion.div style={{ marginTop: '2.4vmin', display: 'inline-block', background: C.wheat, color: C.greenDeep, borderRadius: '99vmin', padding: '0.8vmin 2.4vmin', fontWeight: 800, fontSize: '2.8vmin' }}
            initial={{ scale: 1.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 4.8, type: 'spring', stiffness: 360, damping: 16 }}>
            جاهز للتدقيق
          </motion.div>
        </motion.div>
        <div style={{ position: 'absolute', left: '6%', top: '80%', display: 'flex', gap: '2vmin', alignItems: 'center' }}>
          {['PDF', 'CSV'].map((f, i) => (
            <motion.div key={f} className="mono" style={{ background: C.paper, border: `0.3vmin solid ${C.green}`, color: C.green, fontWeight: 700, fontSize: '2.8vmin', padding: '1vmin 2.6vmin', borderRadius: '1vmin' }}
              initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 5.6 + i * 0.2, type: 'spring', stiffness: 260, damping: 18 }}>{f}</motion.div>
          ))}
          <Fade delay={6} style={{ fontSize: '2.6vmin', fontWeight: 700, color: C.ink }}>ملف تتبّع المصدر قابل للتنزيل</Fade>
        </div>
        <Fade delay={7.4} style={{ position: 'absolute', left: '6%', top: '88%', fontSize: '2.2vmin', color: C.muted }}>جاهزية سجلات للتدقيق — وليست شهادة رسمية.</Fade>
      </motion.div>
      <Sample />
      <motion.div style={{ position: 'absolute', inset: '-20%', background: C.pom }}
        initial={{ clipPath: 'polygon(100% 0, 100% 0, 100% 0)' }} animate={out ? { clipPath: 'polygon(100% 0, -60% 0, 100% 160%)' } : {}} transition={{ duration: 0.7, ease: [0.6, 0, 0.3, 1] }} />
    </motion.section>
  );
}
