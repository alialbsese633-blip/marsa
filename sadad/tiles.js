/* فحص الماء والكهرباء بقوالب بدل الخطوات: البناية ← قوالبها ← كل قالب بشاشته، والتنقل حر بأي ترتيب.
   يُحمَّل بعد كود الصفحة ويستبدل showStep فقط؛ منطق الفحص والفواتير كما هو. */
(function(){
var L=window.LANG||'ar';
var X={ar:{back:'→ رجوع',pick:'اختر البناية',acc:' حساب',never:'لم يُفحص بعد',scan:'فحص ONEIC',scanS:'اضغط لبدء الفحص',run:'الفحص يعمل الآن',read:function(a,b){return 'قُرئ '+a+' من '+b},st:'الحالة والمسؤولية',stS:function(a,b){return 'معبّأ '+a+' من '+b},inv:'الفواتير',invS:function(a,b){return 'مرفق '+a+' من '+b},res:'النتائج والتصدير',ok:'كل الحسابات سليمة',bad:function(n){return n+' تحتاج مراجعة'},old:'الفحوصات السابقة',oldS:function(n){return n+' فحص محفوظ'},busy:'يوجد فحص يعمل الآن في ',tbl:'عرض كجدول',cards:'عرض كمربعات',all:'الكل',badF:'فيها مشكلة',okF:'سليمة',wnF:'ناقصة'},
en:{back:'← Back',pick:'Choose the building',acc:' accounts',never:'Not checked yet',scan:'ONEIC check',scanS:'Tap to start the check',run:'Check is running',read:function(a,b){return 'Read '+a+' of '+b},st:'Status and payer',stS:function(a,b){return 'Filled '+a+' of '+b},inv:'Invoices',invS:function(a,b){return 'Attached '+a+' of '+b},res:'Results and export',ok:'All accounts are fine',bad:function(n){return n+' to review'},old:'Previous checks',oldS:function(n){return n+' saved'},busy:'A check is running in ',tbl:'Show as table',cards:'Show as cards',all:'All',badF:'Problem',okF:'Fine',wnF:'Incomplete'},
bn:{back:'← পেছনে',pick:'ভবন বাছাই করুন',acc:'টি অ্যাকাউন্ট',never:'এখনো যাচাই হয়নি',scan:'ONEIC যাচাই',scanS:'যাচাই শুরু করতে চাপুন',run:'যাচাই চলছে',read:function(a,b){return b+'টির মধ্যে '+a+'টি পড়া হয়েছে'},st:'অবস্থা ও দায়িত্ব',stS:function(a,b){return b+'টির মধ্যে '+a+'টি পূরণ'},inv:'ইনভয়েস',invS:function(a,b){return b+'টির মধ্যে '+a+'টি যুক্ত'},res:'ফলাফল ও এক্সপোর্ট',ok:'সব অ্যাকাউন্ট ঠিক আছে',bad:function(n){return n+'টি দেখা দরকার'},old:'আগের যাচাই',oldS:function(n){return n+'টি সংরক্ষিত'},busy:'এখন যাচাই চলছে: ',tbl:'টেবিল আকারে দেখুন',cards:'ঘর আকারে দেখুন',all:'সব',badF:'সমস্যা',okF:'ঠিক আছে',wnF:'অসম্পূর্ণ'}}[L];
var IC={b:'<path d="M5 21V4.5L13 3v18M13 8h6v13M3 21h18M8 8h2M8 12h2M8 16h2M16 12h.5M16 16h.5"/>',2:'<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10"/>',1:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.6-4 3.500-6 7-6s6.400 2 7 6"/>',3:'<path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5"/>',4:'<path d="M4 5h16v14H4zM4 10h16M4 14.500h16M10 5v14"/>',0:'<path d="M4 12a8 8 0 1 0 2.500-5.800M4 4v4h4M12 8v4.500l3 2"/>'};
var LIST=typeof BRANCHES!=='undefined'?function(){return BRANCHES}:function(){return EBRANCHES};
var steps=document.querySelectorAll('.step'),hd=document.querySelector('header'),h1=hd.querySelector('h1'),TITLE=tt(h1.getAttribute('data-i')),view='home',FL='all',asTable=false;
['stbar','nav'].forEach(function(i){var e=$(i);if(e)e.style.display='none'});
h1.removeAttribute('data-i');h1.id='ttl';document.body.style.paddingBottom='0';
var bk=document.createElement('button');bk.id='back';bk.className='s g';bk.textContent=X.back;hd.prepend(bk);
var box=document.createElement('div');box.className='menu';var g=document.createElement('div');g.className='tiles';box.append(g);steps[0].before(box);
$('br').style.display='none';
function tile(ic,t,sub,cls,fn){var e=document.createElement('button');e.className='tile '+(cls||'');e.innerHTML='<span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true">'+IC[ic]+'</svg></span><span><b></b><br><small></small></span>';
 e.querySelector('b').textContent=t;e.querySelector('small').textContent=sub||'';e.onclick=fn;return e}
function on(i){var e=$(i);return !!e&&e.style.display!=='none'}
function running(){return on('stop')||on('astop')}
/* حالة الصف من لون خانة المستحق في جدول النتائج، فتبقى قاعدة الحكم في مكان واحد */
function rows(){return [].slice.call($('tb').rows,1).map(function(r){var c=r.cells[2]?r.cells[2].className:'';return{r:r,c:/bad/.test(c)?'bad':/ok/.test(c)?'ok':'wn'}})}
function draw(){g.innerHTML='';
 if(view==='home'){if($('allc')){var tot=LIST().reduce(function(a,b){return a+b.rows.length},0);g.append(tile(2,$('aT').textContent,on('astop')?X.run:tot+X.acc+' · Excel','big hot',function(){if(on('stop')){alert(X.busy+B.name);return}showStep(5)}))}
  LIST().forEach(function(b,i){var last=null;try{var P=PFX+'r_'+b.name,m=JSON.parse(lsGet(P)||'null');if(m&&m.list.length){var x=m.list[m.list.length-1],d=JSON.parse(lsGet(PFX+b.name+'_'+x.id)||'null');if(d&&d.res&&Object.keys(d.res).length)last=x.name}}catch(e){}
   g.append(tile('b',b.name,b.rows.length+X.acc+' · '+(last||X.never),'',function(){
    if(on('astop')){alert(X.busy+$('aT').textContent);return}if(running()&&b!==B){alert(X.busy+B.name);return}
    if(b!==B||!running()){$('br').value=i;$('br').onchange()}showStep('menu')}))});return}
 if(!B)return;var u=uniq(),n=u.filter(function(a){return S.res[a]}).length,iv=u.filter(function(a){return S.inv[a]}).length,R=rows(),bad=n?R.filter(function(x){return x.c==='bad'}).length:0,
  f=B.rows.filter(function(r){return (S.st[key(r)]||{}).resp}).length,run=running();
 g.append(tile(2,run?X.run:X.scan,n?X.read(n,u.length):X.scanS,'big'+(run||!n?' hot':''),function(){showStep(2)}));
 g.append(tile(4,X.res,!n&&!iv?X.never:bad?X.bad(bad):X.read(n,u.length),bad?'warn':'',function(){showStep(4)}));
 g.append(tile(3,X.inv,X.invS(iv,u.length),'',function(){showStep(3)}));
 g.append(tile(1,X.st,X.stS(f,B.rows.length),'',function(){showStep(1)}));
 g.append(tile(0,X.old,X.oldS(M.list.length),'',function(){showStep(0)}))}
var NAME=[X.old,X.st,X.scan,X.inv,X.res];
window.showStep=function(n){view=n;cur=typeof n==='number'?n:-1;
 steps.forEach(function(e,i){e.classList.toggle('on',i===n)});box.style.display=cur<0?'':'none';
 h1.textContent=n==='home'?TITLE:n==='menu'?B.name:n===5?$('aT').textContent:NAME[n];if(n===5)drawAll();
 if(n!=='home'){var s=document.createElement('small');s.textContent=n==='menu'||n===5?TITLE:B.name;h1.append(s)}
 bk.style.display=n==='home'?'none':'';if(cur<0)draw();window.scrollTo(0,0)};
bk.onclick=function(){showStep(view==='menu'||view===5?'home':'menu')};
/* النتائج كمربعات ملوّنة، والضغط على المربع يظهر باقي التفاصيل */
var wrap=$('tb').parentNode,bar=document.createElement('div'),cg=document.createElement('div');bar.className='fl';cg.className='units';wrap.before(bar,cg);
function cards(){var H=[].map.call($('tb').rows[0]?$('tb').rows[0].cells:[],function(c){return c.textContent}),R=rows();bar.innerHTML='';cg.innerHTML='';
 [['all',X.all,R.length]].concat([['bad',X.badF],['wn',X.wnF],['ok',X.okF]].map(function(x){return x.concat(R.filter(function(r){return r.c===x[0]}).length)})).forEach(function(x){if(x[0]!=='all'&&!x[2])return;var b=document.createElement('button');b.textContent=x[1]+' ('+x[2]+')';b.className=FL===x[0]&&!asTable?'on':'';b.onclick=function(){FL=x[0];asTable=false;cards()};bar.append(b)});
 var tg=document.createElement('button');tg.textContent=asTable?X.cards:X.tbl;tg.onclick=function(){asTable=!asTable;cards()};bar.append(tg);
 wrap.style.display=asTable?'':'none';cg.style.display=asTable?'none':'';if(asTable)return;
 if(FL!=='all'&&!R.some(function(r){return r.c===FL}))FL='all';
 R.forEach(function(x){if(FL!=='all'&&x.c!==FL)return;var c=[].map.call(x.r.cells,function(k){return k.textContent}),e=document.createElement('button');e.className='unit '+x.c;
  function add(t,k,l){var s=document.createElement(t);if(l){var i=document.createElement('i');i.textContent=l;s.append(i,' ')}s.append(k||'—');if(t==='strong')s.dir='ltr';e.append(s)}
  add('b',c[0]);add('strong',c[2]);add('small',c[3],H[3]);var d=c.length-1;add('small',c[d===6?5:4],H[d===6?5:4]);
  e.onclick=function(){if(e.classList.toggle('open')){for(var k=1;k<=d;k++)if(k!==2&&k!==3&&k!==(d===6?5:4)&&c[k])add('small',c[k],H[k])}else while(e.children.length>4)e.lastChild.remove()};cg.append(e)})}
var r0=window.render;window.render=function(){r0();cards();if(view==='menu')draw()};
new MutationObserver(function(){if(cur<0)draw()}).observe($('stop'),{attributes:true,attributeFilter:['style']});
if(B)cards();showStep('home');
})();
