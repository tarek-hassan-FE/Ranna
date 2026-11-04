import type { Metadata } from 'next';
import GuestHome from '../ui/guest-home';
export const metadata:Metadata={title:'My visits · Ranna',robots:{index:false,follow:false}};
export default function Page(){return <GuestHome/>;}
