// Personal local pair. No network calls or logging.
(function(){
const STORE='my.meter.link.2', MARK='x-my-meter-pair';
const TARGET=/^https:\/\/gw2c\.yumeng\.work\/app2c\/(?:water_meter\/list_home_water_meter|electric_meter\/(?:list_home_electric_meter|list_consumption_history|list_power_day_usage))$/;
function ks(h,n){return Object.keys(h||{}).filter(k=>k.toLowerCase()===n);}
function get(h,n){const k=ks(h,n);return k.length===1&&typeof h[k[0]]==='string'?h[k[0]]:'';}
function del(h,n){ks(h,n).forEach(k=>delete h[k]);}
function read(){try{let v=JSON.parse($persistentStore.read(STORE)||'null');return v&&typeof v==='object'&&!Array.isArray(v)?v:null;}catch(_){return null;}}
function validAuth(v){return !!v&&typeof v.auth==='string'&&/^Bearer\s+\S+$/i.test(v.auth)&&typeof v.tenant==='string';}

function run(){
 if($request.method!=='POST'||!TARGET.test($request.url))return {};
 const h=$request.headers||{};
 if(!ks(h,MARK).length){
   if(!/\/list_home_(water|electric)_meter$/.test($request.url))return {};
   if(!get(h,'referer').startsWith('https://servicewechat.com/wx778a77b7c99f03bf/'))return {};
   const next={auth:get(h,'authorization'),tenant:get(h,'x-t-id')};
   if(validAuth(next))$persistentStore.write(JSON.stringify(next),STORE);
   return {};
 }
 if(get(h,MARK)!=='b98ea6f0d6340ebb00b45d56e43c65f36ec69a587d369d48'||ks(h,'authorization').length)return blocked();
 const v=read();if(!validAuth(v))return blocked();
 const headers=Object.assign({},h);del(headers,MARK);del(headers,'x-t-id');
 headers.Authorization=v.auth;headers['x-t-id']=v.tenant;
 return {headers};
}
function blocked(){return {response:{status:428,headers:{'Content-Type':'application/json'},body:'{"code":428}'}}}
let result={};try{result=run()}catch(e){if(ks($request.headers||{},MARK).length)result=blocked()}
$done(result);
})();
