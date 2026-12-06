import { digits } from "./vehicle.ts";

// Starter catalog for Egypt, including common older models. Keep canonical
// labels stable because visit history stores them. Transliterate model names
// into Arabic, keep alphanumeric model codes, and add search spellings as aliases.
const makes: ReadonlyArray<readonly [string, string, string, string?]> = [
  ["Alfa Romeo", "ألفا روميو", "Giulia:جوليا|Giulietta:جولييتا|Stelvio:ستيلفيو|Tonale:تونالي"],
  ["Audi", "أودي", "A1|A3|A4|A5|A6|A7|A8|Q2|Q3|Q5|Q7|Q8|TT"],
  ["BAIC", "بايك", "BJ40|U5 Plus:U5 بلس|X35|X55|X7"],
  ["BMW", "بي إم دبليو", "1 Series:1 سيريز|2 Series:2 سيريز|3 Series:3 سيريز|4 Series:4 سيريز|5 Series:5 سيريز|6 Series:6 سيريز|7 Series:7 سيريز|8 Series:8 سيريز|i3|i4|iX|X1|X2|X3|X4|X5|X6|X7|Z4", "بي ام دابليو"],
  ["BYD", "بي واي دي", "Atto 3:أتو 3|Dolphin:دولفين|F0|F3|L3|Qin Plus:تشين بلس|Seal:سيل|Song Plus:سونج بلس", "بي واى دى"],
  ["Changan", "شانجان", "Alsvin:ألسفن|CS15|CS35|CS35 Plus:CS35 بلس|CS55 Plus:CS55 بلس|CS75 Plus:CS75 بلس|Eado:إيدو|UNI-T|UNI-V"],
  ["Chery", "شيري", "Arrizo 5:أريزو 5|Arrizo 8:أريزو 8|Envy:إنفي|Tiggo 3:تيجو 3|Tiggo 4 Pro:تيجو 4 برو|Tiggo 7:تيجو 7|Tiggo 7 Pro:تيجو 7 برو|Tiggo 8:تيجو 8|Tiggo 8 Pro:تيجو 8 برو|Tiggo 9:تيجو 9"],
  ["Chevrolet", "شيفروليه", "Aveo:أفيو|Captiva:كابتيفا|Cruze:كروز|Dabbabah:دبابة|Equinox:إكوينوكس|Lanos:لانوس|Malibu:ماليبو|N300|Optra:أوبترا|Spark:سبارك|Tahoe:تاهو|Trailblazer:تريل بليزر", "شفروليه"],
  ["Citroën", "سيتروين", "C3|C3 Aircross:C3 إير كروس|C4|C4 X|C5 Aircross:C5 إير كروس|C-Elysée:سي إليزيه", "سيتروان"],
  ["Cupra", "كوبرا", "Ateca:أتيكا|Formentor:فورمينتور|Leon:ليون|Terramar:تيرامار"],
  ["Daewoo", "دايو", "Lanos:لانوس|Leganza:ليجانزا|Matiz:ماتيز|Nubira:نوبيرا"],
  ["Daihatsu", "دايهاتسو", "Charade:شاريد|Gran Max:جران ماكس|Sirion:سيريون|Terios:تيريوس"],
  ["Dodge", "دودج", "Challenger:تشالنجر|Charger:تشارجر|Durango:دورانجو"],
  ["Dongfeng", "دونج فينج", "Aeolus A30:إيولوس A30|Aeolus AX7:إيولوس AX7|Box:بوكس|Huge:هيوج|Mage:ميج|Shine:شاين"],
  ["DS Automobiles", "دي إس", "DS 3|DS 4|DS 7"],
  ["Fiat", "فيات", "124|125|127|128|131|132|500|500X|Doblo:دوبلو|Fiorino:فيورينو|Linea:لينيا|Palio:باليو|Panda:باندا|Punto:بونتو|Regata:ريجاتا|Siena:سيينا|Tipo:تيبو|Uno:أونو"],
  ["Ford", "فورد", "EcoSport:إيكو سبورت|Escape:إسكيب|Everest:إيفرست|Explorer:إكسبلورر|Fiesta:فييستا|Focus:فوكاس:فوكس|Fusion:فيوجن|Kuga:كوجا|Mondeo:مونديو|Mustang:موستانج|Ranger:رينجر"],
  ["GAC", "جي إيه سي", "Empow:إمباو|Emkoo:إمكو|Emzoom:إمزوم|GS3|GS4|GS8"],
  ["Geely", "جيلي", "Coolray:كول راي|Emgrand:إمجراند|Emgrand 7:إمجراند 7|Geometry C:جيومتري C|GX3 Pro:GX3 برو|Okavango:أوكافانجو|Starray:ستار راي|X7"],
  ["Haval", "هافال", "H6|Jolion:جوليون"],
  ["Honda", "هوندا", "Accord:أكورد|City:سيتي|Civic:سيفيك|CR-V|Fit:فيت|HR-V|Jazz:جاز|ZR-V"],
  ["Hyundai", "هيونداي", "Accent:أكسنت:اكسينت|Accent RB:أكسنت آر بي|Atos:أتوس|Bayon:بايون|Creta:كريتا|Elantra:إلنترا:الانترا|Elantra AD:إلنترا إيه دي|Elantra CN7:إلنترا سي إن 7|Elantra HD:إلنترا إتش دي|Elantra MD:إلنترا إم دي|Getz:جيتز|i10|i20|i30|ix35|Kona:كونا|Matrix:ماتريكس|Santa Fe:سانتا في|Sonata:سوناتا|Tucson:توسان:توكسون|Veloster:فيلوستر|Verna:فيرنا", "هونداي"],
  ["Infiniti", "إنفينيتي", "Q30|Q50|Q60|QX50|QX60|QX70|QX80"],
  ["Isuzu", "إيسوزو", "D-Max:دي ماكس|MU-X"],
  ["JAC", "جاك", "J7|S2|S3|S4|T8"],
  ["Jaecoo", "جايكو", "J5|J7|J8"],
  ["Jaguar", "جاكوار", "E-Pace:إي بيس|F-Pace:إف بيس|I-Pace:آي بيس|XE|XF|XJ"],
  ["Jeep", "جيب", "Cherokee:شيروكي|Compass:كومباس|Grand Cherokee:جراند شيروكي|Renegade:رينيجيد|Wrangler:رانجلر"],
  ["Jetour", "جيتور", "Dashing:داشينج|T1|T2|X70|X70 Plus:X70 بلس|X90 Plus:X90 بلس"],
  ["KGM", "كي جي إم", "Actyon:أكتيون|Korando:كوراندو|Tivoli:تيفولي|Torres:توريس", "SsangYong|سانج يونج"],
  ["Kia", "كيا", "Carens:كارينز|Carnival:كارنفال|Cerato:سيراتو|Ceed:سيد|Forte:فورتي|K3|K4|K5|Niro:نيرو|Optima:أوبتيما|Picanto:بيكانتو|Pride:برايد|Rio:ريو|Seltos:سيلتوس|Sorento:سورينتو|Soul:سول|Sportage:سبورتاج|Stonic:ستونيك|Telluride:تيلورايد"],
  ["Lada", "لادا", "2105|2107|Granta:جرانتا|Niva:نيفا|Samara:سمارا|Vesta:فيستا"],
  ["Land Rover", "لاند روفر", "Defender:ديفندر|Discovery:ديسكفري|Discovery Sport:ديسكفري سبورت|Freelander:فريلاندر|Range Rover:رينج روفر|Range Rover Evoque:رينج روفر إيفوك|Range Rover Sport:رينج روفر سبورت|Range Rover Velar:رينج روفر فيلار"],
  ["Lexus", "لكزس", "ES|GX|IS|LS|LX|NX|RX|UX"],
  ["Mazda", "مازدا", "2|3|6|CX-3|CX-30|CX-5|CX-50|CX-60|CX-9|MX-5"],
  ["Mercedes-Benz", "مرسيدس", "A-Class:إيه كلاس:الفئة A:A180|B-Class:بي كلاس:الفئة B:B180|C-Class:سي كلاس:الفئة C:C180:C200:C300|CLA|CLE|CLS|E-Class:إي كلاس:الفئة E:E180:E200:E300|G-Class:جي كلاس:الفئة G:G500:G63|GLA|GLB|GLC|GLE|GLK|GLS|S-Class:إس كلاس:الفئة S:S450:S500:S580|V-Class:في كلاس", "مرسيدس بنز"],
  ["MG", "إم جي", "3|4|5|6|7|GT|HS|One:وان|RX5|ZS"],
  ["MINI", "ميني", "Clubman:كلوبمان|Cooper:كوبر|Countryman:كانتري مان|Paceman:بيس مان"],
  ["Mitsubishi", "ميتسوبيشي", "ASX|Attrage:أتراج|Eclipse Cross:إكليبس كروس|Galant:جالانت|L200|Lancer:لانسر|Mirage:ميراج|Outlander:أوتلاندر|Pajero:باجيرو|Xpander:إكسباندر", "ميتسوبيشى"],
  ["Nissan", "نيسان", "Altima:ألتيما|Armada:أرمادا|Juke:جوك|Kicks:كيكس|Livina:ليفينا|Micra:ميكرا|Navara:نافارا|Patrol:باترول|Pathfinder:باث فايندر|Qashqai:قشقاي:كاشكاي|Sentra:سنترا|Sunny:صني:ساني|Tiida:تيدا|X-Trail:إكس تريل"],
  ["Omoda", "أومودا", "C5|C7|C9"],
  ["Opel", "أوبل", "Astra:أسترا|Corsa:كورسا|Crossland:كروس لاند|Grandland:جراند لاند|Insignia:إنسيجنيا|Mokka:موكا|Vectra:فيكترا|Zafira:زافيرا"],
  ["Peugeot", "بيجو", "206|207|208|301|307|308|405|406|407|408|504|505|508|2008|3008|5008|Partner:بارتنر|Rifter:ريفتر"],
  ["Porsche", "بورش", "718|911|Cayenne:كايين|Macan:ماكان|Panamera:باناميرا|Taycan:تايكان"],
  ["Proton", "بروتون", "Gen-2:جين 2|Persona:بيرسونا|Saga:ساجا|Waja:واجا|X50|X70"],
  ["Renault", "رينو", "Austral:أوسترال|Captur:كابتشر|Clio:كليو|Duster:داستر|Fluence:فلوانس|Kadjar:كادجار|Koleos:كوليوس|Logan:لوجان|Megane:ميجان|Sandero:سانديرو|Sandero Stepway:سانديرو ستيب واي|Symbol:سيمبول|Taliant:تاليانت"],
  ["SEAT", "سيات", "Arona:أرونا|Ateca:أتيكا|Cordoba:قرطبة|Ibiza:إبيزا|Leon:ليون|Tarraco:تاراكو|Toledo:توليدو"],
  ["Škoda", "سكودا", "Fabia:فابيا|Favorit:فافوريت|Felicia:فيليشيا|Kamiq:كاميك|Karoq:كاروك|Kodiaq:كودياك|Octavia:أوكتافيا|Rapid:رابيد|Scala:سكالا|Superb:سوبرب|Yeti:ييتي"],
  ["Soueast", "ساوإيست", "DX3|DX5|DX7|S06|S07|S09"],
  ["Speranza", "اسبرانزا", "A113|A516|A620|Envy:إنفي|M11|Tiggo:تيجو"],
  ["Subaru", "سوبارو", "Crosstrek:كروس تريك|Forester:فورستر|Impreza:إمبريزا|Legacy:ليجاسي|Outback:أوتباك|XV"],
  ["Suzuki", "سوزوكي", "Alto:ألتو|Baleno:بالينو|Celerio:سيلاريو|Ciaz:سياز|Dzire:ديزاير|Ertiga:إرتيجا|Fronx:فرونكس|Grand Vitara:جراند فيتارا|Jimny:جيمني|Maruti:ماروتي|S-Presso:إسبريسو|Swift:سويفت|Vitara:فيتارا"],
  ["Tesla", "تسلا", "Model 3:موديل 3|Model S:موديل إس|Model X:موديل إكس|Model Y:موديل واي"],
  ["Toyota", "تويوتا", "Avanza:أفانزا|Belta:بيلتا|C-HR|Camry:كامري|Corolla:كورولا|Corolla Cross:كورولا كروس|Fortuner:فورتشنر|Hiace:هايس|Hilux:هايلوكس|Land Cruiser:لاند كروزر|Prado:برادو|Prius:بريوس|RAV4:راف 4|Rush:راش|Starlet:ستارلت|Urban Cruiser:أوربان كروزر|Yaris:ياريس"],
  ["Volkswagen", "فولكس فاجن", "Beetle:بيتل|Bora:بورا|Golf:جولف|ID.4|ID.6|Jetta:جيتا|Passat:باسات|Pointer:بوينتر|Polo:بولو|T-Cross:تي كروس|T-Roc:تي روك|Tiguan:تيجوان|Touareg:طوارق|Transporter:ترانسبورتر", "فولكس واجن|VW"],
  ["Volvo", "فولفو", "C40|EX30|EX90|S60|S80|S90|V40|XC40|XC60|XC90"],
  ["Zotye", "زوتي", "T300|T600|SR7|Z100|Z300"],
];

export const MIN_VEHICLE_QUERY = 2;

export function vehicleQuery(value: string) {
  return digits(value.normalize("NFKD").toLowerCase())
    .replace(/[\p{M}ـ]/gu, "")
    .replace(/ى/g, "ي")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function compact(value: string) {
  return value.replaceAll(" ", "");
}

// Logo files in public/car-logos (see NOTICE.md there). Speranza has none.
const logoSlugs: Record<string, string> = { BAIC: "baic-motor", "DS Automobiles": "ds", GAC: "gac-group", Speranza: "" };

export const vehicleMakes = makes.map(([make, makeArabic]) => ({
  make,
  makeArabic,
  logo: logoSlugs[make] ?? make.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replaceAll(" ", "-"),
}));

const receptionLogos = new Set([
  "alfa-romeo", "audi", "bmw", "byd", "chery", "chevrolet",
  "citroen", "fiat", "hyundai", "jac", "jeep", "kia",
  "mazda", "mercedes-benz", "mg", "mitsubishi", "nissan", "opel",
  "proton", "renault", "seat", "skoda", "suzuki", "toyota",
]);

export function vehicleLogoSource(slug: string, reception = false) {
  return reception && receptionLogos.has(slug)
    ? `/car-logos/reception/${slug}.png`
    : `/car-logos/${slug}.webp`;
}

const catalog = makes.flatMap(([make, makeAr, models, makeAliases = ""]) => models.split("|").map(entry => {
  const [model, modelAr, ...modelAliases] = entry.split(":");
  const label = `${make} ${model}`;
  const arabic = `${makeAr} ${modelAr || model}`;
  const modelTerms = [model, modelAr, ...modelAliases].filter(Boolean).map(vehicleQuery);
  const names = [label, arabic].map(vehicleQuery);
  const makeTerms = [make, makeAr, ...makeAliases.split("|")].filter(Boolean).map(vehicleQuery);
  const terms = [...names, ...modelTerms, ...makeTerms];
  return { label, arabic, make, model, modelArabic: modelAr || model, names, makeTerms, modelTerms, terms, words: terms.join(" ").split(" ") };
}));

const labels = new Set(catalog.map(option => option.label));
export const isCatalogVehicle = (value: string) => labels.has(value);

export function savedCatalogVehicle(value: string) {
  if (isCatalogVehicle(value)) return value;
  const query = vehicleQuery(value);
  if (!query) return "";
  const exact = catalog.filter(({ names }) => names.includes(query));
  const matches = exact.length ? exact : catalog.filter(({ modelTerms }) => modelTerms.includes(query));
  return matches.length === 1 ? matches[0].label : "";
}

function matchVehicles(value: string) {
  const query = vehicleQuery(value);
  const joined = compact(query);
  if (joined.length < MIN_VEHICLE_QUERY) return [];
  const words = query.split(" ");
  return catalog.flatMap(option => {
    const { terms, words: indexedWords } = option;
    const rank = terms.includes(query) ? 0
      : terms.some(term => term.startsWith(query) || compact(term).startsWith(joined)) ? 1
      : words.every(word => indexedWords.some(term => term.startsWith(word))) ? 2
      : terms.some(term => term.includes(query)) ? 3
      : null;
    return rank === null ? [] : [{ option, rank }];
  }).sort((a, b) => a.rank - b.rank);
}

export function searchVehicleCatalog(value: string) {
  return matchVehicles(value).slice(0, 8).map(({ option: { label, arabic } }) => ({ label, arabic }));
}

// Enough for the largest make; only very short queries reach it.
const MAX_GROUPED_MODELS = 40;

/** Matches for the picker: each make once, with the matching models under it. Makes named in the query come first. */
export function groupVehicleSearch(value: string) {
  const query = vehicleQuery(value);
  const makeHit = ({ makeTerms }: (typeof catalog)[number]) => makeTerms.some(term => term.startsWith(query)) ? 0 : 1;
  const matches = matchVehicles(value).sort((a, b) => makeHit(a.option) - makeHit(b.option)).slice(0, MAX_GROUPED_MODELS);
  const groups = new Map<string, { make: string; makeArabic: string; logo: string; models: { label: string; arabic: string; model: string; modelArabic: string }[] }>();
  for (const { option: { make, label, arabic, model, modelArabic } } of matches) {
    const group = groups.get(make) ?? { ...vehicleMakes.find(entry => entry.make === make)!, models: [] };
    group.models.push({ label, arabic, model, modelArabic });
    groups.set(make, group);
  }
  return [...groups.values()];
}

/** Give the unfiltered picker a short list under each make. Search opens the rest of its catalog. */
export const vehicleBrowseGroups = vehicleMakes.map(make => ({
  ...make,
  models: catalog.filter(option => option.make === make.make).slice(0, 3)
    .map(({ label, arabic, model, modelArabic }) => ({ label, arabic, model, modelArabic })),
}));

const arabicNames = new Map(catalog.map(option => [option.label, option.arabic]));
/**
 * How a stored car model is shown. Catalog models are stored under their English label
 * (history stays stable) and shown in Arabic by default; anything typed freely is shown as typed.
 */
export function vehicleName(value: string | undefined, arabic = true) {
  if (!value) return "";
  return arabic ? arabicNames.get(value) ?? value : value;
}
