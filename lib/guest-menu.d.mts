export type Theme = "classic" | "christmas" | "indian" | "diwali";
export type LanguageCode = "ta" | "ml" | "hi";
export type Translations<F extends string> = Partial<Record<LanguageCode, Partial<Record<F, string>>>>;
export type DishOption = {label:string;price:number};
export type DishTag = "egg" | "jain" | "vegan" | "spicy" | "extra-spicy" | "nuts" | "dairy" | "gluten" | "seafood";
export type GuestDish = {id:string;name:string;detail:string;price:number|null;veg:boolean|null;options:DishOption[];tags:DishTag[];translations:Translations<"name"|"detail">;image:string;imageAlt:string;isSpecial:boolean;soldOut:boolean;rating:{value:string;count:number|null;sample:boolean}|null};
export type GuestCategory = {id:string;name:string;translations:Translations<"name">;dishes:GuestDish[]};
export type GuestOffer = {title:string;description:string;terms:string;price:number;regularPrice:number|null};
export type GuestMenu = {
  outlet:{slug:string;name:string;tagline:string;isDemo:boolean;googleReviewUrl:string|null;logo:string;priceNote:string};
  slug:string;kind:"standard"|"event";theme:Theme;
  title:string;subtitle:string;intro:string;currency:string;
  translations:Translations<"title"|"subtitle"|"intro">;
  /** Languages with at least one translation in this menu, in LANGUAGES order. */
  languages:LanguageCode[];
  eyebrow:string;occasion:string;note:string;
  pricing:{label:string;value:string}[];
  highlight:{title:string;description:string;label:string}|null;
  offer:GuestOffer|null;
  categories:GuestCategory[];
  feedback:{enabled:boolean;guestList:boolean;demo:boolean};
  /** enabled: guests can order from the table (plan includes it, venue online and not paused, everyday menu).
   * paused: the same, except the venue has paused ordering; guests see a notice. */
  ordering:{enabled:boolean;paused:boolean};
  /** home: "back to presentation" link for legacy demo pages; menus: the restaurant's menu list; presentation: GRWSURE sales page for demo outlets. */
  links:{home:string|null;menus:string|null;presentation:string|null};
};
export const THEMES: Theme[];
export const LANGUAGES: {code:LanguageCode;name:string;english:string}[];
export const DISH_TAGS: Record<DishTag,string>;
export function withinHours(from:string|null|undefined,until:string|null|undefined,now:string):boolean;
export function cleanTranslations(value:unknown,fields:string[]):Record<string,Record<string,string>>;
export function localized(item:unknown,field:string,language:LanguageCode|null|undefined):string;
export function dishPriceText(dish:{price:number|null;options?:DishOption[]},currency:string):string;
export function formatPrice(amount:number|null|undefined,currency:string):string;
export function currencyName(currency:string):string;
export function computeOffer(value:unknown,dishes:GuestDish[]):GuestOffer|null;
export function snapshotToGuestMenu(input:{
  outlet:{slug:string;name:string;tagline?:string;currency?:string;is_demo?:boolean;google_review_url?:string|null;logo_path?:string|null;price_note?:string};
  snapshot:unknown;
  soldOutIds?:string[];
  ratings?:{dish_id:string;average:number|string;ratings:number|string}[];
  features?:{feedback:boolean;guest_list:boolean;ordering?:boolean;ordering_paused?:boolean};
  photoBase?:string;
}):GuestMenu;
export function photoUrl(path:unknown,photoBase?:string):string;
export function consentText(restaurantName:string):string;
export function normalisePhone(input:string|null|undefined):string|null;
