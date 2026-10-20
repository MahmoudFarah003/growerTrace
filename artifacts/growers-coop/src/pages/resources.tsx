import { ResourcePage, StatusPill, Stat, req, pos } from "@/components/resource-page";
import { useCollection, fmt, money, date, type Member, type Crop, type Sale, type InventoryItem } from "@/lib/store";

const today = () => new Date().toISOString().slice(0, 10);

export const memberStatus = { active: "عضو فاعل", inactive: "غير فاعل" } as const;
export const cropStatus = { harvested: "مقطوف", stored: "في المخزن", sold: "مُباع" } as const;
export const saleStatus = { pending: "بانتظار الدفع", paid: "مدفوع", cancelled: "ملغى" } as const;
const opts = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));

export function MembersPage() {
  const { items, upsert, remove } = useCollection("members");
  const villages = [...new Set(items.map((m) => m.village))];
  return (
    <ResourcePage
      title="الأعضاء" subtitle="مزارعو التعاونية وقراهم ومساحات أراضيهم بالدونم." noun="عضو" csvName="members"
      items={items}
      columns={[
        { label: "الاسم", render: (r) => <span className="font-medium">{r.name}</span>, csv: (r) => r.name },
        { label: "القرية", render: (r) => r.village, csv: (r) => r.village },
        { label: "المساحة", render: (r) => <span className="num">{fmt(r.area, 2)} دونم</span>, csv: (r) => r.area },
        { label: "الحالة", render: (r) => <StatusPill tone={r.status === "active" ? "olive" : "slate"}>{memberStatus[r.status]}</StatusPill>, csv: (r) => memberStatus[r.status] },
      ]}
      fields={[
        { name: "name", label: "الاسم الكامل", type: "text" },
        { name: "village", label: "القرية", type: "text", list: villages },
        { name: "area", label: "المساحة (دونم)", type: "number", min: 0, step: "0.01" },
        { name: "status", label: "الحالة", type: "select", options: opts(memberStatus) },
      ]}
      searchText={(r) => `${r.name} ${r.village}`}
      filter={{ label: "الحالات", get: (r) => r.status, options: opts(memberStatus) }}
      empty={() => ({ name: "", village: "", area: "", status: "active" })}
      toForm={(r) => ({ name: r.name, village: r.village, area: String(r.area), status: r.status })}
      validate={(v) => pos(v, ["area"], req(v, ["name", "village", "area", "status"]))}
      fromForm={(v) => ({ name: v.name.trim(), village: v.village.trim(), area: Number(v.area), status: v.status as Member["status"] })}
      onSave={upsert} onDelete={remove}
      summary={(rows) => (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="أعضاء معروضون" value={fmt(rows.length)} />
          <Stat label="فاعلون" value={fmt(rows.filter((r) => r.status === "active").length)} />
          <Stat label="مجموع المساحة" value={`${fmt(rows.reduce((s, r) => s + r.area, 0), 1)} دونم`} />
          <Stat label="قرى" value={fmt(new Set(rows.map((r) => r.village)).size)} />
        </div>
      )}
    />
  );
}

export function CropsPage() {
  const { items, upsert, remove } = useCollection("crops");
  const { items: members } = useCollection("members");
  const names = [...new Set(items.map((c) => c.name))];
  return (
    <ResourcePage
      title="سجل الحصاد" subtitle="كل قطفة يسجّلها مزارع، من الشجرة إلى المخزن إلى البيع." noun="حصاد" csvName="crops"
      items={[...items].sort((a, b) => b.date.localeCompare(a.date))}
      columns={[
        { label: "المحصول", render: (r) => <span className="font-medium">{r.name}</span>, csv: (r) => r.name },
        { label: "المزارع", render: (r) => r.memberName, csv: (r) => r.memberName },
        { label: "الكمية", render: (r) => <span className="num">{fmt(r.quantityKg)} كغ</span>, csv: (r) => r.quantityKg },
        { label: "التاريخ", render: (r) => <span className="num text-muted-foreground">{date(r.date)}</span>, csv: (r) => r.date },
        { label: "الحالة", render: (r) => <StatusPill tone={r.status === "sold" ? "olive" : r.status === "stored" ? "amber" : "rose"}>{cropStatus[r.status]}</StatusPill>, csv: (r) => cropStatus[r.status] },
      ]}
      fields={[
        { name: "name", label: "المحصول", type: "text", list: names, placeholder: "رمان، زيتون..." },
        { name: "memberName", label: "المزارع", type: "select", options: members.map((m) => ({ value: m.name, label: m.name })) },
        { name: "quantityKg", label: "الكمية (كغ)", type: "number", min: 0, step: "0.1" },
        { name: "date", label: "تاريخ القطف", type: "date" },
        { name: "status", label: "الحالة", type: "select", options: opts(cropStatus) },
      ]}
      searchText={(r) => `${r.name} ${r.memberName}`}
      filter={{ label: "الحالات", get: (r) => r.status, options: opts(cropStatus) }}
      empty={() => ({ name: "", memberName: "", quantityKg: "", date: today(), status: "harvested" })}
      toForm={(r) => ({ name: r.name, memberName: r.memberName, quantityKg: String(r.quantityKg), date: r.date, status: r.status })}
      validate={(v) => pos(v, ["quantityKg"], req(v, ["name", "memberName", "quantityKg", "date", "status"]))}
      fromForm={(v) => ({ name: v.name.trim(), memberName: v.memberName, quantityKg: Number(v.quantityKg), date: v.date, status: v.status as Crop["status"] })}
      onSave={upsert} onDelete={remove}
      summary={(rows) => (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="إجمالي المعروض" value={`${fmt(rows.reduce((s, r) => s + r.quantityKg, 0))} كغ`} />
          <Stat label="في المخزن" value={`${fmt(rows.filter((r) => r.status === "stored").reduce((s, r) => s + r.quantityKg, 0))} كغ`} />
          <Stat label="مُباع" value={`${fmt(rows.filter((r) => r.status === "sold").reduce((s, r) => s + r.quantityKg, 0))} كغ`} />
          <Stat label="أصناف" value={fmt(new Set(rows.map((r) => r.name)).size)} />
        </div>
      )}
    />
  );
}

export function SalesPage() {
  const { items, upsert, remove } = useCollection("sales");
  const { items: crops } = useCollection("crops");
  return (
    <ResourcePage
      title="المبيعات المشتركة" subtitle="صفقات التعاونية مع المعاصر والأسواق والمصانع." noun="بيع" csvName="sales"
      items={[...items].sort((a, b) => b.date.localeCompare(a.date))}
      rowTone={(r) => (r.status === "cancelled" ? "opacity-60" : undefined)}
      columns={[
        { label: "الزبون", render: (r) => <span className="font-medium">{r.customer}</span>, csv: (r) => r.customer },
        { label: "المحصول", render: (r) => r.crop, csv: (r) => r.crop },
        { label: "الكمية", render: (r) => <span className="num">{fmt(r.quantityKg)} كغ</span>, csv: (r) => r.quantityKg },
        { label: "سعر الكيلو", render: (r) => <span className="num">{money(r.pricePerKg)}</span>, csv: (r) => r.pricePerKg },
        { label: "القيمة", render: (r) => <span className="num font-semibold">{money(r.quantityKg * r.pricePerKg)}</span>, csv: (r) => (r.quantityKg * r.pricePerKg).toFixed(2) },
        { label: "التاريخ", render: (r) => <span className="num text-muted-foreground">{date(r.date)}</span>, csv: (r) => r.date },
        { label: "الحالة", render: (r) => <StatusPill tone={r.status === "paid" ? "olive" : r.status === "pending" ? "amber" : "slate"}>{saleStatus[r.status]}</StatusPill>, csv: (r) => saleStatus[r.status] },
      ]}
      fields={[
        { name: "customer", label: "الزبون", type: "text" },
        { name: "crop", label: "المحصول", type: "text", list: [...new Set(crops.map((c) => c.name))] },
        { name: "quantityKg", label: "الكمية (كغ)", type: "number", min: 0, step: "0.1" },
        { name: "pricePerKg", label: "سعر الكيلو (د.أ)", type: "number", min: 0, step: "0.01" },
        { name: "date", label: "التاريخ", type: "date" },
        { name: "status", label: "الحالة", type: "select", options: opts(saleStatus) },
      ]}
      searchText={(r) => `${r.customer} ${r.crop}`}
      filter={{ label: "الحالات", get: (r) => r.status, options: opts(saleStatus) }}
      empty={() => ({ customer: "", crop: "", quantityKg: "", pricePerKg: "", date: today(), status: "pending" })}
      toForm={(r) => ({ customer: r.customer, crop: r.crop, quantityKg: String(r.quantityKg), pricePerKg: String(r.pricePerKg), date: r.date, status: r.status })}
      validate={(v) => pos(v, ["quantityKg", "pricePerKg"], req(v, ["customer", "crop", "quantityKg", "pricePerKg", "date", "status"]))}
      fromForm={(v) => ({ customer: v.customer.trim(), crop: v.crop.trim(), quantityKg: Number(v.quantityKg), pricePerKg: Number(v.pricePerKg), date: v.date, status: v.status as Sale["status"] })}
      onSave={upsert} onDelete={remove}
      summary={(rows) => {
        const live = rows.filter((r) => r.status !== "cancelled");
        const val = (xs: Sale[]) => xs.reduce((s, r) => s + r.quantityKg * r.pricePerKg, 0);
        return (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="قيمة المبيعات" value={money(val(live))} hint="بدون الملغاة" />
            <Stat label="محصّل" value={money(val(live.filter((r) => r.status === "paid")))} />
            <Stat label="مستحق" value={money(val(live.filter((r) => r.status === "pending")))} />
            <Stat label="كمية مباعة" value={`${fmt(live.reduce((s, r) => s + r.quantityKg, 0))} كغ`} />
          </div>
        );
      }}
    />
  );
}

export function InventoryPage() {
  const { items, upsert, remove } = useCollection("inventory");
  const cats = [...new Set(items.map((i) => i.category))];
  return (
    <ResourcePage
      title="المخزون" subtitle="مستلزمات التعبئة والمدخلات والأدوات المشتركة. الصفوف المظللة تحت الحد الأدنى." noun="صنف" csvName="inventory"
      items={items}
      rowTone={(r) => (r.quantity < r.minimum ? "bg-[hsl(36_80%_50%/.07)]" : undefined)}
      columns={[
        { label: "الصنف", render: (r) => <span className="font-medium">{r.name}</span>, csv: (r) => r.name },
        { label: "الفئة", render: (r) => r.category, csv: (r) => r.category },
        { label: "الكمية", render: (r) => {
          const pct = Math.min(100, (r.quantity / Math.max(r.minimum * 2, 1)) * 100);
          return (<div className="min-w-28"><span className="num">{fmt(r.quantity)} {r.unit}</span>
            <div className="mt-1 h-1 rounded-full bg-muted"><div className={r.quantity < r.minimum ? "h-full rounded-full bg-[hsl(36_75%_48%)]" : "h-full rounded-full bg-[hsl(78_30%_38%)]"} style={{ width: `${pct}%` }} /></div></div>);
        }, csv: (r) => r.quantity },
        { label: "الوحدة", render: (r) => r.unit, csv: (r) => r.unit, className: "hidden lg:table-cell" },
        { label: "الحد الأدنى", render: (r) => <span className="num text-muted-foreground">{fmt(r.minimum)}</span>, csv: (r) => r.minimum },
        { label: "الوضع", render: (r) => r.quantity < r.minimum ? <StatusPill tone="amber">يحتاج تزويد</StatusPill> : <StatusPill tone="olive">كافٍ</StatusPill>, csv: (r) => (r.quantity < r.minimum ? "يحتاج تزويد" : "كاف") },
      ]}
      fields={[
        { name: "name", label: "اسم الصنف", type: "text" },
        { name: "category", label: "الفئة", type: "text", list: cats },
        { name: "unit", label: "الوحدة", type: "text", list: [...new Set(items.map((i) => i.unit))] },
        { name: "quantity", label: "الكمية الحالية", type: "number", min: 0 },
        { name: "minimum", label: "الحد الأدنى", type: "number", min: 0 },
      ]}
      searchText={(r) => `${r.name} ${r.category}`}
      filter={{ label: "الفئات", get: (r) => r.category, options: cats.map((c) => ({ value: c, label: c })) }}
      empty={() => ({ name: "", category: "", unit: "", quantity: "", minimum: "" })}
      toForm={(r) => ({ name: r.name, category: r.category, unit: r.unit, quantity: String(r.quantity), minimum: String(r.minimum) })}
      validate={(v) => pos(v, ["quantity", "minimum"], req(v, ["name", "category", "unit", "quantity", "minimum"]), true)}
      fromForm={(v) => ({ name: v.name.trim(), category: v.category.trim(), unit: v.unit.trim(), quantity: Number(v.quantity), minimum: Number(v.minimum) })}
      onSave={upsert} onDelete={remove}
      summary={(rows) => (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <Stat label="أصناف" value={fmt(rows.length)} />
          <Stat label="تحت الحد الأدنى" value={fmt(rows.filter((r) => r.quantity < r.minimum).length)} />
          <Stat label="فئات" value={fmt(new Set(rows.map((r) => r.category)).size)} />
        </div>
      )}
    />
  );
}
