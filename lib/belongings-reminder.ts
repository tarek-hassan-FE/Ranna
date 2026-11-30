import { z } from "./validation.ts";

// Shown on the guest's ticket right after reception registers the car, before live tracking.
export const reminderSchema = z.strictObject({
  enabled: z.boolean(),
  ar: z.string().trim().max(400),
  en: z.string().trim().max(400),
}).refine(r => !r.enabled || r.ar.length > 0, { message: "Write the reminder in Arabic. اكتب التذكير بالعربي.", path: ["ar"] });
export type BelongingsReminder = z.infer<typeof reminderSchema>;

export const defaultReminder: BelongingsReminder = {
  enabled: true,
  ar: "قبل ما تسيب عربيتك، خد حاجاتك المهمة معاك: الموبايل، المحفظة، الفلوس، النضارة وأي ورق مهم.",
  en: "Before you leave your car, take your valuables with you: phone, wallet, cash, glasses and any important papers.",
};

/** Vehicle centers show the default reminder until a manager edits or turns it off. */
export function effectiveReminder(saved: BelongingsReminder | undefined, vehicle: boolean): Pick<BelongingsReminder, "ar" | "en"> | undefined {
  if (!vehicle) return;
  const reminder = saved ?? defaultReminder;
  return reminder.enabled && reminder.ar ? { ar: reminder.ar, en: reminder.en } : undefined;
}
