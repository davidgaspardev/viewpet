import type { Guardian } from "@/types/pet";

/** The parts of a guardian a pet page publishes, in an order-independent form. */
function published({ name, phones, social }: Guardian): string {
  return JSON.stringify([
    name,
    phones.map((p) => [p.e164, p.display ?? "", [...p.channels].sort()]),
    Object.entries(social)
      .filter(([, handle]) => handle)
      .sort(([a], [b]) => a.localeCompare(b)),
  ]);
}

/** Whether replacing `a` with `b` would leave a pet page as it is (the e-mail aside). */
export function sameContact(a: Guardian, b: Guardian): boolean {
  return published(a) === published(b);
}
