import D from "./data.js";
export const num=v=>typeof v==="number"&&Number.isFinite(v)?v:null;
export const fmt=(v,d=1)=>num(v)===null?"—":v.toFixed(d);
export const dates=rows=>[...new Set(rows.map(r=>r.time.slice(0,10)))];
export const nowTR=()=>new Date(Date.now()+10800000).toISOString().slice(0,16);
export const hourAdd=(time,h)=>new Date(Date.parse(time+"+03:00")+h*3600000+10800000).toISOString().slice(0,16);
export const weather=r=>D.codes[r.weather_code]||"Veri yok";
export const direction=deg=>num(deg)===null?"—": ["K","KD","D","GD","G","GB","B","KB"][Math.floor(((deg+22.5)%360+360)%360/45)]+" ("+Math.round(deg)+"°)";
export const windName=(deg,speed)=>speed===0?"Sakin":num(deg)===null?"—":["Yıldız","Poyraz","Gündoğusu","Keşişleme","Kıble","Lodos","Günbatısı","Karayel"][Math.floor(((deg+22.5)%360+360)%360/45)];
export function closure(species,time){const md=time?.slice(5,10);return species==="Palamut"&&md>="04-01"&&md<="08-14"?"Palamut 1 Nisan–14 Ağustos dönemi için özel av yasağı; resmî ve yerel mevzuatı doğrulayın.":""}
export function assess(r={}){
 const high=[],caution=[],missing=[],highFields=[],cautionFields=[];
 function add(level,k,msg){(level==="high"?high:caution).push(msg);(level==="high"?highFields:cautionFields).push(k)}
 for(const [k,label,u,h,c] of [["wind","Rüzgâr","km/sa",30,15],["gust","Hamle","km/sa",40,25],["wave","Dalga","m",.8,.4],["rain","Yağış","mm",7.5,2]]){const v=num(r[k]);if(v===null||v<0)missing.push(label);else if(v>=h)add("high",k,label+" "+v+" "+u);else if(v>=c)add("caution",k,label+" "+v+" "+u)}
 const t=num(r.temperature);if(t===null)missing.push("Hava sıcaklığı");else if(t<=0||t>=35)add("high","temperature","Hava "+t+" °C");else if(t<=5||t>=30)add("caution","temperature","Hava "+t+" °C");
 const code=num(r.weather_code);if(code===null||!(code in D.codes))missing.push("Hava olayı");else if([95,96,97,99,56,57,66,67,65,82,75,86].includes(code))add("high","weather_code",weather(r));else if([45,48,55,63,71,73,77,81,85].includes(code))add("caution","weather_code",weather(r));
 if(num(r.probability)!==null&&r.probability>=70)add("caution","rain","Yağış olasılığı %"+r.probability);
 const level=high.length?"high":missing.length?"unknown":caution.length?"caution":"normal";
 return {level,short:{high:"ERTELE",unknown:"VERİ EKSİK",caution:"DİKKAT",normal:"DEĞERLENDİR"}[level],reason:[...high,...caution,...(missing.length?["Eksik: "+missing.join(", ")]:[])].join(" · ")||"Uygulamanın ihtiyat eşikleri aşılmadı.",highFields,cautionFields,missing};
}
export function score(r,species){let risk=assess(r);const [method,w]=D.weights[species];const closed=closure(species,r.time);if(closed)return{score:null,level:"high",method,grade:"AV YASAĞI",reason:closed};if(["high","unknown"].includes(risk.level))return{score:null,...risk,method,grade:risk.short};
 const fields=[["wind",30],["gust",40],["wave",.8],["rain",7.5],["probability",100]];
 const vals=fields.map(([k])=>num(r[k]));if(vals.some(v=>v===null||v<0)||vals[4]>100)return{score:null,level:"unknown",method,grade:"VERİ EKSİK",reason:"Puanlama verisi eksik."};
 let value=Math.max(0,Math.min(100,Math.round(100-fields.reduce((s,[k,scale],i)=>s+w[i]*Math.min(1,vals[i]/scale),0))));
 if(risk.level==="caution")value=Math.min(59,value);
 return{score:value,level:risk.level,method,grade:risk.level==="caution"?"Dikkat":value>=80?"Çok elverişli":value>=65?"Elverişli":value>=45?"Orta":"Düşük",reason:risk.reason};
}
export function trip(rows,start,species,hours){const lookup=new Map(rows.map(r=>[r.time,r]));const points=Array.from({length:Number(hours)+1},(_,i)=>lookup.get(hourAdd(start,i)));const results=points.map((r,i)=>r?{time:r.time,...score(r,species)}:{time:hourAdd(start,i),level:"unknown",grade:"VERİ EKSİK",reason:"Bu saat için veri yok.",score:null});const level=["high","unknown","caution","normal"].find(k=>results.some(r=>r.level===k));return{level,results,points}}
export function windows(rows,species,hours=2,after=nowTR(),date=null,limit=3){const lookup=new Map(rows.map(r=>[r.time,r]));const arr=[];for(const r of rows){if(r.time<after||date&&r.time.slice(0,10)!==date)continue;const end=hourAdd(r.time,hours);if(end.slice(0,10)!==r.time.slice(0,10))continue;const list=Array.from({length:hours+1},(_,i)=>lookup.get(hourAdd(r.time,i)));if(list.some(x=>!x))continue;const results=list.map(x=>score(x,species));if(results.some(x=>x.level!=="normal"||x.score===null||x.score<65))continue;const vals=results.map(x=>x.score);arr.push({start:r.time,end,average:Math.round(vals.reduce((a,b)=>a+b,0)/vals.length),minimum:Math.min(...vals),row:r})}arr.sort((a,b)=>b.minimum-a.minimum||b.average-a.average||a.start.localeCompare(b.start));const chosen=[];for(const w of arr){if(chosen.some(c=>w.start<c.end&&w.end>c.start))continue;chosen.push(w);if(chosen.length>=limit)break}return chosen}
export function pressureDelta(r,rows,hours){const prior=rows.find(x=>x.time===hourAdd(r.time,-hours));return num(r.pressure)!==null&&num(prior?.pressure)!==null?r.pressure-prior.pressure:null}
export function moon(time){const days=(Date.parse(time+"+03:00")-Date.parse("2026-12-09T00:52:00Z"))/86400000;const f=((days%29.530588)+29.530588)%29.530588/29.530588;return {name:["Yeni ay","Büyüyen hilal","İlk dördün","Büyüyen şişkin ay","Dolunay","Küçülen şişkin ay","Son dördün","Küçülen hilal"][Math.floor(f*8+.5)%8],illum:Math.round((1-Math.cos(2*Math.PI*f))*50)}}
export function gearMatch(items,species,current,level){if(level!=="normal")return[];if(current==="Güçlü")return[];const matches=[];for(const [tech,ranges] of Object.entries(D.ranges[species]||{})){const range=ranges[current==="Orta"?1:0];for(const rod of items.filter(i=>i.qty>0&&i.category==="Kamış"&&i.technique===tech)){for(const rig of items.filter(i=>i.qty>0&&i.category==="Hazır atış takımı / sahte"&&i.technique===tech)){if(num(rig.load)!==null&&num(rod.lo)!==null&&num(rod.hi)!==null&&rod.lo<=rig.load&&rig.load<=rod.hi&&(!range||rig.load>=range[0]&&rig.load<=range[1]))matches.push({rod,rig,tech})}}}return matches}
const memory=new Map();
async function get(url){const r=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!r.ok)throw new Error("HTTP "+r.status);return r.json()}
export function parseForecast(w,m){
 const marineIndex=new Map((m?.hourly?.time||[]).map((t,i)=>[t,i]));const days=new Map((w.daily?.time||[]).map((t,i)=>[t,i]));const mh=m?.hourly||{},mu=m?.hourly_units||{};const factor={"km/h":1,"kmh":1,"m/s":3.6,"mph":1.609344,"kn":1.852,"knots":1.852}[mu.ocean_current_velocity];
 return (w.hourly?.time||[]).map((t,i)=>{const j=marineIndex.get(t),d=days.get(t.slice(0,10));const h=k=>num(w.hourly[k]?.[i]),sea=k=>num(mh[k]?.[j]);const st=sea("sea_surface_temperature"),cs=sea("ocean_current_velocity");return {time:t,temperature:h("temperature_2m"),rain:h("rain"),probability:h("precipitation_probability"),weather_code:h("weather_code"),wind:h("wind_speed_10m"),gust:h("wind_gusts_10m"),wind_dir:h("wind_direction_10m"),pressure:h("pressure_msl"),wave:sea("wave_height"),wave_dir:sea("wave_direction"),period:sea("wave_period"),sea_temp:st!==null&&["°C","C","celsius"].includes(mu.sea_surface_temperature)&&st>=-3&&st<=45?st:null,current_speed:cs!==null&&cs>=0&&factor?cs*factor:null,current_dir:sea("ocean_current_direction"),sunrise:w.daily?.sunrise?.[d]||null,sunset:w.daily?.sunset?.[d]||null}})
}
export async function forecast(lat,lon,days=3,force=false){
 if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180||![1,3,5,7].includes(days))throw new Error("Geçerli koordinat ve gün sayısı seçin.");
 const key=[lat.toFixed(5),lon.toFixed(5),days].join("|"),prior=memory.get(key);if(!force&&prior&&Date.now()-prior.at<600000)return prior;
 const base={latitude:lat,longitude:lon,timezone:"Europe/Istanbul",forecast_days:days},make=(url,more)=>url+"?"+new URLSearchParams({...base,...more});
 const weatherURL=make("https://api.open-meteo.com/v1/forecast",{hourly:"temperature_2m,weather_code,rain,precipitation_probability,wind_speed_10m,wind_gusts_10m,wind_direction_10m,pressure_msl",daily:"sunrise,sunset",wind_speed_unit:"kmh",cell_selection:"nearest"});
 const marineURL=make("https://marine-api.open-meteo.com/v1/marine",{hourly:"wave_height,wave_direction,wave_period,sea_surface_temperature,ocean_current_velocity,ocean_current_direction",cell_selection:"sea"});
 const [wr,mr]=await Promise.allSettled([get(weatherURL),get(marineURL)]);if(wr.status!=="fulfilled")throw new Error("Hava tahmini alınamadı: "+wr.reason.message);
 let marine=mr.status==="fulfilled"?mr.value:null,warning="";
 if(!marine){try{marine=await get(make("https://marine-api.open-meteo.com/v1/marine",{hourly:"wave_height,wave_direction,wave_period",cell_selection:"sea"}));warning="Gelişmiş deniz verisi alınamadı."}catch{warning="Deniz verisi alınamadı; eksik kabul edildi."}}
 const rows=parseForecast(wr.value,marine);if(!rows.length)throw new Error("Saatlik tahmin dönmedi.");
 const result={rows,warning,at:Date.now(),lat,lon,marinePoint:marine?[marine.latitude,marine.longitude]:null};memory.set(key,result);return result
}
