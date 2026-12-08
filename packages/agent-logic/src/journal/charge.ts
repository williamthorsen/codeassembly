/**
 * What an attempt cost: `none` when it was refused or stopped before the model ran, `usage` for what the model used,
 * and `reservation` for the most that a free conversion can cost, which the free service keeps for a run that failed or
 * was cancelled.
 */
export type ChargeBasis = 'none' | 'reservation' | 'usage';

/** Who paid for an attempt: the free service's shared balance or the user's own account. */
export type ChargePayer = 'free-service' | 'own-account';

/** What an attempt cost and who paid for it. */
export interface Charge {
  payer: ChargePayer;
  basis: ChargeBasis;
}

/** Returns the sentence that states what an attempt cost, for a report and its announcement. */
export function describeCharge({ payer, basis }: Charge): string {
  if (basis === 'none') return 'Nothing was charged.';
  if (payer === 'own-account') return 'Your provider charges for the tokens that the attempt used.';
  return basis === 'reservation'
    ? "The free service's balance was charged for a full visualization."
    : "The free service's balance was charged for what the attempt used.";
}
