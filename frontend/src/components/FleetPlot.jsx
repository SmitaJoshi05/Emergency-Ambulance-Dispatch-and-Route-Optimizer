import {useEffect,useRef} from 'react';
const plotted=a=>Number.isFinite(a.latitude)&&Number.isFinite(a.longitude);
export default function FleetPlot({vehicles,trail,selected,onSelect}){
  const ref=useRef(null),hits=useRef([]);
  useEffect(()=>{
    const canvas=ref.current,ctx=canvas?.getContext('2d');if(!ctx)return;
    const w=canvas.width,h=canvas.height,pad=36;
    ctx.fillStyle='#f1f5f9';ctx.fillRect(0,0,w,h);hits.current=[];
    ctx.strokeStyle='#dbe4ed';ctx.lineWidth=1;
    for(let x=0;x<w;x+=40){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,h);ctx.stroke();}
    for(let y=0;y<h;y+=40){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();}
    const visible=vehicles.filter(plotted),points=[...visible,...trail.filter(plotted)];
    if(!points.length){ctx.fillStyle='#475569';ctx.font='16px sans-serif';ctx.textAlign='center';ctx.fillText('No reported positions to plot',w/2,h/2);return;}
    const origin=points[0].longitude,factor=Math.max(.01,Math.cos(points.reduce((s,p)=>s+p.latitude,0)/points.length*Math.PI/180));
    const geo=p=>[(((p.longitude-origin+540)%360)-180)*factor,p.latitude];
    const projected=points.map(geo),xs=projected.map(p=>p[0]),ys=projected.map(p=>p[1]);
    const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),scale=Math.min((w-2*pad)/Math.max(x1-x0,.0001),(h-2*pad)/Math.max(y1-y0,.0001));
    const xy=p=>{const [x,y]=geo(p);return [w/2+(x-(x0+x1)/2)*scale,h/2-(y-(y0+y1)/2)*scale];};
    // Breadcrumbs are individual observations, not a fabricated continuous road route.
    ctx.fillStyle='#2563eb';trail.filter(plotted).forEach(p=>{const [x,y]=xy(p);ctx.beginPath();ctx.arc(x,y,3,0,Math.PI*2);ctx.fill();});
    visible.forEach(a=>{
      const [x,y]=xy(a);hits.current.push({x,y,id:a.id});
      ctx.beginPath();ctx.arc(x,y,a.id===selected?12:9,0,Math.PI*2);
      ctx.fillStyle=a.location_freshness!=='fresh'?'#64748b':a.location_source==='simulated'?'#7c3aed':a.location_source==='device'?'#047857':'#b45309';ctx.fill();
      ctx.lineWidth=2;ctx.strokeStyle=a.id===selected?'#1d4ed8':'#fff';ctx.stroke();
      ctx.fillStyle='#0f172a';ctx.font='12px sans-serif';ctx.textAlign=x>w-120?'right':'left';ctx.fillText(a.vehicle_number,x+(x>w-120?-13:13),y-10);
    });
  },[vehicles,trail,selected]);
  return <figure style={{margin:0}}><canvas width={800} height={340} ref={ref} role="img" aria-label="Relative geographic plot of reported vehicle locations. Use vehicle list to select a vehicle." style={{width:'100%',height:'auto',borderRadius:10,cursor:'pointer'}} onClick={e=>{const bounds=e.currentTarget.getBoundingClientRect(),x=(e.clientX-bounds.left)*800/bounds.width,y=(e.clientY-bounds.top)*340/bounds.height;const hit=hits.current.find(p=>Math.hypot(p.x-x,p.y-y)<15);if(hit)onSelect(hit.id);}}/><figcaption style={{fontSize:13,color:'#475569'}}>Relative positions without basemap tiles · green: fresh device · purple: simulated · amber: manual · gray: stale · blue dots: recorded breadcrumbs</figcaption></figure>;
}
