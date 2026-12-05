"use client";
import { useState } from "react";
import { assetPath } from "../../lib/assets";
import { dishPriceText, formatPrice, localized, type GuestDish, type GuestMenu, type LanguageCode } from "../../lib/guest-menu.mjs";
import DishImage from "../dish-image";
import Tabs from "../tabs";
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
/** The green or red food-type square used on Indian menus. */
function DietMark({veg}:{veg:boolean|null}){
 if(veg===null)return null;
 return <i className={"diet"+(veg?" veg":"")} role="img" aria-label={veg?"Vegetarian":"Non-vegetarian"}/>;
}
function Rating({dish}:{dish:GuestDish}){
 if(!dish.rating)return null;
 return <span className="menu-rating">★ {dish.rating.value} <small>{dish.rating.sample?"sample rating":`${dish.rating.count} ratings`}</small></span>;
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
 const hasVeg=dishes.some(dish=>dish.veg===true);
 const back=menu.links.home?{href:assetPath(menu.links.home),label:"Back to GRWSURE"}:menu.links.menus?{href:menu.links.menus,label:"All menus"}:null;
 const sizes=(dish:GuestDish)=>dish.options.length>0;

 return <OrderProvider menu={menu}><div className="guest restaurant-demo">
 <a className="skip-link" href="#restaurant-menu">Skip to dishes</a>
 {demo&&<div className="demo-notice">Sample restaurant. Nothing you enter is saved.</div>}
 <header className="guest-top"><div className="guest-wrap">
  {back?<a href={back.href} className="guest-back"><span aria-hidden="true">‹</span> {back.label}</a>:<span/>}
  <span className="guest-top-name">{menu.outlet.name}</span>
 </div></header>
 <main className="guest-wrap">
 <section className="restaurant-welcome">
  {menu.outlet.logo&&<img className="restaurant-logo" src={menu.outlet.logo} alt={`${menu.outlet.name} logo`}/>}
  <h1>{menu.outlet.name}</h1>
  {(menu.subtitle||menu.intro)&&<p className="restaurant-tagline"><T item={menu} field="subtitle" language={language}/>{menu.subtitle&&menu.intro&&<br/>}<T item={menu} field="intro" language={language}/></p>}
  <LanguagePicker available={menu.languages} language={language} onChange={setLanguage}/>
  <OrderPausedNotice/>
  {demo&&<p className="sample-disclaimer">This is a sample menu, not a live restaurant. Dishes, prices, offers and ratings are examples.</p>}
 </section>

 {specials.length>0&&<section className="specials-section" aria-labelledby="specials-heading">
  <h2 id="specials-heading">Today's specials</h2>
  <div className="special-dishes">{specials.map(dish=><article className={"special-dish"+(dish.soldOut?" sold-out":"")} key={dish.id}>
   <div className="special-visual"><DishImage image={dish.image} imageAlt={dish.imageAlt} name={dish.name}/>{dish.soldOut&&<span className="sold-out-tag">Sold out today</span>}</div>
   <div className="special-content">
    <div className="dish-title"><DietMark veg={dish.veg}/><h3><T item={dish} field="name" language={language}/></h3></div><English dish={dish} language={language}/>
    <p><T item={dish} field="detail" language={language}/></p><DishTags tags={dish.tags}/>
    <div className="dish-bottom">{dishPrice(dish)&&<strong className={sizes(dish)?"dish-sizes":undefined}>{dishPrice(dish)}</strong>}<Rating dish={dish}/></div>
    <DishOrderButtons dish={dish}/>
   </div>
  </article>)}</div>
 </section>}

 {menu.offer&&<section className="today-offer" aria-labelledby="offer-heading">
  <div><p className="offer-label">Today's offer{demo?" (sample)":""}</p><h2 id="offer-heading">{menu.offer.title}</h2><p>{menu.offer.description}</p>{menu.offer.terms&&<small>{menu.offer.terms}</small>}</div>
  <div className="offer-price"><strong>{price(menu.offer.price)}</strong>{menu.offer.regularPrice!==null&&<span><s>{price(menu.offer.regularPrice)}</s> <b>Save {price(menu.offer.regularPrice-menu.offer.price)}</b></span>}</div>
 </section>}

 <section className="full-menu" id="restaurant-menu" aria-labelledby="menu-heading">
  <div className="menu-heading"><h2 id="menu-heading">Menu</h2><span className="menu-count" aria-live="polite">{visible.length} {visible.length===1?"dish":"dishes"}</span></div>
  <div className="menu-bar">
   <Tabs className="restaurant-categories" label="Dish categories" value={category} onChange={setCategory}
    options={[{value:"all",label:"All"},...groups.map(group=>({value:group.id,label:<T item={group} field="name" language={language}/>}))]}/>
  </div>
  {hasVeg&&<div className="restaurant-filters"><label className="menu-veg-toggle"><input type="checkbox" checked={vegOnly} onChange={e=>setVegOnly(e.target.checked)}/> Vegetarian only</label></div>}
  {menu.outlet.priceNote&&<p className="price-note">{menu.outlet.priceNote}</p>}
  <OrderHint/>
  <div className="restaurant-dish-grid" key={category+String(vegOnly)}>{visible.map(dish=><article className={"restaurant-dish"+(dish.soldOut?" sold-out":"")+(sizes(dish)?" has-sizes":"")} key={dish.id}>
   <div className="restaurant-dish-copy">
    <div className="dish-title"><DietMark veg={dish.veg}/><h3><T item={dish} field="name" language={language}/></h3></div><English dish={dish} language={language}/>
    {(dish.isSpecial||dish.soldOut)&&<div className="dish-labels">{dish.isSpecial&&<span className="today-tag">Today's special</span>}{dish.soldOut&&<span className="sold-out-tag">Sold out today</span>}</div>}
    <p><T item={dish} field="detail" language={language}/></p><DishTags tags={dish.tags}/>
    <div className="dish-bottom">{dishPrice(dish)&&<strong className={sizes(dish)?"dish-sizes":undefined}>{dishPrice(dish)}</strong>}<Rating dish={dish}/></div>
   </div>
   <div className="restaurant-dish-art"><DishImage image={dish.image} imageAlt={dish.imageAlt} name={dish.name}/></div>
   <DishOrderButtons dish={dish}/>
  </article>)}</div>
  {visible.length===0&&<div className="menu-empty" role="status"><h3>No dishes found.</h3><p>Try another category or show all dishes.</p><button type="button" className="guest-button" onClick={()=>{setCategory("all");setVegOnly(false)}}>Show all dishes</button></div>}
  <p className="menu-help">Food allergies or dietary needs? {demo?"In a live restaurant, please check":"Please check"} ingredients with the serving team.</p>
 </section>
 {menu.feedback.enabled&&<FeedbackForm menu={menu}/>}
 {menu.links.presentation&&<section className="demo-closing"><h2>That's the power of one little scan.</h2><p>Your guests see the menu at once, with specials, prices and offers.</p><a className="guest-button" href={assetPath(menu.links.presentation)+"#contact"}>Bring this to your restaurant</a><a className="guest-link" href={assetPath(menu.links.presentation)+"#demo"}>Back to the QR presentation</a></section>}
 </main>
 <footer className="guest-footer"><span>Powered by GRWSURE</span>{demo?<span>{menu.feedback.enabled||menu.ordering.enabled?"Demo only. Nothing you enter is saved.":"Demo only. No ordering or reviews."}</span>:<span>No app needed</span>}</footer>
 <OrderBar/>
 </div></OrderProvider>
}
