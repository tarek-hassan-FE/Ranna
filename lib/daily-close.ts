export const closeLanes = ["all","completed","skipped","cancelled","outstanding"] as const;
export type CloseLane = typeof closeLanes[number];

export type CloseVisit = {
  id:string; kind:"guest"|"ticket"; number:number; plate:string|null; status:string;
  disposition:Exclude<CloseLane,"all">; at:string; estimatedDate:boolean;
  quoted:number|null; covered:number|null; due:number|null; passState:"reserved"|"redeemed"|"released"|null;
};

export type DailyClose = {
  day:string; branch:string; today:boolean; activeShift:string|null;
  totals:{
    completed:number; skipped:number; cancelled:number; outstanding:number;
    completedDue:number; outstandingDue:number; unknown:number; approximate:number;
  };
  passes:{sold:number; received:number; redeemed:number; coverage:number; released:number};
  visits:CloseVisit[]; count:number;
};
