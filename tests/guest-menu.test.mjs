import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {computeOffer, consentText, formatPrice, normalisePhone, photoUrl, snapshotToGuestMenu} from "../lib/guest-menu.mjs";
import {legacyEventMenu, legacyStandardMenu} from "../lib/legacy-menus.mjs";
import {demoDishes, specials, todayOffer} from "../lib/demo-menu.mjs";
import {eventMenus} from "../lib/event-menus.mjs";

test("prices use the menu currency without trailing zeros",()=>{
 assert.equal(formatPrice(280,"INR"),"₹280");
 assert.equal(formatPrice(12.5,"INR"),"₹12.5");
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
