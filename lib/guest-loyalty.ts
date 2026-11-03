/** Public, capability-scoped loyalty details. Never resolved from an anonymous phone lookup. */
export type GuestLoyaltyCard = {
  stamps: number; target: number; expiresAt?: number; expired: boolean;
  rewardReady: boolean; countedToday: boolean; redeemed: boolean;
  benefitNote?: string; benefitOnThisVisit?: boolean; earnedAt?: number; cycle?: string;
};
