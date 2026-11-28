import type { Workspace, Command } from "../../lib/model";
import type { SetupAnswers } from "../../lib/owner-setup";
import { publicCatalog } from "../../lib/service-packages";
import { branchFetch } from "./branch-navigation";

type Translate = (en: string, ar: string) => string;
type Run = (command: Command) => Promise<Workspace | null>;
type Member = { email: string; role: string; revoked_at: string | null; branchIds: string[]; signedIn: boolean };
type TeamRole = { id: string; permissions: string[] };

async function request<T>(path: string, fallback: string, body?: object): Promise<T> {
  const response = await branchFetch(path, body ? {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  } : { cache: "no-store" });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || fallback);
  return result;
}

async function loadSetupStaff(t: Translate) {
  const result = await request<{ members: Member[] }>("/api/staff", t("Couldn’t check team access. Try again.", "مقدرناش نراجع صلاحيات الفريق. جرّب تاني."));
  return result.members;
}

export async function prepareReception(email: string, branch: string, t: Translate) {
  const members = await loadSetupStaff(t);
  const member = members.find(item => item.email.toLowerCase() === email);
  if (member) {
    if (!member.revoked_at && ["admin", "cashier", "operator"].includes(member.role) && member.branchIds?.includes(branch))
      return member.signedIn;
    throw new Error(t(
      "This email already has a different access setup. Use another email, or choose to run reception yourself and update access in Settings.",
      "الإيميل ده له صلاحيات مختلفة. استخدم إيميل تاني أو اختار إنك تمسك الاستقبال وعدّل الصلاحيات من الإعدادات.",
    ));
  }
  const fallback = t("Couldn’t add reception access. Try again.", "مقدرناش نضيف صلاحية الاستقبال. جرّب تاني.");
  const { roles } = await request<{ roles: TeamRole[] }>("/api/roles", fallback);
  const reception = roles.find(role => role.permissions.length === 1 && role.permissions[0] === "cashier");
  if (!reception) throw new Error(t(
    "The check-in role is unavailable. You can run reception yourself and assign the team in Settings.",
    "دور الاستقبال مش متاح. ممكن تمسك الاستقبال وتضيف الفريق من الإعدادات.",
  ));
  await request("/api/staff", fallback, { action: "add", email, roles: [reception.id], branches: [branch] });
  return false;
}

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
  await request("/api/place-policy", t("Couldn’t publish the center policy. Try again.", "مقدرناش ننشر سياسة المركز. جرّب تاني."),
    { ar: text, en: "", assisted: false });
}
