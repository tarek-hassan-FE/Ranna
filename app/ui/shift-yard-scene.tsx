export const yardZones = ["ready", "wash", "waiting"] as const;
export type YardZone = typeof yardZones[number];
export type Spot = { zone: YardZone; index: number };
export type YardPoint = { x: number; y: number };
export type YardRows = Record<YardZone, number>;
export const initialYardRows: YardRows = {ready:1, wash:1, waiting:1};
export const yardWidth = 600;

const yardRowHeight = 267;
export const yardAisleOffset = 106;
export const yardSpine = 555;
const yardFirstRow = 137;
const yardSlots = {
  ready: [52, 136, 220, 304, 388, 472],
  wash: [116, 283, 450],
  waiting: [51, 156, 261, 366, 471],
};
export const yardCapacity = (zone: YardZone) => yardSlots[zone].length;
export const spotKey = ({ zone, index }: Spot) => `${zone}-${index}`;
const rowOffset = (zone: YardZone, rows: YardRows) => zone === "ready" ? 0 : zone === "wash" ? rows.ready : rows.ready + rows.wash;

export function yardPoint({ zone, index }: Spot, rows: YardRows): YardPoint {
  return {
    x: yardSlots[zone][index % yardCapacity(zone)],
    y: yardFirstRow + (rowOffset(zone, rows) + Math.floor(index / yardCapacity(zone))) * yardRowHeight,
  };
}
export const yardHeight = (rows: YardRows) => yardFirstRow + (rows.ready + rows.wash + rows.waiting - 1) * yardRowHeight + 151;
export const yardDefaultHeight = yardHeight(initialYardRows);
export const yardExit = { x: 560, y: yardFirstRow + yardAisleOffset };

function Planter({x, y, turn = 0}: YardPoint & {turn?:number}) {
  return <image href="/shift-yard/planter.webp" x="-22" y="-23" width="44" height="46"
    transform={`translate(${x} ${y}) rotate(${turn})`} />;
}

function Gantry({x, y}: YardPoint) {
  return <image href="/shift-yard/gantry.webp" x={x-77} y={y-89} width="154" height="187" />;
}

function Lamp({x,y,tilt=0}: YardPoint & {tilt?:number}) {
  return <g transform={`translate(${x} ${y}) rotate(${tilt})`}>
    <path d="M2 1L32 15" className="yard-lamp-shadow" />
    <circle r="4.4" className="yard-lamp-base" />
    <path d="M0-1 0-22Q0-25 4-26H12" className="yard-lamp-post" />
    <path d="M9-26h12" className="yard-lamp-head" />
    <path d="M9-27h12" className="yard-lamp-highlight" />
  </g>;
}

export function YardScene({ rows }: { rows: YardRows }) {
  const height = yardHeight(rows);
  return <svg className="yard-scene-art" preserveAspectRatio="none" viewBox={`0 0 ${yardWidth} ${height}`} aria-hidden="true">
    <defs>
      <linearGradient id="yard-concrete" x2="0" y2="1" gradientUnits="objectBoundingBox">
        <stop stopColor="#d6d5d0"/><stop offset=".12" stopColor="#f1f0eb"/><stop offset=".65" stopColor="#eeede8"/><stop offset="1" stopColor="#dfded8"/>
      </linearGradient>
      <linearGradient id="yard-curb" x2="0" y2="1" gradientUnits="objectBoundingBox">
        <stop stopColor="#f9f8f4"/><stop offset=".5" stopColor="#e5e4de"/><stop offset="1" stopColor="#bdbcb6"/>
      </linearGradient>
      <linearGradient id="yard-pad-light" x2="0" y2="1" gradientUnits="objectBoundingBox">
        <stop stopColor="#cac9c4"/><stop offset=".11" stopColor="#e5e4de"/><stop offset="1" stopColor="#e9e8e2"/>
      </linearGradient>
    </defs>
    <rect width="600" height={height} fill="url(#yard-concrete)" />
    <path d={`M${yardSpine-20} 0V${height} M${yardSpine+26} 0V${height}`} className="yard-seam-side" />
    {yardZones.flatMap(zone => Array.from({length:rows[zone]}, (_, row) => {
      const y = yardPoint({zone,index:row*yardCapacity(zone)}, rows).y;
      const slots = yardSlots[zone];
      const isWash = zone === "wash";
      const parkingDepth = zone === "waiting" ? 20 : 0;
      return <g key={`${zone}-${row}`}>
        {!isWash && <>
          <path d={`M-3 ${y-78}H510Q524 ${y-78} 524 ${y-61}V${y+54+parkingDepth}Q524 ${y+71+parkingDepth} 508 ${y+71+parkingDepth}H-3Z`} className="yard-pad-shadow" />
          <path d={`M-3 ${y-81}H510Q520 ${y-81} 520 ${y-64}V${y+50+parkingDepth}Q520 ${y+67+parkingDepth} 506 ${y+67+parkingDepth}H-3Z`} className="yard-pad-raised" />
          <path d={`M-3 ${y-73}H508Q513 ${y-73} 513 ${y-62}V${y+48+parkingDepth}Q513 ${y+60+parkingDepth} 504 ${y+60+parkingDepth}H-3Z`} className="yard-pad-recess" />
        </>}
        <path d={`M-2 ${y+yardAisleOffset}H602`} className="yard-cross-seam" />
        <path d={`M-2 ${y+yardAisleOffset+3}H602`} className="yard-cross-highlight" />
        {slots.map((x,col) => {
          return <g key={x}>
            {!isWash && col>0 && <path d={`M${(x+slots[col-1])/2} ${y-48}v91`} className="yard-stock-divider" />}
            {isWash
              ? <Gantry x={x} y={y-3} />
              : <rect x={x-28} y={y+(zone==="ready"?-62:70)} width="56" height="7" rx="2" className="yard-wheel-stop-real" />}
          </g>;
        })}
      </g>;
    }))}
    <Lamp x={68} y={42} tilt={-16} />
    <Lamp x={516} y={47} tilt={16} />
    <Lamp x={25} y={yardPoint({zone:"wash",index:0},rows).y+52} tilt={-24} />
    <Lamp x={571} y={yardPoint({zone:"wash",index:0},rows).y-46} tilt={17} />
    <Lamp x={98} y={height-33} tilt={-15} />
    <Planter x={7} y={yardPoint({zone:"wash",index:0},rows).y-48} turn={-12} />
    <Planter x={580} y={yardPoint({zone:"waiting",index:0},rows).y+29} turn={9} />
    {[61, 261, 464].map(x => <Planter key={x} x={x} y={height-25} turn={x%19} />)}
  </svg>;
}

export function YardVehicle() {
  return <img className="yard-vehicle-art" src="/shift-yard/car.webp" alt="" draggable={false}
    width="392" height="762" />;
}
