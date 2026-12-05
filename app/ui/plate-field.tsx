"use client";

import { useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { joinPlate, plateWarning, splitPlate, type PlateParts, type PlateWarning } from "../../lib/plate";
import "./plate-field.css";

type T = (en: string, ar: string) => string;
const warningText = (t: T, warning: PlateWarning) => ({
  "letters-missing": t("Letters are missing. You can still continue.", "الحروف ناقصة. تقدر تكمّل عادي."),
  "digits-missing": t("Numbers are missing. You can still continue.", "الأرقام ناقصة. تقدر تكمّل عادي."),
  letters: t("These letters don't look Egyptian. Keep them, or type a different plate.", "الحروف دي مش شكل لوحة مصرية. سيبها، أو اكتب لوحة مش مصرية."),
  digits: t("More than 4 numbers. Keep them, or type a different plate.", "أكتر من 4 أرقام. سيبها، أو اكتب لوحة مش مصرية."),
})[warning];

/**
 * An Egyptian plate typed straight onto a plate, letters and numbers, or any other plate as free text.
 * Both boxes use the device keyboard: letters move on after the third, numbers after the fourth, the keyboard's
 * Next/Enter key moves on sooner, and deleting past the start of the numbers goes back to the letters.
 * `value` is the plain plate text that gets saved. Warnings are hints: nothing here blocks a form.
 */
export function PlateField({ id, t, value, onChange, disabled, required, autoFocus, onComplete }: {
  /** The first box's id, so a form can focus the field. */
  id: string; t: T; value: string; onChange: (value: string) => void; disabled?: boolean; required?: boolean; autoFocus?: boolean;
  /** The plate looks finished. Move focus to the form's next field and return true, or return false to stay. */
  onComplete?: () => boolean;
}) {
  const help = useId();
  // A saved plate with other letters opens as free text; an unfinished one stays in its boxes.
  const [other, setOther] = useState(() => plateWarning(splitPlate(value)) === "letters");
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
    // Four numbers is a full Egyptian plate; phone number pads often have no Next key.
    if (parts.letters && parts.digits.length < 4 && typed.digits.length === 4) onComplete?.();
  }
  const entered = (event: KeyboardEvent) => event.key === "Enter" && !event.nativeEvent.isComposing;
  function lettersKey(event: KeyboardEvent<HTMLInputElement>) {
    if (!entered(event)) return;
    event.preventDefault();
    digits.current?.focus();
  }
  function digitsKey(event: KeyboardEvent<HTMLInputElement>) {
    const box = event.currentTarget;
    if (event.key === "Backspace" && box.selectionStart === 0 && box.selectionEnd === 0) {
      event.preventDefault();
      letters.current?.focus();
      const end = letters.current?.value.length ?? 0;
      letters.current?.setSelectionRange(end, end);
    } else lastKey(event);
  }
  // Without a next field to go to, Enter submits the form as usual.
  function lastKey(event: KeyboardEvent) {
    if (entered(event) && value && onComplete?.()) event.preventDefault();
  }
  function toggle() {
    // Focus during the tap itself: phones open the keyboard only then, and a later focus could steal the next field's.
    flushSync(() => { setOther(!other); setLeft(false); });
    (other ? letters : free).current?.focus();
  }
  function leave(event: FocusEvent<HTMLElement>) {
    if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setLeft(true);
  }

  return <div className="plate-field" role="group" aria-label={t("Plate number", "رقم اللوحة")} onFocus={() => setLeft(false)} onBlur={leave}>
    {other
      ? <input ref={free} id={id} name="plate" className="plate-input" dir="auto" autoComplete="off" autoCapitalize="characters" maxLength={24} autoFocus={autoFocus}
          enterKeyHint="next" onKeyDown={lastKey}
          aria-label={t("Other plate", "لوحة تانية")} placeholder={t("Any plate", "أي لوحة")} value={value} disabled={disabled} required={required}
          onChange={e => onChange(e.target.value)}/>
      : <>
        <input type="hidden" name="plate" value={value}/>
        {/* Letters sit on the right and numbers on the left in both languages, as on the car. */}
        <div className="plate-boxes" dir="rtl">
          <span className="plate-band" aria-hidden><span>مصر</span><span dir="ltr">EGYPT</span></span>
          <input ref={letters} id={id} name="plateLetters" className="plate-input" lang="ar" dir="rtl" inputMode="text" enterKeyHint="next" onKeyDown={lettersKey} autoComplete="off" autoCorrect="off" spellCheck={false} autoFocus={autoFocus}
            aria-label={t("Plate letters", "حروف اللوحة")} aria-describedby={shown ? help : undefined} placeholder={t("Letters", "حروف")}
            value={[...parts.letters].join(" ")} disabled={disabled} required={required && !value} onChange={e => typeLetters(e.target.value)}/>
          <input ref={digits} name="plateDigits" className="plate-input" dir="ltr" inputMode="numeric" enterKeyHint="next" autoComplete="off" onKeyDown={digitsKey}
            aria-label={t("Plate numbers", "أرقام اللوحة")} aria-describedby={shown ? help : undefined} placeholder={t("Numbers", "أرقام")}
            value={parts.digits} disabled={disabled} onChange={e => typeDigits(e.target.value)}/>
        </div>
        <p id={help} className="plate-warning" role="status">{shown && (shown === "letters" && /[a-z]/i.test(parts.letters)
          // The letters box follows the phone's keyboard, which may still be English.
          ? t("Switch the keyboard to Arabic, or type a different plate.", "حوّل الكيبورد عربي، أو اكتب لوحة مش مصرية.")
          : warningText(t, shown))}</p>
      </>}
    {/* A quiet link, so the car model stays the next thing to fill. */}
    <button type="button" className="plate-other" disabled={disabled} onClick={toggle}>
      {other ? t("Use an Egyptian plate", "ارجع للوحة المصرية") : t("Type a different plate", "اكتب لوحة مش مصرية")}
    </button>
  </div>;
}
