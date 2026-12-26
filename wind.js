// Wind visualization using Open-Meteo gridded forecast samples, independent of point forecast.
const cache=new Map(), TTL=10*60*1000;
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const finite=n=>typeof n==="number"&&Number.isFinite(n);
// Particle density reflects wind speed in km/h: 5 -> sparse, 10 -> moderate,
// 15 -> normal, 20 -> dense; cap the strongest winds for smooth rendering.
const densityStops=[[0,0],[.3,0],[5,.32],[10,.65],[15,1],[20,1.45],[25,1.75],[35,2.08],[50,2.2]];
export function windDensity(speed){
 if(!finite(speed)||speed<=.3)return 0;
 const n=clamp(speed,0,50);let i=1;while(i<densityStops.length-1&&n>densityStops[i][0])i++;
 const [lo,a]=densityStops[i-1],[hi,b]=densityStops[i];return a+(b-a)*(n-lo)/(hi-lo);
}
export function vector(speed,direction){
 if(!finite(speed)||speed<0||!finite(direction))return null;
 const t=direction*Math.PI/180;
 return {u:-Math.sin(t)*speed,v:Math.cos(t)*speed,speed};
}
export function sample(grid,x,y,w,h){
 const {cols,rows,values}=grid;
 const gx=clamp(x/Math.max(1,w)*(cols-1),0,cols-1),gy=clamp(y/Math.max(1,h)*(rows-1),0,rows-1);
 const i=Math.min(cols-2,Math.floor(gx)),j=Math.min(rows-2,Math.floor(gy)),fx=gx-i,fy=gy-j;
 const pts=[values[j*cols+i],values[j*cols+i+1],values[(j+1)*cols+i],values[(j+1)*cols+i+1]],weights=[(1-fx)*(1-fy),fx*(1-fy),(1-fx)*fy,fx*fy];
 let u=0,v=0,speed=0,total=0;for(let k=0;k<4;k++){if(!pts[k])continue;const q=weights[k];u+=pts[k].u*q;v+=pts[k].v*q;speed+=pts[k].speed*q;total+=q}
 return total>.001?{u:u/total,v:v/total,speed:speed/total}:null;
}
const palette=[[0,[54,92,152]],[8,[52,139,174]],[16,[38,156,146]],[25,[91,164,99]],[35,[222,171,70]],[50,[217,94,72]],[75,[153,71,127]]];
export function windColor(speed){
 let i=1;while(i<palette.length-1&&speed>palette[i][0])i++;
 const [lo,a]=palette[i-1],[hi,b]=palette[i],t=clamp((speed-lo)/(hi-lo),0,1);
 return a.map((x,k)=>Math.round(x+(b[k]-x)*t));
}
function gridPoints(map,w,h){
 const cols=w<500?5:7,rows=4,coords=[];
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  const p=map.containerPointToLatLng([w*i/(cols-1),h*j/(rows-1)]);
  coords.push([clamp(p.lat,-85,85).toFixed(4),(((p.lng+180)%360+360)%360-180).toFixed(4)]);
 }
 return {cols,rows,coords};
}
async function requestGrid(points,date,days,signal){
 const {coords}=points,key=date+"|"+days+"|"+coords.map(p=>p.join(",")).join(";");
 let hit=cache.get(key);if(hit&&Date.now()-hit.at<TTL)return hit.data;
 const q=new URLSearchParams({latitude:coords.map(p=>p[0]).join(","),longitude:coords.map(p=>p[1]).join(","),hourly:"wind_speed_10m,wind_direction_10m",wind_speed_unit:"kmh",timezone:"Europe/Istanbul",forecast_days:String(days),cell_selection:"nearest"});
 const response=await fetch("https://api.open-meteo.com/v1/forecast?"+q,{signal});
 if(!response.ok)throw Error("Wind grid HTTP "+response.status);
 const raw=await response.json();if(!Array.isArray(raw)||raw.length!==coords.length)throw Error("Invalid wind grid");
 cache.set(key,{at:Date.now(),data:raw});while(cache.size>9)cache.delete(cache.keys().next().value);return raw;
}
function hourGrid(points,raw,time){
 const values=raw.map(p=>{const hs=p.hourly,i=hs?.time?.indexOf(time)??-1;return i<0?null:vector(hs.wind_speed_10m?.[i],hs.wind_direction_10m?.[i])});
 // Do not present incomplete sampled coverage as an authoritative spatial map.
 if(values.some(v=>!v))throw Error("Incomplete wind grid");
 return {cols:points.cols,rows:points.rows,values};
}
export function mountWind({map,container,row,days,showColors,onStatus}){
 let stopped=false,moving=false,w=0,h=0,grid=null,regional=false,particles=[],spawnCells=[],spawnTotal=0,prev=0,clock=0,frame=0,request=null,timer=0,seq=0;
 const fallback=vector(row.wind,row.wind_dir),ratio=Math.min(window.devicePixelRatio||1,2);
 const flow=document.createElement("canvas"),color=document.createElement("canvas");
 flow.className="wind-flow-canvas";color.className="wind-color-canvas";
 flow.setAttribute("aria-hidden","true");color.setAttribute("aria-hidden","true");container.append(color,flow);
 const ctx=flow.getContext("2d"),heat=color.getContext("2d");
 if(!ctx||!heat){flow.remove();color.remove();return ()=>{}}
 function lookup(x,y){return grid?sample(grid,x,y,w,h):fallback}
 function stepVector(x,y,k){
  const p=lookup(x,y);if(!p)return [0,0];
  const mag=Math.hypot(p.u,p.v);if(mag<.3)return [0,0];
  const speed=Math.min(112,8+mag*2.4)*k;
  return [p.u/mag*speed,p.v/mag*speed];
 }
 // Weight new particle positions by LOCAL model wind speed, so a strong
 // part of the map is visibly denser than a calm part at the same hour.
 function buildSpawnDistribution(){
  spawnCells=[];spawnTotal=0;const cols=16,rows=10;
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
   const x0=w*i/cols,y0=h*j/rows,cw=w/cols,ch=h/rows,p=lookup(x0+cw/2,y0+ch/2);
   const weight=p?windDensity(p.speed):0;
   if(weight>0){spawnTotal+=weight;spawnCells.push({x0,y0,cw,ch,limit:spawnTotal})}
  }
  const mean=spawnTotal/(cols*rows),base=Math.max(16,Math.min(230,w*h/1850));
  return Math.min(480,Math.round(base*mean));
 }
 function spawnPosition(){
  if(!spawnCells.length)return [Math.random()*w,Math.random()*h];
  const target=Math.random()*spawnTotal;let lo=0,hi=spawnCells.length-1;
  while(lo<hi){const mid=(lo+hi)>>1;if(spawnCells[mid].limit>target)hi=mid;else lo=mid+1}
  const cell=spawnCells[lo];return [cell.x0+Math.random()*cell.cw,cell.y0+Math.random()*cell.ch];
 }
 function seed(warm=false){
  const life=2.5+Math.random()*3.5,span=.65+Math.random()*.65;
  const [sx,sy]=spawnPosition();
  const p={x:sx,y:sy,k:.76+Math.random()*.45,age:warm?.6+Math.random()*(life-.75):0,life,span,trail:[],last:clock};
  let x=p.x,y=p.y;p.trail.push([x,y,clock]);
  if(warm){const n=10,dt=span/n;for(let i=1;i<=n;i++){const v=stepVector(x,y,p.k);x-=v[0]*dt;y-=v[1]*dt;p.trail.push([x,y,clock-i*dt])}p.trail.reverse()}
  return p;
 }
 function seedAll(){const count=buildSpawnDistribution();particles=Array.from({length:count},()=>seed(true))}
 function paintColors(){
  color.hidden=!showColors()||!regional||moving; if(color.hidden)return;
  const cw=Math.max(32,Math.min(160,Math.ceil(w/7))),ch=Math.max(20,Math.min(90,Math.ceil(h/7)));color.width=cw;color.height=ch;
  const img=heat.createImageData(cw,ch);
  for(let j=0;j<ch;j++)for(let i=0;i<cw;i++){const p=lookup(w*i/(cw-1),h*j/(ch-1)),index=(j*cw+i)*4;if(p){const rgb=windColor(p.speed);img.data.set([...rgb,150],index)}}
  heat.putImageData(img,0,0);
 }
 function resize(){
  const nw=container.clientWidth,nh=container.clientHeight;if(nw===w&&nh===h)return false;
  w=nw;h=nh;flow.width=Math.round(w*ratio);flow.height=Math.round(h*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);seedAll();return true;
 }
 function render(t){
  if(stopped||!flow.isConnected)return;
  const changed=resize();if(changed&&!moving)schedule();
  const dt=Math.min(.055,Math.max(0,prev?(t-prev)/1000:0));prev=t;clock+=dt;
  ctx.clearRect(0,0,w,h);ctx.lineCap="round";ctx.lineJoin="round";
  if(!moving)for(let i=0;i<particles.length;i++){
   let p=particles[i],v=stepVector(p.x,p.y,p.k);p.x+=v[0]*dt;p.y+=v[1]*dt;p.age+=dt;
   if(p.x< -80||p.x>w+80||p.y< -80||p.y>h+80||p.age>p.life)p=particles[i]=seed();
   if(clock-p.last>.045){p.trail.push([p.x,p.y,clock]);p.last=clock}
   while(p.trail.length>1&&clock-p.trail[1][2]>p.span)p.trail.shift();
   const tail=p.trail[0],length=Math.hypot(p.x-tail[0],p.y-tail[1]);if(length<1.2)continue;
   const alpha=Math.max(0,Math.min(1,p.age/.35,(p.life-p.age)/.55));if(!alpha)continue;
   ctx.beginPath();ctx.moveTo(tail[0],tail[1]);for(let j=1;j<p.trail.length;j++)ctx.lineTo(p.trail[j][0],p.trail[j][1]);ctx.lineTo(p.x,p.y);
   // Thin purple outline keeps the light lavender flow legible on white map tiles.
   const halo=ctx.createLinearGradient(tail[0],tail[1],p.x,p.y);
   halo.addColorStop(0,"rgba(68,40,119,0)");halo.addColorStop(.4,"rgba(78,43,134,"+(alpha*.38)+")");halo.addColorStop(1,"rgba(75,40,135,"+(alpha*.85)+")");
   ctx.strokeStyle=halo;ctx.lineWidth=4.3;ctx.stroke();
   const ink=ctx.createLinearGradient(tail[0],tail[1],p.x,p.y);
   ink.addColorStop(0,"rgba(173,138,238,0)");ink.addColorStop(.25,"rgba(173,138,238,"+(alpha*.50)+")");ink.addColorStop(.65,"rgba(187,150,249,"+(alpha*.91)+")");ink.addColorStop(1,"rgba(213,184,255,"+alpha+")");
   ctx.strokeStyle=ink;ctx.lineWidth=2.8;ctx.stroke();
  }
  frame=requestAnimationFrame(render);
 }
 async function refresh(){
  if(stopped||moving||!w||!h)return;const id=++seq;if(request)request.abort();const ctl=new AbortController();request=ctl;grid=null;regional=false;paintColors();seedAll();onStatus("loading");
  const timeout=setTimeout(()=>ctl.abort(),18000);
  try{
   const points=gridPoints(map,w,h),raw=await requestGrid(points,row.time.slice(0,10),days,ctl.signal);
   if(stopped||id!==seq||moving)return;grid=hourGrid(points,raw,row.time);regional=true;paintColors();seedAll();onStatus("regional");
  }catch{if(!stopped&&id===seq&&!moving){grid=null;regional=false;paintColors();seedAll();onStatus("point")}}
  finally{clearTimeout(timeout);if(request===ctl)request=null}
 }
 function schedule(){clearTimeout(timer);timer=setTimeout(refresh,380)}
 function onStart(){moving=true;seq++;if(request)request.abort();clearTimeout(timer);color.hidden=true;ctx.clearRect(0,0,w,h);onStatus("loading")}
 function onEnd(){moving=false;resize();grid=null;regional=false;paintColors();seedAll();schedule()}
 map.on("movestart zoomstart",onStart);map.on("moveend zoomend",onEnd);
 resize();refresh();frame=requestAnimationFrame(render);
 return {updateColors:paintColors,stop(){stopped=true;seq++;clearTimeout(timer);if(request)request.abort();cancelAnimationFrame(frame);map.off("movestart zoomstart",onStart);map.off("moveend zoomend",onEnd);color.remove();flow.remove()}};
}
