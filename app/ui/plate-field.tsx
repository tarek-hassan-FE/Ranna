"use client";

import { useId, useRef, useState, type FocusEvent } from "react";
import { flushSync } from "react-dom";
import { Delete } from "lucide-react";
import { joinPlate, plateLetters, plateWarning, splitPlate, type PlateParts, type PlateWarning } from "../../lib/plate";
import "./plate-field.css";

type T = (en: string, ar: string) => string;
const warningText = (t: T, warning: PlateWarning) => ({
  "letters-missing": t("Letters are missing. You can still continue.", "الحروف ناقصة. تقدر تكمّل عادي."),
  "digits-missing": t("Numbers are missing. You can still continue.", "الأرقام ناقصة. تقدر تكمّل عادي."),
  letters: t("These letters don't look Egyptian. Keep them, or tap Other plate.", "الحروف دي مش شكل لوحة مصرية. سيبها، أو اضغط لوحة تانية."),
  digits: t("More than 4 numbers. Keep them, or tap Other plate.", "أكتر من 4 أرقام. سيبها، أو اضغط لوحة تانية."),
})[warning];

/**
 * An Egyptian plate typed straight onto a plate, letters and numbers, or any other plate as free text.
 * `value` is the plain plate text that gets saved. Warnings are hints: nothing here blocks a form.
 */
export function PlateField({ id, t, value, onChange, disabled, required, autoFocus }: {
  /** The first box's id, so a form can focus the field. */
  id: string; t: T; value: string; onChange: (value: string) => void; disabled?: boolean; required?: boolean; autoFocus?: boolean;
}) {
  const help = useId();
  // A saved plate with other letters opens as free text; an unfinished one stays in its boxes.
  const [other, setOther] = useState(() => plateWarning(splitPlate(value)) === "letters");
  // Open while typing letters. It closes on the numbers box, never on blur, so buttons below don't move under a tap.
  const [keys, setKeys] = useState(false);
  const [left, setLeft] = useState(false);
  const letters = useRef<HTMLInputElement>(null), digits = useRef<HTMLInputElement>(null), free = useRef<HTMLInputElement>(null);
  const parts = splitPlate(value);
  const warning = other ? null : plateWarning(parts);
  // "Numbers are missing" waits until the field is left; nobody needs it while typing the letters.
  const shown = warning === "digits-missing" && !left ? null : warning;

  const put = (next: PlateParts) => onChange(joinPlate(next));
  // A whole plate typed or pasted into one box is shared out, so nothing typed is lost.
  function typeLetters(text: string) {
    const typed = splitPlate(text);
    put({ letters: typed.letters, digits: parts.digits + typed.digits });
    if (typed.digits || [...typed.letters].length === 3 && typed.letters.length > parts.letters.length) digits.current?.focus();
  }
  function typeDigits(text: string) {
    const typed = splitPlate(text);
    put({ letters: parts.letters + typed.letters, digits: typed.digits });
  }
  function toggle() {
    // Focus during the tap itself: phones open the keyboard only then, and a later focus could steal the next field's.
    flushSync(() => { setOther(!other); setKeys(false); setLeft(false); });
    (other ? letters : free).current?.focus();
  }
  function leave(event: FocusEvent<HTMLElement>) {
    if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setLeft(true);
  }

  return <div className="plate-field" role="group" aria-label={t("Plate number", "رقم اللوحة")} onFocus={() => setLeft(false)} onBlur={leave}>
    {other
      ? <input ref={free} id={id} name="plate" className="plate-input" dir="auto" autoComplete="off" autoCapitalize="characters" maxLength={24} autoFocus={autoFocus}
          aria-label={t("Other plate", "لوحة تانية")} placeholder={t("Any plate", "أي لوحة")} value={value} disabled={disabled} required={required}
          onChange={e => onChange(e.target.value)}/>
      : <>
        <input type="hidden" name="plate" value={value}/>
        {/* Letters sit on the right and numbers on the left in both languages, as on the car. */}
        <div className="plate-boxes" dir="rtl">
          <span className="plate-band" aria-hidden><span>مصر</span><span dir="ltr">EGYPT</span></span>
          {/* Our own letter keys replace the phone keyboard, which may not be Arabic. A real keyboard still types here. */}
          <input ref={letters} id={id} name="plateLetters" className="plate-input" lang="ar" dir="rtl" inputMode="none" autoComplete="off" autoCorrect="off" spellCheck={false} autoFocus={autoFocus}
            aria-label={t("Plate letters", "حروف اللوحة")} aria-describedby={shown ? help : undefined} placeholder={t("Letters", "حروف")}
            value={[...parts.letters].join(" ")} disabled={disabled} required={required && !value}
            onFocus={() => setKeys(true)} onClick={() => setKeys(true)} onChange={e => typeLetters(e.target.value)}/>
          <input ref={digits} name="plateDigits" className="plate-input" dir="ltr" inputMode="numeric" autoComplete="off"
            aria-label={t("Plate numbers", "أرقام اللوحة")} aria-describedby={shown ? help : undefined} placeholder={t("Numbers", "أرقام")}
            value={parts.digits} disabled={disabled} onFocus={() => setKeys(false)} onChange={e => typeDigits(e.target.value)}/>
        </div>
        {keys && <div className="plate-keys" dir="rtl" role="group" aria-label={t("Letter keys", "مفاتيح الحروف")}
          // Keep the focus (and the caret) in the letters box.
          onPointerDown={e => e.preventDefault()}>
          {plateLetters.map(letter => <button key={letter} type="button" tabIndex={-1} disabled={disabled} onClick={() => typeLetters(parts.letters + letter)}>{letter}</button>)}
          <button type="button" tabIndex={-1} disabled={disabled || !parts.letters} aria-label={t("Delete letter", "امسح حرف")}
            onClick={() => put({ ...parts, letters: [...parts.letters].slice(0, -1).join("") })}><Delete size={20} aria-hidden/></button>
        </div>}
        <p id={help} className="plate-warning" role="status">{shown && warningText(t, shown)}</p>
      </>}
    <button type="button" className="plate-other" aria-pressed={other} disabled={disabled} onClick={toggle}>
      <b>{t("Other plate", "لوحة تانية")}</b><span>{t("Foreign, police, motorcycle…", "أجنبية، شرطة، موتوسيكل…")}</span>
    </button>
  </div>;
}
