import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {cleanTranslations, computeOffer, consentText, dishPriceText, formatPrice, localized, normalisePhone, photoUrl, snapshotToGuestMenu, withinHours} from "../lib/guest-menu.mjs";
import {legacyEventMenu, legacyStandardMenu} from "../lib/legacy-menus.mjs";
import {demoDishes, specials, todayOffer} from "../lib/demo-menu.mjs";
import {eventMenus} from "../lib/event-menus.mjs";

test("prices use the menu currency without trailing zeros",()=>{
 assert.equal(formatPrice(280,"INR"),"₹280");
 assert.equal(formatPrice(12.5,"INR"),"₹12.50", "paise always show two digits");
 assert.equal(formatPrice(37.5,"INR"),"₹37.50");
 assert.match(formatPrice(6.25,"BHD"),/^BHD\s?6\.250$/, "a three-decimal currency keeps three");
 assert.match(formatPrice(6,"BHD"),/^BHD\s?6$/);
 assert.equal(formatPrice(null,"INR"),"");
 assert.equal(formatPrice("abc","INR"),"");
 assert.equal(formatPrice(5,"NOT-A-CODE"),"NOT-A-CODE 5");
});

test("Indian mobile numbers are stored in international format; bad input is rejected",()=>{
 for(const input of ["9876543210","98765 43210","098765-43210","+91 98765 43210","919876543210","0091 9876543210"])assert.equal(normalisePhone(input),"+919876543210",input);
 assert.equal(normalisePhone("+44 7700 900123"),"+447700900123");
 for(const input of ["","   ","12345","98765432101234567","+0123456789","phone"])assert.equal(normalisePhone(input),null,input);
});

test("consent wording names the restaurant and mentions removal",()=>{
 assert.match(consentText("Test Bistro"),/^I agree that Test Bistro may contact me/);
 assert.match(consentText("X"),/removed at any time/);
 assert.match(consentText("X"),/keep a record of my orders here/, "guests are told their orders are kept for offers");
});

const dish=(id,price)=>({id,name:id,detail:"",price,veg:true,image:"",imageAlt:"",isSpecial:false,soldOut:false,rating:null});
test("combo offer shows a saving only when every dish is priced and it costs less",()=>{
 assert.deepEqual(computeOffer({title:"Duo",price:100,dish_ids:["a","b"]},[dish("a",80),dish("b",40)]),{title:"Duo",description:"",terms:"",price:100,regularPrice:120});
 assert.equal(computeOffer({title:"Duo",price:100,dish_ids:["a","gone"]},[dish("a",80)]).regularPrice,null);
 assert.equal(computeOffer({title:"Duo",price:100,dish_ids:["a","b"]},[dish("a",80),dish("b",null)]).regularPrice,null);
 assert.equal(computeOffer({title:"Duo",price:200,dish_ids:["a","b"]},[dish("a",80),dish("b",40)]).regularPrice,null);
 for(const bad of [null,{},{title:"",price:1},{title:"x",price:-1},{title:"x",price:"free"}])assert.equal(computeOffer(bad,[]),null);
});

const snapshot={
 menu:{slug:"menu",kind:"standard",theme:"classic",title:"T",subtitle:"S",intro:"I",settings:{offer:{title:"Duo",price:100,dish_ids:["d1","d2"]}}},
 categories:[
  {id:"c1",name:"Tiffin",dishes:[
   {id:"d1",name:"Dosa",detail:"Crisp",price:"80.000",veg:true,image_path:null,image_alt:"",is_special:true},
   {id:"d2",name:"Coffee",price:40,veg:null},
   {id:"d3",name:"Vada",price:30,veg:false},
   {id:"d4",name:"Idli",price:25,veg:true},
   {name:"No id"},
  ]},
  {name:"No id category",dishes:[]},
 ],
};
const outlet={slug:"test-bistro",name:"Test Bistro",tagline:"",currency:"INR",is_demo:false,google_review_url:"https://g.page/r/x"};

test("a published snapshot becomes the guest menu, with sold-out, ratings and plan features",()=>{
 const menu=snapshotToGuestMenu({outlet,snapshot,soldOutIds:["d3"],ratings:[{dish_id:"d1",average:"4.25",ratings:"7"}],features:{feedback:true,guest_list:false}});
 assert.equal(menu.categories.length,1);
 assert.equal(menu.categories[0].dishes.length,4,"more than three dishes are kept; dishes without an id are dropped");
 const [dosa,coffee,vada]=menu.categories[0].dishes;
 assert.equal(dosa.price,80);assert.equal(dosa.isSpecial,true);assert.deepEqual(dosa.rating,{value:"4.3",count:7,sample:false});
 assert.equal(coffee.veg,null);assert.equal(coffee.rating,null);
 assert.equal(vada.soldOut,true);
 assert.deepEqual(menu.offer,{title:"Duo",description:"",terms:"",price:100,regularPrice:120});
 assert.deepEqual(menu.feedback,{enabled:true,guestList:false,demo:false});
 assert.equal(menu.outlet.googleReviewUrl,"https://g.page/r/x");
 assert.deepEqual(menu.links,{home:null,menus:"/test-bistro/",presentation:null});
});

test("ordering is on, paused (guests see a notice) or off; event menus never take orders",()=>{
 const base={feedback:false,guest_list:false};
 const on=snapshotToGuestMenu({outlet,snapshot,features:{...base,ordering:true,ordering_paused:false}});
 assert.deepEqual(on.ordering,{enabled:true,paused:false});
 const paused=snapshotToGuestMenu({outlet,snapshot,features:{...base,ordering:false,ordering_paused:true}});
 assert.deepEqual(paused.ordering,{enabled:false,paused:true});
 for(const features of [{...base,ordering:false,ordering_paused:false},{...base,ordering:false},undefined]){
  assert.deepEqual(snapshotToGuestMenu({outlet,snapshot,features}).ordering,{enabled:false,paused:false});
 }
 const event={...snapshot,menu:{...snapshot.menu,kind:"event"}};
 assert.deepEqual(snapshotToGuestMenu({outlet,snapshot:event,features:{...base,ordering:false,ordering_paused:true}}).ordering,{enabled:false,paused:false});
 for(const legacy of [legacyStandardMenu(),legacyEventMenu(eventMenus[0].slug)])assert.deepEqual(legacy.ordering,{enabled:false,paused:false});
});

test("broken or unexpected snapshot data never breaks the page",()=>{
 for(const bad of [null,{},{menu:null,categories:"x"},{menu:{theme:"neon",kind:"weird",settings:"x"},categories:[null,{id:"c",name:"C",dishes:[null]}]}]){
  const menu=snapshotToGuestMenu({outlet,snapshot:bad});
  assert.equal(menu.theme,"classic");assert.equal(menu.kind,"standard");assert.equal(menu.offer,null);
  assert.equal(menu.feedback.enabled,false);assert.equal(menu.currency,"INR");
 }
 const event=snapshotToGuestMenu({outlet,snapshot:{menu:{kind:"event",theme:"diwali",settings:{currency:"BHD",pricing:[{label:"Adult",value:"BD 6"},{label:""},null],highlight:{title:""}}},categories:[]}});
 assert.equal(event.currency,"BHD");assert.deepEqual(event.pricing,[{label:"Adult",value:"BD 6"}]);assert.equal(event.highlight,null);
});

test("demo outlets are labelled as demos and link back to the presentation",()=>{
 const menu=snapshotToGuestMenu({outlet:{...outlet,is_demo:true},snapshot,features:{feedback:true,guest_list:true}});
 assert.equal(menu.outlet.isDemo,true);assert.equal(menu.feedback.demo,true);assert.equal(menu.links.presentation,"/");
});

test("the original JSON demo pages keep their dishes, specials, offer and sample ratings",()=>{
 const standard=legacyStandardMenu();
 const all=standard.categories.flatMap(group=>group.dishes);
 assert.equal(all.length,demoDishes.length);
 assert.deepEqual(all.filter(item=>item.isSpecial).map(item=>item.name),specials.map(item=>item.name));
 assert.equal(standard.offer.price,todayOffer.price);assert.equal(standard.offer.regularPrice,todayOffer.regularPrice);
 assert.ok(all.every(item=>item.rating?.sample===true));
 assert.equal(standard.feedback.enabled,false,"the presentation demo has no feedback form");
 for(const event of eventMenus){
  const menu=legacyEventMenu(event.slug);
  assert.equal(menu.categories.flatMap(group=>group.dishes).length,event.sections.flatMap(section=>section.items).length);
  assert.equal(menu.feedback.enabled,false);
 }
 assert.equal(legacyEventMenu("nope"),null);
});

test("the database seed matches the JSON demo menus",()=>{
 execFileSync("node",["scripts/build-demo-seed.mjs","--check"],{stdio:"pipe"});
});

test("dish photo paths become addresses only for storage paths and demo site images",()=>{
 const base="https://project.supabase.co/storage/v1/object/public/dish-photos/";
 const stored="a0000000-0000-0000-0000-00000000000a/a0000000-0000-0000-0000-0000000000e1/k3j9x2.webp";
 assert.equal(photoUrl(stored,base),base+stored);
 assert.equal(photoUrl("/images/menu/paneer-tikka.webp",base),"/images/menu/paneer-tikka.webp");
 for(const bad of ["","https://evil.example/x.png","../secret.webp","a/b/c.webp",null])assert.equal(photoUrl(bad,base),"",String(bad));
 assert.equal(photoUrl(stored,undefined),"","no bucket address, no photo");
 const menu=snapshotToGuestMenu({outlet:{slug:"x",name:"X"},photoBase:base,snapshot:{menu:{slug:"m",title:"M"},categories:[{id:"c",name:"C",dishes:[{id:"d",name:"Dosa",image_path:stored,image_alt:"Crisp dosa"}]}]}});
 assert.equal(menu.categories[0].dishes[0].image,base+stored);
 assert.equal(menu.categories[0].dishes[0].imageAlt,"Crisp dosa");
});

test("daily hours: no hours means always; windows past midnight work",()=>{
 assert.equal(withinHours(null,null,"03:00"),true);
 assert.equal(withinHours("07:00","11:00","07:00"),true);
 assert.equal(withinHours("07:00","11:00","10:59"),true);
 assert.equal(withinHours("07:00","11:00","11:00"),false,"the end time is not included");
 assert.equal(withinHours("07:00:00","11:00:00","06:59"),false);
 for(const now of ["18:00","23:30","00:00","01:59"])assert.equal(withinHours("18:00","02:00",now),true,now);
 for(const now of ["02:00","12:00","17:59"])assert.equal(withinHours("18:00","02:00",now),false,now);
 assert.equal(withinHours("07:00",null,"03:00"),true,"half-filled hours are ignored");
});

test("translations keep only known languages and non-empty text; guests fall back to English",()=>{
 assert.deepEqual(cleanTranslations({ta:{name:" தோசை ",detail:""},fr:{name:"Crêpe"},hi:"x",ml:{name:5}},["name","detail"]),{ta:{name:"தோசை"}});
 assert.deepEqual(cleanTranslations(null,["name"]),{});
 const dish={name:"Dosa",detail:"Crisp",translations:{ta:{name:"தோசை"}}};
 assert.equal(localized(dish,"name","ta"),"தோசை");
 assert.equal(localized(dish,"detail","ta"),"Crisp","untranslated fields stay in English");
 assert.equal(localized(dish,"name","hi"),"Dosa");
 assert.equal(localized(dish,"name",null),"Dosa");
});

test("dish prices show sizes when a dish has them",()=>{
 assert.equal(dishPriceText({price:120,options:[]},"INR"),"₹120");
 assert.equal(dishPriceText({price:null,options:[{label:"Half",price:180},{label:"Full",price:320}]},"INR"),"Half ₹180 · Full ₹320");
 assert.equal(dishPriceText({price:null,options:[]},"INR"),"");
});

test("a snapshot carries sizes, labels, translations, the languages offered, logo and price note",()=>{
 const base="https://project.supabase.co/storage/v1/object/public/dish-photos/";
 const logo="a0000000-0000-0000-0000-00000000000a/a0000000-0000-0000-0000-0000000000a1/logo-abc123.png";
 const menu=snapshotToGuestMenu({outlet:{...outlet,logo_path:logo,price_note:" Prices exclude GST "},photoBase:base,snapshot:{
  menu:{slug:"m",title:"Lunch",translations:{hi:{title:"दोपहर"},xx:{title:"?"}}},
  categories:[{id:"c",name:"Biryani",translations:{ta:{name:"பிரியாணி"}},dishes:[
   {id:"d1",name:"Chicken Biryani",price:null,veg:false,options:[{label:"Half",price:"180"},{label:"Full",price:320},{label:"",price:1},{label:"Bad",price:"x"}],tags:["spicy","unknown","egg"],translations:{ml:{name:"ചിക്കൻ ബിരിയാണി"}}},
   {id:"d2",name:"Raita",price:40,options:"nope",tags:null,translations:[]},
  ]}],
 }});
 const [biryani,raita]=menu.categories[0].dishes;
 assert.deepEqual(biryani.options,[{label:"Half",price:180},{label:"Full",price:320}],"broken sizes are dropped");
 assert.deepEqual(biryani.tags,["egg","spicy"],"unknown labels are dropped; order follows DISH_TAGS");
 assert.deepEqual(raita.options,[]);assert.deepEqual(raita.tags,[]);assert.deepEqual(raita.translations,{});
 assert.deepEqual(menu.languages,["ta","ml","hi"],"every language used anywhere, in a fixed order");
 assert.deepEqual(menu.translations,{hi:{title:"दोपहर"}});
 assert.equal(menu.outlet.logo,base+logo);
 assert.equal(menu.outlet.priceNote,"Prices exclude GST");
 const plain=snapshotToGuestMenu({outlet,snapshot});
 assert.deepEqual(plain.languages,[]);assert.equal(plain.outlet.logo,"");assert.equal(plain.outlet.priceNote,"");
});

test("the JSON demo menus have the new fields, empty",()=>{
 const standard=legacyStandardMenu();
 assert.deepEqual([standard.languages,standard.translations,standard.outlet.logo,standard.outlet.priceNote],[[],{},"",""]);
 const dish=standard.categories[0].dishes[0];
 assert.deepEqual([dish.options,dish.tags,dish.translations],[[],[],{}]);
 assert.deepEqual(legacyEventMenu(eventMenus[0].slug).categories[0].translations,{});
});
