"use client";

import { useActionState } from "react";
import { Upload } from "lucide-react";
import { importLeadsCsv } from "@/app/actions/contacts";
import { FormMessage, SubmitButton } from "./forms";

export function ImportContacts() {
  const [state, action] = useActionState(importLeadsCsv, undefined);
  return (
    <details className="card mb-6 p-4">
      <summary className="cursor-pointer text-sm font-medium text-ink">
        <Upload size={14} className="mr-1.5 inline -translate-y-px" /> Import old enquiries from a CSV file
      </summary>
      <form action={action} className="mt-4 space-y-3">
        <p className="text-xs leading-relaxed text-mute">
          Columns it understands: name, email, phone, area, event date, guests, message, received, marketing. A Formspree export works as it is.
          People already saved with the same email or number are skipped, and no alerts are sent.
        </p>
        <input type="file" name="file" accept=".csv,text/csv" className="block text-sm" />
        <FormMessage state={state} />
        <SubmitButton className="btn-dark" pendingText="Importing…">
          Import
        </SubmitButton>
      </form>
    </details>
  );
}
