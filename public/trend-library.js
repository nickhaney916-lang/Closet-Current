'use strict';
function safeTrendURL(value){
 if(typeof value!=='string')return '';
 try{const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||!url.hostname.includes('.')||/^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.)/.test(url.hostname)||/^\[/.test(url.hostname)||/^\d+(?:\.\d+){3}$/.test(url.hostname))return '';return url.href;}catch{return '';}
}
function normalizeTrendLibrary(value){
 if(value?.schema_version!==1||!Array.isArray(value.sources)||!Array.isArray(value.products)||!Array.isArray(value.directions))throw Error('Invalid recommendation library.');
 const updated=new Date(typeof value.updated_at==='string'?value.updated_at:'');
 if(!Number.isFinite(updated.getTime())||updated.getTime()>Date.now()+86400000)throw Error('Invalid verification date.');
 function text(input,limit=150){return typeof input==='string'?input.slice(0,limit):'';}
 const audiences=['Women','Men','All'];
 const audience=input=>audiences.includes(input)?input:'All';
 const optionalTextList=input=>input==null||
  (Array.isArray(input)&&input.every(entry=>typeof entry==='string'));
 const sources=[];
 for(const row of value.sources.slice(0,30)){
  const id=text(row?.id,60),title=text(row?.title),url=safeTrendURL(row?.url);
  if(id&&title&&url)sources.push({id,title,url,publication:text(row.publication,80),
   publishedAt:text(row.published_at,40),checked:text(row.checked_at,40)||text(value.updated_at,40)});
 }
 const sourceIds=new Set(sources.map(x=>x.id));
 const products=[];
 for(const row of value.products.slice(0,100)){
  const type=text(row?.type,60),name=text(row?.name),url=safeTrendURL(row?.url);
  if(!type||!name||!url||row.available===false)continue;
  const priceAtCheck=Number.isFinite(row.price_at_check)&&row.price_at_check>=0?row.price_at_check:null;
  products.push({type,audience:audience(row.audience),name,url,priceAtCheck,
   checkedAt:text(row.checked_at,40)||text(value.updated_at,40),retailer:text(row.retailer,80)});
 }
 const slots=['top','bottom','layer','shoes','bag','accessory','finish'];
 const directions=[];
 for(const row of value.directions.slice(0,100)){
  const slot=row?.slot,type=text(row?.type,60),sourceId=row?.source_id;
  if(!slots.includes(slot)||!type||!sourceIds.has(sourceId))continue;
  if(!optionalTextList(row.audiences)||!optionalTextList(row.occasions)||!optionalTextList(row.seasons))continue;
  directions.push({id:text(row.id,60),slot,type,label:text(row.label,80)||text(row.type,80),
   color:text(row.color,40)||'neutral',reason:text(row.reason,300),
   audiences:(row.audiences??['All']).filter(entry=>audiences.includes(entry)),
   occasions:(row.occasions??[]).filter(entry=>['Casual','Work','Dinner','Active'].includes(entry)),
   seasons:(row.seasons??[]).filter(entry=>['Spring','Summer','Fall','Winter'].includes(entry)),sourceId});
 }
 const retailers=[];
 const retailerRows=Array.isArray(value.retailers)?value.retailers.slice(0,50):[];
 for(const row of retailerRows){
  const name=text(row?.name,80),url=safeTrendURL(row?.url);
  if(name&&url&&optionalTextList(row.types))retailers.push({name,url,audience:audience(row.audience),
   types:(row.types??[]).map(entry=>text(entry,60))});
 }
 if(sources.length<2||directions.length<3)throw Error('Recommendation library is incomplete.');
 return {updatedAt:updated.toISOString(),nextRefreshAt:text(value.next_refresh_at,40),sources,products,directions,retailers};
}
if(typeof module!=='undefined')module.exports={safeTrendURL,normalizeTrendLibrary};
