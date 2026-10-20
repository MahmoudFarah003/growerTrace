import { useMemo, useState, type ReactNode } from "react";
import { Plus, Search, Download, Pencil, Trash2, X, Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { exportCsv } from "@/lib/store";
import { cn } from "@/lib/utils";

export type Field = {
  name: string; label: string; type: "text" | "number" | "date" | "select";
  options?: { value: string; label: string }[]; min?: number; step?: string; placeholder?: string; list?: string[];
};
export type Column<T> = { label: string; render: (r: T) => ReactNode; csv: (r: T) => string | number; className?: string };

type Props<T extends { id: string }> = {
  title: string; subtitle: string; noun: string; csvName: string;
  items: T[]; columns: Column<T>[]; fields: Field[];
  searchText: (r: T) => string;
  filter?: { label: string; get: (r: T) => string; options: { value: string; label: string }[] };
  empty: () => Record<string, string>;
  toForm: (r: T) => Record<string, string>;
  validate: (v: Record<string, string>) => Record<string, string>;
  fromForm: (v: Record<string, string>) => Omit<T, "id">;
  onSave: (r: Omit<T, "id"> & { id?: string }) => void;
  onDelete: (id: string) => void;
  summary?: (rows: T[]) => ReactNode;
  rowTone?: (r: T) => string | undefined;
};

export function StatusPill({ tone, children }: { tone: "rose" | "olive" | "amber" | "slate"; children: ReactNode }) {
  const t = {
    rose: "bg-primary/10 text-primary ring-primary/20",
    olive: "bg-[hsl(78_30%_38%/.12)] text-[hsl(80_35%_26%)] ring-[hsl(78_30%_38%/.25)]",
    amber: "bg-[hsl(36_80%_50%/.14)] text-[hsl(30_70%_30%)] ring-[hsl(36_70%_50%/.3)]",
    slate: "bg-muted text-muted-foreground ring-border",
  }[tone];
  return <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap", t)}><span className="size-1.5 rounded-full bg-current opacity-70" />{children}</span>;
}

export function ResourcePage<T extends { id: string }>(p: Props<T>) {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [f, setF] = useState("all");
  const [editing, setEditing] = useState<T | null>(null);
  const [open, setOpen] = useState(false);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [del, setDel] = useState<T | null>(null);

  const rows = useMemo(() => p.items.filter((r) =>
    (!q.trim() || p.searchText(r).toLowerCase().includes(q.trim().toLowerCase())) &&
    (f === "all" || !p.filter || p.filter.get(r) === f)), [p, q, f]);

  const openNew = () => { setEditing(null); setVals(p.empty()); setErrs({}); setOpen(true); };
  const openEdit = (r: T) => { setEditing(r); setVals(p.toForm(r)); setErrs({}); setOpen(true); };
  const submit = () => {
    const e = p.validate(vals);
    setErrs(e);
    if (Object.keys(e).length) return;
    p.onSave({ ...p.fromForm(vals), ...(editing ? { id: editing.id } : {}) } as Omit<T, "id"> & { id?: string });
    setOpen(false);
    toast({ title: editing ? `تم تحديث ${p.noun}` : `تمت إضافة ${p.noun}`, description: "حُفظ التغيير في متصفحك." });
  };
  const doExport = () => {
    exportCsv(p.csvName, p.columns.map((c) => c.label), rows.map((r) => p.columns.map((c) => c.csv(r))));
    toast({ title: "تم تصدير الملف", description: `${rows.length} سجل في ${p.csvName}.csv` });
  };

  return (
    <div className="space-y-5">
      <header className="rise flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-3xl text-foreground">{p.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{p.subtitle}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={doExport} data-testid="button-export" className="gap-2"><Download className="size-4" />تصدير CSV</Button>
          <Button onClick={openNew} data-testid="button-add" className="gap-2 transition-transform active:scale-[.97]"><Plus className="size-4" />إضافة {p.noun}</Button>
        </div>
      </header>

      {p.summary && <div className="rise" style={{ animationDelay: "60ms" }}>{p.summary(rows)}</div>}

      <div className="rise rounded-xl border bg-card shadow-[0_1px_0_hsl(30_20%_80%),0_12px_30px_-20px_hsl(346_40%_20%/.35)]" style={{ animationDelay: "120ms" }}>
        <div className="flex flex-col gap-2 border-b p-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث..." className="pr-9 pl-9 bg-background" data-testid="input-search" />
            {q && <button onClick={() => setQ("")} className="absolute left-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground" data-testid="button-clear-search"><X className="size-3.5" /></button>}
          </div>
          {p.filter && (
            <Select value={f} onValueChange={setF}>
              <SelectTrigger className="sm:w-48 bg-background" data-testid="select-filter"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">كل {p.filter.label}</SelectItem>
                {p.filter.options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          )}
          <span className="num text-xs text-muted-foreground sm:ps-2" data-testid="text-count">{rows.length} من {p.items.length}</span>
        </div>

        {rows.length === 0 ? (
          <div className="seed-dots flex flex-col items-center gap-3 px-6 py-16 text-center">
            <div className="grid size-12 place-items-center rounded-full bg-accent text-primary"><Inbox className="size-5" /></div>
            <p className="font-display text-lg">{p.items.length ? "لا نتائج مطابقة" : "لا توجد سجلات بعد"}</p>
            <p className="max-w-xs text-sm text-muted-foreground">{p.items.length ? "جرّب كلمة بحث أخرى أو أزل التصفية." : `ابدأ بإضافة أول ${p.noun}.`}</p>
            {p.items.length ? <Button variant="outline" size="sm" onClick={() => { setQ(""); setF("all"); }}>مسح التصفية</Button> : <Button size="sm" onClick={openNew}>إضافة {p.noun}</Button>}
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-right text-xs text-muted-foreground">
                    {p.columns.map((c) => <th key={c.label} className={cn("px-4 py-2.5 font-medium", c.className)}>{c.label}</th>)}
                    <th className="w-24" />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} data-testid={`row-${r.id}`} className={cn("group border-t transition-colors hover:bg-accent/40", p.rowTone?.(r))}>
                      {p.columns.map((c) => <td key={c.label} className={cn("px-4 py-3", c.className)}>{c.render(r)}</td>)}
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1 opacity-40 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                          <Button size="icon" variant="ghost" className="size-8" onClick={() => openEdit(r)} data-testid={`button-edit-${r.id}`} aria-label="تعديل"><Pencil className="size-3.5" /></Button>
                          <Button size="icon" variant="ghost" className="size-8 hover:text-destructive" onClick={() => setDel(r)} data-testid={`button-delete-${r.id}`} aria-label="حذف"><Trash2 className="size-3.5" /></Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y md:hidden">
              {rows.map((r) => (
                <li key={r.id} className={cn("p-4", p.rowTone?.(r))}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="font-semibold">{p.columns[0].render(r)}</div>
                    <div className="flex gap-1">
                      <Button size="icon" variant="ghost" className="size-8" onClick={() => openEdit(r)} aria-label="تعديل"><Pencil className="size-3.5" /></Button>
                      <Button size="icon" variant="ghost" className="size-8" onClick={() => setDel(r)} aria-label="حذف"><Trash2 className="size-3.5" /></Button>
                    </div>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                    {p.columns.slice(1).map((c) => (<div key={c.label}><dt className="text-xs text-muted-foreground">{c.label}</dt><dd>{c.render(r)}</dd></div>))}
                  </dl>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl" className="max-w-lg">
          <DialogHeader className="text-right sm:text-right">
            <DialogTitle className="font-display text-xl">{editing ? `تعديل ${p.noun}` : `${p.noun} جديد`}</DialogTitle>
            <DialogDescription>الحقول كلها مطلوبة. يُحفظ السجل محلياً في هذا المتصفح.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="grid gap-4 sm:grid-cols-2">
            {p.fields.map((fl) => (
              <div key={fl.name} className={cn("space-y-1.5", fl.type === "text" && "sm:col-span-2")}>
                <Label htmlFor={fl.name}>{fl.label}</Label>
                {fl.type === "select" ? (
                  <Select value={vals[fl.name]} onValueChange={(v) => setVals({ ...vals, [fl.name]: v })}>
                    <SelectTrigger id={fl.name} data-testid={`select-${fl.name}`}><SelectValue placeholder="اختر" /></SelectTrigger>
                    <SelectContent>{fl.options!.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                  </Select>
                ) : (
                  <>
                    <Input id={fl.name} type={fl.type} min={fl.min} step={fl.step} placeholder={fl.placeholder} list={fl.list ? `${fl.name}-list` : undefined}
                      value={vals[fl.name] ?? ""} onChange={(e) => setVals({ ...vals, [fl.name]: e.target.value })}
                      className={cn(errs[fl.name] && "border-destructive focus-visible:ring-destructive")} data-testid={`input-${fl.name}`} />
                    {fl.list && <datalist id={`${fl.name}-list`}>{fl.list.map((o) => <option key={o} value={o} />)}</datalist>}
                  </>
                )}
                {errs[fl.name] && <p className="rise text-xs text-destructive">{errs[fl.name]}</p>}
              </div>
            ))}
            <DialogFooter className="gap-2 sm:col-span-2 sm:justify-start">
              <Button type="submit" data-testid="button-save">{editing ? "حفظ التعديلات" : "إضافة"}</Button>
              <Button type="button" variant="ghost" onClick={() => setOpen(false)}>إلغاء</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!del} onOpenChange={(o) => !o && setDel(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader className="text-right sm:text-right">
            <AlertDialogTitle className="font-display">حذف {p.noun}؟</AlertDialogTitle>
            <AlertDialogDescription>سيُحذف السجل «{del ? String(p.columns[0].csv(del)) : ""}» نهائياً من هذا المتصفح. لا يمكن التراجع.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:justify-start">
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" data-testid="button-confirm-delete"
              onClick={() => { if (del) { p.onDelete(del.id); toast({ title: `تم حذف ${p.noun}` }); } setDel(null); }}>حذف</AlertDialogAction>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export const req = (v: Record<string, string>, keys: string[], e: Record<string, string> = {}) => {
  keys.forEach((k) => { if (!v[k]?.trim()) e[k] = "هذا الحقل مطلوب"; });
  return e;
};
export const pos = (v: Record<string, string>, keys: string[], e: Record<string, string>, allowZero = false) => {
  keys.forEach((k) => { if (!e[k]) { const n = Number(v[k]); if (isNaN(n) || (allowZero ? n < 0 : n <= 0)) e[k] = allowZero ? "أدخل رقماً صفراً أو أكبر" : "أدخل رقماً أكبر من صفر"; } });
  return e;
};

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="num mt-1 font-display text-xl text-foreground">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}
