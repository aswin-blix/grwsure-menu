"use client";
import {useState} from "react";
import {assetPath} from "../../lib/assets";
import {currencyName, dishPriceText, localized, type GuestDish, type GuestMenu, type LanguageCode} from "../../lib/guest-menu.mjs";
import DishImage from "../dish-image";
import EventMotif from "../event-motif";
import FeedbackForm from "./feedback-form";
import {DishTags, LanguagePicker, useMenuLanguage} from "./language";

function T({item,field,language}:{item:unknown;field:string;language:LanguageCode|null}){
 const value=localized(item,field,language);
 return language&&value!==localized(item,field,null)?<span lang={language}>{value}</span>:<>{value}</>;
}

const voice={
 christmas:{heading:"Your festive feast",closing:"Season’s greetings"},
 diwali:{heading:"At the table",closing:"A little light. A lot of joy."},
 indian:{heading:"At the table",closing:"Come hungry. Leave happy."},
 classic:{heading:"At the table",closing:"Thank you for dining with us."},
};

export default function EventMenu({menu}:{menu:GuestMenu}){
 const [vegOnly,setVegOnly]=useState(false);
 const [language,setLanguage]=useMenuLanguage(menu.languages);
 const demo=menu.outlet.isDemo;
 const priced=menu.categories.some(group=>group.dishes.some(dish=>dish.price!==null||dish.options.length>0));
 const isVeg=(dish:GuestDish)=>dish.veg===true&&!dish.tags.includes("egg");
 const visible=menu.categories.map(group=>({...group,dishes:group.dishes.filter(dish=>!vegOnly||isVeg(dish))})).filter(group=>group.dishes.length);
 const count=visible.reduce((sum,group)=>sum+group.dishes.length,0);
 const anchor=(id:string)=>`course-${menu.categories.findIndex(group=>group.id===id)}`;
 const words=voice[menu.theme];
 const backHref=menu.links.home?assetPath(menu.links.home)+"#event-menus":menu.links.menus;
 return <div className="event-menu" data-theme={menu.theme}>
 <a className="skip-link" href="#event-dishes">Skip to menu</a>
 {demo&&<div className="event-demo-label">GRWSURE COLLECTION <span>Illustrative menu demo</span></div>}
 <header className="event-topbar">{backHref?<a href={backHref}>{menu.links.home?"← All menu experiences":"← All menus"}</a>:<span/>}<span className="event-venue">{menu.outlet.logo&&<img className="event-logo" src={menu.outlet.logo} alt=""/>}{menu.outlet.name.toUpperCase()}{demo?" · SAMPLE":""}</span></header>
 <main>
 <section className="event-hero">
 <div className="event-corner left" aria-hidden="true"><EventMotif theme={menu.theme}/></div><div className="event-corner right" aria-hidden="true"><EventMotif theme={menu.theme}/></div>
 <div className="event-hero-inner"><div className="event-emblem"><EventMotif theme={menu.theme}/></div>{menu.eyebrow&&<p className="event-eyebrow">{menu.eyebrow}</p>}<h1><T item={menu} field="title" language={language}/></h1>{menu.subtitle&&<p className="event-subtitle"><T item={menu} field="subtitle" language={language}/></p>}<div className="event-divider" aria-hidden="true">✦</div>{menu.intro&&<p className="event-intro"><T item={menu} field="intro" language={language}/></p>}{menu.occasion&&<span className="event-occasion">{menu.occasion}</span>}{menu.pricing.length>0&&<div className="event-pricing">{menu.pricing.map(entry=><div key={entry.label}><span>{entry.label}</span><strong>{entry.value}</strong></div>)}</div>}<a className="event-button" href="#event-dishes">Discover the menu ↓</a></div>
 </section>
 <div className="event-content">
 {menu.highlight&&<aside className="event-highlight"><div className="highlight-motif"><EventMotif theme={menu.theme}/></div><div>{menu.highlight.label&&<p className="event-eyebrow">{menu.highlight.label}</p>}<h2>{menu.highlight.title}</h2><p>{menu.highlight.description}</p></div></aside>}
 <section id="event-dishes" aria-labelledby="event-dishes-title"><div className="event-menu-heading"><p className="event-eyebrow">Made to be savoured</p><h2 id="event-dishes-title">{words.heading}</h2><p>{priced?(demo?"Explore our sample selection. All prices are illustrative.":"Explore our selection."):(demo?"All dishes below are included in the sample buffet.":"All dishes below are included.")}</p></div>
 <LanguagePicker available={menu.languages} language={language} onChange={setLanguage} className="menu-languages event-languages"/>
 <div className="event-controls"><label className="event-veg"><input type="checkbox" checked={vegOnly} onChange={e=>setVegOnly(e.target.checked)}/>Vegetarian only</label></div>
 <nav className="event-categories" aria-label="Menu sections">{visible.map(group=><a key={group.id} href={"#"+anchor(group.id)}><T item={group} field="name" language={language}/></a>)}</nav>
 <p className="event-results" aria-live="polite">{count} dishes · {priced?`Prices in ${currencyName(menu.currency)}`:"Buffet selection"}</p>
 {menu.outlet.priceNote&&<p className="price-note event-price-note">{menu.outlet.priceNote}</p>}
 <div className="event-course-grid">{visible.map(group=><section className="event-course" key={group.id} id={anchor(group.id)}><h3><span aria-hidden="true">✦</span><T item={group} field="name" language={language}/></h3>{group.dishes.map(dish=><article className={"event-dish"+(dish.soldOut?" sold-out":"")} key={dish.id}><div className="event-dish-image"><DishImage image={dish.image} imageAlt={dish.imageAlt} name={dish.name}/></div><div className="event-dish-copy"><h4><T item={dish} field="name" language={language}/></h4>{language&&dish.translations[language]?.name&&<small className="dish-english" lang="en">{dish.name}</small>}{dish.detail&&<p><T item={dish} field="detail" language={language}/></p>}<DishTags tags={dish.tags}/><span className={dish.veg===true?"event-diet veg":"event-diet"}>{dish.veg===true?"● Vegetarian":dish.veg===false?"● Non-vegetarian":"Ask about ingredients"}</span>{dish.soldOut&&<span className="sold-out-tag">Sold out today</span>}{dish.rating&&!dish.rating.sample&&<span className="event-rating">★ {dish.rating.value} · {dish.rating.count} ratings</span>}</div>{dishPriceText(dish,menu.currency)&&<strong className={"event-dish-price"+(dish.options.length?" dish-sizes":"")}>{dishPriceText(dish,menu.currency)}</strong>}</article>)}</section>)}</div>
 {count===0&&<div className="event-empty" role="status"><h3>No dishes found</h3><p>Clear the vegetarian filter to see all dishes.</p><button className="event-button" onClick={()=>{setVegOnly(false)}}>Clear filters</button></div>}
 </section>
 {menu.feedback.enabled&&<FeedbackForm menu={menu}/>}
 <div className="event-footnote"><EventMotif theme={menu.theme}/><h2>{words.closing}</h2>{menu.note&&<p>{menu.note}</p>}<p>For allergies and dietary requirements, confirm ingredients with the serving team.</p>{backHref&&<a href={backHref} className="event-button">{menu.links.home?"Explore the other menus ↗":"See all our menus ↗"}</a>}</div>
 </div></main><footer className="event-footer"><span>Powered by GRWSURE</span>{demo?<span>{menu.feedback.enabled?"Demo only · Nothing you enter is saved":"Demo only · No ordering or review collection"}</span>:<span>No app needed</span>}</footer>
 </div>;
}
