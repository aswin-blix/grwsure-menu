// The JSON demo menus (content/menus) in the shared guest-menu shape, for the
// original presentation routes /demo/ and /menus/<slug>/.
import standard from "../content/menus/standard.json" with {type: "json"};
import {eventMenus} from "./event-menus.mjs";
import {computeOffer} from "./guest-menu.mjs";

const demoOutlet = {slug: "kaveri-kitchen", name: "Kaveri Kitchen", tagline: "Good food. Familiar flavours.", isDemo: true, googleReviewUrl: null, logo: "", priceNote: ""};
const noFeedback = {enabled: false, guestList: false, demo: true};
const noOrdering = {enabled: false, paused: false};
const currencyCode = symbol => ({"₹": "INR", "BD": "BHD"})[symbol] ?? "INR";
const dish = (item, id, isSpecial = false) => ({
  id, name: item.name, detail: item.detail ?? "", price: item.price ?? null, veg: item.veg ?? null,
  options: [], tags: [], translations: {},
  image: item.image ?? "", imageAlt: item.imageAlt ?? "", isSpecial, soldOut: false,
  rating: item.rating ? {value: item.rating, count: null, sample: true} : null,
});

export function legacyStandardMenu() {
  const names = [...new Set(standard.dishes.map(item => item.category))];
  const categories = names.map(name => ({
    id: name, name, translations: {},
    dishes: standard.dishes.filter(item => item.category === name).map(item => dish(item, item.id, standard.specialIds.includes(item.id))),
  }));
  const all = categories.flatMap(category => category.dishes);
  return {
    outlet: demoOutlet, slug: "menu", kind: "standard", theme: "classic",
    title: "Kaveri Kitchen", subtitle: "Good food. Familiar flavours.", intro: "Something for everyone at the table.",
    translations: {}, languages: [],
    currency: "INR", eyebrow: "", occasion: "", note: "", pricing: [], highlight: null,
    offer: computeOffer({...standard.offer, dish_ids: standard.offer.itemIds}, all),
    categories, feedback: noFeedback, ordering: noOrdering,
    links: {home: "/", menus: null, presentation: "/"},
  };
}

export function legacyEventMenu(slug) {
  const event = eventMenus.find(menu => menu.slug === slug);
  if (!event) return null;
  return {
    outlet: demoOutlet, slug: event.slug, kind: "event", theme: event.theme,
    title: event.title, subtitle: event.subtitle, intro: event.intro, currency: currencyCode(event.currency),
    translations: {}, languages: [],
    eyebrow: event.eyebrow, occasion: event.occasion, note: event.note, pricing: event.pricing, highlight: event.highlight,
    offer: null,
    categories: event.sections.map(section => ({
      id: section.title, name: section.title, translations: {},
      dishes: section.items.map(item => dish(item, `${section.title}:${item.name}`)),
    })),
    feedback: noFeedback, ordering: noOrdering,
    links: {home: "/", menus: null, presentation: "/"},
  };
}
