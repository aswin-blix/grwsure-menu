export type Theme = "classic" | "christmas" | "indian" | "diwali";
export type GuestDish = {id:string;name:string;detail:string;price:number|null;veg:boolean|null;image:string;imageAlt:string;isSpecial:boolean;soldOut:boolean;rating:{value:string;count:number|null;sample:boolean}|null};
export type GuestCategory = {id:string;name:string;dishes:GuestDish[]};
export type GuestOffer = {title:string;description:string;terms:string;price:number;regularPrice:number|null};
export type GuestMenu = {
  outlet:{slug:string;name:string;tagline:string;isDemo:boolean;googleReviewUrl:string|null};
  slug:string;kind:"standard"|"event";theme:Theme;
  title:string;subtitle:string;intro:string;currency:string;
  eyebrow:string;occasion:string;note:string;
  pricing:{label:string;value:string}[];
  highlight:{title:string;description:string;label:string}|null;
  offer:GuestOffer|null;
  categories:GuestCategory[];
  feedback:{enabled:boolean;guestList:boolean;demo:boolean};
  /** home: "back to presentation" link for legacy demo pages; menus: the restaurant's menu list; presentation: GRWSURE sales page for demo outlets. */
  links:{home:string|null;menus:string|null;presentation:string|null};
};
export const THEMES: Theme[];
export function formatPrice(amount:number|null|undefined,currency:string):string;
export function currencyName(currency:string):string;
export function computeOffer(value:unknown,dishes:GuestDish[]):GuestOffer|null;
export function snapshotToGuestMenu(input:{
  outlet:{slug:string;name:string;tagline?:string;currency?:string;is_demo?:boolean;google_review_url?:string|null};
  snapshot:unknown;
  soldOutIds?:string[];
  ratings?:{dish_id:string;average:number|string;ratings:number|string}[];
  features?:{feedback:boolean;guest_list:boolean};
  photoBase?:string;
}):GuestMenu;
export function photoUrl(path:unknown,photoBase?:string):string;
export function consentText(restaurantName:string):string;
export function normalisePhone(input:string|null|undefined):string|null;
