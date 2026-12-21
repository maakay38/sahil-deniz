import test from "node:test";
import assert from "node:assert/strict";
import * as M from "./model.js";
const base={time:"2026-12-22T09:00",temperature:12,wind:5,gust:8,wave:.1,rain:0,probability:0,weather_code:0,pressure:1018};
test("rüzgar yönleri",()=>{assert.equal(M.windName(45,10),"Poyraz");assert.equal(M.windName(225,10),"Lodos");assert.equal(M.windName(315,10),"Karayel")});
test("yüksek risk, veri eksikliği",()=>{assert.equal(M.assess({...base,wave:1}).level,"high");assert.equal(M.assess({...base,wave:null}).level,"unknown");assert.equal(M.score({...base,wave:null},"İstavrit").score,null);assert.equal(M.assess(base).level,"normal")});
test("dönüş saati ve av yasağı",()=>{const rs=[base,{...base,time:"2026-12-22T10:00"},{...base,time:"2026-12-22T11:00",gust:55}];assert.equal(M.trip(rs,base.time,"İstavrit",2).level,"high");assert.equal(M.windows(rs,"İstavrit",2,"2026-12-22T00:00").length,0);assert.equal(M.score({...base,time:"2026-06-12T10:00"},"Palamut").grade,"AV YASAĞI")});
test("tahmin API alanları ve eksikler",()=>{const w={hourly:{time:[base.time],temperature_2m:[12],wind_speed_10m:[9],weather_code:[0]}};const r=M.parseForecast(w,null)[0];assert.equal(r.wind,9);assert.equal(r.wave,null);const m={hourly:{time:[base.time],wave_height:[.2],ocean_current_velocity:[1]},hourly_units:{ocean_current_velocity:"m/s"}};assert.equal(M.parseForecast(w,m)[0].current_speed,3.6)});
test("uyumlu takım",()=>{const i=[{qty:1,name:"K",category:"Kamış",technique:"LRF",lo:1,hi:7},{qty:1,name:"J",category:"Hazır atış takımı / sahte",technique:"LRF",load:3}];assert.equal(M.gearMatch(i,"İstavrit","Zayıf / durgun","normal").length,1);assert.equal(M.gearMatch(i,"İstavrit","Güçlü","normal").length,0)});
