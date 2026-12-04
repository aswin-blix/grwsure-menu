import type {GuestMenu} from "./guest-menu.mjs";
export function legacyStandardMenu(): GuestMenu;
export function legacyEventMenu(slug:string): GuestMenu | null;
