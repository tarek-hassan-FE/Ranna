"use client";
import type { InputHTMLAttributes } from "react";
import { digits } from "../../lib/vehicle";
export default function PositiveInput(props:Omit<InputHTMLAttributes<HTMLInputElement>,"type">) {
 return <input {...props} type="text" inputMode="numeric" pattern="[0-9]*[1-9][0-9]*" onInput={e=>{
   const input=e.currentTarget;input.value=digits(input.value).replace(/[^0-9]/g,"");
   const min=Number(props.min??1),max=Number(props.max??Infinity),number=Number(input.value);
   const valid=!input.value||Number.isInteger(number)&&number>=min&&number<=max;
   const ar=document.documentElement.lang.startsWith("ar");
   input.setCustomValidity(valid?"":Number.isFinite(max)?ar?`اكتب رقم من ${min} لحد ${max}.`:`Enter a number from ${min} to ${max}.`:ar?`اكتب رقم ${min} أو أكتر.`:`Enter ${min} or more.`);
   props.onInput?.(e);
 }}/>
}
