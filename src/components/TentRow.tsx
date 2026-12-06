"use client";

import { useActionState, useState } from "react";
import { deleteTent, saveTent } from "@/app/actions/tents";
import type { Tent } from "@/db/schema";
import { centsToInput, formatZAR } from "@/lib/money";
import { fmtNum } from "@/lib/tents";
import { ConfirmButton, FormMessage, SubmitButton } from "./forms";

export function TentEditor({ tent, onDone }: { tent?: Tent; onDone?: () => void }) {
  const [state, action] = useActionState(async (p: Parameters<typeof saveTent>[0], fd: FormData) => {
    const r = await saveTent(p, fd);
    if (r?.ok) onDone?.();
    return r;
  }, undefined);
  return (
    <form action={action} className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {tent ? <input type="hidden" name="id" value={tent.id} /> : null}
      <label>
        <span className="label">Width (m)</span>
        <input name="width" inputMode="decimal" className="input text-right" defaultValue={tent?.width} required />
      </label>
      <label>
        <span className="label">Length (m)</span>
        <input name="length" inputMode="decimal" className="input text-right" defaultValue={tent?.length} required />
      </label>
      <label>
        <span className="label">How many you own</span>
        <input name="quantity" inputMode="numeric" className="input text-right" defaultValue={tent?.quantity ?? 1} />
      </label>
      <label>
        <span className="label">Installation (R, excl.)</span>
        <input name="installPrice" inputMode="decimal" className="input text-right" defaultValue={tent ? centsToInput(tent.installPrice) : ""} />
      </label>
      <label>
        <span className="label">Hire (R, excl.)</span>
        <input name="hirePrice" inputMode="decimal" className="input text-right" defaultValue={tent ? centsToInput(tent.hirePrice) : ""} placeholder="0.00" />
      </label>
      <div className="col-span-2 flex items-center justify-between gap-3 sm:col-span-5">
        <label className="flex items-center gap-2 text-sm text-mute">
          <input type="checkbox" name="active" defaultChecked={tent?.active ?? true} className="accent-brand" /> Use in the calculator
        </label>
        <div className="flex items-center gap-2">
          <FormMessage state={state} />
          <SubmitButton className="btn-dark">{tent ? "Save" : "Add tent"}</SubmitButton>
        </div>
      </div>
    </form>
  );
}

export function TentRow({ tent }: { tent: Tent }) {
  const [editing, setEditing] = useState(false);
  const label = `${fmtNum(tent.width)} x ${fmtNum(tent.length)} m`;
  if (editing)
    return (
      <li className="bg-paper px-5 py-4">
        <TentEditor tent={tent} onDone={() => setEditing(false)} />
        <button className="mt-2 text-xs text-mute hover:text-ink" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </li>
    );
  return (
    <li className={`flex items-center gap-4 px-5 py-3.5 ${tent.active ? "" : "opacity-50"}`}>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-ink">
          {label} <span className="font-normal text-mute">· {fmtNum(tent.width * tent.length)} m²</span>
        </p>
        <p className="text-xs text-mute">
          {tent.quantity} owned{tent.hirePrice ? ` · hire ${formatZAR(tent.hirePrice)}` : ""}
        </p>
      </div>
      <p className={`whitespace-nowrap text-sm ${tent.installPrice ? "text-ink" : "text-brand"}`}>
        {tent.installPrice ? formatZAR(tent.installPrice) : "Set price"}
        <span className="text-mute"> install</span>
      </p>
      <div className="flex gap-1">
        <button className="btn-quiet py-0 text-xs" onClick={() => setEditing(true)}>
          Edit
        </button>
        <form action={deleteTent}>
          <input type="hidden" name="id" value={tent.id} />
          <ConfirmButton className="btn-quiet py-0 text-xs hover:text-brand" message={`Remove the ${label} tent?`}>
            Remove
          </ConfirmButton>
        </form>
      </div>
    </li>
  );
}
