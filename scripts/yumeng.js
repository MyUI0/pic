// Loon · Meter entry 1.0
(function () {
  if ($request.method !== 'GET' || $request.url !== 'http://my-meter.invalid/') {
    $done({});
    return;
  }
  var page = '<!doctype html><html lang="zh-CN"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>萌友水电</title>' +
    '<style>body{font:16px -apple-system,sans-serif;color:#e1fff7;background:#102839;margin:14vh 8vw}small{color:#79e6bf}p{line-height:1.7;color:#bdd0d9}a{display:inline-block;margin-top:16px;border-radius:16px;background:#79e6bf;color:#102839;padding:14px 22px;text-decoration:none;font-weight:600}</style>' +
    '<small>●　远程脚本已加载　·　1.0</small><h1>萌友水电</h1><p>请确认 Scriptable 中的脚本名称为 Meter。登录和水电查询都在组件内完成。</p>' +
    '<a href="scriptable:///run?scriptName=Meter">打开水电组件 ↗</a></html>';
  $done({response:{status:200,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'},body:page}});
})();
