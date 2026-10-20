import { useCallback, useEffect, useState } from "react";

export type Member = { id: string; name: string; village: string; area: number; status: "active" | "inactive" };
export type Crop = { id: string; name: string; memberName: string; quantityKg: number; date: string; status: "harvested" | "stored" | "sold" };
export type Sale = { id: string; customer: string; crop: string; quantityKg: number; pricePerKg: number; date: string; status: "pending" | "paid" | "cancelled" };
export type InventoryItem = { id: string; name: string; category: string; quantity: number; unit: string; minimum: number };

export type Collections = { members: Member; crops: Crop; sales: Sale; inventory: InventoryItem };
export type CollectionKey = keyof Collections;

const seeds: { [K in CollectionKey]: Collections[K][] } = {
  members: [
    { id: "m1", name: "أبو خليل الحوراني", village: "تل الرمانة", area: 14.5, status: "active" },
    { id: "m2", name: "سلمى عيسى", village: "عين الجوز", area: 8.2, status: "active" },
    { id: "m3", name: "يوسف الدبس", village: "تل الرمانة", area: 21, status: "active" },
    { id: "m4", name: "ريما نصّار", village: "وادي السنديان", area: 6.75, status: "active" },
    { id: "m5", name: "حسن المصري", village: "عين الجوز", area: 11.3, status: "inactive" },
    { id: "m6", name: "نوال قعدان", village: "وادي السنديان", area: 9.6, status: "active" },
  ],
  crops: [
    { id: "c1", name: "رمان", memberName: "أبو خليل الحوراني", quantityKg: 2340, date: "2024-10-04", status: "stored" },
    { id: "c2", name: "زيتون", memberName: "يوسف الدبس", quantityKg: 4120, date: "2024-10-21", status: "sold" },
    { id: "c3", name: "تين", memberName: "سلمى عيسى", quantityKg: 615, date: "2024-08-17", status: "sold" },
    { id: "c4", name: "رمان", memberName: "ريما نصّار", quantityKg: 1180, date: "2024-10-11", status: "harvested" },
    { id: "c5", name: "عنب", memberName: "نوال قعدان", quantityKg: 1475, date: "2024-09-02", status: "stored" },
    { id: "c6", name: "زيتون", memberName: "أبو خليل الحوراني", quantityKg: 2890, date: "2024-11-03", status: "harvested" },
    { id: "c7", name: "لوز", memberName: "يوسف الدبس", quantityKg: 438, date: "2024-07-26", status: "sold" },
  ],
  sales: [
    { id: "s1", customer: "معصرة الجليل", crop: "زيتون", quantityKg: 3200, pricePerKg: 1.85, date: "2024-10-28", status: "paid" },
    { id: "s2", customer: "سوق الخضار المركزي", crop: "رمان", quantityKg: 940, pricePerKg: 2.4, date: "2024-10-15", status: "paid" },
    { id: "s3", customer: "مخبز الأمانة", crop: "تين", quantityKg: 280, pricePerKg: 3.15, date: "2024-08-22", status: "paid" },
    { id: "s4", customer: "شركة عصائر البيدر", crop: "رمان", quantityKg: 1250, pricePerKg: 2.1, date: "2024-11-06", status: "pending" },
    { id: "s5", customer: "متجر الحقل", crop: "عنب", quantityKg: 410, pricePerKg: 2.75, date: "2024-09-09", status: "cancelled" },
    { id: "s6", customer: "حلويات الشام", crop: "لوز", quantityKg: 390, pricePerKg: 7.6, date: "2024-08-01", status: "pending" },
  ],
  inventory: [
    { id: "i1", name: "صناديق بلاستيك 20 كغ", category: "تعبئة", quantity: 340, unit: "صندوق", minimum: 200 },
    { id: "i2", name: "سماد عضوي", category: "مدخلات زراعية", quantity: 18, unit: "كيس", minimum: 25 },
    { id: "i3", name: "شبك حماية الطيور", category: "معدات", quantity: 6, unit: "لفة", minimum: 4 },
    { id: "i4", name: "عبوات زيت 5 لتر", category: "تعبئة", quantity: 95, unit: "عبوة", minimum: 120 },
    { id: "i5", name: "مقصات تقليم", category: "أدوات", quantity: 22, unit: "قطعة", minimum: 10 },
  ],
};

const KEY = (k: string) => `tel-rummaneh:${k}`;
const listeners = new Set<() => void>();

function read<K extends CollectionKey>(k: K): Collections[K][] {
  try {
    const raw = localStorage.getItem(KEY(k));
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  localStorage.setItem(KEY(k), JSON.stringify(seeds[k]));
  return seeds[k];
}

export function useCollection<K extends CollectionKey>(k: K) {
  const [items, setItems] = useState<Collections[K][]>(() => read(k));
  useEffect(() => {
    const fn = () => setItems(read(k));
    listeners.add(fn);
    return () => { listeners.delete(fn); };
  }, [k]);
  const save = useCallback((next: Collections[K][]) => {
    localStorage.setItem(KEY(k), JSON.stringify(next));
    listeners.forEach((l) => l());
  }, [k]);
  const upsert = useCallback((item: Omit<Collections[K], "id"> & { id?: string }) => {
    const cur = read(k);
    if (item.id) save(cur.map((x) => (x.id === item.id ? (item as Collections[K]) : x)));
    else save([{ ...(item as object), id: Math.random().toString(36).slice(2, 9) } as Collections[K], ...cur]);
  }, [k, save]);
  const remove = useCallback((id: string) => save(read(k).filter((x) => x.id !== id)), [k, save]);
  return { items, upsert, remove };
}

export function resetDemo() {
  (Object.keys(seeds) as CollectionKey[]).forEach((k) => localStorage.setItem(KEY(k), JSON.stringify(seeds[k])));
  listeners.forEach((l) => l());
}

export const fmt = (n: number, d = 0) => n.toLocaleString("ar-EG", { maximumFractionDigits: d, minimumFractionDigits: 0 });
export const money = (n: number) => n.toLocaleString("ar-EG", { maximumFractionDigits: 2, minimumFractionDigits: 2 }) + " د.أ";
export const date = (s: string) => { const d = new Date(s); return isNaN(+d) ? s : d.toLocaleDateString("ar-EG", { day: "numeric", month: "short", year: "numeric" }); };

export function exportCsv(name: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const csv = "\uFEFF" + [headers, ...rows].map((r) => r.map(esc).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = `${name}.csv`; a.click();
  URL.revokeObjectURL(url);
}
