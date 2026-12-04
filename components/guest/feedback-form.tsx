"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { submitFeedback, type FeedbackResult } from "../../lib/feedback-action";
import { consentText, type GuestMenu } from "../../lib/guest-menu.mjs";

function Stars({label,value,onChange,size}:{label:string;value:number;onChange:(n:number)=>void;size?:"small"}){
 return <div className={"feedback-stars"+(size?" small":"")} role="radiogroup" aria-label={label}>
  {[1,2,3,4,5].map(n=><button type="button" key={n} role="radio" aria-checked={value===n} aria-label={`${n} star${n>1?"s":""}`} className={n<=value?"on":""} onClick={()=>onChange(value===n&&size?0:n)}>★</button>)}
 </div>;
}

export default function FeedbackForm({menu}:{menu:GuestMenu}){
 const [rating,setRating]=useState(0);
 const [dishRatings,setDishRatings]=useState<Record<string,number>>({});
 const [comment,setComment]=useState("");
 const [name,setName]=useState("");
 const [phone,setPhone]=useState("");
 const [consent,setConsent]=useState(false);
 const [result,setResult]=useState<FeedbackResult|null>(null);
 const [pending,startTransition]=useTransition();
 const thanks=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(result?.ok)thanks.current?.focus();},[result]);
 const dishes=menu.categories.flatMap(group=>group.dishes);

 function send(event:React.FormEvent){
  event.preventDefault();
  if(!rating){setResult({ok:false,error:"Please choose a star rating."});return;}
  const table=new URLSearchParams(window.location.search).get("t");
  startTransition(async()=>{
   try{
    setResult(await submitFeedback({outlet:menu.outlet.slug,menu:menu.slug,table,rating,comment,
     dishRatings:Object.entries(dishRatings).filter(([,n])=>n>0).map(([dishId,n])=>({dishId,rating:n})),
     name,phone,consent}));
   }catch{setResult({ok:false,error:"We couldn't send that. Please check your connection and try again."});}
  });
 }

 if(result?.ok)return <section className="guest-feedback done" aria-live="polite">
  <p className="feedback-eyebrow">Thank you</p>
  <h2 ref={thanks} tabIndex={-1}>Thank you for visiting {menu.outlet.name}!</h2>
  <p>Your feedback helps the kitchen. We hope to welcome you again soon.</p>
  {result.demo&&<p className="feedback-note">This is a demo, so nothing you entered was saved.</p>}
  {result.googleReviewUrl&&<a className="feedback-button" href={result.googleReviewUrl} target="_blank" rel="noopener noreferrer">Share your experience on Google ↗</a>}
  {result.optOutPath&&<p className="feedback-note">Changed your mind? <a href={result.optOutPath}>Remove my number</a></p>}
 </section>;

 return <section className="guest-feedback" aria-labelledby="feedback-heading">
  <p className="feedback-eyebrow">After your meal</p>
  <h2 id="feedback-heading">How was your meal?</h2>
  <form onSubmit={send} noValidate>
   <Stars label="Overall rating" value={rating} onChange={setRating}/>
   {dishes.length>0&&<details className="feedback-dishes"><summary>Rate individual dishes (optional)</summary>
    <ul>{dishes.map(dish=><li key={dish.id}><span>{dish.name}</span><Stars size="small" label={`Rating for ${dish.name}`} value={dishRatings[dish.id]??0} onChange={n=>setDishRatings(current=>({...current,[dish.id]:n}))}/></li>)}</ul>
   </details>}
   <label className="feedback-field">What did you love, or what could be better? <span>(optional)</span>
    <textarea value={comment} maxLength={1000} rows={3} onChange={e=>setComment(e.target.value)}/>
   </label>
   {menu.feedback.guestList&&<fieldset className="feedback-contact"><legend>Stay in touch <span>(optional)</span></legend>
    <label className="feedback-field">Name<input value={name} maxLength={80} autoComplete="name" onChange={e=>setName(e.target.value)}/></label>
    <label className="feedback-field">Mobile number<input value={phone} inputMode="tel" autoComplete="tel" placeholder="98765 43210" onChange={e=>setPhone(e.target.value)}/></label>
    {phone.trim()&&<label className="feedback-consent"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>{consentText(menu.outlet.name)}</label>}
   </fieldset>}
   {result&&!result.ok&&<p className="feedback-error" role="alert">{result.error}</p>}
   <button className="feedback-button" type="submit" disabled={pending}>{pending?"Sending…":"Send feedback"}</button>
   {menu.feedback.demo&&<p className="feedback-note">Demo: nothing you enter here is saved.</p>}
  </form>
 </section>;
}
