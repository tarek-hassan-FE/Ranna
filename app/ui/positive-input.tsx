"use client";
import type { InputHTMLAttributes } from "react";
import { digits } from "../../lib/vehicle";
export default function PositiveInput(props:Omit<InputHTMLAttributes<HTMLInputElement>,"type">) {
  return <input {...props} type="text" inputMode="numeric" pattern="[0-9]*[1-9][0-9]*" onInput={e=>{e.currentTarget.value=digits(e.currentTarget.value).replace(/[^0-9]/g,"");props.onInput?.(e);}}/>;
}
