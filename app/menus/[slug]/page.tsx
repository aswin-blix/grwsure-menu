import type {Metadata} from "next";
import {notFound} from "next/navigation";
import EventMenu from "../../../components/guest/event-menu";
import {eventMenus} from "../../../lib/event-menus.mjs";
import {legacyEventMenu} from "../../../lib/legacy-menus.mjs";
import "../events.css";
import "../../../components/guest/guest.css";
export function generateStaticParams(){return eventMenus.map(({slug})=>({slug}));}
export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata>{
 const {slug}=await params; const menu=eventMenus.find(menu=>menu.slug===slug);
 return {title:menu ? menu.title+" | GRWSURE themed menu demo":"Menu not found",description:menu?.intro};
}
export default async function Page({params}:{params:Promise<{slug:string}>}){
 const {slug}=await params; const menu=legacyEventMenu(slug);
 if(!menu)notFound();
 return <EventMenu menu={menu}/>;
}
