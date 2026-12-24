/* عناصر الهوية المشتركة: الشعار، زر الرئيسية، وتوقيع علي البسيسي أسفل كل صفحة */
(function(){
var L=window.LANG||(function(){try{return localStorage.getItem('sadad_lang')||localStorage.getItem('onic_lang')||'ar'}catch(e){return 'ar'}})();
window.SADAD_BY=function(){var t={ar:['نسائم صلالة للشقق المفروشة','أُعدّ وصُمّم وأُدير بواسطة ','علي البسيسي'],en:['Nassayem Salalah Furnished Apartments','Prepared, designed and managed by ','Ali Al Busaisi'],bn:['Nassayem Salalah Furnished Apartments','প্রস্তুত, নকশা ও পরিচালনা: ','Ali Al Busaisi']}[L]||null;
 var f=document.createElement('div');f.className='by';f.append(t[0],document.createElement('br'),t[1]);var b=document.createElement('b');b.textContent=t[2];f.append(b);return f};
var h=document.querySelector('header');if(!h)return;
function mark(c){var i=document.createElement('img');i.src='icons/mark-white.png';i.alt='';i.className=c;return i}
if(h.classList.contains('hero')){h.prepend(mark('bgm'),mark('mk'))}
else{var b=h.querySelector('.brand img');if(b)b.src='icons/mark-white.png';else{var t=h.querySelector('h1');h.insertBefore(mark('mk'),t)}}
[].forEach.call(h.querySelectorAll('a[data-i=home]'),function(a){a.removeAttribute('data-i');a.className='hm';a.setAttribute('aria-label',window.tt?tt('home'):'الرئيسية');a.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.500 12 4.500l8 7M6.500 9.500V20h11V9.500M10 20v-5.500h4V20"/></svg>'});
document.body.append(window.SADAD_BY());
})();
