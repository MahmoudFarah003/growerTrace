import { useState } from 'react';
import { motion } from 'framer-motion';
import { useSceneTimer } from '@/lib/video';
import { C, EASE, Eyebrow, Fade, Rise, Sample } from '../kit';

const WEIGHT_STEPS = Array.from({ length: 36 }, (_, i) => Math.round(1284 * (1 - Math.pow(1 - (i + 1) / 36, 3))));

function Row({ label, children, delay }: { label: string; children: React.ReactNode; delay: number }) {
  return (
    <motion.div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '1.8vmin 0', borderBottom: `0.2vmin dashed ${C.sage}` }}
      initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay, duration: 0.45, ease: EASE }}>
      <span style={{ fontSize: '2.4vmin', color: C.muted }}>{label}</span>
      <span style={{ fontSize: '3.4vmin', fontWeight: 700, color: C.ink }}>{children}</span>
    </motion.div>
  );
}

export function Scene2() {
  const [w, setW] = useState(0);
  const [out, setOut] = useState(false);
  useSceneTimer([
    ...WEIGHT_STEPS.map((v, i) => ({ time: 2200 + i * 40, callback: () => setW(v) })),
    { time: 8600, callback: () => setOut(true) },
  ]);
  return (
    <motion.section dir="rtl" className="absolute inset-0 overflow-hidden seed" style={{ background: C.cream }}
      initial={{ clipPath: 'circle(0% at 50% 45%)' }} animate={{ clipPath: 'circle(120% at 50% 45%)' }} exit={{ opacity: 0 }}
      transition={{ duration: 0.8, ease: EASE }}>
      {/* receipt (right side in RTL = start) */}
      <motion.div style={{ position: 'absolute', right: '7%', top: '9%', width: '46%', height: '82%', background: C.paper, borderRadius: '2vmin', boxShadow: '0 3vmin 6vmin -2vmin rgba(18,61,40,.28)', padding: '4vmin 5vmin', borderTop: `1.2vmin solid ${C.green}` }}
        initial={{ y: '40%', rotate: 8, opacity: 0 }} animate={out ? { y: '120%', rotate: -10 } : { y: 0, rotate: -3, opacity: 1 }}
        transition={out ? { duration: 0.9, ease: [0.6, 0, 0.8, 0.3] } : { type: 'spring', stiffness: 140, damping: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="display" style={{ fontSize: '4.2vmin', color: C.green }}>إيصال تسليم</div>
          <div style={{ fontSize: '2vmin', color: C.muted }}>تعاونية تل الرمانة</div>
        </div>
        <div style={{ marginTop: '2vmin' }}>
          <Row label="المزارع" delay={1.4}>سليم الحوراني</Row>
          <Row label="الوزن القائم" delay={2.1}><span className="mono" style={{ color: C.green }}>{w.toLocaleString('en-US')}</span> كغ</Row>
          <Row label="درجة الجودة" delay={3.6}><span style={{ color: C.muted }}>بانتظار المقيّم</span></Row>
          <Row label="تاريخ التسليم" delay={4.2}>14 آذار</Row>
          <Row label="المستلِم" delay={4.8}>موظف الاستلام</Row>
        </div>
        <motion.div style={{ position: 'absolute', left: '5vmin', bottom: '11vmin', border: `0.6vmin solid ${C.pom}`, color: C.pom, borderRadius: '1.4vmin', padding: '1.2vmin 2.4vmin', textAlign: 'center' }}
          initial={{ scale: 1.8, opacity: 0, rotate: 14 }} animate={{ scale: 1, opacity: 1, rotate: -8 }} transition={{ delay: 5.6, type: 'spring', stiffness: 380, damping: 16 }}>
          <div style={{ fontSize: '1.9vmin', fontWeight: 700 }}>رقم تسليم فريد</div>
          <div className="mono" style={{ fontSize: '5vmin', fontWeight: 700 }} dir="ltr">D-0417</div>
        </motion.div>
        <motion.div style={{ position: 'absolute', insetInline: 0, bottom: 0, height: '7vmin', background: C.green, color: C.paper, borderRadius: '0 0 2vmin 2vmin', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2.6vmin', fontWeight: 700, transformOrigin: 'bottom' }}
          initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: 7.6, duration: 0.5, ease: EASE }}>
          إيصال جاهز للطباعة
        </motion.div>
      </motion.div>

      {/* headline column (left) */}
      <motion.div style={{ position: 'absolute', left: '6%', top: '14%', width: '38%' }} animate={out ? { opacity: 0, y: -30 } : {}} transition={{ duration: 0.6 }}>
        <Fade delay={0.3}><Eyebrow n="01" label="تسليم المحصول" /></Fade>
        <div className="display" style={{ fontSize: '9vmin', lineHeight: 1.15, color: C.ink, marginTop: '3vmin' }}>
          <Rise delay={0.6}>سجلّ رقمي</Rise>
          <Rise delay={0.85}><span style={{ color: C.green }}>بدل الورق.</span></Rise>
        </div>
        <Fade delay={1.6} style={{ fontSize: '3.2vmin', color: C.muted, marginTop: '3vmin', lineHeight: 1.6 }}>
          بجانب الميزان: المزارع، الوزن، التاريخ.
        </Fade>
        <Fade delay={6.6} style={{ marginTop: '4vmin', display: 'flex', alignItems: 'center', gap: '1.5vmin', fontSize: '3vmin', fontWeight: 700, color: C.green }}>
          <span style={{ width: '1.6vmin', height: '1.6vmin', borderRadius: '50%', background: C.pom }} />
          يُحفظ مباشرة في قاعدة البيانات
        </Fade>
      </motion.div>
      <Sample />
      <motion.div style={{ position: 'absolute', inset: 0, background: C.greenDeep, transformOrigin: 'top' }}
        initial={{ scaleY: 0 }} animate={out ? { scaleY: 1 } : { scaleY: 0 }} transition={{ delay: 0.5, duration: 0.8, ease: EASE }} />
    </motion.section>
  );
}
