// Split candidate; no business network calls originate here.
let result={};
function diag(stage,result,error,status){try{const o={stage,result,error}; if(Number.isInteger(status)&&status>=100&&status<=599)o.status=status; else if(stage==='widget_response')o.status=null; console.log('[MengyouSplit-v1] '+JSON.stringify(o));}catch(_){}}
try {
const _AL = (() => {
  const a = [];
  for (let c = 48; c <= 57; c++) a.push(String.fromCharCode(c));
  a.push(String.fromCharCode(49, 48)); // "10"
  for (let c = 65; c <= 90; c++) a.push(String.fromCharCode(c));
  for (let c = 97; c <= 122; c++) a.push(String.fromCharCode(c));
  return a;
})();
const _map = (n) => n.map((i) => _AL[i]).join("");

// ===========================================================================
// 2) 纯 JS Base64
// ===========================================================================
const B64C = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64R = (() => {
  const m = {};
  for (let i = 0; i < B64C.length; i++) m[B64C[i]] = i;
  m["-"] = 62; m["_"] = 63;
  return m;
})();
function b64decode(s) {
  const out = [];
  let buf = 0, bits = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "=" || ch === "\n" || ch === "\r" || ch === " " || ch === "\t") continue;
    const v = B64R[ch];
    if (v === undefined) continue;
    buf = (buf << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; out.push((buf >> bits) & 0xff); }
  }
  return out;
}
function b64encode(bytes) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i], b1 = bytes[i + 1], b2 = bytes[i + 2];
    out += B64C[b0 >> 2];
    out += B64C[((b0 & 3) << 4) | ((b1 === undefined ? 0 : b1) >> 4)];
    out += b1 === undefined ? "=" : B64C[((b1 & 15) << 2) | ((b2 === undefined ? 0 : b2) >> 6)];
    out += b2 === undefined ? "=" : B64C[b2 & 63];
  }
  return out;
}

// ===========================================================================
// 3) 纯 JS UTF-8
// ===========================================================================
function utf8Encode(str) {
  const out = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const c2 = str.charCodeAt(i + 1);
      if (c2 >= 0xdc00 && c2 <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00); i++; }
    }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}
function utf8Decode(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i++];
    let c;
    if (b < 0x80) c = b;
    else if (b < 0xe0) c = ((b & 31) << 6) | (bytes[i++] & 63);
    else if (b < 0xf0) c = ((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    else c = ((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    if (c > 0xffff) {
      c -= 0x10000;
      s += String.fromCharCode(0xd800 + (c >> 10), 0xdc00 + (c & 1023));
    } else s += String.fromCharCode(c);
  }
  return s;
}

// ===========================================================================
// 4) 纯 JS AES (128-bit key, CBC, PKCS#7)
//    S-box 由 GF(2^8) 逆元 + 仿射变换现场计算，避免 256 字节常量表。
// ===========================================================================
const SBOX = new Uint8Array(256), INV_SBOX = new Uint8Array(256);
(function buildSbox() {
  const xt = (x) => ((x << 1) ^ (x & 0x80 ? 0x1b : 0)) & 0xff;
  for (let i = 0; i < 256; i++) {
    let inv = 0;
    if (i) { // i^254 in GF(2^8)
      let r = 1, b = i, e = 254;
      while (e) {
        if (e & 1) r = gmul(r, b);
        b = gmul(b, b); e >>= 1;
      }
      inv = r;
    }
    let s = inv;
    let x = inv;
    for (let k = 0; k < 4; k++) { x = ((x << 1) | (x >> 7)) & 0xff; s ^= x; }
    s ^= 0x63;
    SBOX[i] = s; INV_SBOX[s] = i;
  }
  void xt;
})();
function gmul(a, b) {
  let p = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    const hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi) a ^= 0x1b;
    b >>= 1;
  }
  return p & 0xff;
}
function expandKey(key) { // key: 16 bytes -> 176-byte round-key schedule
  if (key.length !== 16) throw new Error("AES key must be 16 bytes");
  const w = new Uint8Array(176);
  w.set(key);
  let rcon = 1;
  for (let i = 16; i < 176; i += 4) {
    let t0 = w[i - 4], t1 = w[i - 3], t2 = w[i - 2], t3 = w[i - 1];
    if (i % 16 === 0) {
      const tmp = t0;
      t0 = SBOX[t1] ^ rcon; t1 = SBOX[t2]; t2 = SBOX[t3]; t3 = SBOX[tmp];
      rcon = gmul(rcon, 2);
    }
    w[i] = w[i - 16] ^ t0; w[i + 1] = w[i - 15] ^ t1;
    w[i + 2] = w[i - 14] ^ t2; w[i + 3] = w[i - 13] ^ t3;
  }
  return w;
}
function addKey(s, w, off) { for (let i = 0; i < 16; i++) s[i] ^= w[off + i]; }
function encryptBlock(s, w) {
  addKey(s, w, 0);
  for (let r = 1; r <= 10; r++) {
    for (let i = 0; i < 16; i++) s[i] = SBOX[s[i]];
    const t = s.slice();
    // ShiftRows (state is column-major: s[c*4+r])
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) s[c * 4 + r] = t[((c + r) % 4) * 4 + r];
    if (r !== 10) {
      for (let c = 0; c < 4; c++) {
        const a0 = s[c * 4], a1 = s[c * 4 + 1], a2 = s[c * 4 + 2], a3 = s[c * 4 + 3];
        s[c * 4] = gmul(a0, 2) ^ gmul(a1, 3) ^ a2 ^ a3;
        s[c * 4 + 1] = a0 ^ gmul(a1, 2) ^ gmul(a2, 3) ^ a3;
        s[c * 4 + 2] = a0 ^ a1 ^ gmul(a2, 2) ^ gmul(a3, 3);
        s[c * 4 + 3] = gmul(a0, 3) ^ a1 ^ a2 ^ gmul(a3, 2);
      }
    }
    addKey(s, w, r * 16);
  }
  return s;
}
function decryptBlock(s, w) {
  addKey(s, w, 160);
  for (let r = 9; r >= 0; r--) {
    const t = s.slice();
    // InvShiftRows
    for (let c = 0; c < 4; c++) for (let q = 0; q < 4; q++) s[c * 4 + q] = t[((c - q + 4) % 4) * 4 + q];
    for (let i = 0; i < 16; i++) s[i] = INV_SBOX[s[i]];
    addKey(s, w, r * 16);
    if (r !== 0) {
      for (let c = 0; c < 4; c++) {
        const a0 = s[c * 4], a1 = s[c * 4 + 1], a2 = s[c * 4 + 2], a3 = s[c * 4 + 3];
        s[c * 4] = gmul(a0, 14) ^ gmul(a1, 11) ^ gmul(a2, 13) ^ gmul(a3, 9);
        s[c * 4 + 1] = gmul(a0, 9) ^ gmul(a1, 14) ^ gmul(a2, 11) ^ gmul(a3, 13);
        s[c * 4 + 2] = gmul(a0, 13) ^ gmul(a1, 9) ^ gmul(a2, 14) ^ gmul(a3, 11);
        s[c * 4 + 3] = gmul(a0, 11) ^ gmul(a1, 13) ^ gmul(a2, 9) ^ gmul(a3, 14);
      }
    }
  }
  return s;
}
function aesCbcEncrypt(bytes, key, iv) {
  const w = expandKey(key);
  const pad = 16 - (bytes.length % 16);
  const data = bytes.slice();
  for (let i = 0; i < pad; i++) data.push(pad);
  let prev = iv.slice();
  const out = [];
  for (let i = 0; i < data.length; i += 16) {
    const blk = new Uint8Array(16);
    for (let j = 0; j < 16; j++) blk[j] = data[i + j] ^ prev[j];
    encryptBlock(blk, w);
    for (let j = 0; j < 16; j++) out.push(blk[j]);
    prev = Array.from(blk);
  }
  return out;
}
function aesCbcDecrypt(bytes, key, iv) {
  const w = expandKey(key);
  if (bytes.length % 16 !== 0) throw new Error("ciphertext not block aligned");
  let prev = iv.slice();
  const out = [];
  for (let i = 0; i < bytes.length; i += 16) {
    const blk = Uint8Array.from(bytes.slice(i, i + 16));
    const ct = Array.from(blk);
    decryptBlock(blk, w);
    for (let j = 0; j < 16; j++) out.push(blk[j] ^ prev[j]);
    prev = ct;
  }
  const pad = out[out.length - 1];
  if (pad > 0 && pad <= 16 && out.length >= pad) out.length -= pad;
  return out;
}

// ===========================================================================

function protocolKeys(cfg) {
  const k = cfg.aesKey || _map([16,30,18,17,35,35,22,31,18,21,31,28,14,21,15,22]);
  const v = cfg.aesIv || _map([0,1,0,2,0,3,0,4,0,5,0,6,0,7,0,8]);
  const kb = utf8Encode(k), vb = utf8Encode(v);
  if (kb.length !== 16 || vb.length !== 16) throw new Error("AES key/iv must be 16 bytes of text");
  return { key: kb, iv: vb };
}
function encryptBody(obj, cfg) {
  const { key, iv } = protocolKeys(cfg);
  return b64encode(aesCbcEncrypt(utf8Encode(JSON.stringify(obj)), key, iv));
}

// Candidate bridge: ordinary requests are header-only and never modified.
const STORE = "mengyou_we_loon_v1";
const BACKUP = STORE + "_pre_split_backup";
const MARKER = "x-mengyou-widget";
const TARGET = /^https:\/\/gw2c\.yumeng\.work\/app2c\/(?:water_meter\/list_home_water_meter|electric_meter\/(?:list_home_electric_meter|get_home_electric_meter_info|list_power_day_usage))(?:\?[^#]*)?$/i;
const cfg = {aesKey:"", aesIv:""};
function keys(h,n) { return Object.keys(h || {}).filter(k => k.toLowerCase() === n.toLowerCase()); }
function header(h,n) { const k=keys(h,n); return k.length===1 && typeof h[k[0]] === "string" ? h[k[0]] : ""; }
function del(h,n) { keys(h,n).forEach(k=>delete h[k]); }
function read() { try { const x=JSON.parse($persistentStore.read(STORE)||"null"); return x && typeof x==="object" && !Array.isArray(x) ? x : null; } catch (_) { return null; } }
function authValid(v) { return !!v && /^Bearer\s+\S+$/i.test(v.auth || "") && typeof v.tenant === "string"; }
function field(s) { return typeof s === "string" && s.trim().length>0 && s.length<=256; }
function complete(v) { return authValid(v) && field(v.appId) && field(v.cityId); }
function write(v) { return $persistentStore.write(JSON.stringify(v), STORE) === true; }
function archive(raw) {
  if (!raw) return true;
  const key=$persistentStore.read(BACKUP) ? STORE+"_saved_"+version() : BACKUP;
  return $persistentStore.write(raw,key) === true;
}
function version() { return Date.now().toString(36)+Math.random().toString(36).slice(2); }
function marker(h) { const ks=keys(h,MARKER); return ks.length===1 && typeof h[ks[0]]==="string" && /^loon-v1-[a-z0-9]{8,40}$/.test(h[ks[0]]) ? h[ks[0]] : ""; }
function bodyObject(body) { const env=JSON.parse(body); if (!env || typeof env.data!=="string") throw Error("body"); const k=protocolKeys(cfg); const obj=JSON.parse(utf8Decode(aesCbcDecrypt(b64decode(env.data),k.key,k.iv))); if (!obj || typeof obj!=="object" || Array.isArray(obj)) throw Error("body"); return obj; }
function blocked() { return {response:{status:428,headers:{"Content-Type":"application/json"},body:'{"code":"LOON_AUTH_MISSING"}'}}; }
function pendingKey(id) { return STORE + "_pending_" + id; }
function run() {
  if (!$request || $request.method!=="POST" || !TARGET.test($request.url||"")) return {};
  const h=$request.headers||{}, hasMarker=keys(h,MARKER).length>0, id=marker(h);
  if (typeof $response === "undefined") {
    if (!hasMarker) {
      try {
        if (keys(h,"authorization").length!==1 || keys(h,"x-t-id").length!==1) return {};
        let v={auth:header(h,"authorization"),tenant:header(h,"x-t-id")};
        if (!authValid(v)) return {};
        const old=read();
        if (authValid(old) && old.auth===v.auth && old.tenant===v.tenant) {
          // Keep the entire existing record for an exact credential match.
          if (old.version) { diag("capture","unchanged","none"); return {}; }
          v=Object.assign({},old,{version:version()});
        } else {
          // Save a one-time recoverable backup before replacing any existing record.
          const raw=$persistentStore.read(STORE);
          if (!archive(raw)) return {};
          v.version=version();
        }
        diag("capture",write(v)?"saved":"write_failed","none");
      } catch (_) { diag("capture","error","store"); }
      return {};
    }
    if (!id) { diag("widget_request","blocked","marker"); return blocked(); }
    try {
      const v=read(); if (!authValid(v)) return blocked();
      const biz=bodyObject($request.body);
      if (Object.prototype.hasOwnProperty.call(biz,"__mengyouSetup")) {
        const x=biz.__mengyouSetup;
        if (!x || !field(x.appId) || !field(x.cityId)) return blocked();
        // Setup is explicit foreground input, attached to the current captured credential.
        if ((v.appId !== x.appId || v.cityId !== x.cityId) && !archive($persistentStore.read(STORE))) return blocked();
        v.appId=x.appId; v.cityId=x.cityId; v.version=version();
        if (!write(v)) return blocked();
        return {response:{status:200,headers:{"Content-Type":"application/json","X-Mengyou-Loon":"v1"},body:'{"code":"200","data":null}'}};
      }
      if (!complete(v)) return blocked();
      if (!v.version) { v.version=version(); if (!write(v)) return blocked(); }
      biz.appId=v.appId; biz.cityId=v.cityId;
      const headers=Object.assign({},h); del(headers,"Authorization"); del(headers,"x-t-id"); del(headers,"Content-Length");
      headers.Authorization=v.auth; headers["x-t-id"]=v.tenant;
      const body=JSON.stringify({data:encryptBody(biz,cfg)});
      if (!$persistentStore.write(JSON.stringify({id,version:v.version}),pendingKey(id))) return blocked();
      diag("widget_request","injected","none"); return {headers,body};
    } catch (_) { diag("widget_request","blocked","error"); return blocked(); }
  }
  // Ordinary responses stay untouched. Without a request snapshot, an old nt
  // cannot safely be associated with the same state version (ABA race).
  const responseStatus = Number($response.status);
  diag("widget_response",!hasMarker ? "unmarked" : !id ? "invalid_marker" : "marked","none",responseStatus);
  if (!hasMarker || !id) return {};
  const rh=$response.headers||{};
  try {
    const key=pendingKey(id), p=JSON.parse($persistentStore.read(key)||"null"), old=read();
    if (p && p.id===id) {
      $persistentStore.write(undefined,key);
      const nt=header(rh,"nt").trim();
      if (complete(old) && old.version===p.version && /^\S+$/.test(nt) && Number($response.status)>=200 && Number($response.status)<300 && old.auth!=="Bearer "+nt) {
        old.auth="Bearer "+nt; old.version=version(); write(old);
      }
    }
  } catch (_) {}
  const headers=Object.assign({},rh); del(headers,"nt"); del(headers,"x-mengyou-loon"); headers["X-Mengyou-Loon"]="v1"; return {headers};
}
try { result=run(); } catch (_) { try { result=(typeof $response==="undefined" && keys(($request||{}).headers,MARKER).length) ? blocked() : {}; } catch (_) { result={}; } }

} catch (_) {
 try { const h=$request.headers||{}; if(typeof $response==='undefined' && Object.keys(h).some(k=>k.toLowerCase()==='x-mengyou-widget')) result={response:{status:428,headers:{'Content-Type':'application/json'},body:'{"code":"LOON_AUTH_MISSING"}'}}; } catch (_) {}
}
$done(result);
