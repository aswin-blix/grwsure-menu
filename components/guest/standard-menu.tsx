"use client";
import { useState } from "react";
import { assetPath } from "../../lib/assets";
import { dishPriceText, formatPrice, localized, type GuestDish, type GuestMenu, type LanguageCode } from "../../lib/guest-menu.mjs";
import DishIcon from "../dish-icon";
import DishImage from "../dish-image";
import FeedbackForm from "./feedback-form";
import { DishTags, LanguagePicker, useMenuLanguage } from "./language";
import { DishOrderButtons, OrderBar, OrderHint, OrderPausedNotice, OrderProvider } from "./order";

/** Owner text in the guest's language, marked with lang for screen readers, or the English original. */
function T({item,field,language}:{item:unknown;field:string;language:LanguageCode|null}){
 const value=localized(item,field,language);
 const translated=language&&value!==localized(item,field,null);
 return translated?<span lang={language}>{value}</span>:<>{value}</>;
}
/** Under a translated dish name, the English name, so guests can order by it. */
function English({dish,language}:{dish:GuestDish;language:LanguageCode|null}){
 return language&&dish.translations[language]?.name?<small className="dish-english" lang="en">{dish.name}</small>:null;
}

function NameHeading({name}:{name:string}){
 const words=name.trim().split(/\s+/);
 if(words.length<2)return <h1><em>{name}.</em></h1>;
 return <h1>{words.slice(0,-1).join(" ")}<br/><em>{words.at(-1)}.</em></h1>;
}
function DietMark({veg}:{veg:boolean|null}){
 if(veg===null)return null;
 return <span className={veg?"veg-mark":"nonveg-mark"}>{veg?"VEG":"NON-VEG"}</span>;
}
function Rating({dish,long}:{dish:GuestDish;long?:boolean}){
 if(!dish.rating)return null;
 return <span className="menu-rating">★ {dish.rating.value} <small>{dish.rating.sample?(long?"sample rating":"sample"):`${dish.rating.count} ratings`}</small></span>;
}

export default function StandardMenu({menu}:{menu:GuestMenu}){
 const [category,setCategory]=useState("all");
 const [vegOnly,setVegOnly]=useState(false);
 const [language,setLanguage]=useMenuLanguage(menu.languages);
 const dishes=menu.categories.flatMap(group=>group.dishes.map(dish=>({...dish,category:group.id})));
 const groups=menu.categories.filter(group=>group.dishes.length);
 const specials=dishes.filter(dish=>dish.isSpecial);
 // Egg dishes are not vegetarian, whatever the food type says.
 const isVeg=(dish:GuestDish)=>dish.veg===true&&!dish.tags.includes("egg");
 const visible=dishes.filter(dish=>(category==="all"||dish.category===category)&&(!vegOnly||isVeg(dish)));
 const price=(amount:number|null)=>formatPrice(amount,menu.currency);
 const dishPrice=(dish:GuestDish)=>dishPriceText(dish,menu.currency);
 const demo=menu.outlet.isDemo;
 const hasVeg=dishes.some(dish=>dish.veg===true), hasNonVeg=dishes.some(dish=>dish.veg===false);
 return <OrderProvider menu={menu}><div className="restaurant-demo">
 <a className="skip-link" href="#restaurant-menu">Skip to dishes</a>
 {demo&&<div className="demo-notice">GRWSURE EXPERIENCE <span>Sample restaurant · menu demo</span></div>}
 <header className="restaurant-header"><div className="restaurant-wrap">{menu.links.home?<a href={assetPath(menu.links.home)} className="back-to-story">← Back to the idea</a>:menu.links.menus?<a href={menu.links.menus} className="back-to-story">{menu.outlet.name}</a>:<span/>}<a href="#restaurant-menu" className="table-label">{demo?<>TABLE 05 <span>View menu ↓</span></>:<span>View menu ↓</span>}</a></div></header>
 <main className="restaurant-wrap">
 <section className="restaurant-welcome">
 {menu.outlet.logo?<img className="restaurant-logo" src={menu.outlet.logo} alt={`${menu.outlet.name} logo`}/>:<div className="restaurant-seal" aria-hidden="true"><DishIcon/></div>}
 <p className="eyebrow">A warm welcome to your table</p>
 <NameHeading name={menu.outlet.name}/>
 {(menu.subtitle||menu.intro)&&<p className="restaurant-tagline"><T item={menu} field="subtitle" language={language}/>{menu.subtitle&&menu.intro&&<br/>}<T item={menu} field="intro" language={language}/></p>}
 <div className="restaurant-meta">{demo&&<span>Indian favourites</span>}{hasVeg&&hasNonVeg&&<span>Veg & non-veg</span>}{hasVeg&&!hasNonVeg&&<span>Vegetarian</span>}<span>No app needed</span></div>
 <LanguagePicker available={menu.languages} language={language} onChange={setLanguage}/>
 <OrderPausedNotice/>
 {demo&&<p className="sample-disclaimer">This is a sample menu, not a live restaurant. Dishes, prices, offers and ratings are illustrative.</p>}
 </section>
 {specials.length>0&&<section className="specials-section" aria-labelledby="specials-heading">
 <div className="menu-heading"><div><p className="eyebrow">Fresh in the spotlight</p><h2 id="specials-heading">Today's <em>specials.</em></h2></div><span className="chef-note">A little extra love from the kitchen.</span></div>
 <div className="special-dishes">{specials.map((dish,index)=><article className={"special-dish special-"+index+(dish.soldOut?" sold-out":"")} key={dish.id}><div className="special-visual"><span className="special-chip">{dish.soldOut?"SOLD OUT TODAY":index===0?"CHEF'S PICK":dish.veg?"VEGETARIAN FAVOURITE":"TODAY'S FAVOURITE"}</span><DishImage image={dish.image} imageAlt={dish.imageAlt} name={dish.name}/><span className="special-number" aria-hidden="true">{String(index+1).padStart(2,"0")}</span></div><div className="special-content"><div className="dish-labels"><DietMark veg={dish.veg}/><Rating dish={dish}/></div><h3><T item={dish} field="name" language={language}/></h3><English dish={dish} language={language}/><p><T item={dish} field="detail" language={language}/></p><DishTags tags={dish.tags}/>{dishPrice(dish)&&<strong className="special-price">{dishPrice(dish)}</strong>}<DishOrderButtons dish={dish}/></div></article>)}</div>
 </section>}
 {menu.offer&&<section className="today-offer" aria-labelledby="offer-heading"><div className="offer-decoration" aria-hidden="true">✦</div><div><p className="eyebrow">Today's offer{demo?" · sample":""}</p><h2 id="offer-heading">{menu.offer.title}</h2><p>{menu.offer.description}</p>{menu.offer.terms&&<small>{menu.offer.terms}</small>}</div><div className="offer-price"><span>COMBO PRICE</span><strong>{price(menu.offer.price)}</strong>{menu.offer.regularPrice!==null&&<div><s>{price(menu.offer.regularPrice)}</s> <b>Save {price(menu.offer.regularPrice-menu.offer.price)}</b></div>}</div></section>}
 <section className="full-menu" id="restaurant-menu" aria-labelledby="menu-heading">
 <div className="menu-heading"><div><p className="eyebrow">Find your favourite</p><h2 id="menu-heading">A menu to <em>savour.</em></h2></div><span className="menu-count" aria-live="polite">{visible.length} {visible.length===1?"dish":"dishes"}</span></div>
 {hasVeg&&<div className="restaurant-filters"><label className="menu-veg-toggle"><input type="checkbox" checked={vegOnly} onChange={e=>setVegOnly(e.target.checked)}/> Vegetarian only</label></div>}
 {menu.outlet.priceNote&&<p className="price-note">{menu.outlet.priceNote}</p>}
 <OrderHint/>
 <div className="restaurant-categories" role="group" aria-label="Dish categories"><button type="button" aria-pressed={category==="all"} onClick={()=>setCategory("all")}>All</button>{groups.map(group=><button type="button" key={group.id} aria-pressed={category===group.id} onClick={()=>setCategory(group.id)}><T item={group} field="name" language={language}/></button>)}</div>
 <div className="restaurant-dish-grid">{visible.map(dish=><article className={"restaurant-dish"+(dish.soldOut?" sold-out":"")} key={dish.id}><div className={"restaurant-dish-art "+(dish.veg?"vegetarian":"")}><DishImage image={dish.image} imageAlt={dish.imageAlt} name={dish.name}/></div><div className="restaurant-dish-copy"><div className="dish-labels"><DietMark veg={dish.veg}/>{dish.isSpecial&&<span className="today-tag">TODAY'S SPECIAL</span>}{dish.soldOut&&<span className="sold-out-tag">SOLD OUT TODAY</span>}</div><h3><T item={dish} field="name" language={language}/></h3><English dish={dish} language={language}/><p><T item={dish} field="detail" language={language}/></p><DishTags tags={dish.tags}/><div className="dish-bottom"><Rating dish={dish} long/>{dishPrice(dish)&&<strong className={dish.options.length?"dish-sizes":undefined}>{dishPrice(dish)}</strong>}</div><DishOrderButtons dish={dish}/></div></article>)}</div>
 {visible.length===0&&<div className="menu-empty" role="status"><h3>No dishes found.</h3><p>Try another category or reset the filters.</p><button type="button" className="button" onClick={()=>{setCategory("all");setVegOnly(false)}}>Show all dishes</button></div>}
 <p className="menu-help">Food allergies or dietary needs? {demo?"In a live restaurant, please check":"Please check"} ingredients with the serving team.</p>
 </section>
 {menu.feedback.enabled&&<FeedbackForm menu={menu}/>}
 {menu.links.presentation&&<section className="demo-closing"><span className="restaurant-monogram">G</span><h2>That's the power<br/>of <em>one little scan.</em></h2><p>Your guests see the menu instantly—specials, prices and offers included.</p><a className="button" href={assetPath(menu.links.presentation)+"#contact"}>Bring this to your restaurant ↗</a><a className="back-to-story" href={assetPath(menu.links.presentation)+"#scan-demo"}>Back to the QR presentation</a></section>}
 </main>
 <footer className="restaurant-footer"><span>Powered by GRWSURE</span>{demo?<span>{menu.feedback.enabled||menu.ordering.enabled?"Demo only · Nothing you enter is saved":"Demo only · No ordering or review collection"}</span>:<span>No app needed</span>}</footer>
 <OrderBar/>
 </div></OrderProvider>
}
