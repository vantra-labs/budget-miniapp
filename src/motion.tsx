import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';
import { haptic, telegram } from './telegram';
export type View = 'home' | 'history' | 'plan';
const views: View[] = ['home', 'history', 'plan'];
const labels = ['Главная', 'История', 'План'];
export const reduceMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
export function Dock({ selected, onSelect }: { selected: View; onSelect: (view: View) => void }) {
  const ref = useRef<HTMLElement>(null), pill = useRef<HTMLSpanElement>(null);
  const controller = useRef<{ move(index: number, instant?: boolean): void } | null>(null);
  useLayoutEffect(() => {
    const nav = ref.current, marker = pill.current; if (!nav || !marker) return;
    let x = 0, target = 0, velocity = 0, frame = 0, time = 0, current = 0;
    let drag: { id: number; start: number; grab: number; last: number; time: number; velocity: number; moved: boolean; origin: number } | null = null;
    const width = (): number => (nav.clientWidth - 10) / 3;
    const paint = (): void => { marker.style.transform = `translate3d(${x}px,0,0)`; nav.querySelectorAll<HTMLButtonElement>('button').forEach((button, index) => { const p = Math.max(0, 1 - Math.abs(x - index * width()) / width()); button.style.color = `rgb(${Math.round(190 - p*158)} ${Math.round(190 - p*157)} ${Math.round(176 - p*149)})`; }); };
    const step = (now: number): void => {
      const dt = Math.min((now-time)/1000 || 1/60, 1/30), steps = Math.ceil(dt/.008); time = now;
      for (let i=0; i<steps; i++) { const h=dt/steps; velocity+=((target-x)*600-velocity*49)*h; x+=velocity*h; }
      paint(); if (Math.abs(target-x)<.05 && Math.abs(velocity)<.1) { x=target; velocity=0; paint(); frame=0; } else frame=requestAnimationFrame(step);
    };
    const move = (index: number, instant=false): void => { current=index; target=index*width(); if(drag?.moved)return; if(instant||reduceMotion()){cancelAnimationFrame(frame);frame=0;x=target;velocity=0;paint();}else if(!frame){time=performance.now();frame=requestAnimationFrame(step);} };
    controller.current={move};
    const down = (event: PointerEvent): void => { if(drag||!event.isPrimary||event.button!==0)return; drag={id:event.pointerId,start:event.clientX,grab:event.clientX-nav.getBoundingClientRect().left-5-x,last:event.clientX,time:event.timeStamp,velocity:0,moved:false,origin:current};nav.setPointerCapture(event.pointerId); };
    const moving = (event: PointerEvent): void => {
      if(!drag||drag.id!==event.pointerId)return;
      if(Math.abs(event.clientX-drag.start)>6)drag.moved=true;
      if(event.timeStamp>drag.time)drag.velocity=(event.clientX-drag.last)/(event.timeStamp-drag.time)*1000;
      drag.last=event.clientX;drag.time=event.timeStamp;if(!drag.moved)return;
      cancelAnimationFrame(frame);frame=0;const raw=event.clientX-nav.getBoundingClientRect().left-5-drag.grab,max=width()*2;
      x=raw<0?raw*.15:raw>max?max+(raw-max)*.15:raw;paint();
      const index=Math.max(0,Math.min(2,Math.round(x/width()))), next=views[index];
      if(index!==current&&next){current=index;onSelect(next);haptic('selection');}
    };
    const up = (event: PointerEvent): void => {
      if(!drag||drag.id!==event.pointerId)return; const last=drag;drag=null;
      if(nav.hasPointerCapture(event.pointerId))nav.releasePointerCapture(event.pointerId);
      const cancelled=event.type==='pointercancel';velocity=event.timeStamp-last.time<90?last.velocity:0;
      const projection=x+velocity*.065;
      const index=cancelled?last.origin:last.moved?Math.max(0,Math.min(2,Math.round(projection/width()))):Math.max(0,Math.min(2,Math.floor((event.clientX-nav.getBoundingClientRect().left-5)/width())));
      const next=views[index];if(next)onSelect(next);move(index);
    };
    nav.addEventListener('pointerdown',down);nav.addEventListener('pointermove',moving);nav.addEventListener('pointerup',up);nav.addEventListener('pointercancel',up);
    const resize = new ResizeObserver(()=>move(current,true));resize.observe(nav);
    const media=matchMedia('(prefers-reduced-motion: reduce)'), change=():void=>move(current,true);media.addEventListener('change',change);
    return()=>{cancelAnimationFrame(frame);resize.disconnect();media.removeEventListener('change',change);nav.removeEventListener('pointerdown',down);nav.removeEventListener('pointermove',moving);nav.removeEventListener('pointerup',up);nav.removeEventListener('pointercancel',up);controller.current=null;};
  },[onSelect]);
  useLayoutEffect(()=>controller.current?.move(views.indexOf(selected)),[selected]);
  return <div className="dock-wrap"><nav className="dock" ref={ref} role="tablist" aria-label="Разделы приложения"><span ref={pill} className="dock-pill" aria-hidden="true"/>{views.map((view,index)=><button key={view} id={`tab-${view}`} role="tab" aria-selected={selected===view} aria-controls={`panel-${view}`} tabIndex={selected===view?0:-1} onClick={event=>{if(event.detail===0){onSelect(view);controller.current?.move(index,true);}}} onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?2:(index+(event.key==='ArrowRight'?1:-1)+3)%3;const target=views[next];if(target){onSelect(target);controller.current?.move(next,true);document.getElementById(`tab-${target}`)?.focus();}}}><Icon name={view}/><span>{labels[index]}</span></button>)}</nav></div>;
}
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref=useRef<HTMLDialogElement>(null), closeRef=useRef(onClose), motion=useRef<Animation | null>(null);
  useLayoutEffect(()=>{closeRef.current=onClose;});
  const close=():void=>{const dialog=ref.current;if(!dialog)return;if(reduceMotion()){onClose();return;}const current=getComputedStyle(dialog).transform;motion.current?.cancel();motion.current=dialog.animate([{transform:current==='none'?'translateY(0)':current,opacity:1},{transform:'translateY(100%)',opacity:.7}],{duration:190,easing:'cubic-bezier(.4,0,1,1)'});motion.current.onfinish=()=>closeRef.current();};
  useLayoutEffect(()=>{const dialog=ref.current;if(!dialog)return;dialog.showModal();const previous=document.body.style.overflow;document.body.style.overflow='hidden';if(!reduceMotion())motion.current=dialog.animate([{transform:'translateY(100%)',opacity:.7},{transform:'translateY(0)',opacity:1}],{duration:280,easing:'cubic-bezier(.32,.72,0,1)'});return()=>{motion.current?.cancel();dialog.close();document.body.style.overflow=previous;};},[]);
  useEffect(()=>{const app=telegram();if(!app?.initData||!app.isVersionAtLeast('6.1'))return;const back=():void=>closeRef.current();app.BackButton.show();app.BackButton.onClick(back);if(app.isVersionAtLeast('7.7'))app.disableVerticalSwipes();return()=>{app.BackButton.offClick(back);app.BackButton.hide();if(app.isVersionAtLeast('7.7'))app.enableVerticalSwipes();};},[]);
  const drag=useRef<{id:number;start:number;last:number;time:number}|null>(null);
  return <dialog ref={ref} className="sheet" aria-label={title}
    onCancel={event=>{event.preventDefault();close();}}
    onClick={event=>{if(event.target!==event.currentTarget)return;const rect=event.currentTarget.getBoundingClientRect();if(event.clientY<rect.top||event.clientX<rect.left||event.clientX>rect.right)close();}}>
    <div className="grab" aria-label="Потяните вниз, чтобы закрыть"
      onPointerDown={event=>{const dialog=ref.current;if(!dialog||drag.current||!event.isPrimary)return;const y=new DOMMatrix(getComputedStyle(dialog).transform).m42;motion.current?.cancel();dialog.style.transform=`translateY(${y}px)`;drag.current={id:event.pointerId,start:event.clientY-y,last:y,time:event.timeStamp};event.currentTarget.setPointerCapture(event.pointerId);}}
      onPointerMove={event=>{const state=drag.current;if(!state||state.id!==event.pointerId)return;state.last=Math.max(0,event.clientY-state.start);if(ref.current&&!reduceMotion())ref.current.style.transform=`translateY(${state.last}px)`;}}
      onPointerUp={event=>{
        const state=drag.current,dialog=ref.current;
        if(!state||state.id!==event.pointerId||!dialog)return;
        drag.current=null;
        if(state.last>90||(state.last>25&&state.last/Math.max(1,event.timeStamp-state.time)>.45))close();
        else{dialog.style.transform='';if(!reduceMotion())motion.current=dialog.animate([{transform:`translateY(${state.last}px)`},{transform:'translateY(0)'}],{duration:200,easing:'cubic-bezier(.22,1,.36,1)'});}
      }}
      onPointerCancel={()=>{drag.current=null;if(ref.current)ref.current.style.transform='';}}/>
    <div className="sheet-heading"><h2>{title}</h2><button className="icon-button" onClick={close} aria-label="Закрыть"><Icon name="close"/></button></div>{children}
  </dialog>;
}
