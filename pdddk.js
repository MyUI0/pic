// Loon · 拼多多百亿补贴打卡。原逻辑 ZenmoFeiShi/Qx pdddk.js v1.0.0
// https://github.com/ZenmoFeiShi/Qx/blob/2d74749ffced46f25196dafe82f0568abadff48f/pdddk.js
const key = 'pdddk.loon.v1';
const origin = 'https://m.pinduoduo.net';
const page = origin + '/tandy_vase.html?__rp_name=xbrand_points_landing&_pdd_fs=1&_pdd_tc=ffffff&_pdd_sbs=1&access_from=home&anchor_module=point_sign_module';
const hint = '请登录拼多多并打开百亿补贴会员打卡页';
const notify = (title, text = '') => $notification.post('拼多多打卡', title, text);

function captureEnabled() {
  if (typeof $argument === 'object' && $argument !== null) {
    return $argument.capture !== false && String($argument.capture).toLowerCase() !== 'false';
  }
  if (typeof $argument === 'string' && /(?:^|&)capture=(?:false|0)(?:&|$)/i.test($argument)) return false;
  return true;
}

function capture(req, raw) {
  if (!/^https:\/\/(m\.pinduoduo\.net\/|api\.pinduoduo\.com\/api\/|mobile\.yangkeduo\.com\/)/.test(req.url)) return;
  const h = Object.create(null), c = Object.create(null);
  for (const [k, v] of Object.entries(req.headers || {})) {
    if (typeof v === 'string' && !/[\r\n]/.test(v)) h[k.toLowerCase()] = v.trim();
  }
  for (const part of (h.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) c[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  const match = req.url.match(/[?&]pdduid=([1-9]\d*)(?:&|$)/);
  const uid = match ? match[1] : (/^[1-9]\d*$/.test(c.pdd_user_id) ? c.pdd_user_id : '');
  const token = h.accesstoken || c.PDDAccessToken;
  if (match && c.pdd_user_id && c.pdd_user_id !== '0' && uid !== c.pdd_user_id) return;
  if (h.accesstoken && c.PDDAccessToken && h.accesstoken !== c.PDDAccessToken) return;
  let s = JSON.parse(raw);
  const ready = s.uid && s.token;
  const changed = (uid && s.uid && uid !== s.uid) || (token && s.token && token !== s.token);
  if (changed) s = {};
  if (uid) s.uid = uid;
  if (token) s.token = token;
  if (c.pdd_user_uin) s.uin = c.pdd_user_uin;
  if ((h['anti-token'] || '').length >= 20) s.anti = h['anti-token'];
  if (!req.url.startsWith('https://api.') && /iPhone|iPad|Android/i.test(h['user-agent'])) s.ua = h['user-agent'];
  if (req.url.startsWith(origin + '/')) {
    for (const k of ['_nano_fp', 'api_uid', 'webp', 'pdd_vds', 'pdd_vds_id']) if (c[k]) s[k] = c[k];
  }
  const next = JSON.stringify(s);
  if (next === raw) return;
  if (!$persistentStore.write(next, key)) return notify('凭证保存失败');
  if (s.uid && s.token && (!ready || changed)) notify('登录凭证已保存', '可手动运行每日打卡任务验证');
}

function post(s, sign = false) {
  const cookies = { PDDAccessToken: s.token, pdd_user_id: s.uid, pdd_user_uin: s.uin };
  for (const k of ['_nano_fp', 'api_uid', 'webp', 'pdd_vds', 'pdd_vds_id']) cookies[k] = s[k];
  const headers = {
    Accept: 'application/json, text/plain, */*', 'Accept-Language': 'zh-CN,zh-Hans;q=0.9',
    'Content-Type': 'application/json;charset=UTF-8', Origin: origin, Referer: page, 'p-mode': '1',
    'User-Agent': s.ua || 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Model/iPhone15,3 phh_ios_version/8.35.0 phh_ios_build/202612071710 pversion/0',
    Cookie: Object.keys(cookies).filter(k => cookies[k]).map(k => k + '=' + cookies[k]).join('; ')
  };
  if (s.anti) headers['anti-token'] = s.anti;
  return new Promise((resolve, reject) => {
    $httpClient.post({
      url: origin + '/proxy/api/api/brand-burberry/bybt_point/' + (sign ? 'manual_sign' : 'index') + '?pdduid=' + encodeURIComponent(s.uid),
      headers, timeout: 20000, 'auto-redirect': false, 'auto-cookie': false,
      body: JSON.stringify(sign ? { is_draw: false, isPostRisk: true } : { access_from: 'home', isPostRisk: true })
    }, (err, res, data) => {
      if (err || !res) return reject('网络请求失败');
      let j;
      try { j = JSON.parse(data); } catch (_) {}
      const code = Number(j && (j.error_code ?? j.errorCode));
      const msg = j && (j.error_msg || j.errorMsg || j.message || j.toast);
      if (res.status === 401 || [40001, 40003, 43058].includes(code)) return reject('凭证失效');
      if (res.status < 200 || res.status >= 300 || !j || j.success === false || (code && j.success !== true)) {
        if ([54001, 54002, 54003, 43042, 10018].includes(code) || /风控|验证|拦截|频繁|异常|anti/i.test(msg)) return reject('打卡被风控');
        if (sign && /已打卡|已签|重复/.test(msg)) return reject('今日已打卡');
        return reject('请求失败 ' + (code || 'HTTP ' + res.status));
      }
      resolve(j);
    });
  });
}

function analyze(j) {
  const r = j.result || j.data || {}, b = r.signIn || r.sign_in || {};
  const list = b.sevenSignItemList || b.seven_sign_item_list || [];
  const items = Array.isArray(list) ? list.filter(Boolean) : [];
  const state = v => /^\d+$/.test(String(v)) ? Number(v) : -1;
  const today = items.find(i => i.todayItem === true || i.today_item === true) || items.find(i => [0, 3].includes(state(i.status)));
  const status = state(today ? today.status : b.signBtnStatus ?? b.sign_btn_status);
  const draw = today && [true, 1, '1', 'true'].includes(today.isDraw ?? today.is_draw);
  const signed = today ? [1, 3].includes(status) : status > 0;
  const num = v => v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
  return { draw, signed, can: status === 0, point: num(r.point ?? r.userPoint), days: num(b.signInStatus ?? b.sign_in_status) };
}

function summary(info, old) {
  const lines = [];
  if (info.point !== null) {
    const delta = old && old.point !== null ? info.point - old.point : 0;
    lines.push('积分：' + (delta ? old.point + ' → ' + info.point + '（' + (delta > 0 ? '+' : '') + delta + '）' : info.point));
  }
  if (info.days !== null) lines.push('连续打卡：' + info.days + ' 天');
  return lines.join('\n');
}

async function run() {
  const raw = $persistentStore.read(key) || '{}';
  if (typeof $request !== 'undefined' && $request) {
    if (!captureEnabled()) return $done({});
    return capture($request, raw);
  }
  const s = JSON.parse(raw);
  if (!s.uid || !s.token) return notify('登录凭证缺失或不完整', hint);
  const before = analyze(await post(s));
  if (before.draw) return notify('抽奖日，已跳过', summary(before));
  if (before.signed) return notify('今日已打卡', summary(before));
  if (!before.can) return notify('今日暂不可打卡', summary(before));
  const current = JSON.parse($persistentStore.read(key) || '{}');
  if (current.uid !== s.uid || current.token !== s.token) return notify('凭证变化，已停止', hint);
  const result = await post(s, true);
  if (typeof setTimeout === 'function') await new Promise(resolve => setTimeout(resolve, 1000));
  let after;
  try { after = analyze(await post(s)); } catch (_) {}
  if (after && after.signed) return notify('打卡成功', summary(after, before));
  notify(result.success === true ? '已提交，未确认打卡状态' : '打卡结果未知', '请在打卡页核实');
}

run().catch(e => notify(typeof e === 'string' ? e : '脚本运行异常', e === '凭证失效' ? hint : ''))
  .then(() => $done({}), () => $done({}));
