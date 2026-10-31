import type {KeyboardEvent} from "react";

// Explicit cycling also supports Safari when macOS skips buttons in Tab order.
export function cycleDialogFocus(event:KeyboardEvent<HTMLDialogElement>){
 if(event.key!=="Tab")return;
 const controls=Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button,a[href],input,select,textarea,[tabindex]')).filter(el=>el.tabIndex>=0&&!el.matches(':disabled')&&el.getClientRects().length>0);
 if(!controls.length)return;
 event.preventDefault();
 const index=controls.indexOf(document.activeElement as HTMLElement);
 controls[(index+(event.shiftKey?-1:1)+controls.length)%controls.length].focus();
}
