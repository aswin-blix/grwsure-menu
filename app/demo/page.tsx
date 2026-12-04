import type { Metadata } from "next";
import StandardMenu from "../../components/guest/standard-menu";
import { legacyStandardMenu } from "../../lib/legacy-menus.mjs";
import "./menu.css";
import "../../components/guest/guest.css";
export const metadata: Metadata={
 title:"Kaveri Kitchen | Scan-to-menu demo",
 description:"Explore sample special dishes, prices, ratings and today's offer in the GRWSURE QR menu demo."
};
export default function DemoPage(){return <StandardMenu menu={legacyStandardMenu()}/>}
