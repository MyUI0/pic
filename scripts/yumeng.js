// Header-only candidate: no request or response body is read or rewritten.
const STORE='mengyou_we_loon_v1', MARK='x-mengyou-widget', STATE='x-mengyou-state';
const HOST='https://gw2c.yumeng.work';
const TARGET=/^https:\/\/gw2c\.yumeng\.work\/app2c\/(?:water_meter\/list_home_water_meter|electric_meter\/(?:list_home_electric_meter|get_home_electric_meter_info|list_power_day_usage))(?:\?[^#]*)?$/i;
const CONTEXT=HOST+'/app2c/__mengyou_widget_context_v1__';
function ks(h,n){return Object.keys(h||{}).filter(k=>k.toLowerCase()===n);}
function get(h,n){const k=ks(h,n);return k.length===1&&typeof h[k[0]]==='string'?h[k[0]]:'';}
function del(h,n){ks(h,n).forEach(k=>delete h[k]);}
function read(){try{let v=JSON.parse($persistentStore.read(STORE)||'null');return v&&typeof v==='object'&&!Array.isArray(v)?v:null;}catch(_){return null;}}
function validAuth(v){return !!v&&typeof v.auth==='string'&&/^Bearer\s+\S+$/i.test(v.auth)&&typeof v.tenant==='string';}
function field(v){return typeof v==='string'&&v.trim().length>0&&v.length<=256;}
function complete(v){return validAuth(v)&&field(v.appId)&&field(v.cityId);}
function ver(){return Date.now().toString(36)+Math.random().toString(36).slice(2);}
function write(v){return $persistentStore.write(JSON.stringify(v),STORE)===true;}
function id(h){let x=get(h,MARK);return /^loon-v1-[a-z0-9]{8,40}$/.test(x)?x:'';}
function reply(status,body){return {response:{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Mengyou-Context':'v1'},body:JSON.stringify(body)}};}
function block(){return reply(428,{code:'LOON_CONTEXT_MISSING'});}
function pending(i){return STORE+'_header_pending_'+i;}
function run(){
 if(!$request||$request.method!=='POST')return {};
 const url=$request.url||'', isContext=url===CONTEXT, target=TARGET.test(url); if(!isContext&&!target)return {};
 const h=$request.headers||{}, has=ks(h,MARK).length>0, ident=id(h);
 if(typeof $response==='undefined'){
  if(isContext){
   if(!ident)return block();
   const v=read();if(!complete(v))return block();
   if(!v.version){v.version=ver();if(!write(v))return block();}
   // Deliberately exclude auth and tenant from this local response.
   return reply(200,{code:'LOON_CONTEXT_V1',appId:v.appId,cityId:v.cityId,version:v.version});
  }
  if(!has){
   try{
    if(ks(h,'authorization').length!==1||ks(h,'x-t-id').length!==1)return {};
    let next={auth:get(h,'authorization'),tenant:get(h,'x-t-id')},old=read(); if(!validAuth(next))return {};
    if(validAuth(old)&&old.auth===next.auth&&old.tenant===next.tenant){if(old.version)return {};next=Object.assign({},old,{version:ver()});}
    else {const raw=$persistentStore.read(STORE);if(raw){const backup=STORE+'_header_backup_'+ver();if($persistentStore.write(raw,backup)!==true)return {};}next.version=ver();}
    write(next);
   }catch(_){} return {};
  }
  if(!ident)return block();
  try{
   const v=read(), state=get(h,STATE);if(!complete(v)||!v.version||ks(h,STATE).length!==1||state!==v.version)return block();
   if($persistentStore.write(JSON.stringify({id:ident,version:v.version}),pending(ident))!==true)return block();
   const headers=Object.assign({},h);del(headers,'authorization');del(headers,'x-t-id');del(headers,STATE);
   headers.Authorization=v.auth;headers['x-t-id']=v.tenant;
   return {headers};
  }catch(_){return block();}
 }
 if(!target||!has||!ident)return {};
 const rh=$response.headers||{};
 try{
  const key=pending(ident),p=JSON.parse($persistentStore.read(key)||'null'),old=read();
  if(p&&p.id===ident){
   $persistentStore.write(undefined,key);
   const nt=get(rh,'nt').trim(),s=Number($response.status);
   if(complete(old)&&old.version===p.version&&s>=200&&s<300&&/^\S+$/.test(nt)&&old.auth!=='Bearer '+nt){old.auth='Bearer '+nt;old.version=ver();write(old);}
  }
 }catch(_){}
 const headers=Object.assign({},rh);del(headers,'nt');del(headers,'x-mengyou-loon');headers['X-Mengyou-Loon']='v1';return {headers};
}
let result={};try{result=run();}catch(_){try{if(typeof $response==='undefined'&&ks(($request||{}).headers,MARK).length)result=block();}catch(__){}}
$done(result);
