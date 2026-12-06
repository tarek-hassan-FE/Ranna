"use client";
import { useDialogs } from "./confirm-dialog";
import { ServiceSummary, BranchServiceAvailability, ServicePackageSettings } from "./service-packages";
import { servicePrice, type ServiceRequest, type ServiceSelection } from "../../lib/service-packages";

import {createRefreshQueue,startWorkspaceSync,liveViews} from "./workspace-sync";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, ArrowUpRight, Bell, KeyRound, Route, Check, CheckCircle2, CarFront,Phone,RectangleEllipsis,ChevronDown, ChevronRight, Clock3, Coffee, Copy, ExternalLink, Gift, Globe2, LayoutDashboard, List, Loader2, Menu, Plus, QrCode, ReceiptText, TriangleAlert, RotateCcw, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Users, UtensilsCrossed, X } from "lucide-react";
import {settingsPages,permittedSettings,type SettingsView} from "../../lib/settings-pages";
import {paymentVisible} from "../../lib/payment";
import {PaymentCard} from "./payment-instructions";
import BusinessFeatures from "./business-features";
import SettingsNavigation, { SettingsIndex } from "./settings-navigation";
import {SettingsTitle} from "./settings-help";
import Landing from "./landing";
import Doodle from "./doodles";
import OwnerOnboarding, { OwnerSetupComplete } from "./owner-onboarding";
import {PlanContext,PlanOwnerContext,FeatureGate} from "./plan-access";
import {LoyaltyActivity,LoyaltyMembers,RewardRedeem} from "./loyalty-visit";
import {planAllows} from "../../lib/entitlements";
import type {PlanAccess} from "../../lib/entitlements";
import BrandedQR from "./branded-qr";
import BusinessPlan from "./business-plan";
import OperationalAlerts from "./operational-alerts";
import LoyaltyLinkReview from "./loyalty-link-review";
import {ticketAttention} from "../../lib/operations";
import PositiveInput from "./positive-input";
import Pagination,{usePage} from "./pagination";
import {rememberGuest} from "../../lib/guest-memory";
import TicketSummary, { GuestCenterCard } from "./ticket-summary";
import GuestReviewCard from "./guest-review";
import GuestInsights from "./guest-insights";
import GuestDirectory from "./guest-directory";
import MonthlyReports from "./monthly-reports";
import OwnerDashboard from "./owner-dashboard";
import WeeklyInsights from "./weekly-insights";
import { PlateNumber } from "./plate-number";
import { plateKey } from "../../lib/plate";
import Brand from "./ranna-brand";
import GuestPrivacyFooter from "./guest-privacy-footer";
import CustomerAlerts from "./customer-alerts";
import CustomerCard, { CustomerReward } from "./customer-loyalty";
import { OtherTicket, ResumeTicket, useStandalone } from "./guest-tickets";
import { AppPairing } from "./notification-pairing";
import { guestVisits, visitHome } from "../../lib/guest-visits";
import { GuestVisitMemory } from "./guest-visit-memory";
import RoleSettings from "./role-settings";
import StaffSettings from "./staff-settings";
import MyShift from "./my-shift";
import StationMode from "./station-mode";
import StationSettings from "./station-settings";
import { stationsOn } from "../../lib/stations";
import { abilities } from "../../lib/shift-board";
import { TeamSetupContinue, TeamSetupGuide, teamSetupKey } from "./settings-navigation";
import { JoinQR, QrCheckinReview, VehicleSettings, AssignmentControl, LoyaltyInstruction, canManageQueue } from "./vehicle-workspace";
import GuestIntakeSteps from "./guest-intake-steps";
import GuestNotificationStep, {useGuestInstall} from "./guest-notification-step";
import type {GuestDetails} from "../../lib/guest-memory";
import { isVehicleBusiness } from "../../lib/vehicle";
import type { Branch } from "../../lib/branches";
import { branchFetch, currentBranch, withBranch } from "./branch-navigation";
import { WashPassDesk, WashPassStatus } from "./wash-passes";
import { amountDue, type VisitCoverage, type WashPassSummary } from "../../lib/wash-passes";
import { PickupPolicySettings, PolicyPrompt, PolicySettings } from "./place-policy";
import { BelongingsCard, ReminderSettings, markReminderSeen, reminderSeen } from "./belongings-reminder";
import { LocationPhotos } from "./location-photos";
import { CenterProfile } from "./center-profile";
import { BranchSelect, BranchSettings } from "./branch-settings";
import BranchReadiness from "./branch-readiness";
import { DailyStats, VisitActivity } from "./daily-close";
import { code, waitCode, type Command, type Guest, type Ticket, type Workspace } from "../../lib/model";
import { pickupPolicyText, type PickupPolicy } from "../../lib/pickup-policy";

type View = SettingsView | "home" | "overview" | "shift" | "stations" | "reception" | "cashier" | "counter" | "waitlist" | "loyalty" | "settings" | "setup" | "ticket" | "guests" | "reports" | "services" | "guest";
type T = (en: string, ar: string) => string;
type ApiData = { coverage?: Record<string, VisitCoverage>; washPass?:WashPassSummary; branchId?: string; primaryBranchId?: string; branches?: Branch[]; workspace: Workspace; version: number; error?: string; alertWarning?: boolean; role?: "owner" | "cashier" | "counter" | "operator" | "admin" | "handover" | "display"; tokens?: Record<string,string>; joinAccess?:string; planAccess?:PlanAccess; permissions?:string[]; self?:{memberId:string;employeeId?:string} };
type Run = (cmd: Command, success?: string) => Promise<Workspace | null>;
const views: View[] = ["home", "overview", "shift", "stations", "reception", "cashier", "counter", "waitlist", "loyalty", "settings", "setup", "ticket", "guests", "reports", "services", "guest",...settingsPages.map(p=>p.view)];
const age = (time: number) => Math.max(0, Math.floor((Date.now() - time) / 60000));
const field = (e: FormEvent<HTMLFormElement>, name: string) => String(new FormData(e.currentTarget).get(name) || "");
let ticketTokens: Record<string,string> = {};
const workspaceEndpoint = () => { const p = new URLSearchParams(location.search); return ["ticket","guest"].includes(p.get("view") || "") ? `/api/ticket?access=${encodeURIComponent(p.get("access") || "")}` : "/api/workspace"; };
const ticketUrl = (id: string, kind = "ticket") => `${typeof window !== "undefined" ? window.location.origin : ""}/?view=${kind}&id=${encodeURIComponent(id)}&access=${encodeURIComponent(ticketTokens[id] || "")}`;


function Button({ children, className = "", ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) { return <button className={`btn ${className}`} {...props}>{children}</button>; }
function Empty({ title, text, icon = <Doodle name="ticket" size={72} /> }: { title: string; text: string; icon?: ReactNode }) { return <div className="empty">{icon}<h3>{title}</h3><p>{text}</p></div>; }
function Status({ status, t }: { status: string; t: T }) { const labels: Record<string, string> = { preparing: t("Preparing", "بتتجهّز"), ready: t("Ready", "جاهز"), collected: t("Collected", "اتسلّم"), cancelled: t("Cancelled", "ملغي"), waiting: t("Waiting", "مستني دوره"), called: t("Called", "الدور جاهز"), seated: t("Served", "الخدمة خلصت"), no_show: t("Skipped", "الدور اتخطى"), in_service:t("In service","في الخدمة"), completed:t("Completed","خلصت") }; return <span className={`status ${status}`}><i />{labels[status] || status}</span>; }
function Toggle({ checked, onChange, label, disabled = false }: { checked: boolean; onChange: () => void; label: string; disabled?: boolean }) { return <button type="button" className={`toggle ${checked ? "on" : ""}`} role="switch" aria-checked={checked} aria-label={label} onClick={onChange} disabled={disabled}><span /></button>; }

const onboardingPreview: Workspace = {
  business: {
    type: "car_wash", name: "Your business", nameAr: "", branch: "Egypt", pickup: "",
    waitlist: true, configured: false, loyalty: false, target: 8,
  },
  tickets: [], guests: [], members: [], activities: [], nextTicket: 1, nextGuest: 1, requests: [],
};

export default function Ranna() {
  const [coverage,setCoverage]=useState<Record<string, VisitCoverage>>({});
  const [washPass,setWashPass]=useState<WashPassSummary>();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [primaryBranchId,setPrimaryBranchId]=useState<string>();
  const [branchId, setBranchId] = useState<string>();
  const [joinAccess,setJoinAccess]=useState<string>();
  const [initialized,setInitialized]=useState(false);
  const [role,setRole] = useState<ApiData["role"]>();
  const [accessError,setAccessError] = useState(false);
  const [planAccess,setPlanAccess]=useState<PlanAccess>();
  const manager=role==="owner"||role==="admin";

  const [view, setView] = useState<View>("home"); const [selected, setSelected] = useState("");
  const settingPage=settingsPages.find(p=>p.view===view);
  const teamSetup = role === "owner" && selected === teamSetupKey && ["settings-team","settings-shifts","settings-roles"].includes(view);
  const [language, setLanguage] = useState("ar"); const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [permissions,setPermissions]=useState<string[]>();
  const [selfEmployeeId,setSelfEmployeeId]=useState<string>();
  // Vehicle businesses run check-in, queue and service from one My shift screen.
  const vehicle=Boolean(workspace&&isVehicleBusiness(workspace));
  const settingViews = permittedSettings(role).filter(p=>vehicle||(p.view!=="settings-policy"&&p.view!=="settings-stations")).map(p=>p.view);
  const stationPhones=Boolean(workspace&&stationsOn(workspace));
  const allowedViews = workViews(role,vehicle,settingViews,permissions,stationPhones);
  const [busy, setBusy] = useState(false); const [online, setOnline] = useState(true); const [auth, setAuth] = useState(false);
  const [error, setError] = useState(""); const [toast, setToast] = useState(""); const [toastKind, setToastKind] = useState<"success" | "warning" | "error">("success"); const [menu, setMenu] = useState(false); const [info, setInfo] = useState(false);
  const refreshQueue=useRef<ReturnType<typeof createRefreshQueue>|null>(null);
  const standalone=useStandalone();
  const [,setClock]=useState(0);
  const clock=useCallback(()=>setClock(n=>n+1),[]);
  const [setupCompletion, setSetupCompletion] = useState(false);
  const [reviewOnboarding, setReviewOnboarding] = useState(false);
  useEffect(() => {
    if (!setupCompletion || reviewOnboarding) return;
    const timeout = window.setTimeout(() => setSetupCompletion(false), 1800);
    return () => window.clearTimeout(timeout);
  }, [setupCompletion, reviewOnboarding]);
  const version = useRef(-1); const pending = useRef(false); const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const t: T = (en, ar) => language === "ar" ? ar : en;
  const showToast = (message: string, kind: typeof toastKind = "success") => { setToastKind(kind); setToast(message); if (toastTimer.current) clearTimeout(toastTimer.current); toastTimer.current = setTimeout(() => setToast(""), 3800); };
  const receive = useCallback((data: ApiData) => { if(data.branches)setBranches(data.branches); if(data.primaryBranchId)setPrimaryBranchId(data.primaryBranchId); if(data.branchId){
      setBranchId(data.branchId);
      if(!currentBranch()){
        const url=new URL(location.href);
        url.searchParams.set("branch",data.branchId);
        history.replaceState(history.state,"",url);
      }
    } if(data.planAccess)setPlanAccess(data.planAccess); if(data.tokens) ticketTokens=data.tokens; if(data.role) setJoinAccess(data.joinAccess); setPermissions(data.permissions); setSelfEmployeeId(data.self?.employeeId); if(data.role) { setRole(data.role); const current=new URLSearchParams(location.search).get("view"); const vehicleData=isVehicleBusiness(data.workspace); const first=workViews(data.role,vehicleData,[],data.permissions)[0]; if(current==="overview" && !["owner","admin"].includes(data.role) || vehicleData&&["cashier","counter","waitlist"].includes(current ?? "")) { const target = vehicleData && ["cashier","counter","waitlist"].includes(current ?? "") ? "shift" : first; setView(target as View); setSelected(""); history.replaceState({},"",withBranch("/?view="+target)); } } setAccessError(false); if (data.version >= version.current) { setWashPass(data.washPass); setCoverage(data.coverage ?? {}); if(data.role === "owner" && !data.workspace.business.configured && new URLSearchParams(location.search).get("view") !== "setup") { setView("setup"); history.replaceState({}, "", withBranch("/?view=setup")); } version.current = data.version; setWorkspace(data.workspace); } setOnline(true); setAuth(false); setError(""); }, []);
  const load = useCallback(() => {
    if(!refreshQueue.current)refreshQueue.current=createRefreshQueue(async signal=>{
      const endpoint=workspaceEndpoint(), branch=currentBranch();
      try {
        const response=await branchFetch(endpoint,{cache:"no-store",signal},branch);
        const data=await response.json() as ApiData;
        if(signal.aborted||endpoint!==workspaceEndpoint()||branch!==currentBranch())return false;
        if([401,403,404].includes(response.status)){
          if(endpoint.startsWith("/api/ticket")){const p=new URLSearchParams(location.search);const saved=guestVisits().find(v=>v.kind===p.get("view")&&v.id===p.get("id"));if(saved){location.replace(visitHome(saved));return false;}setWorkspace(null);setAuth(false);setAccessError(true);setError(data.error||"Access unavailable");return false;}
          setWorkspace(null);version.current=-1;setAuth(response.status===401);setAccessError(response.status!==401);setError(data.error||"Access unavailable");return false;
        }
        if(!response.ok)throw new Error(data.error);
        receive(data);return true;
      }catch(error){if(!signal.aborted){setOnline(false);setError(error instanceof Error?error.message:"Unable to connect.");}return false;}
    });
    return refreshQueue.current.request();
  }, [receive]);
  useEffect(() => {
    const sync = () => {
      const url = new URL(location.href);
      const legacy = url.searchParams.get("view");
      const next = (legacy === "settings-services" ? "services" : legacy === "close" ? "overview" : legacy) as View;
      if (next !== legacy) {
        url.searchParams.set("view", next);
        history.replaceState(history.state, "", url);
      }
      setView(views.includes(next) ? next : "home");
      setSelected(url.searchParams.get("id") || "");
      const review = next === "overview" && url.searchParams.get("review") === "onboarding";
      setReviewOnboarding(review);
      setSetupCompletion(false);
      if (!review && views.includes(next) && next !== "home") void load();
    };
    sync(); try { setLanguage(localStorage.getItem("ranna-language-v2") || "ar"); } catch {} setInitialized(true); window.addEventListener("popstate", sync);
    const suspend=()=>{refreshQueue.current?.stop();refreshQueue.current=null;};
    window.addEventListener("beforeunload",suspend);window.addEventListener("pagehide",suspend);
    return () => { window.removeEventListener("popstate",sync);window.removeEventListener("beforeunload",suspend);window.removeEventListener("pagehide",suspend);suspend(); };
  }, [load]);
  const hasWorkspace=Boolean(workspace);
  const configured=workspace?.business.configured;
  useEffect(()=>{
    if(!initialized||!hasWorkspace||view==="home"||reviewOnboarding)return;
    const customer=view==="ticket"||view==="guest";
    const url=customer?`/api/events?access=${encodeURIComponent(new URLSearchParams(location.search).get("access")||"")}`:withBranch("/api/events");
    return startWorkspaceSync({live:liveViews.has(view)&&(customer||configured===true),url,refresh:load,clock});
  },[initialized,hasWorkspace,view,configured,load,clock,reviewOnboarding]);
  useEffect(()=>{
    if(!workspace||!liveViews.has(view)||reviewOnboarding)return;
    const next=Math.min(...workspace.guests.filter(g=>g.status==="called"&&g.deadlineAt&&g.deadlineAt>Date.now()).map(g=>g.deadlineAt!));
    if(!Number.isFinite(next))return;
    const timer=setTimeout(()=>{if(document.visibilityState==="visible")void load();},Math.min(2147483647,Math.max(0,next-Date.now()+100)));
    return()=>clearTimeout(timer);
  },[workspace,view,load,reviewOnboarding]);
  useEffect(() => { if(!initialized)return; document.documentElement.lang = language; document.documentElement.dir = language === "ar" ? "rtl" : "ltr"; try { localStorage.setItem("ranna-language-v2", language); } catch {} }, [language,initialized]);
  const go = (target: View, id = "") => { const next: View = vehicle && (target === "cashier" || target === "counter") ? "shift" : target; setView(next); setSelected(id); setMenu(false); history.pushState({}, "", next === "home" ? "/" : withBranch(`/?view=${next}${id ? `&id=${encodeURIComponent(id)}` : ""}`)); window.scrollTo({ top: 0, behavior: "instant" }); if(next!=="home") void load(); };
  const run: Run = async (command, success) => {
    if (pending.current) return null; pending.current = true; setBusy(true);
    const requestId = crypto.randomUUID();
    const endpoint=workspaceEndpoint(), branch=currentBranch();
    try {
      let response: Response | undefined;
      for (let attempt = 0; attempt < 2; attempt++) { try { response = await branchFetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command, requestId }) },branch); break; } catch (e) { if (attempt === 1) throw e; } }
      const data = await response!.json() as ApiData; if(endpoint!==workspaceEndpoint()||branch!==currentBranch())return null; if (response!.status === 401) setAuth(true); if (!response!.ok) throw new Error(data.error);
      receive(data); if (data.alertWarning) showToast(t("Saved, but a phone alert could not be sent. Check the customer ticket.", "اتحفظ، لكن فيه تنبيه موبايل متبعتش. راجع تذكرة العميل."), "warning"); else if (success) showToast(success); return data.workspace;
    } catch (e) { showToast(e instanceof Error ? e.message : t("Could not save. Please retry.", "لسه ماتعملش الحفظ. حاول مرة أخرى."), "error"); await load(); return null; }
    finally { pending.current = false; setBusy(false); }
  };
  useEffect(() => {
    if (!menu) return;
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.querySelector<HTMLButtonElement>(".sidebar .mobile-only")?.focus();
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setMenu(false); document.querySelector<HTMLButtonElement>("#workspace-menu")?.focus(); } };
    window.addEventListener("keydown", escape);
    return () => { document.body.style.overflow = before; window.removeEventListener("keydown", escape); };
  }, [menu]);
  const changeLanguage = () => setLanguage(language === "ar" ? "en" : "ar");
  const enter = (next: View) => { if (auth) window.location.href = "/auth"; else go(next); };
  const copy = async (value: string) => { try { await navigator.clipboard.writeText(value); showToast(t("Link copied", "تم نسخ الرابط")); } catch { showToast(t("Open the link and copy it from your address bar.", "افتح الرابط وانسخه من شريط العنوان.")); } };
  const languageButton = <button className="language-button" onClick={changeLanguage}><Globe2 size={16}/>{language === "en" ? "العربية" : "English"}</button>;
  const signOut = async () => { try { const response=await fetch("/api/auth", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"signout"})});if(!response.ok)throw new Error((await response.json()).error);location.assign("/auth"); }catch(error){setError(error instanceof Error?error.message:t("Please retry","حاول تاني"));} };
  const notices = <>{toast && <div role={toastKind === "error" ? "alert" : "status"} className={`toast is-${toastKind}`}>{toastKind === "success" ? <CheckCircle2 size={18}/> : <TriangleAlert size={18}/>} {toast}</div>}{info && <div className="modal-backdrop" onClick={()=>setInfo(false)}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="about-title" onClick={e=>e.stopPropagation()}><h2 id="about-title">{t("Your queue, connected.","طابورك، واضح للجميع.")}</h2><p>{t("Ranna connects check-in, your service team, and individual customer tickets. Customers follow their own link without an account. Team permissions are checked on the server.","رنّة بتربط الاستقبال وفريق الخدمة وتذاكر العملاء. كل عميل بيتابع رابط تذكرته من غير حساب، وصلاحيات الفريق بتتراجع على السيرفر.")}</p><p>{t("Alerts require permission and a supported device. Keep the ticket open as a fallback. Payments, SMS, WhatsApp, and automatic POS imports are not connected.","التنبيهات بتحتاج موافقة وجهاز مدعوم. خليك فاتح التذكرة للمتابعة. المدفوعات والرسائل والربط التلقائي بأنظمة البيع مش متاحين.")}</p><Button className="primary" onClick={()=>setInfo(false)}>{t("Close","إغلاق")}</Button></section></div>}</>;

  if (reviewOnboarding) return setupCompletion
    ? <OwnerSetupComplete t={t} languageButton={languageButton} openOverview={()=>location.assign("/?view=overview")}/>
    : <OwnerOnboarding state={onboardingPreview} t={t} review allowPricing run={async()=>null}
      busy={false} languageButton={languageButton} signOut={()=>{}} finish={()=>setSetupCompletion(true)}/>;

  if (view === "home") return <><Landing t={t} language={language} languageButton={languageButton} enter={enter} showInfo={() => setInfo(true)}/><ResumeTicket t={t}/>{notices}</>;

  if (accessError && (view === "ticket" || view === "guest")) return <div className="loading-screen"><Brand/><h1>{t("This ticket isn’t available","التذكرة مش متاحة")}</h1><p role="alert">{error}</p><a className="btn secondary" href="/guest?tab=visits">{t("My visits","زياراتي")}</a><OtherTicket t={t} currentId={selected} closed/>{standalone ? <AppPairing t={t}/> : <Button onClick={load}>{t("Retry","حاول تاني")}</Button>}</div>;
  if (accessError) return <div className="loading-screen"><Brand/><h1>{t("Access unavailable","الدخول مش متاح")}</h1><p role="alert">{error}</p><Button onClick={load}>{t("Retry", "حاول تاني")}</Button><a href="/?view=overview">{t("Open your workspace","افتح مساحة عملك")}</a><a href="/auth">{t("Sign in","تسجيل الدخول")}</a><button onClick={signOut}>{t("Sign out","تسجيل الخروج")}</button></div>;
  if (!workspace) return <div className="loading-screen"><Brand onClick={() => go("home")}/>{auth ? <><ShieldCheck size={44}/><h1>{t("Business workspace", "مساحة النشاط")}</h1><p>{t("Sign in to open your business workspace.", "سجّل الدخول علشان تفتح مساحة نشاطك.")}</p><a className="btn primary" href={"/auth"} target="_top">{t("Sign in", "تسجيل الدخول")}</a></> : <><Loader2 className="spin" size={30}/><h2>{error || t("Loading…", "بنحمّل…")}</h2>{error && <Button onClick={load}>{t("Retry", "حاول تاني")}</Button>}</>}</div>;
  if (view === "ticket" || view === "guest") return <div className="customer-page"><header><Brand href="/guest"/><div className="customer-header-actions"><a className="text-link" href="/guest?tab=visits">{t("My visits","زياراتي")}</a>{languageButton}</div></header><GuestVisitMemory state={workspace} kind={view} id={selected}/><CustomerView state={workspace} washPass={washPass} id={selected} kind={view} t={t} online={online} run={run} busy={busy}/><CurrentVisit state={workspace} id={selected} kind={view} t={t}/><GuestPrivacyFooter t={t}/><p className="customer-demo-note">{t("Private ticket link · do not share it with others", "رابط خاص بتذكرتك · متشاركوش مع حد")}</p>{notices}</div>;
  if (role === "owner" && !workspace.business.configured) return <OwnerOnboarding key={branchId} state={workspace} branchId={branchId} t={t}
    allowPricing={planAllows(planAccess, "services")} run={command=>{setToast("");return run(command);}}
    busy={busy} languageButton={languageButton} signOut={signOut} finish={()=>{
      setSetupCompletion(true);
      go("overview");
    }}/>;
  if (role === "owner" && setupCompletion && view === "overview") return <OwnerSetupComplete
    t={t} languageButton={languageButton} openOverview={()=>setSetupCompletion(false)}/>;
  if (role && !["ticket","guest"].includes(view) && !allowedViews.includes(view)) return <div className="loading-screen"><Brand/><h1>{t("Your work screen","شاشة عملك")}</h1><p>{t("Your role does not include this screen.","دورك لا يشمل الشاشة دي.")}</p>{allowedViews[0] && <Button onClick={()=>go(allowedViews[0] as View)}>{t("Open my screen","افتح شاشتي")}</Button>}<button onClick={signOut}>{t("Sign out","تسجيل الخروج")}</button></div>;


  const nav = [{ view: "overview" as View, en: "Overview", ar: "نظرة عامة", Icon: LayoutDashboard }, { view: "shift" as View, en: "My shift", ar: "ورديتي", Icon: ReceiptText }, { view: "stations" as View, en: "Stations", ar: "المحطات", Icon: Route }, { view: "cashier" as View, en: "Check-in", ar: "الاستقبال", Icon: ReceiptText }, { view: "counter" as View, en: "Service team", ar: "فريق الخدمة", Icon: Bell }, { view: "waitlist" as View, en: "Waiting list", ar: "قائمة الانتظار", Icon: Users }, {view:"services" as View,en:"Service menu",ar:"قائمة الخدمات",Icon:List}, {view:"reception" as View,en:"Reception tools",ar:"أدوات الاستقبال",Icon:QrCode}, {view:"guests" as View,en:"Guest directory",ar:"سجل العملاء",Icon:Users}, {view:"reports" as View,en:"Reports",ar:"التقارير",Icon:LayoutDashboard}];
  const activeBranchName = branches.find(branch => branch.id === branchId)?.name ?? workspace.business.branch;
  const name = language === "ar" && workspace.business.nameAr ? workspace.business.nameAr : workspace.business.name;
  return <PlanContext value={planAccess}><PlanOwnerContext value={role==="owner"}><div className="app-shell"><aside id="workspace-navigation" aria-label={t("Workspace navigation", "التنقل في مساحة العمل")} className={`sidebar ${menu ? "mobile-open" : ""}`}><div className="sidebar-logo"><Brand onClick={() => go(allowedViews.includes("overview") ? "overview" : allowedViews[0] as View)}/><button className="icon-button mobile-only" onClick={() => setMenu(false)} aria-label={t("Close menu","اقفل القائمة")}><X/></button></div><div className="workspace-identity">
      <bdi>{name}</bdi>
      <small>{t(role === "owner" ? "Business owner" : role === "admin" ? "Branch manager" : "Team member", role === "owner" ? "صاحب النشاط" : role === "admin" ? "مدير الفرع" : "عضو الفريق")}</small>
    </div><nav className="sidebar-nav">{nav.filter(n=>allowedViews.includes(n.view)).map(n => <button key={n.view} className={view === n.view ? "active" : ""} aria-current={view === n.view ? "page" : undefined} title={n.view==="loyalty"&&!planAllows(planAccess,"loyalty")?t("Upgrade to get this feature","رقّي الباقة لاستخدام الميزة"):undefined} onClick={() => go(n.view)}><n.Icon size={19}/><span>{t(n.en, n.ar)}</span>{n.view === "shift" && <span className="nav-count">{workspace.guests.filter(g=>["waiting","called","in_service","ready"].includes(g.status)).length+workspace.tickets.filter(o=>!o.guestId&&["preparing","ready"].includes(o.status)).length}</span>}{n.view === "counter" && <span className="nav-count">{workspace.tickets.filter(x => x.status === "preparing").length}</span>}{(n.view === "waitlist" && !workspace.business.waitlist || n.view === "loyalty" && (!workspace.business.loyalty || !planAllows(planAccess,"loyalty"))) && <span className="off-label">{t("Off", "مغلق")}</span>}</button>)}</nav><SettingsNavigation role={role} view={view} go={go} t={t}/></aside>
    {menu && <div className="sidebar-scrim" onClick={() => setMenu(false)}/>}
    <div className="app-main" inert={menu || undefined}><header className="topbar"><div className="breadcrumb"><button id="workspace-menu" className="icon-button mobile-only" onClick={() => setMenu(true)} aria-controls="workspace-navigation" aria-expanded={menu} aria-label={t("Open menu", "افتح القائمة")}><Menu/></button><b>{settingPage ? t(settingPage.en,settingPage.ar) : view === "setup" ? t("Business settings", "إعدادات النشاط") : t(nav.find(n => n.view === view)?.en || "Overview", nav.find(n => n.view === view)?.ar || "نظرة عامة")}</b></div><div className="topbar-actions"><BranchSelect branches={branches} active={branchId} fallback={activeBranchName} busy={busy} t={t}/><details className="workspace-account"><summary aria-label={t("Account and language","الحساب واللغة")}><Globe2 size={18} aria-hidden/><ChevronDown size={13} aria-hidden/></summary>
      <div className="workspace-account-menu">{languageButton}<button type="button" className="btn secondary" onClick={signOut}>{t("Sign out","تسجيل الخروج")}</button></div>
    </details></div></header>
    {!online && <div className="offline-banner" role="alert">{t("Connection interrupted. Updates may be delayed. Please wait for confirmation before repeating an action.", "الاتصال متوقف. التحديثات ممكن تتأخر. استنى التأكيد قبل تكرار أي إجراء.")}<button onClick={load}>{t("Retry", "حاول تاني")}</button></div>}
    <main className="workspace-content">
      {view==="guests"&&role==="owner"&&<><GuestDirectory t={t}/><GuestInsights t={t}/></>}{view==="reports"&&role==="owner"&&<MonthlyReports t={t} branch={workspace.business.branch}/>}
      {["cashier","counter"].includes(view) && allowedViews.includes("cashier") && allowedViews.includes("counter") && <nav className="work-tabs" aria-label={t("Work screens","شاشات العمل")}><button aria-current={view==="cashier"?"page":undefined} onClick={()=>go("cashier")}>{t("Pickup / check-in","الاستقبال والاستلام")}</button><button aria-current={view==="counter"?"page":undefined} onClick={()=>go("counter")}>{t("Service team","فريق الخدمة")} <span>{workspace.tickets.filter(o=>o.status==="preparing" && o.phone).length}</span></button></nav>}
      {role === "owner" && view==="overview" && <BusinessPlan t={t} compact/>}
      {view === "overview" && <OwnerDashboard state={workspace} t={t} go={go}
        branchSetup={role==="owner" && branchId ? <BranchReadiness key={`branch-setup:${branchId}`} state={workspace} branch={branchId} primary={primaryBranchId} t={t}/> : undefined}
        weeklySummary={role==="owner" ? <WeeklyInsights key={`weekly:${branchId ?? "primary"}`} t={t}/> : undefined}
        dailyStats={vehicle && branchId && manager ? <DailyStats key={`daily-stats:${branchId}`} branch={branchId} t={t}/> : undefined}/>}
      {view === "stations" && vehicle && <StationMode state={workspace} amounts={Object.fromEntries(workspace.tickets.flatMap(x=>{const due=amountDue(x,coverage[x.id]);return due===undefined?[]:[[x.id,due]];}))} t={t} run={run} busy={busy} role={role} go={go} registration={{link:id=>ticketTokens[id] ? ticketUrl(id,"guest") : undefined}}/>}
      {view === "shift" && vehicle && <MyShift key={selected} filter={selected} coverage={coverage} state={workspace} t={t} run={run} busy={busy} role={role} permissions={permissions} selfEmployeeId={selfEmployeeId} link={ticketUrl}/>}
      {view === "shift" && vehicle && <VisitActivity key={branchId} branch={manager ? branchId : undefined} state={workspace} role={role} t={t} run={run} busy={busy}/>}
      {view === "reception" && <div className="reception-tools">
        <h1>{t("Reception tools", "أدوات الاستقبال")}</h1>
        {role !== "counter" && <>
          {(selected === "passes" || selected === "sell-pass") && <WashPassDesk key={selected} startSale={selected === "sell-pass"} catalog={workspace.business.servicesEnabled ? workspace.business.services : undefined} owner={role === "owner"} t={t}/>}
          {joinAccess && <JoinQR branch={workspace.business.branch} access={joinAccess} enabled={Boolean(workspace.business.joinEnabled)} t={t}/>}
          {selected !== "passes" && selected !== "sell-pass" && (workspace.business.servicesEnabled || role === "owner") && <WashPassDesk catalog={workspace.business.servicesEnabled ? workspace.business.services : undefined} owner={role === "owner"} t={t}/>}
          {planAllows(planAccess,"loyalty") && <LoyaltyLinkReview t={t}/>}
        </>}
        {canManageQueue(role,permissions) && <QrCheckinReview state={workspace} t={t} run={run} busy={busy} role={role}/>}
      </div>}
      {view === "cashier" && <Cashier state={workspace} t={t} run={run} busy={busy} copy={copy}/>}
      {view === "counter" && <Counter role={role} permissions={permissions} state={workspace} t={t} run={run} busy={busy}/>}
      {view === "waitlist" && !isVehicleBusiness(workspace) && <Waitlist role={role} state={workspace} t={t} run={run} busy={busy} copy={copy}/>}
      {view === "loyalty" && isVehicleBusiness(workspace) && <><Heading title={t("Loyalty program", "برنامج الولاء")}/><FeatureGate t={t} feature="loyalty"><VehicleSettings key="loyalty" section="loyalty" state={workspace} t={t} run={run} busy={busy}/></FeatureGate></>}
      {view === "loyalty" && !isVehicleBusiness(workspace) && <FeatureGate t={t} feature="loyalty"><Loyalty state={workspace} t={t} run={run} busy={busy} owner={role==="owner"}/></FeatureGate>}
      {view === "services" && role === "owner" && <section className="service-menu-page">
        <h1>{t("Service menu","قائمة الخدمات")}</h1>
        <FeatureGate t={t} feature="services">
          {primaryBranchId && branchId !== primaryBranchId
            ? <BranchServiceAvailability key={workspace.business.services?.revision ?? 0} catalog={workspace.business.services} primaryBranch={primaryBranchId} t={t} run={run} busy={busy}/>
            : <>
              <ServicePackageSettings key={workspace.business.services?.revision ?? 0} state={workspace} t={t} run={run} busy={busy}/>
              {branches.length > 1 && <BranchServiceAvailability key={`primary:${workspace.business.services?.revision ?? 0}`} primary catalog={workspace.business.services} t={t} run={run} busy={busy}/>}
              <BusinessFeatures features={["services"]} owner scope={t("All branches","كل الفروع")} state={workspace} t={t} run={run} busy={busy}/>
            </>}
        </FeatureGate>
      </section>}
      {view === "settings-home" && <SettingsIndex vehicle={vehicle} role={role} t={t}/>}
      {(view === "settings" || view === "setup") &&
        <CenterProfile key={`${view}:${branchId ?? ""}`} business={workspace.business} branchId={branchId}
          t={t} run={run} busy={busy} setup={view === "setup"} onSetupSaved={() => go("overview")}>
          {role === "owner" && vehicle && view === "settings" && workspace.business.configured && <>
            {branchId && <LocationPhotos branchId={branchId} branchName={workspace.business.branch} t={t}/>}
            <BranchSettings branches={branches} active={branchId} primary={primaryBranchId} business={workspace.business} t={t}/>
          </>}
        </CenterProfile>}
      {settingPage&&view!=="settings"&&view!=="settings-home"&&<div className="settings-single-page">
        <header className="settings-page-heading">
          <a className="text-link settings-back" href={withBranch("/?view=settings-home")}><ChevronRight size={16} aria-hidden/>{t("All settings","كل الإعدادات")}</a>
        <h1>{t(settingPage.en,settingPage.ar)}</h1>
        <p className="workspace-scope">{["settings-team","settings-roles","settings-plan"].includes(view) || view==="settings-policy"&&role==="owner"
          ? t("All branches","كل الفروع") : <bdi>{workspace.business.branch}</bdi>}</p>
        </header>
        {view.startsWith("settings") && ({
          "settings-waiting": <BusinessFeatures features={vehicle ? ["join","return","pickup"] : ["waitlist","pickup"]} owner={role==="owner"} state={workspace} t={t} run={run} busy={busy}/>,
          "settings-loyalty": <BusinessFeatures features={["loyalty"]} owner={role==="owner"} state={workspace} t={t} run={run} busy={busy}/>,
          "settings-shifts": <BusinessFeatures features={["assignment"]} owner={role==="owner"} state={workspace} t={t} run={run} busy={busy}/>,
          "settings-promotions": <BusinessFeatures features={["promotions"]} owner={role==="owner"} state={workspace} t={t} run={run} busy={busy}/>,
        }[view as "settings-waiting" | "settings-loyalty" | "settings-shifts" | "settings-promotions"])}
        {view==="settings-policy"&&role==="owner"&&vehicle&&<>
          {(() => {
            const back = new URLSearchParams(location.search).get("returnBranch");
            const target = branches.find(branch => branch.id === back);
            return target && <a className="text-link" href={withBranch("/?view=overview",target.id)}>
              {t("Return to branch setup","ارجع لإعداد الفرع")} · {target.name}
            </a>;
          })()}
          <PolicySettings policy={workspace.business.placePolicy} t={t} refresh={load}/>
        </>}
        {/* Managers edit the pickup policy here too; publishing the center policy stays with the owner. */}
        {view==="settings-policy"&&vehicle&&<PickupPolicySettings key={branchId} business={workspace.business} t={t} run={run} busy={busy}/>}
        {teamSetup && <TeamSetupGuide view={view} t={t}/>}
        {view==="settings-roles"&&role==="owner"&&<RoleSettings t={t} vehicle={vehicle}/>}
        {view==="settings-team"&&role==="owner"&&<StaffSettings t={t} state={workspace} run={run} roster={vehicle&&planAllows(planAccess,"assignment")} staffLimit={planAccess?.staffLimit} branches={branches} activeBranch={branchId}/>}
        {view==="settings-plan"&&role==="owner"&&<BusinessPlan t={t}/>}
        {view==="settings-waiting"&&vehicle&&<ReminderSettings key={workspace.business.belongingsReminder?`${workspace.business.belongingsReminder.enabled}:${workspace.business.belongingsReminder.ar}:${workspace.business.belongingsReminder.en}`:"default"} state={workspace} t={t} run={run} busy={busy}/>}
        {view==="settings-stations"&&vehicle&&<StationSettings state={workspace} t={t} run={run} busy={busy} reload={()=>void load()}/>}
        {["settings-waiting","settings-loyalty","settings-promotions","settings-payments","settings-timing","settings-shifts"].includes(view)&&<VehicleSettings key={view} section={view.replace("settings-","") as "waiting"|"loyalty"|"promotions"|"payments"|"timing"|"shifts"} state={workspace} t={t} run={run} busy={busy}/>}
        {teamSetup && <TeamSetupContinue view={view} t={t} go={go} busy={busy}/>}
      </div>}

    </main></div>
    <nav className="mobile-workspace-nav" aria-label={t("Quick navigation", "التنقل السريع")} inert={menu || undefined}>
      {[{key:"overview" as View,label:t("Overview","الرئيسية"),Icon:LayoutDashboard},{key:"shift" as View,label:t("My shift","ورديتي"),Icon:ReceiptText},...(stationPhones?[{key:"stations" as View,label:t("Stations","المحطات"),Icon:Route}]:[]),{key:"cashier" as View,label:t("Check-in","الاستقبال"),Icon:ReceiptText},{key:"counter" as View,label:t("Service team","التجهيز"),Icon:UtensilsCrossed}].filter(item=>allowedViews.includes(item.key)).map(item=><button key={item.key} aria-current={view===item.key ? "page" : undefined} onClick={()=>go(item.key)}><item.Icon size={21}/><span>{item.label}</span></button>)}
      <button className={(view.startsWith("settings") || ["waitlist","loyalty","setup","reception","guests","reports","services"].includes(view))?"active":""} aria-expanded={menu} aria-controls="workspace-navigation" onClick={()=>setMenu(true)}><Menu size={21}/><span>{t("More","المزيد")}</span></button>
    </nav>{notices}</div></PlanOwnerContext></PlanContext>;
}

function workViews(role:ApiData["role"],vehicle:boolean,settingViews:string[],permissions?:string[],stations=false){
  const reception = ["owner","admin","cashier","operator"].includes(role??"") || role==="counter" && canManageQueue(role,permissions);
  // Managers see Stations to set it up; service phones see it once it is on.
  const stationView=vehicle&&(role==="owner"||role==="admin"||stations&&(role==="counter"||role==="operator"))?["stations"]:[];
  const work=vehicle?["shift",...stationView,...(reception ? ["reception"] : [])]:role==="cashier"?["cashier","waitlist"]:role==="counter"?["counter","waitlist"]:["cashier","counter","waitlist"];
  if(role==="handover")return vehicle ? ["shift"] : [];
  if(role==="cashier"||role==="counter"||role==="operator")return work;
  return ["overview",...work,"loyalty","setup",...(role==="admin"?[]:["guests","reports","services"]),...settingViews];
}
function Heading({ title, text, children }: { title: string; text?: string; children?: ReactNode }) {
  return <header className="page-heading">
    <div><h1>{title}</h1>{text && <p>{text}</p>}</div>
    {children && <div className="heading-actions">{children}</div>}
  </header>;
}

function Cashier({ state: s, t, run, busy, copy }: { state: Workspace; t: T; run: Run; busy: boolean; copy: (v: string) => void }) {
  const [latest, setLatest] = useState(s.tickets.at(-1)?.id || "");
  const scanRef = useRef<HTMLDivElement>(null);
  const revealTicket = useRef<string | null>(null);
  const recent=usePage(s.tickets.slice().reverse());
  const order = s.tickets.find(o => o.id === latest) || s.tickets.at(-1);
  const detailsSubmitted = Boolean(order && (order.detailsConfirmedAt || isVehicleBusiness(s) && order.phone));
  useEffect(() => {
    if (!order || revealTicket.current !== order.id) return;
    revealTicket.current = null;
    const frame = requestAnimationFrame(() => {
      const scan = scanRef.current;
      if (!scan) return;
      scan.focus({ preventScroll: true });
      const topbar = document.querySelector(".app-shell .topbar");
      const offset = (topbar?.getBoundingClientRect().bottom ?? 0) + 12;
      // Explicit coordinates avoid adding both scroll-padding and scroll-margin.
      window.scrollTo({ top: Math.max(0, window.scrollY + scan.getBoundingClientRect().top - offset), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [latest, order?.id]);
  const submit = async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const form = e.currentTarget; const data = new FormData(form); const result = await run({ action: "ticket.create", name: String(data.get("name") || ""), note: String(data.get("note") || "") }, t("Ticket created", "التذكرة اتعملت")); if (result) { const id = result.tickets.at(-1)!.id; const mobile = matchMedia("(max-width: 767px)").matches; if (mobile) { (document.activeElement as HTMLElement | null)?.blur(); revealTicket.current = id; } setLatest(id); form.reset(); if (!mobile) form.querySelector("input")?.focus(); } };
  return <><Heading title={t("Check-in", "الاستقبال")}/><div className="cashier-grid"><section className="panel form-panel"><div className="panel-heading"><h2>{t("New pickup ticket", "تذكرة استلام جديدة")}</h2><span className="pill soft">{t("Next", "اللي جاي")} <b dir="ltr">{code(s.nextTicket)}</b></span></div><form onSubmit={submit}><div className="form-row"><label>{t("Guest name", "اسم العميل")}<span>{t("optional", "اختياري")}</span><input name="name" maxLength={50} placeholder={t("e.g. Mariam", "مثلاً مريم")}/></label></div><label>{t("Note for the counter", "ملاحظة للتحضير")}<span>{t("optional", "اختياري")}</span><textarea name="note" maxLength={160} rows={3} placeholder={t("e.g. Collection at the side entrance", "مثلاً الاستلام من المدخل الجانبي")}/></label><Button className="primary full large" disabled={busy||s.business.pickupEnabled===false}>{busy ? <Loader2 className="spin" size={18}/> : <Plus size={18}/>} {t("Create ticket", "إنشاء التذكرة")}</Button></form></section>
    {!detailsSubmitted && <section className="issued-ticket panel"><div ref={scanRef} className="issued-ticket-scan" tabIndex={-1} aria-label={t("Latest ticket and QR code","آخر تذكرة وكود الاستلام")}><span className="eyebrow">{t("LATEST TICKET", "آخر تذكرة")}</span>{order ? <><div className="issued-ticket-heading"><div><h3>{t(s.business.name,s.business.nameAr||s.business.name)}</h3><strong className="issued-number" dir="ltr">{code(order.number)}</strong></div><Status status={order.status} t={t}/></div><BrandedQR value={ticketUrl(order.id)} caption="YOUR TICKET" label={t("Scan to open your ticket","امسح الكود لفتح تذكرتك")} loading={t("Preparing QR…","بنجهّز الكود…")} error={t("QR unavailable. Use the ticket link below.","الكود مش متاح. استخدم رابط التذكرة بالأسفل.")}/></> : <Empty title={t("No ticket issued yet", "لسه مفيش تذكرة")} text={t("Create an order to show its QR here.", "اعمل طلب علشان يظهر الكود هنا.")}/>}</div>{order&&<><p>{t("Scan to enter your details and follow your ticket", "امسح الكود وسجّل بياناتك وتابع تذكرتك")}</p><a className="btn primary full" href={ticketUrl(order.id)} target="_blank" rel="noreferrer">{t("Open customer view", "افتح شاشة العميل")}<ExternalLink size={15}/></a><Button className="secondary full" onClick={() => copy(ticketUrl(order.id))}><Copy size={15}/>{t("Copy ticket link", "انسخ رابط التذكرة")}</Button><small>{t("No account needed. This private link expires after seven days.", "من غير حساب. الرابط الخاص ده صالح لمدة 7 أيام.")}</small></>}</section>}</div>
    <section className="panel recent-panel"><div className="panel-heading"><h2>{t("Recent tickets", "آخر التذاكر")}</h2><span className="muted">{t("Select a ticket · QR shown while awaiting details", "اختار تذكرة · الكود بيظهر لحد تسجيل البيانات")}</span></div><div className="recent-tickets">{recent.items.map(o => <button key={o.id} className={order?.id === o.id ? "selected" : ""} onClick={() => setLatest(o.id)}><b dir="ltr">{code(o.number)}</b><small>{o.name || o.reference || t("Guest", "عميل")}</small><Status status={o.status} t={t}/></button>)}</div><Pagination page={recent.page} total={recent.total} onChange={recent.setPage} t={t}/></section><FeatureGate t={t} feature="loyalty"><LoyaltyLinkReview t={t}/></FeatureGate></>;
}
function Counter({ state: s, t, run, busy, role, permissions }: { role?:string; permissions?:string[]; state: Workspace; t: T; run: Run; busy: boolean }) {
  const { ask } = useDialogs();
  const [filter, setFilter] = useState("");
  const [pages,setPages]=useState<Record<string,number>>({});
  const [lane, setLane] = useState<"preparing" | "ready" | "collected">("preparing");
  const list = s.tickets.filter(o => `${code(o.number)} ${o.name} ${o.reference} ${o.carModel ?? ""} ${o.plate ?? ""} ${o.phone ?? ""}`.toLowerCase().includes(filter.trim().toLowerCase()) || plateKey(filter).length > 1 && plateKey(o.plate).includes(plateKey(filter)));
  return <><Heading title={t("Service team", "فريق الخدمة")}><input className="search-input" aria-label={t("Find a ticket", "ابحث عن تذكرة")} placeholder={t("Find ticket, phone or vehicle…", "ابحث عن تذكرة أو موبايل أو عربية…")} value={filter} onChange={e => {setFilter(e.target.value);setPages({});}}/></Heading><OperationalAlerts state={s} t={t}/><div className="mobile-counter-tabs" aria-label={t("Filter orders by status", "تصفية الطلبات حسب الحالة")}>{(["preparing","ready","collected"] as const).map(status=><button key={status} aria-pressed={lane===status} onClick={()=>setLane(status)}><span>{status==="preparing"?t("Preparing","التجهيز"):status==="ready"?t("Ready","جاهز"):t("Collected","اتسلّم")}</span><b>{list.filter(o=>o.status===status).length}</b></button>)}</div><div className="counter-board">{(["preparing", "ready", "collected"] as const).map(status => { const orders = list.filter(o => o.status === status); const total=Math.max(1,Math.ceil(orders.length/8));const page=Math.min(pages[status]||1,total);const visible=(status==="collected"?orders.slice().reverse():orders).slice((page-1)*8,page*8); return <section className={`counter-column ${status} ${lane === status ? "mobile-active" : ""}`} key={status}><div className="column-heading"><Status status={status} t={t}/><span>{orders.length}</span></div><div className="order-cards">{visible.map(o => <details className={`order-card service-ticket ${o.status} ${ticketAttention(s,o)?"needs-followup":""}`} key={o.id}><summary><span className="compact-ticket-top"><b dir="ltr">{code(o.number)}</b><Status status={o.status} t={t}/></span><span className="compact-ticket-car"><span><CarFront size={15} aria-hidden="true"/>{o.carModel||t("Awaiting vehicle details","مستنيين بيانات العربية")}</span><span><RectangleEllipsis size={15} aria-hidden="true"/>{o.plate?<PlateNumber plate={o.plate}/>:"—"}</span></span><span className="compact-ticket-phone"><Phone size={14} aria-hidden="true"/>{o.phone?<bdi dir="ltr">{o.phone}</bdi>:t("Awaiting phone","مستنيين الموبايل")}</span><ChevronDown className="compact-ticket-arrow" size={20} aria-hidden="true"/></summary><div className="ticket-details">{ticketAttention(s,o)&&<p className="followup-label">{ticketAttention(s,o)==="service"?t("Service overdue","الخدمة محتاجة متابعة"):t("Pickup overdue","الاستلام محتاج متابعة")}</p>}<div className="ticket-meta"><span><Clock3 size={14}/>{age(o.createdAt)} {t("min since check-in","دقيقة من التسجيل")}</span><b>{o.guestName||o.name||t("Guest","العميل")}</b></div><ServiceSummary services={o.services} t={t}/><section className="ticket-note"><small>{t("Staff notes","ملاحظات الفريق")}</small><p>{o.note||t("No special notes","بدون ملاحظات")}</p></section>{isVehicleBusiness(s)&&<>{!o.phone && o.status==="preparing" && <p className="vehicle-note">{t("Waiting for customer QR details","مستنيين بيانات العميل من الكود")}</p>}{abilities(role,permissions).assign&&o.status === "preparing"?<FeatureGate t={t} feature="assignment"><AssignmentControl state={s} t={t} run={run} busy={busy} kind="ticket" id={o.id}/></FeatureGate>:<p>{s.employees?.find(e=>e.id===o.employeeId)?.name}</p>}{o.loyaltyAward?.note?<p className="vehicle-note">{o.loyaltyAward.note}</p>:<LoyaltyInstruction state={s} memberId={o.memberId} t={t}/>}</>}<RewardRedeem state={s} ticket={o} t={t} run={run} busy={busy}/><div className="order-card-actions">{status === "ready" && <span className={`customer-noted ${o.acknowledgedAt ? "yes" : ""}`}>{o.acknowledgedAt ? <CheckCircle2 size={15}/> : <Clock3 size={15}/>} {o.acknowledgedAt ? t("Customer noted · on their way", "العميل شاف التنبيه · جاي يستلم") : t("Waiting for customer to acknowledge", "منتظرين تأكيد العميل")}</span>}{status === "preparing" && <Button className="primary full" disabled={busy || isVehicleBusiness(s) && !o.phone} onClick={() => run({ action: "ticket.status", id: o.id, status: "ready" }, t(`${code(o.number)} is ready`, `${code(o.number)} جاهز`))}><Check size={17}/>{t("Mark ready", "جاهز للاستلام")}</Button>}{status === "ready" && <><Button className="primary full" disabled={busy} onClick={() => run({ action: "ticket.status", id: o.id, status: "collected" }, t("Order collected", "اتسلّم الطلب"))}><CheckCircle2 size={17}/>{t("Mark collected", "اتسلّم")}</Button><button className="text-link small" disabled={busy} onClick={() => run({ action: "ticket.status", id: o.id, status: "preparing" })}><RotateCcw size={12}/>{t("Back to preparing", "رجوع للتحضير")}</button></>}{status === "collected" && <span className="collected-note"><Check size={16}/>{t("Another happy handoff", "استلام ناجح")}</span>}</div><div className="order-card-bottom"><a href={ticketUrl(o.id)} target="_blank" rel="noreferrer">{t("Customer view", "شاشة العميل")}<ArrowUpRight size={12}/></a>{status === "preparing" && <button disabled={busy} onClick={async () => { if (await ask({ t, title: t(`Cancel ${code(o.number)}?`, `إلغاء الطلب ${code(o.number)}؟`), action: t("Cancel ticket", "إلغاء الطلب"), danger: true })) run({ action: "ticket.status", id: o.id, status: "cancelled" }); }}>{t("Cancel", "إلغاء")}</button>}</div></div></details>)}{!visible.length && <p className="queue-empty">{filter.trim() ? t("No matching tickets in this stage.", "مفيش تذاكر مطابقة في المرحلة دي.") : t("No tickets in this stage.", "مفيش تذاكر في المرحلة دي.")}</p>}</div><Pagination page={page} total={total} onChange={n=>setPages({...pages,[status]:n})} t={t}/></section>; })}</div><p className="subtle-note">{t("Customers who enable notifications can receive a ready alert on supported devices. “Customer noted” confirms they acknowledged it; mark collected after handoff.", "العميل اللي فعّل الإشعارات ممكن يوصله تنبيه على الأجهزة المدعومة. «العميل شاف التنبيه» معناها إنه أكّد؛ علّم الطلب مستلم بعد التسليم.")}</p></>;
}
function Waitlist({ state: s, t, run, busy, copy, role }: { role: ApiData["role"]; state: Workspace; t: T; run: Run; busy: boolean; copy: (s: string) => void }) {
  const manage = role === "owner" || role === "admin" || role === "counter" || role === "operator"; const create = role === "owner" || role === "admin" || role === "cashier" || role === "operator";
  const [tab, setTab] = useState("active"); const [latest,setLatest]=useState(s.guests.at(-1)?.id || ""); const issued=s.guests.find(g=>g.id===latest);
  const guestPages=usePage(s.guests.filter(g=>tab === "active" ? ["waiting","called"].includes(g.status) : !["waiting","called"].includes(g.status)),tab);
  const active = s.guests.filter(g => ["waiting", "called"].includes(g.status)); const waiting = s.guests.filter(g => g.status === "waiting");
  const submit = async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const form = e.currentTarget; const result = await run({ action: "guest.create", name: field(e, "name"), size: Number(field(e, "size")) }, t("Party added to the list", "اتضاف المجموعة")); if (result) {form.reset();setLatest(result.guests.at(-1)?.id || "");} };
  return <><Heading title={t("Waiting list", "قائمة الانتظار")}><Button className="primary" disabled={busy || !manage || !waiting.length} onClick={() => run({ action: "guest.status", id: waiting[0].id, status: "called" }, t("Next party called", "تم طلب المجموعة اللي جاية"))}><Bell size={17}/>{t("Call next party", "اطلب المجموعة اللي جاية")}</Button></Heading>
    {!s.business.waitlist && <div className="module-disabled"><Users size={25}/><div><h3>{t("Your waiting list is switched off", "قائمة الانتظار مغلقة")}</h3><p>{role === "owner"
      ? t("Existing entries can finish. Enable the list in Waiting & check-in settings to add new guests.", "تقدر تكمّل مع العملاء الحاليين. فعّل القائمة من إعدادات الانتظار وتسجيل العملاء عشان تضيف عملاء جدد.")
      : t("Existing entries can finish. Ask the business owner to enable the list before adding new guests.", "تقدر تكمّل مع العملاء الحاليين. اطلب من صاحب النشاط يفعّل القائمة عشان تضيف عملاء جدد.")}</p></div></div>}
    <div className="waitlist-summary"><span><strong>{active.length}</strong>{t("parties waiting or called", "مجموعات منتظرة أو مطلوبة")}</span><span><strong>{active.reduce((a,g) => a + g.size, 0)}</strong>{t("guests in total", "عملاء في الإجمالي")}</span><span><strong>{waiting.length ? age(waiting[0].createdAt) : 0}<small> {t("min", "د")}</small></strong>{t("longest current wait", "أطول انتظار حالي")}</span></div>
    <div className="waitlist-grid"><section className="panel"><div className="panel-heading"><div className="tab-switch"><button className={tab === "active" ? "active" : ""} onClick={() => setTab("active")}>{t("Active list", "القائمة الحالية")}</button><button className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}>{t("History", "السجل")}</button></div></div><div className="party-list">{guestPages.items.map(g => <article className="party-row" key={g.id}><span className="party-avatar">{g.name.charAt(0)}</span><div className="party-person"><h3>{g.name}<small dir="ltr">{waitCode(g.number)}</small></h3><p><Users size={13}/>{g.size} {t("guests", "أشخاص")}<span>·</span><Clock3 size={13}/>{age(g.createdAt)} {t("min", "د")}</p></div><Status status={g.status} t={t}/>{g.status === "called" && g.acknowledgedAt && <span className="customer-noted yes"><CheckCircle2 size={14}/>{t("Customer noted", "العميل شاف التنبيه")}</span>}<div className="party-actions">{manage && g.status === "waiting" && <Button className="secondary small" disabled={busy} onClick={() => run({ action: "guest.status", id: g.id, status: "called" })}>{t("Call", "اطلب")}</Button>}{manage && g.status === "called" && <><Button className="primary small" disabled={busy} onClick={() => run({ action: "guest.status", id: g.id, status: "seated" })}>{t("Start service", "ابدأ الخدمة")}</Button><button className="text-link small" disabled={busy} onClick={() => run({ action: "guest.status", id: g.id, status: "no_show" })}>{t("No-show", "مجاش")}</button></>}{manage && g.status === "no_show" && <Button className="secondary small" disabled={busy} onClick={() => run({ action: "guest.status", id: g.id, status: "waiting" })}>{t("Requeue", "إعادة للقائمة")}</Button>}<a className="icon-button" href={ticketUrl(g.id,"guest")} target="_blank" rel="noreferrer" aria-label={t(`Open ${g.name}'s ticket`, `افتح تذكرة ${g.name}`)}><ArrowUpRight size={16}/></a></div></article>)}{(tab === "active" && !active.length || tab === "history" && s.guests.every(g => ["waiting", "called"].includes(g.status))) && <p className="queue-empty">{t("No groups in this list.", "مفيش مجموعات في القائمة دي.")}</p>}</div><Pagination page={guestPages.page} total={guestPages.total} onChange={guestPages.setPage} t={t}/></section>{create && <section className="panel form-panel add-party"><div className="panel-heading"><h2>{t("Add a group", "ضيف مجموعة")}</h2></div><form onSubmit={submit}><label>{t("Guest name", "اسم العميل")}<input name="name" required maxLength={50} placeholder={t("Who are we welcoming?", "مين منوّرنا؟")}/></label><label>{t("Party size", "عدد الأشخاص")}<select name="size">{Array.from({ length: 12 },(_,i) => <option value={i+1} key={i}>{i+1} {t(i === 0 ? "guest" : "guests", i === 0 ? "شخص" : "أشخاص")}</option>)}</select></label><Button className="primary full" disabled={busy || !s.business.waitlist}><Plus size={16}/>{t("Add to waiting list", "أضف لقائمة الانتظار")}</Button><p className="subtle-note">{t("Each customer or group gets its own live ticket.", "كل عميل أو مجموعة ليهم تذكرة متابعة خاصة.")}</p></form>{issued && <div className="issued-waiting-ticket"><h3>{t("Latest waiting ticket","آخر تذكرة انتظار")} <b dir="ltr">{waitCode(issued.number)}</b></h3><BrandedQR value={ticketUrl(issued.id,"guest")} caption="YOUR TURN" label={t("Scan to follow your turn","امسح الكود لمتابعة دورك")} loading={t("Preparing QR…","بنجهّز الكود…")} error={t("QR unavailable. Use the ticket link below.","الكود مش متاح. استخدم رابط التذكرة بالأسفل.")}/><Button className="secondary full" onClick={()=>copy(ticketUrl(issued.id,"guest"))}>{t("Copy customer link","انسخ رابط العميل")}</Button><small>{t("No account needed. The link is private and expires after seven days.","من غير حساب. الرابط خاص وصالح لمدة 7 أيام.")}</small></div>}</section>}</div></>;
}
function Loyalty({ state: s, t, run, busy, owner }: { owner: boolean; state: Workspace; t: T; run: Run; busy: boolean }) {
  return <><Heading title={t("Loyalty program", "برنامج الولاء")} text={t(`Customers join from their ticket and earn a reward after ${s.business.target} visits.`, `العملاء بيشتركوا من تذكرتهم بحساب ولاء. مكافأة بعد ${s.business.target} زيارات.`)}/>{!s.business.loyalty && <div className="module-disabled"><Gift size={25}/><div><h3>{t("Loyalty is off by default", "الولاء مغلق في البداية")}</h3><p>{t("Turn it on so signed-in customers earn a visit at each handover.", "فعّله علشان العملاء المسجلين ياخدوا زيارة مع كل تسليم.")}</p></div><a className="btn secondary" href={withBranch("/?view=settings-waiting")}>{t("Waiting & check-in settings","إعدادات الانتظار وتسجيل العملاء")}</a></div>}<LoyaltyActivity state={s} t={t} run={run} busy={busy} owner={owner}/><LoyaltyMembers state={s} t={t} run={run} busy={busy}/></>;
}
function CustomerView({ state: s, washPass, id, kind, t, online, run, busy }: { state: Workspace; washPass?:WashPassSummary; id: string; kind: "ticket"|"guest"; t:T; online:boolean; run:Run; busy:boolean }) {
  const { ask } = useDialogs();
  const install = useGuestInstall();
  const [notificationSetup, setNotificationSetup] = useState(() => typeof location !== "undefined" && new URLSearchParams(location.search).get("setup") === "notifications");
  function setupNotifications() {
    const url = new URL(location.href); url.searchParams.set("setup", "notifications"); history.replaceState(history.state, "", url); setNotificationSetup(true);
  }
  const finishSetup = useCallback(() => {
    const url = new URL(location.href); url.searchParams.delete("setup"); history.replaceState(history.state, "", url); setNotificationSetup(false); window.scrollTo({top:0,behavior:"instant"});
  }, []);
  const ticket = kind === "ticket" ? s.tickets.find(o => o.id === id) : undefined;
  const guest = kind === "guest" ? s.guests.find(g => g.id === id) : undefined;
  const entry = ticket || guest;
  useEffect(() => {
    if (notificationSetup && entry && !["waiting","preparing","in_service"].includes(entry.status)) finishSetup();
  }, [notificationSetup, entry?.status, finishSetup]);
  const needsPolicy=entry?.policyRequired&&["waiting","called","preparing"].includes(entry.status);
  // Before live tracking, the guest sees the belongings reminder and the center policy together.
  const reminder=s.business.belongingsReminder;
  const [seen,setSeen]=useState(()=>reminderSeen(kind,id));
  const showReminder=Boolean(reminder&&!seen&&entry&&["waiting","called","preparing"].includes(entry.status)&&!ticket?.intakePending&&!notificationSetup);
  function reminderDone(){markReminderSeen(kind,id);setSeen(true);window.scrollTo({top:0,behavior:"instant"});}
  const logoUrl=(s as Workspace & {logoUrl?:string}).logoUrl;
  if(needsPolicy&&s.business.placePolicy)return <><GuestCenterCard business={s.business} logoUrl={logoUrl} t={t}/><section className="customer-ticket pickup-intake belongings-gate">
    {reminder&&showReminder&&<BelongingsCard reminder={reminder} t={t}/>}
    <PolicyPrompt policy={s.business.placePolicy} t={t} busy={busy}
      accept={acceptance=>{
        // The reminder was on this same screen; mark it seen first so it does not flash again after the policy clears.
        if(showReminder){markReminderSeen(kind,id);setSeen(true);}
        void run({action:"policy.acknowledge",id,kind,source:"guest",acceptance});
      }}/>
  </section></>;
  if(showReminder&&reminder)return <><GuestCenterCard business={s.business} logoUrl={logoUrl} t={t}/><section className="customer-ticket pickup-intake belongings-gate">
    <BelongingsCard reminder={reminder} t={t}/>
    <button className="btn primary full" onClick={reminderDone}>{t("Got it, follow my car","تمام، تابع عربيتي")}</button>
  </section></>;
  if (!entry) return <section className="customer-ticket"><Empty title={t("This ticket isn’t available", "التذكرة مش متاحة")} text={t("Ask the team for a current ticket link.", "اطلب من الفريق رابط التذكرة الحالي.")}/></section>;
  if(ticket?.intakePending) return <PickupIntake t={t} id={ticket.id} run={run} busy={busy} business={s.business} onSaved={setupNotifications}/>;
  if(notificationSetup && isVehicleBusiness(s) && ["waiting","preparing","in_service"].includes(entry.status)) return <GuestNotificationStep withServices={Boolean(entry.services)} t={t} kind={kind} id={id} onDone={finishSetup} install={install}/>;
  const status = entry.status;
  const ready = status==="ready" || status==="called"&&guest?.keysHandedOver!==true;
  const complete = ["collected","seated","completed"].includes(status);
  const cancelled = ["cancelled","no_show"].includes(status);
  const readyAt = ticket?.readyAt ?? (guest?.status === "ready" ? guest.readyAt : guest?.calledAt);
  const number = ticket ? code(ticket.number) : waitCode(guest!.number);
  const ahead = (s as Workspace & {ahead?:number}).ahead ?? 0;
  return <><GuestCenterCard business={s.business} logoUrl={logoUrl} online={online} t={t}/><section className={`customer-ticket ${ready ? "is-ready" : ""}`}>
    <CustomerReward state={s} t={t}/>
    {ready && !complete && <Doodle name="bell" size={88} className="customer-ready-doodle"/>}
    <TicketSummary queueEstimate={(s as Workspace & {queueEstimate?:{min:number|null;max:number|null;averageMinutes:number}}).queueEstimate} business={s.business} entry={entry} kind={kind} ahead={ahead} t={t} estimate={(s as Workspace & {estimatedWait?:{min:number;max:number}|null}).estimatedWait} queue={(s as Workspace & {queue?:{position:number;ahead:number;reason:"queue"|"confirmation"|"busy"|"unavailable"}}).queue} stationMode={(s as Workspace & {stationMode?:boolean}).stationMode} serviceSince={(s as Workspace & {serviceSince?:number}).serviceSince}/>
    {isVehicleBusiness(s) && ["preparing","in_service","ready"].includes(status) && <GuestPickupPolicy policy={s.business.pickupPolicy} ready={status==="ready"} t={t}/>}
    {complete && isVehicleBusiness(s) && <GuestReviewCard key={`review:${kind}:${id}`} t={t} kind={kind} id={id} state={s}/>}
    {isVehicleBusiness(s) && guest && ["waiting","called"].includes(status) && <section className={`guest-keys ${guest.keysHandedOver===true?"guest-keys-saved":"panel"}`}>{guest.keysHandedOver===true?<p role="status"><Check size={16} aria-hidden="true"/>{t("Keys handed to the team","المفتاح متسلّم للفريق")}</p>:<><h2><KeyRound size={18} aria-hidden="true"/>{t("Handed over your keys?","سلّمت المفتاح للفريق؟")}</h2><p>{t("Confirm only after you hand them over.","أكّد بعد التسليم الفعلي بس.")}</p><div className="guest-keys-actions"><button className="btn primary" disabled={busy||!online} onClick={()=>run({action:"guest.keys",id:guest.id,handedOver:true},t("Keys handover recorded","اتسجّل تسليم المفتاح"))}>{t("Yes, handed over","أيوه، سلّمته")}</button>{guest.keysHandedOver===undefined&&s.business.returnEnabled!==false&&<button className="btn secondary" disabled={busy||!online} onClick={()=>run({action:"guest.keys",id:guest.id,handedOver:false})}>{t("Still with me","لسه معايا")}</button>}</div></>}</section>}
    {ready && readyAt && <div className="customer-acknowledgement" aria-live="polite">{entry.acknowledgedAt ? <div className="acknowledgement-saved"><CheckCircle2 size={24}/><b>{t("Noted. See you at the counter!", "تمام. مستنيينك!")}</b><p>{guest && status === "called" ? (isVehicleBusiness(s)?t("Reception knows you saw the alert. Please arrive before your deadline.","الاستقبال عرف إنك شفت التنبيه. اتوجّه قبل انتهاء المهلة."):t("The team knows you saw the alert. Please go to the service desk.","الفريق عرف إنك شفت التنبيه. اتوجّه لمكتب الخدمة.")) : t("The team knows you saw the alert. Collect your order when you arrive.", "الفريق عرف إنك شفت التنبيه. استلم طلبك لما توصل.")}</p></div> : <><button className="btn primary full large" disabled={busy || !online} onClick={() => run({ action: "alert.acknowledge", kind, id, readyAt }, t("The team knows you’re on your way.", "الفريق عرف إنك جاي."))}>{busy ? <Loader2 size={18} className="spin"/> : <CheckCircle2 size={18}/>} {t("Noted, on my way", "تمام، جاي")}</button><small>{guest && status === "called" ? t("This doesn’t confirm arrival.","ده مش تأكيد وصول.") : t("Lets the team know you saw the alert.", "بيعرّف الفريق إنك شفت التنبيه.")}</small></>}</div>}
    {guest?.status === "called" && guest.deadlineAt && <p className="vehicle-note">{Date.now() >= guest.deadlineAt ? t("Your arrival allowance expired. Please check with reception.","مهلة الوصول انتهت. راجع الاستقبال.") : t("Please arrive before ","الوصول قبل ")+new Date(guest.deadlineAt).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit",timeZone:"Africa/Cairo"})}</p>}
    <CustomerAlerts key={`alerts:${kind}:${id}`} kind={kind} id={id} readyAt={ready ? readyAt : undefined} acknowledgedAt={entry.acknowledgedAt} active={!complete && !cancelled} t={t}/>
    <GuestServices services={entry.services} t={t}>
      <ServiceSummary services={entry.services} t={t} showUnquoted={isVehicleBusiness(s) && !complete && !cancelled} coveredPrice={washPass?.state!=="released"?washPass?.coveredPrice:undefined}/>
    </GuestServices>
    {washPass&&<WashPassStatus pass={washPass} t={t}/>}
    {s.business.payment && (!washPass || washPass.state==="released" || (entry.services?.total??0)>washPass.coveredPrice) && paymentVisible(status) && <PaymentCard payment={s.business.payment} t={t}/>}
    {(s as Workspace & {customerCard?:{stamps:number;target:number;expiresAt?:number;expired:boolean;rewardReady:boolean;countedToday:boolean;redeemed:boolean}}).customerCard && <CustomerCard state={s} visitId={`${kind}:${id}`} t={t}/>}
    {isVehicleBusiness(s) && s.business.loyaltyEnrollmentEnabled && !(s as Workspace & {customerCard?:unknown}).customerCard && !complete && !cancelled && <aside className="customer-loyalty-join">
      <Gift size={20} aria-hidden="true"/>
      <div><h2>{t("Earn rewards on visits","اكسب مكافآت على زياراتك")}</h2><p>{t("Free account, and your cars saved.","حساب مجاني وعربياتك محفوظة.")}</p></div>
      <a className="btn secondary" href={`/loyalty?access=${encodeURIComponent(new URLSearchParams(location.search).get("access")||"")}`}>{t("Join","اشترك")}</a>
    </aside>}
    {guest && ["waiting","called"].includes(status) && <Button className="text" disabled={busy} onClick={async () => { if (await ask({ t, title: t("Leave the waiting list?", "الخروج من قائمة الانتظار؟"), action: t("Leave the list", "اخرج من القائمة"), danger: true })) run({ action:"guest.status", id:guest.id,status:"cancelled" }); }}>{t("Leave the list", "اخرج من القائمة")}</Button>}
    {s.business.promotions && s.business.promotions.length>0 && <aside className="customer-offer"><span className="eyebrow">{t("OFFERS FROM YOUR SERVICE CENTRE","عروض من مركز الخدمة")}</span>{s.business.promotions.map(offer=><div className="customer-offer-row" key={offer.id}><h2>{offer.title}</h2><p>{offer.description}</p>{offer.url ? <a className="btn secondary" href={offer.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{t("Explore this offer","شوف العرض")}</a> : <p>{t("Ask reception about this offer.","اسأل الاستقبال عن العرض.")}</p>}</div>)}</aside>}
  </section></>;
}
/** The center's pickup policy: open when the car is ready, folded while it is being washed. */
function GuestPickupPolicy({policy,ready,t}:{policy?:PickupPolicy;ready:boolean;t:T}) {
  const ar=t("en","ar")==="ar",text=pickupPolicyText(policy,ar);
  if(!text)return null;
  const english=!ar&&Boolean(policy?.en);
  const body=<p lang={english?"en":"ar"} dir={english?"ltr":"rtl"}>{text}</p>;
  return ready
    ? <section className="guest-pickup-policy" aria-labelledby="pickup-policy-title"><h2 id="pickup-policy-title">{t("Pickup policy","سياسة الاستلام")}</h2>{body}</section>
    : <details className="guest-pickup-policy"><summary>{t("Pickup policy","سياسة الاستلام")}<ChevronDown size={16} aria-hidden="true"/></summary>{body}</details>;
}
/** Services fold into one summary row; the guest opens it for the itemised list. */
function GuestServices({services,t,children}:{services?:ServiceSelection;t:T;children:ReactNode}) {
  if(!services?.items.length) return <>{children}</>;
  const count=services.items.length;
  return <details className="guest-services">
    <summary><span>{t("Services","الخدمات")} <small>· {count.toLocaleString("en-US")}</small></span><b><bdi>{servicePrice(services.total)} {t("EGP","ج.م")}</bdi></b><ChevronDown size={16} aria-hidden="true"/></summary>
    {children}
  </details>;
}
function CurrentVisit({state,id,kind,t}:{state:Workspace;id:string;kind:"ticket"|"guest";t:T}) {
  const entry=kind==="ticket"?state.tickets.find(o=>o.id===id):state.guests.find(g=>g.id===id);
  return <OtherTicket t={t} currentId={id} closed={!entry||["collected","seated","completed","cancelled","no_show"].includes(entry.status)}/>;
}
function PickupIntake({t,id,run,busy,onSaved,business}:{t:T;id:string;run:Run;busy:boolean;onSaved:()=>void;business:Workspace["business"]}) {
  async function submit(details: GuestDetails & {name:string}, services?:ServiceRequest) {
    if(await run({action:"ticket.details",id,details,services})){rememberGuest(details);onSaved();}
  }
  return <section className="customer-ticket pickup-intake"><p className="guest-business-name">{t(business.name,business.nameAr||business.name)}{business.branch&&<span> · {business.branch}</span>}</p><GuestIntakeSteps servicesEnabled={business.servicesEnabled} catalog={business.services} t={t} busy={busy} submitLabel={t("Save and follow my vehicle","احفظ وتابع عربيتك")} onSubmit={submit}/></section>;
}
