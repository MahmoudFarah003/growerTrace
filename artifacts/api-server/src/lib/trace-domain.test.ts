import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { applyCommand, initialLedger, balance, remainingWeight } from "./trace-domain";
import { traceCsv } from "./trace-export";
import type { TraceCommand, Staff } from "@workspace/api-zod";

test("granular corrections retain attribution and cannot invalidate assessed or historical data", () => {
  const s = initialLedger();
  const user: Staff = {id:"stable",name:"Employee",role:"pending",cooperativeId:42,
    permissions:["read","farmers.create","farmers.edit","deliveries.create","deliveries.edit"]};
  const run = (action: TraceCommand["action"], payload: Record<string,unknown>, actor = user) =>
    applyCommand(s,actor,{action,payload,version:s.version,requestId:randomUUID()},"2026-10-21T10:00:00Z");
  run("addGrower",{name:"Before"});
  const growerId = s.growers[0]!.id;
  run("editGrower",{growerId,name:"After",village:"Village",phone:""});
  assert.equal(s.audit.at(-1)!.actorId,"stable");
  assert.equal(s.audit.at(-1)!.cooperativeId,42);
  assert.equal(s.audit.at(-1)!.before!.name,"Before");
  run("addDelivery",{growerId,crop:"Crop",weight:100,date:"2026-10-20"});
  const deliveryId = s.deliveries[0]!.id;
  const correction = {deliveryId,growerId,crop:"Crop",weight:95,date:"2026-10-20"};
  run("editDelivery",correction);
  assert.equal(s.deliveries[0]!.weight,95);
  for (const action of ["evaluate","approveDelivery","addPayment","createShipment","setStaff"] as const) {
    assert.throws(() => run(action,{}), /صلاحية/);
  }
  assert.throws(() => run("editDelivery",{...correction,actorId:"forged"}));
  run("evaluate",{deliveryId,grade:"A",acceptedWeight:90},{id:"e",name:"Evaluator",role:"evaluator"});
  assert.throws(() => run("editDelivery",correction));
  assert.throws(() => run("editGrower",{growerId,name:"Renamed"}));
  s.growers.push({id:"old",name:"Historical",phone:"",village:"",legacy:true});
  assert.throws(() => run("editGrower",{growerId:"old",name:"Renamed"}));
});

test("linked lifecycle, audit, immutable pricing, partial payments and allocations", () => {
  const s = initialLedger();
  const admin: Staff = {id:"owner",name:"مدير اختبار",role:"admin"};
  const run = (action: TraceCommand["action"], payload: Record<string,unknown>) =>
    applyCommand(s,admin,{action,payload,version:s.version,requestId:randomUUID()},"2026-10-21T10:00:00Z");
  run("addGrower",{name:"=TEST",village:"قرية",phone:""});
  const growerId = s.growers[0]!.id;
  run("addDelivery",{growerId,crop:"رمان",weight:100,date:"2026-10-20"});
  const deliveryId = s.deliveries[0]!.id;
  run("evaluate",{deliveryId,grade:"أ",acceptedWeight:90,reason:""});
  assert.throws(() => run("evaluate",{deliveryId,grade:"ب",acceptedWeight:85,reason:""}));
  run("evaluate",{deliveryId,grade:"أ",acceptedWeight:80,reason:"إعادة وزن"});
  run("addPrice",{crop:"رمان",grade:"أ",unitPrice:2.5,currency:"JOD",effectiveFrom:"2026-10-01"});
  run("approveDelivery",{deliveryId,priceId:s.prices[0]!.id});
  assert.equal(s.deliveries[0]!.amount,200);
  assert.equal(s.deliveries[0]!.evaluations.length,2);
  assert.throws(() => run("evaluate",{deliveryId,grade:"ب",acceptedWeight:50,reason:"تعديل"}));
  run("addPrice",{crop:"رمان",grade:"أ",unitPrice:3,currency:"JOD",effectiveFrom:"2026-10-01"});
  assert.equal(s.deliveries[0]!.amount,200);
  run("addPayment",{growerId,season:"2026",amount:50,currency:"JOD",date:"2026-10-21",method:"cash",reference:"R1"});
  assert.deepEqual(balance(s,growerId,"JOD"),{total:200,paid:50,remaining:150});
  assert.throws(() => run("addPayment",{growerId,season:"2026",amount:151,currency:"JOD",date:"2026-10-21",method:"cash",reference:"R2"}));
  assert.throws(() => run("addPayment",{growerId,season:"2026",amount:1,currency:"USD",date:"2026-10-21",method:"cash",reference:"R2"}));
  run("addBuyer",{name:"buyer",country:"PS",contractStatus:"active",requiresCertification:false,contactEmail:"",notes:""});
  const buyerId = s.buyers[0]!.id;
  run("createShipment",{buyerId,destination:"destination",date:"2026-10-22",lines:[{deliveryId,weight:60}]});
  assert.equal(remainingWeight(s,s.deliveries[0]!),20);
  assert.throws(() => run("createShipment",{buyerId,destination:"destination",date:"2026-10-22",lines:[{deliveryId,weight:21}]}));
  const csv = traceCsv(s,"shipment",s.shipments[0]!.id);
  assert.ok(csv.includes("'=TEST"));
  assert.ok(csv.includes("60"));
  assert.ok(!csv.includes("JOD"));
  assert.ok(traceCsv(s,"statement",growerId).includes("150"));
  const cmd: TraceCommand = {action:"addGrower",payload:{name:"Other"},version:s.version,requestId:randomUUID()};
  applyCommand(s,admin,cmd);
  applyCommand(s,admin,cmd);
  assert.equal(s.growers.length,2);
  assert.throws(() => applyCommand(s,admin,{...cmd,requestId:randomUUID()}));
  assert.throws(() => applyCommand(s,{...admin,role:"receiver"},{action:"addPrice",payload:{},version:s.version,requestId:randomUUID()}));
});
