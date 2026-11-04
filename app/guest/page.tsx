import type { Metadata } from 'next';
import GuestHome from '../ui/guest-home';
export const metadata:Metadata={title:'اكتشف مراكز غسيل السيارات · Ranna',robots:{index:false,follow:false}};
export default function Page(){return <GuestHome/>;}
