/**
 * Business Terms and Conditions shown on every client quote and invoice (web page and PDF).
 * Rendered at view time, never stored on a document, so a change here reaches every link
 * that has already been sent. Keep the figures in step with the website's Terms page
 * (iconicstretch repo, src/components/TermsPage.tsx).
 */
export const TERMS_URL = "https://iconicstretchtents.co.za/terms-and-conditions";
export const TERMS_URL_LABEL = "iconicstretchtents.co.za/terms-and-conditions";

/** Short summary of the key terms. `depositPercent` is the document's own deposit, if set. */
export function keyTerms(depositPercent: number): string[] {
  const pct = depositPercent > 0 ? depositPercent : 50;
  return [
    `Your date is only reserved once your ${pct}% deposit is in our bank account. The balance is due before installation.`,
    "The deposit is not refundable if you cancel. Cancel 8 to 30 days before the event and 75% of the total is payable; 7 days or less, or once installation has started, 100% is payable. Cancellations must be in writing.",
    "You can move your booking to a new date once, free, if you ask at least 30 days ahead and the new date is within 12 months.",
    "Weather alone is not a reason to cancel free. If a SA Weather Service severe warning stops us installing safely, we offer a new date with your payments carried over.",
    "From installation to collection the tent is in your care. You're responsible for loss or damage beyond normal wear, and for pointing out underground services before we anchor.",
  ];
}
