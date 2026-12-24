/* رمز دخول موحّد لموظفي نسائم صلالة (حاجز بسيط وليس تشفيراً) */
(function(){
var H=3902658605519374;
function h(str){var h1=0xdeadbeef,h2=0x41c6ce57;for(var i=0,ch;i<str.length;i++){ch=str.charCodeAt(i);h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677)}
h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);return 4294967296*(2097151&h2)+(h1>>>0)}
function ok(){try{return localStorage.getItem('sadad_ok')==='1'}catch(e){return false}}
if(ok())return;
var T=function(k,f){return window.tt?window.tt(k):f};
var d=document.createElement('div');
d.style.cssText='position:fixed;inset:0;z-index:99999;background:linear-gradient(155deg,#123b3e,#1d5a5d 60%,#287070);display:flex;align-items:center;justify-content:center;padding:20px;font-family:Plex Ar,Tahoma,system-ui,sans-serif;flex-direction:column;gap:18px;direction:'+(window.LANG&&window.LANG!=='ar'?'ltr':'rtl')+'';
d.innerHTML='<img src="icons/mark-white.png" alt="" style="width:64px"><div style="background:#fff;border-radius:20px;box-shadow:0 16px 40px rgba(0,0,0,.25);padding:24px;width:100%;max-width:340px;text-align:center"><h2 style="margin:0 0 6px;color:#16474a;font-size:26px">'+T('gate_title','سداد')+'</h2><p style="margin:0 0 14px;color:#6b7f86;font-size:14px">'+T('gate_prompt','أدخل رمز الموظفين للدخول')+'</p><input id="gc" type="password" autocomplete="off" style="width:100%;padding:12px;font-size:18px;text-align:center;border:1px solid #cfd9dc;border-radius:12px;direction:ltr"><div id="ge" style="color:#c0392b;font-size:13px;min-height:20px;margin:8px 0"></div><button id="gb" style="width:100%;padding:12px;font-size:16px;border:0;border-radius:10px;background:#16474a;font-weight:700;color:#fff">'+T('gate_btn','دخول')+'</button></div>';
function mount(){document.body.appendChild(d);var by=window.SADAD_BY&&SADAD_BY();if(by){by.style.cssText='color:rgba(255,255,255,.85);padding:0';by.querySelector('b').style.color='#fff';d.append(by)}
 function go(){var v=document.getElementById('gc').value.trim();if(h(v)===H){try{localStorage.setItem('sadad_ok','1')}catch(e){}d.remove()}else{document.getElementById('ge').textContent=T('gate_err','الرمز غير صحيح')}}
 document.getElementById('gb').onclick=go;document.getElementById('gc').onkeydown=function(e){if(e.key==='Enter')go()}}
if(document.body)mount();else document.addEventListener('DOMContentLoaded',mount);
})();
