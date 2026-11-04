export const planFeatures = {
  services: { en: "Service packages, prices & guest requests", ar: "باقات الخدمات والأسعار وطلبات العملاء" },
  assignment: { en: "Employee assignment, shifts & rotation", ar: "تعيين الموظفين، الورديات وترتيب الدور" },
  loyalty: { en: "Verified-account loyalty & visit rewards", ar: "ولاء بحساب عميل مؤكد ومكافآت الزيارات" },
  promotions: { en: "Scheduled offers on customer tickets", ar: "عروض بمواعيد على تذكرة العميل" },
  reports: { en: "Monthly performance, visit records & CSV exports", ar: "أداء شهري، سجل الزيارات وملفات CSV" },
} as const;
export type PlanFeature = keyof typeof planFeatures;
export const plans = [
  { id: "starter", name: "Starter", ar: "البداية", price: 799, staff: 3, tickets: 750, features: [] },
  { id: "growth", name: "Growth", ar: "النمو", price: 1499, staff: 10, tickets: 2500, features: ["assignment", "loyalty", "promotions", "services"] },
  { id: "business", name: "Business", ar: "الأعمال", price: 2499, staff: 25, tickets: 5000, features: ["assignment", "loyalty", "promotions", "services", "reports"] },
] as const;
export type PlanId = typeof plans[number]["id"];
// Unknown/missing packages never grant a feature. Do not use validPlan's signup default for authorization.
export function hasPlanFeature(plan: unknown, feature: PlanFeature) {
  const entry = plans.find(p => p.id === plan);
  return Boolean(entry && (entry.features as readonly PlanFeature[]).includes(feature));
}
export type BillingCycle = "monthly" | "annual";
export type PlanChangeRequest = {
  id: string; selected_plan: PlanId; billing_cycle: BillingCycle;
  status: "pending" | "approved" | "rejected"; requested_at: string;
};
export type BusinessPlan = {
  change_request?: PlanChangeRequest | null;
  selected_plan: PlanId;
  billing_cycle: BillingCycle;
  access_mode: "trial" | "pilot";
  trial_started_at: string | null;
  trial_ends_at: string | null;
};
export function validPlan(value: unknown): PlanId {
  return plans.some(plan => plan.id === value) ? value as PlanId : "growth";
}
export function annualPrice(price: number) { return Math.round(price * 12 * 0.9); }
export function trialState(plan: BusinessPlan, now = Date.now()) {
  if (plan.access_mode === "pilot") return { expired: false, daysLeft: null };
  const end = plan.trial_ends_at ? Date.parse(plan.trial_ends_at) : NaN;
  return { expired: !Number.isFinite(end) || now >= end, daysLeft: Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / 86400000)) : 0 };
}
