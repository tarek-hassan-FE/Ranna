import { BellRing } from "lucide-react";

export default function RannaBrand({ light = false, href, onClick }: { light?: boolean; href?: string; onClick?: () => void }) {
  const contents = <><span className="ranna-mark"><BellRing size={24} strokeWidth={2.3}/></span><span className="ranna-word">ranna</span><span className="ranna-ar" lang="ar">رنّة</span></>;
  return onClick ? <button className={`ranna-brand ${light ? "light" : ""}`} aria-label="Ranna · رنّة" onClick={onClick}>{contents}</button> : <a className={`ranna-brand ${light ? "light" : ""}`} aria-label="Ranna · رنّة" href={href || "#top"}>{contents}</a>;
}
