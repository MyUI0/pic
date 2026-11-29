/* Heaizo automatic Telegram-signature login + temporary current-session check-in.
 * Credentials stay in local storage only; neither signature nor token is perpetual.
 */
(function () {
  'use strict';
  var BASE = 'https://chatclient.heaizo.com', PATH = '/user/login/fast/login';
  var KEY = 'heaizo_login_v3', SESSION_KEY = 'heaizo_current_session_v1', finished = false;
  function end() { if (!finished) { finished = true; if (typeof $request !== 'undefined') $done({}); else $done(); } }
  function notify(title, message) { $notification.post('Heaizo自动登录签到', title, message); }
  function parse(s) { try { return JSON.parse(s); } catch (_) { return null; } }
  function text(s) { return typeof s === 'string' && !/[\r\n]/.test(s) ? s : ''; }
  function status(r) { return Number(r && (r.status || r.statusCode)); }
  function ok(r) { return status(r) >= 200 && status(r) < 300; }
  function normalize(h) {
    var out = {};
    Object.keys(h || {}).forEach(function (k) { out[k.toLowerCase()] = text(h[k]); });
    return out;
  }
  function bodyValid(b) {
    return b && typeof b === 'object' && !Array.isArray(b) && text(b.accessToken) &&
      (typeof b.platId === 'string' || typeof b.platId === 'number') &&
      /^[A-Za-z0-9_-]+$/.test(String(b.platId));
  }
  function valid(s) {
    var b = s && parse(s.rawBody);
    return s && s.version === 3 && bodyValid(b) && String(b.platId) === s.platId &&
      s.headers && typeof s.headers === 'object' && typeof s.capturedAt === 'number';
  }
  function captureSession() {
    if (!/^https:\/\/chatclient\.heaizo\.com\/(?:user\/info\/detail|user\/activity\/signIn\/h5|chat\/daily\/task\/dailyTaskStatus|user\/activity\/userActivityList)(?:\?[^#]*)?$/.test($request.url || '') ||
        String($request.method).toUpperCase() !== 'POST' || typeof $response === 'undefined' || !ok($response)) return;
    var result = parse($response.body), h = normalize($request.headers);
    if (!result || result.code !== 1 || !h.token || !/^[A-Za-z0-9_-]+$/.test(h.platid || '')) return;
    if (h.origin && h.origin !== BASE) return;
    if (h.referer && !/^https:\/\/chatclient\.heaizo\.com\//.test(h.referer)) return;
    var captured = {};
    ['accept','accept-language','origin','referer','user-agent','cookie',
      'sec-fetch-dest','sec-fetch-mode','sec-fetch-site'].forEach(function (k) { if (h[k]) captured[k] = h[k]; });
    var previous = parse($persistentStore.read(SESSION_KEY));
    var snapshot = {version:1, token:h.token, platId:h.platid, headers:captured, capturedAt:Date.now()};
    if (!$persistentStore.write(JSON.stringify(snapshot), SESSION_KEY)) {
      notify('会话保存失败', '请检查 Loon 本地存储，再打开网站产生成功请求。'); return;
    }
    if (!validCurrent(previous)) notify('当前会话已捕获', '将优先使用当前会话签到；令牌失效时请打开网站刷新会话。');
  }
  function validCurrent(s) {
    return s && s.version === 1 && text(s.token) && typeof s.platId === 'string' &&
      /^[A-Za-z0-9_-]+$/.test(s.platId) && s.headers && typeof s.headers === 'object' &&
      typeof s.capturedAt === 'number';
  }
  function capture() {
    captureSession();
    if (!/^https:\/\/chatclient\.heaizo\.com\/user\/login\/fast\/login(?:\?[^#]*)?$/.test($request.url || '') ||
        String($request.method).toUpperCase() !== 'POST' || typeof $response === 'undefined' || !ok($response)) return;
    var result = parse($response.body), b = parse($request.body), h = normalize($request.headers);
    if (!result || result.code !== 1 || !result.data || !text(result.data.token) || !bodyValid(b)) return;
    var plat = String(b.platId);
    if (h.platid && h.platid !== plat) return;
    if (h.origin && h.origin !== BASE) return;
    if (h.referer && !/^https:\/\/chatclient\.heaizo\.com\//.test(h.referer)) return;
    var captured = {};
    ['accept','accept-language','content-type','origin','referer','user-agent','cookie',
      'sec-fetch-dest','sec-fetch-mode','sec-fetch-site'].forEach(function (k) { if (h[k]) captured[k] = h[k]; });
    var snapshot = {version:3, rawBody:$request.body, platId:plat, headers:captured,
      token:result.data.token, capturedAt:Date.now(), loginTimestamp:Object.prototype.hasOwnProperty.call(h, 'x-timestamp')};
    // Never merge with old-account cookies, tokens, or legacy partial payloads.
    if (!$persistentStore.write(JSON.stringify(snapshot), KEY)) {
      notify('保存失败', '请检查 Loon 本地存储后重新从 Telegram 打开。'); return;
    }
    notify('自动登录凭证已更新', '已保存成功登录的完整请求；签名被拒绝时仍需从 Telegram 重新打开。');
  }
  try {
    if (typeof $request !== 'undefined') {
      try { capture(); } catch (_) { notify('捕获失败', '请重新从 Telegram 打开并完成登录。'); }
      end(); return;
    }
    var currentRaw = $persistentStore.read(SESSION_KEY), active = parse(currentRaw);
    if (validCurrent(active)) {
      var currentHeaders = normalize(active.headers);
      currentHeaders.platid = active.platId;
      currentHeaders.token = active.token;
      currentHeaders['x-timestamp'] = String(Date.now());
      $httpClient.post({'auto-redirect':false, url:BASE + '/user/activity/signIn/h5', headers:currentHeaders, body:'', timeout:10000},
        function (err, r, data) {
          try {
            var res = parse(data);
            var detail = failure(err, r, res, res && typeof res.data === 'number' && isFinite(res.data));
            if (!err && ok(r) && res && res.code === 0 && typeof res.msg === 'string' && /已签到|重复/.test(res.msg))
              notify('今日已签到', '无需重复操作。');
            else if (detail) {
              var auth = !err && ((status(r) === 401 || status(r) === 403) ||
                (ok(r) && res && (res.code === 401 || (res.code === 400 &&
                (res.msg === '登录令牌已过期' || res.msg === '无效的登录令牌')))));
              notify('当前会话签到未确认', detail + (auth ? ' 请打开网站产生成功请求以更新会话；不会尝试身份未关联的旧登录。' : ''));
            } else notify('签到成功', '今日获得 ' + res.data + ' 积分');
          } catch (_) { notify('签到未确认', 'category=processing；处理响应失败，未重复请求。'); }
          finally { end(); }
        });
      return;
    }
    if (currentRaw && !validCurrent(active)) {
      notify('当前会话不可用', '请打开网站产生成功请求以重新捕获；不会尝试身份未关联的旧登录。');
      end(); return;
    }
    var original = $persistentStore.read(KEY), session = parse(original);
    if (!valid(session)) {
      notify('需要捕获会话或登录', '请开启捕获，在已登录网站产生成功请求；或从 Telegram 打开并完成登录。旧版部分字段不会混合迁移。');
      end(); return;
    }
    // Legacy lock/cooldown flags are ignored; never discard the captured body/token.
    delete session.blocked; delete session.retryAfter;
    function current() { return $persistentStore.read(KEY) === original && $persistentStore.read(SESSION_KEY) === currentRaw; }
    function save() {
      if (!current()) return false;
      var next = JSON.stringify(session);
      if (!$persistentStore.write(next, KEY)) return false;
      original = next; return true;
    }
    function headers(sign) {
      var h = normalize(session.headers);
      h.accept = h.accept || 'application/json, text/plain, */*';
      h.origin = h.origin || BASE;
      h.referer = h.referer || BASE + '/NewHome?platId=' + encodeURIComponent(session.platId);
      h.platid = session.platId;
      delete h['x-timestamp'];
      if (sign || session.loginTimestamp === true) h['x-timestamp'] = String(Date.now());
      if (sign) { delete h['content-type']; h.token = session.token; }
      else h['content-type'] = h['content-type'] || 'application/json;charset=UTF-8';
      return h;
    }
    function numericCode(value, min, max) {
      if (typeof value !== 'number' && typeof value !== 'string') return '';
      if (!/^\d{1,6}$/.test(String(value))) return '';
      var n = Number(value);
      return n >= min && n <= max ? String(n) : '';
    }
    function failure(err, r, res, successShape) {
      var http = numericCode(r && (r.status || r.statusCode), 100, 599);
      var biz = numericCode(res && res.code, 0, 999999);
      var category = err ? 'network' : !http ? 'invalid-response' : !ok(r) ? 'http' :
        !res || typeof res !== 'object' || Array.isArray(res) || !biz ? 'invalid-response' :
        res.code !== 1 ? 'business' : !successShape ? 'invalid-response' : '';
      if (category === 'business' && biz === '400') {
        if (res.msg === '登录令牌已过期') category = 'expired';
        else if (res.msg === '无效的登录令牌') category = 'invalid-credential';
      }
      return category ? 'category=' + category + (http ? ' HTTP=' + http : '') +
        (biz ? ' business=' + biz : '') + '；本次不重试，请在网站核实。' : '';
    }
    function signIn() {
      if (!current()) { notify('账号配置已变化', '取消本次签到，避免使用迟到的登录结果。'); end(); return; }
      $httpClient.post({'auto-redirect':false, url:BASE + '/user/activity/signIn/h5', headers:headers(true), body:'', timeout:10000},
        function (err, r, data) {
          try {
            var res = parse(data);
            var detail = failure(err, r, res, res && typeof res.data === 'number' && isFinite(res.data));
            if (!err && ok(r) && res && res.code === 0 && typeof res.msg === 'string' && /已签到|重复/.test(res.msg))
              notify('今日已签到', '无需重复操作。');
            else if (detail) notify('签到未确认', detail);
            else notify('签到成功', '今日获得 ' + res.data + ' 积分');
          } catch (_) { notify('签到未确认', 'category=processing；处理响应失败，未重复请求。'); }
          finally { end(); }
        });
    }
    // At most one login and one sign-in per invocation; no persistent retry gate.
    $httpClient.post({'auto-redirect':false, url:BASE + PATH, headers:headers(false), body:session.rawBody, timeout:15000},
      function (err, r, data) {
        try {
          if (!current()) { notify('账号配置已变化', '忽略迟到的登录结果，不执行签到。'); end(); return; }
          var res = parse(data);
          var detail = failure(err, r, res, res && res.data && text(res.data.token));
          if (detail) { notify('自动登录未确认', detail); end(); return; }
          session.token = res.data.token;
          if (!save()) { notify('保存失败或账号已变化', '未执行签到，请重新捕获登录。'); end(); return; }
          signIn();
        } catch (_) { notify('登录处理失败', 'category=processing；未输出原始错误，未重复请求。'); end(); }
      });
  } catch (_) { notify('运行失败', 'category=processing；本地配置或请求异常，未输出原始错误详情。'); end(); }
})();
