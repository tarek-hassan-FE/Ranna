import type { Workspace, Command } from "../../lib/model";
import type { SetupAnswers } from "../../lib/owner-setup";
import { publicCatalog } from "../../lib/service-packages";
import { branchFetch } from "./branch-navigation";

type Translate = (en: string, ar: string) => string;
type Run = (command: Command) => Promise<Workspace | null>;
export async function prepareFirstService(business: Workspace["business"], answers: SetupAnswers, run: Run, t: Translate) {
  let current = business;
  const catalog = current.services;
  const existing = catalog?.items ?? [];
  if (answers.serviceId && answers.serviceName && answers.servicePrice) {
    const saved = existing.find(item => item.id === answers.serviceId);
    if (!saved || saved.title !== answers.serviceName || saved.price !== answers.servicePrice || !saved.active) {
      const item = {
        ...saved, id: answers.serviceId, title: answers.serviceName,
        price: answers.servicePrice, icon: saved?.icon ?? "wash" as const, active: true,
      };
      const items = saved ? existing.map(previous => previous.id === item.id ? item : previous) : [...existing, item];
      const result = await run({ action: "services.configure", items, expectedRevision: catalog?.revision ?? 0 });
      if (!result) throw new Error(t(
        "Couldn’t save the first wash. Review your service and try again.",
        "مقدرناش نحفظ أول غسلة. راجع الخدمة وجرّب تاني.",
      ));
      current = result.business;
    }
  }
  if (!publicCatalog(current.services).items.some(item => item.price > 0))
    throw new Error(t("Add a wash and its price before finishing.", "ضيف غسلة وسعرها قبل ما تخلّص."));
  if (!current.servicesEnabled && !await run({ action: "feature.toggle", feature: "services", enabled: true }))
    throw new Error(t("Couldn’t enable the service menu. Try again.", "مقدرناش نشغّل قائمة الخدمات. جرّب تاني."));
}

export async function publishSetupPolicy(text: string, t: Translate) {
  const response = await branchFetch("/api/place-policy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ar: text, en: "", assisted: false }),
  });
  if (!response.ok) {
    const result = await response.json();
    throw new Error(result.error || t("Couldn’t publish the center policy. Try again.", "مقدرناش ننشر سياسة المركز. جرّب تاني."));
  }
}
