const sections = [
  ["/creator", "نظرة عامة"],
  ["/creator/requests", "طلبات التجربة"],
  ["/creator/places", "الأماكن والمدفوعات"],
  ["/creator/pricing", "الباقات والأسعار"],
] as const;

export default function CreatorNavigation({ current }: { current: typeof sections[number][0] }) {
  return <nav className="creator-nav" aria-label="إدارة المنتج">
    {sections.map(([href, title]) => <a key={href} href={href} aria-current={href === current ? "page" : undefined}>{title}</a>)}
  </nav>;
}
