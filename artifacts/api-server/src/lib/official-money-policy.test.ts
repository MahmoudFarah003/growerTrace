import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { applyCommand, initialLedger } from "./trace-domain";
import { publicState } from "../routes/growertrace";
import { traceCsv } from "./trace-export";
import { withoutLegacyMoney } from "./official-money-policy";
import type { Staff } from "@workspace/api-zod";

test("audit timestamps survive redaction and JSON transport", () => {
  const event = {
    action: "employee.update",
    createdAt: new Date("2026-10-22T09:15:30.000Z"),
    before: { amount: 99, grade: null },
    after: { grade: "A" },
  };
  const original = structuredClone(event);
  const redacted = withoutLegacyMoney(event);
  const transported = JSON.parse(JSON.stringify(redacted));
  assert.equal(transported.createdAt, "2026-10-22T09:15:30.000Z");
  assert.equal(transported.before.amount, undefined);
  assert.deepEqual(event, original);
});

test("disabled money commands reject even replays without changing retained state",()=>{
  const s=initialLedger();
  const user:Staff={id:"admin",name:"Admin",role:"admin",permissions:["admin","read","approval","finance","shipping","export"]};
  s.deliveries.push({id:"d",number:"D1",growerId:"g",crop:"crop",weight:100,date:"2026-08-17",status:"approved",evaluations:[],createdBy:"Admin",createdAt:"2026-08-17",amount:912.34,unitPrice:9.1234,currency:"ILS",pricingId:"p"});
  s.prices.push({id:"p",crop:"crop",grade:"A",unitPrice:9.12,currency:"ILS",effectiveFrom:"2026-01-01",approvedBy:"Admin",approvedAt:"2026-01-01"});
  s.audit.push({id:"a",action:"approveDelivery",entityId:"d",actor:"Admin",at:"2026-01-01",details:"value 912.34",after:{amount:912.34}});
  const requestId=randomUUID(); s.requests.push(requestId);
  const before=structuredClone(s);
  for(const action of ["addPrice","approveDelivery","addPayment"] as const)
    assert.throws(()=>applyCommand(s,user,{action,requestId,version:s.version,payload:{}}),e=>e instanceof Error && "status" in e && e.status===410);
  assert.deepEqual(s,before);
  const view=publicState(s,user);
  assert.equal(view.prices.length,0);
  assert.equal(view.payments.length,0);
  assert.equal(view.deliveries[0].amount,undefined);
  assert.equal(view.deliveries[0].unitPrice,undefined);
  assert.ok(!JSON.stringify(view).includes("912.34"));
  assert.deepEqual(s,before,"Outbound redaction must not mutate retained data");
  assert.throws(()=>traceCsv(s,"statement","g"),/معطّل/);
  const event={action:"editDelivery",before:{nested:{amount:912.34,weight:100}},after:null};
  const original=structuredClone(event);
  assert.deepEqual(withoutLegacyMoney(event),{action:"editDelivery",before:{nested:{weight:100}},after:null});
  assert.deepEqual(event,original);
});
