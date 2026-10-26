import { useState } from 'react';
import { motion } from 'framer-motion';
import { useSceneTimer } from '@/lib/video';
import { C, EASE, Eyebrow, Fade, Rise, Sample } from '../kit';

const ROWS = [
  { n: 'سليم الحوراني', kg: '4,812', ils: '19,240', st: 'مدفوع', c: C.green },
  { n: 'هدى المصري', kg: '3,157', ils: '12,866', st: 'غير مدفوع', c: C.muted },
  { n: 'يوسف عودة', kg: '5,406', ils: '21,733', st: 'اعتراض مفتوح', c: C.pom },
  { n: 'منى الزعبي', kg: '2,689', ils: '10,915', st: 'مدفوع', c: C.green },
];

export function Scene4() {
  const [hl, setHl] = useState(false);
  const [out, setOut] = useState(false);
  useSceneTimer([
    { time: 5400, callback: () => setHl(true) },
    { time: 8400, callback: () => setOut(true) },
  ]);
  return (
    <motion.section dir="rtl" className="absolute inset-0 overflow-hidden" style={{ background: C.wheat }} exit={{ opacity: 0 }} transition={{ duration: 0.3, delay: 0.3 }}>
      <motion.div style={{ position: 'absolute', inset: 0 }} animate={out ? { x: '-30%', opacity: 0 } : {}} transition={{ duration: 0.9, ease: [0.6, 0, 0.8, 0.3] }}>
        <div style={{ position: 'absolute', right: '6%', top: '8%' }}>
          <Fade delay={0.2}><Eyebrow n="03" label="الدفعات" /></Fade>
          <div className="display" style={{ fontSize: '8.5vmin', color: C.ink, lineHeight: 1.12, marginTop: '2vmin' }}>
            <Rise delay={0.4}>المستحقات الرسمية</Rise>
            <Rise delay={0.65}><span style={{ color: C.green }}>كما هي.</span></Rise>
          </div>
        </div>
        {/* no-tariff card */}
        <motion.div style={{ position: 'absolute', left: '6%', top: '11%', background: C.paper, borderRadius: '1.8vmin', padding: '2.4vmin 3.4vmin', width: '34%', boxShadow: '0 2vmin 4vmin -2vmin rgba(18,61,40,.3)' }}
          initial={{ opacity: 0, rotate: 6, y: 30 }} animate={{ opacity: 1, rotate: 2, y: 0 }} transition={{ delay: 3.4, type: 'spring', stiffness: 240, damping: 18 }}>
          <div style={{ position: 'relative', display: 'inline-block' }}>
            <span className="mono" style={{ fontSize: '4.2vmin', color: C.muted }}>الوزن × سعر الكيلو</span>
            <motion.span style={{ position: 'absolute', left: '-4%', right: '-4%', top: '52%', height: '0.7vmin', background: C.pom, transformOrigin: 'right' }}
              initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 3.8, duration: 0.4, ease: EASE }} />
          </div>
          <Fade delay={4.2} style={{ fontSize: '2.8vmin', fontWeight: 700, color: C.ink, marginTop: '1vmin' }}>لا إعادة حساب تلقائي من تعرفة.</Fade>
        </motion.div>

        {/* ledger */}
        <div style={{ position: 'absolute', left: '6%', right: '6%', bottom: '13%', background: C.paper, borderRadius: '2vmin', padding: '1.5vmin 3vmin', boxShadow: '0 3vmin 5vmin -3vmin rgba(18,61,40,.35)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr 1fr', fontSize: '2vmin', color: C.muted, padding: '1.2vmin 0', borderBottom: `0.2vmin solid ${C.sage}` }}>
            <span>المزارع</span><span>الحصة الرسمية (كغ)</span><span>مستحقات الموسم (₪)</span><span>الحالة</span>
          </div>
          {ROWS.map((r, i) => (
            <motion.div key={r.n} style={{ position: 'relative', display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr 1fr', alignItems: 'center', fontSize: '2.9vmin', padding: '1.4vmin 0', color: C.ink, borderBottom: i < 3 ? `0.15vmin solid ${C.sage}` : 'none' }}
              initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.2 + i * 0.35, duration: 0.5, ease: EASE }}>
              {i === 1 && (
                <motion.div style={{ position: 'absolute', inset: '0 -1.5vmin', background: C.sage, borderRadius: '1vmin', zIndex: 0, transformOrigin: 'right' }}
                  initial={{ scaleX: 0 }} animate={{ scaleX: hl ? (out ? 3 : 1) : 0 }} transition={{ duration: 0.5, ease: EASE }} />
              )}
              <span style={{ zIndex: 1, fontWeight: 700 }}>{r.n}</span>
              <span className="mono" style={{ zIndex: 1 }}>{r.kg}</span>
              <span className="mono" style={{ zIndex: 1, fontWeight: 700 }}>{r.ils}</span>
              <span style={{ zIndex: 1, color: r.c, fontWeight: 700, fontSize: '2.5vmin' }}>● {r.st}</span>
            </motion.div>
          ))}
        </div>
        <div style={{ position: 'absolute', right: '6%', bottom: '5%', fontSize: '2.6vmin', color: C.ink, fontWeight: 600 }}>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: hl ? 1 : 0, y: hl ? 0 : 10 }} transition={{ duration: 0.45 }}>
            حالة الدفع من تاريخ الدفع المسجَّل فقط · الاعتراض قرار موظف المالية مع السبب والسجل
          </motion.div>
        </div>
      </motion.div>
      <Sample />
    </motion.section>
  );
}
