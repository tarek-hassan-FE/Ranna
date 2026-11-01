import {test} from "node:test";
import assert from "node:assert/strict";
import {activeTicket,guestLinkPath,rememberTicket,rememberedTickets,ticketPath} from "../lib/guest-tickets.ts";

const store=()=>{const data=new Map<string,string>();return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);}};};
const id=(n:number)=>`00000000-0000-4000-8000-00000000000${n}`;

test("remembered guest tickets keep the newest active visit and expire after the link lifetime",()=>{
  const s=store(),now=Date.now();
  rememberTicket({kind:"guest",id:id(1),access:"a1",number:"W-001"},s,now);
  rememberTicket({kind:"ticket",id:id(2),access:"a2",number:"A-002"},s,now+1);
  assert.equal(activeTicket(s,now+2)?.id,id(2));
  rememberTicket({kind:"ticket",id:id(2),access:"a2",number:"A-002",closed:true},s,now+3);
  assert.equal(activeTicket(s,now+4)?.id,id(1));
  assert.equal(rememberedTickets(s,now+4).length,2);
  for(let n=3;n<=9;n++)rememberTicket({kind:"guest",id:id(n),access:"a"+n,number:"W-00"+n},s,now+n);
  assert.equal(rememberedTickets(s,now+10).length,5);
  assert.equal(activeTicket(s,now+8*24*60*60*1000),undefined);
  assert.deepEqual(rememberedTickets({getItem:()=>"{broken"}),[]);
});

test("only same-origin Ranna check-in and ticket links can be opened from a scan or paste",()=>{
  const origin="https://ranna.example";
  assert.equal(guestLinkPath(`${origin}/join?access=abc.def`,origin),"/join?access=abc.def");
  assert.equal(guestLinkPath(` ${origin}/?view=guest&id=${id(1)}&access=t%2Bk `,origin),ticketPath({kind:"guest",id:id(1),access:"t+k"}));
  assert.equal(guestLinkPath(`https://evil.example/join?access=abc`,origin),null);
  assert.equal(guestLinkPath(`${origin}/?view=overview&access=abc`,origin),null);
  assert.equal(guestLinkPath(`${origin}/?view=ticket&id=bad%20idid=nope&access=abcaccess=abc`,origin),null);
  assert.equal(guestLinkPath(`${origin}/join`,origin),null);
  assert.equal(guestLinkPath(`javascript:alert(1)`,origin),null);
});
