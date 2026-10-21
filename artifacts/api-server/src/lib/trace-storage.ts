import type { PoolClient } from "@workspace/db";
import type { Ledger } from "./trace-domain";
import { DomainError, initialLedger } from "./trace-domain";

type Client = PoolClient;
const businessKeys = ["growers", "buyers", "deliveries", "payments", "shipments"] as const;

/** The ledger is only auxiliary data, never a second source of business rows. */
export function ledgerMetadata(s: Ledger) {
  const { growers: _g, buyers: _b, deliveries: _d, payments: _p, shipments: _s, ...metadata } = s;
  return metadata;
}

export async function lockBusinessTables(client: Client) {
  // Together with the ledger row lock this serializes IDs and snapshots, even
  // against concurrent external SQL inserts. No schema changes occur at runtime.
  await client.query("LOCK TABLE growers, buyer_crm, deliveries, payments, shipments, shipment_deliveries IN SHARE ROW EXCLUSIVE MODE");
}

export async function readRelationalState(client: Client, metadata: Partial<Ledger>, cooperativeId = 1): Promise<Ledger> {
  if (!Number.isSafeInteger(cooperativeId) || cooperativeId < 1) throw new DomainError("تعاونية غير صالحة");
  for (const key of businessKeys) {
    if (metadata[key]?.length) throw new DomainError("توجد سجلات أعمال في التخزين القديم؛ يلزم ترحيلها قبل المتابعة", 503);
  }
  const s: Ledger = {
    ...initialLedger(), version: metadata.version ?? 0, staff: metadata.staff ?? [],
    prices: metadata.prices ?? [], audit: metadata.audit ?? [], requests: metadata.requests ?? [],
  };
  const growers = await client.query("SELECT grower_id,grower_name,village,hectares,workflow FROM growers WHERE cooperative_id=$1 ORDER BY grower_id", [cooperativeId]);
  s.growers = growers.rows.map(r => ({
    ...(r.workflow ?? {}), id: String(r.grower_id), name: r.grower_name, village: r.village ?? "", phone: r.workflow?.phone ?? "", legacy: !r.workflow,
    ...(r.hectares == null ? {} : { hectares: Number(r.hectares) }),
  }));
  const buyers = await client.query("SELECT buyer_id,buyer_name,country,contract_status,requires_certification,contact_email,notes FROM buyer_crm WHERE cooperative_id=$1 ORDER BY buyer_id", [cooperativeId]);
  s.buyers = buyers.rows.map(r => ({
    id: String(r.buyer_id), name: r.buyer_name, country: r.country ?? "",
    contractStatus: r.contract_status ?? "", requiresCertification: r.requires_certification ?? false,
    contactEmail: r.contact_email ?? "", notes: r.notes ?? "",
  }));
  const deliveries = await client.query("SELECT delivery_id,grower_id,delivery_date::text,gross_weight_kg,delivery_value_ils,grade,grader_name,legible,notes,workflow FROM deliveries WHERE cooperative_id=$1 ORDER BY delivery_id", [cooperativeId]);
  s.deliveries = deliveries.rows.map(r => {
    const w = r.workflow;
    return {
      number: `LEGACY-D-${r.delivery_id}`, crop: "", createdBy: "", createdAt: "", status: "received", evaluations: [],
      ...(w ?? {}), id: String(r.delivery_id), growerId: String(r.grower_id),
      date: r.delivery_date ?? "", weight: r.gross_weight_kg == null ? 0 : Number(r.gross_weight_kg),
      deliveryValueIls: r.delivery_value_ils == null ? null : Number(r.delivery_value_ils),
      legacy: !w,
      ...(r.grade == null ? {} : { legacyGrade: r.grade }),
      ...(r.grader_name == null ? {} : { legacyGrader: r.grader_name }),
      ...(r.notes == null ? {} : { legacyNotes: r.notes }),
      ...(r.legible == null ? {} : { legible: r.legible }),
    };
  });
  const payments = await client.query("SELECT payment_id,grower_id,season,calculated_share_kg,amount_ils,paid_date::text,dispute_flag,dispute_notes,workflow FROM payments WHERE cooperative_id=$1 ORDER BY payment_id", [cooperativeId]);
  s.payments = payments.rows.map(r => {
    const w = r.workflow;
    return {
      id: String(r.payment_id), growerId: String(r.grower_id),
      amount: w && w.currency !== "ILS" ? Number(w.foreignAmount) : Number(r.amount_ils ?? 0),
      currency: w?.currency ?? "ILS", date: r.paid_date ?? "", method: w?.method ?? "",
      reference: w?.reference ?? "", actor: w?.actor ?? "", at: w?.at ?? "",
      legacy: !w, paidConfirmed: !!w && w.paidConfirmed === true && r.dispute_flag !== true,
      ...(r.season == null ? {} : { season: r.season }),
      ...(r.dispute_flag == null ? {} : { disputeFlag: r.dispute_flag }),
      ...(r.dispute_notes == null ? {} : { disputeNotes: r.dispute_notes }),
      ...(r.amount_ils == null ? {} : { recordedAmount: Number(r.amount_ils) }),
      ...(r.calculated_share_kg == null ? {} : { calculatedShareKg: Number(r.calculated_share_kg) }),
    };
  });
  const links = await client.query("SELECT shipment_id,delivery_id,allocated_weight_kg FROM shipment_deliveries WHERE cooperative_id=$1 ORDER BY shipment_id,delivery_id", [cooperativeId]);
  const shipments = await client.query("SELECT shipment_id,ship_date::text,buyer_id,destination_country,total_weight_kg,certification_required,workflow FROM shipments WHERE cooperative_id=$1 ORDER BY shipment_id", [cooperativeId]);
  s.shipments = shipments.rows.map(r => ({
    number: `LEGACY-S-${r.shipment_id}`, status: "preparing", actor: "", at: "",
    ...(r.workflow ?? {}), id: String(r.shipment_id), legacy: !r.workflow,
    buyer: s.buyers.find(b => b.id === String(r.buyer_id))?.name ?? "",
    ...(r.buyer_id == null ? {} : { buyerId: String(r.buyer_id) }),
    destination: r.destination_country ?? "", date: r.ship_date ?? "",
    ...(r.total_weight_kg == null ? {} : { reportedWeight: Number(r.total_weight_kg) }),
    ...(r.certification_required == null ? {} : { certificationRequired: r.certification_required }),
    lines: links.rows.filter(l => l.shipment_id === r.shipment_id).map(l => ({
      deliveryId: String(l.delivery_id),
      // Compatibility sentinel only. Consumers MUST check allocationUnknown.
      // CSV and availability calculations never treat this as a measured zero.
      weight: l.allocated_weight_kg == null ? 0 : Number(l.allocated_weight_kg),
      ...(l.allocated_weight_kg == null ? { allocationUnknown: true } : {}),
    })),
  }));
  return s;
}

function extension(row: object, exclude: string[]) {
  return JSON.stringify(Object.fromEntries(Object.entries(row).filter(([key]) => !exclude.includes(key))));
}
const tables = {
  growers: ["growers", "grower_id"], buyers: ["buyer_crm", "buyer_id"],
  deliveries: ["deliveries", "delivery_id"], payments: ["payments", "payment_id"], shipments: ["shipments", "shipment_id"],
} as const;

/** Write only command changes. Source historical columns are never rewritten. */
export async function persistRelationalState(client: Client, before: Ledger, s: Ledger, cooperativeId = 1) {
  if (!Number.isSafeInteger(cooperativeId) || cooperativeId < 1) throw new DomainError("تعاونية غير صالحة");
  const ids = new Map<string, string>();
  for (const key of businessKeys) {
    const existing = new Set(before[key].map(row => row.id));
    const additions = s[key].filter(row => !existing.has(row.id));
    if (!additions.length) continue;
    const [table, column] = tables[key]; // identifiers come only from this fixed allowlist
    const result = await client.query(`SELECT COALESCE(MAX(${column}),0) AS last_id FROM ${table}`);
    let next = Number(result.rows[0].last_id);
    for (const row of additions) {
      next += 1;
      if (!Number.isSafeInteger(next) || next > 2147483647) throw new DomainError("نفدت معرفات السجلات المتاحة", 503);
      ids.set(row.id, String(next));
      row.id = String(next);
    }
  }
  const mapped = (id: string) => ids.get(id) ?? id;
  for (const d of s.deliveries) d.growerId = mapped(d.growerId);
  for (const p of s.payments) p.growerId = mapped(p.growerId);
  for (const sh of s.shipments) {
    if (sh.buyerId) sh.buyerId = mapped(sh.buyerId);
    for (const line of sh.lines) line.deliveryId = mapped(line.deliveryId);
  }
  for (const audit of s.audit) audit.entityId = mapped(audit.entityId);
  for (const g of s.growers) {
    const old = before.growers.find(old => old.id === g.id);
    const workflow = extension(g, ["id","name","village","hectares","legacy"]);
    if (!old) {
      await client.query("INSERT INTO growers(grower_id,grower_name,village,hectares,workflow,cooperative_id) VALUES($1,$2,$3,$4,$5::jsonb,$6)",
        [g.id,g.name,g.village,g.hectares ?? null,workflow,cooperativeId]);
    } else if (JSON.stringify(old) !== JSON.stringify(g)) {
      if ((old as typeof old & {legacy?: boolean}).legacy) throw new DomainError("لا يجوز الكتابة فوق مصدر تاريخي");
      await client.query("UPDATE growers SET grower_name=$2,village=$3,hectares=$4,workflow=$5::jsonb WHERE grower_id=$1 AND cooperative_id=$6",
        [g.id,g.name,g.village,g.hectares ?? null,workflow,cooperativeId]);
    }
  }
  for (const b of s.buyers.filter(b => !before.buyers.some(old => old.id === b.id))) {
    await client.query("INSERT INTO buyer_crm(buyer_id,buyer_name,country,contract_status,requires_certification,contact_email,notes,cooperative_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [b.id,b.name,b.country,b.contractStatus,b.requiresCertification,b.contactEmail,b.notes,cooperativeId]);
  }
  const deliverySource = ["id","growerId","weight","date","legacy","legacyGrade","legacyGrader","legacyNotes","legible","deliveryValueIls"];
  for (const d of s.deliveries) {
    const old = before.deliveries.find(old => old.id === d.id);
    if (!old) {
      await client.query("INSERT INTO deliveries(delivery_id,grower_id,delivery_date,gross_weight_kg,workflow,cooperative_id,grade,grader_name,notes,delivery_value_ils) VALUES($1,$2,$3,$4,$5::jsonb,$6,$7,$8,$9,$10)",
        [d.id,d.growerId,d.date,d.weight,extension(d,deliverySource),cooperativeId,d.recordedGrade ?? null,d.graderName ?? null,d.notes ?? null,d.deliveryValueIls ?? null]);
    } else if (JSON.stringify(old) !== JSON.stringify(d)) {
      // A manual-value-only correction must never rewrite historical source or
      // workflow data, even for operational rows with later quality decisions.
      if (extension(old,["deliveryValueIls"]) === extension(d,["deliveryValueIls"])) {
        await client.query("UPDATE deliveries SET delivery_value_ils=$2 WHERE delivery_id=$1 AND cooperative_id=$3",
          [d.id,d.deliveryValueIls ?? null,cooperativeId]);
        continue;
      }
      if (old.legacy) throw new DomainError("لا يجوز الكتابة فوق مصدر تاريخي");
      const evaluation = d.evaluations.at(-1);
      await client.query("UPDATE deliveries SET workflow=$2::jsonb,grade=$3,grader_name=$4,grower_id=$5,delivery_date=$6,gross_weight_kg=$7,notes=$9,delivery_value_ils=$10 WHERE delivery_id=$1 AND cooperative_id=$8",
        [d.id,extension(d,deliverySource),evaluation?.grade ?? d.recordedGrade ?? d.legacyGrade ?? null,evaluation?.actor ?? d.graderName ?? d.legacyGrader ?? null,d.growerId,d.date,d.weight,cooperativeId,d.notes ?? d.legacyNotes ?? null,d.deliveryValueIls ?? null]);
    }
  }
  for (const p of s.payments.filter(p => !before.payments.some(old => old.id === p.id))) {
    const workflow = {currency:p.currency, ...(p.currency === "ILS" ? {} : {foreignAmount:p.amount}),
      method:p.method,reference:p.reference,actor:p.actor,at:p.at,paidConfirmed:p.paidConfirmed === true};
    await client.query("INSERT INTO payments(payment_id,grower_id,season,amount_ils,paid_date,dispute_flag,workflow,cooperative_id) VALUES($1,$2,$3,$4,$5,false,$6::jsonb,$7)",
      [p.id,p.growerId,p.season,p.currency === "ILS" ? p.amount : null,p.date,JSON.stringify(workflow),cooperativeId]);
  }
  const shipmentSource = ["id","buyerId","buyer","destination","date","lines","legacy","certificationRequired","reportedWeight"];
  for (const sh of s.shipments) {
    const old = before.shipments.find(old => old.id === sh.id);
    if (!old) {
      await client.query("INSERT INTO shipments(shipment_id,ship_date,buyer_id,destination_country,total_weight_kg,certification_required,workflow,cooperative_id) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8)",
        [sh.id,sh.date,sh.buyerId,sh.destination,sh.lines.reduce((n,l) => n + Math.round(l.weight * 1000),0)/1000,
          sh.certificationRequired ?? null,extension(sh,shipmentSource),cooperativeId]);
      for (const line of sh.lines) {
        if (line.allocationUnknown) throw new DomainError("لا يمكن إنشاء تخصيص بوزن مجهول");
        await client.query("INSERT INTO shipment_deliveries(shipment_id,delivery_id,allocated_weight_kg,cooperative_id) VALUES($1,$2,$3,$4)",
          [sh.id,line.deliveryId,line.weight,cooperativeId]);
      }
    } else if (JSON.stringify(old) !== JSON.stringify(sh)) {
      if (old.legacy) throw new DomainError("لا يجوز تغيير حالة شحنة تاريخية غير موثقة");
      await client.query("UPDATE shipments SET workflow=$2::jsonb WHERE shipment_id=$1 AND cooperative_id=$3", [sh.id,extension(sh,shipmentSource),cooperativeId]);
    }
  }
}
