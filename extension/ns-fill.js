/* مرسى × نت سويت: يعبّئ نموذج «حجز» الجديد من الرابط القادم من مركز الاتصال.
   لا يحفظ أبداً. الموظف يراجع ثم يضغط Save بنفسه. */
(() => {
  const m = location.hash.match(/marsa=([A-Za-z0-9_-]+)/);
  if (!m) return;
  let P;
  try { P = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { return; }
  const okDate = d => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(d), okNum = n => Number.isFinite(+n) && +n > 0;
  if (!okDate(P.s) || !okDate(P.e) || !okNum(P.loc) || !okNum(P.it) || !okNum(P.q) || !okNum(P.r)) return;
  history.replaceState(null, '', location.pathname + location.search); /* إعادة التحميل لا تعيد التعبئة */

  const box = document.createElement('div');
  box.dir = 'rtl';
  box.style.cssText = 'position:fixed;z-index:99999;left:16px;bottom:16px;max-width:360px;padding:14px 18px;border-radius:10px;font:600 15px/1.6 Tahoma,sans-serif;color:#fff;background:#16474A;box-shadow:0 10px 30px rgba(0,0,0,.3)';
  const say = (t, bad) => { box.textContent = t; box.style.background = bad ? '#A32D22' : '#16474A'; if (!box.isConnected) document.body.append(box); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (f()) return true; } catch (e) {} await wait(150); } return false; };

  (async () => {
    say('مرسى: جارٍ تعبئة الحجز…');
    if (!await until(() => typeof nlapiSetFieldValue === 'function' && nlapiGetFieldValue('startdate'), 25000)) return say('مرسى: لم يكتمل تحميل النموذج. حدّث الصفحة أو عبّئه يدوياً.', true);
    await wait(1200);
    try {
      const line = f => nlapiGetLineItemValue('item', f, 1);
      /* النهاية قبل البداية، وإلا يرفض النموذج التاريخ */
      nlapiSetFieldValue('enddate', P.e, true, true);
      nlapiSetFieldValue('startdate', P.s, true, true);
      nlapiSetFieldValue('location', String(P.loc), false, true);
      if (P.id) nlapiSetFieldValue('custbody_ns_id_passport_num', String(P.id), false, true);
      if (P.nat) nlapiSetFieldValue('custbody_ns_res_cust_nationality', String(P.nat), false, true);
      if (P.g) nlapiSetFieldValue('custbody_roommates_reservation', String(P.g), false, true);
      nlapiSelectNewLineItem('item');
      nlapiSetCurrentLineItemValue('item', 'item', String(P.it), true, true);
      await until(() => nlapiGetCurrentLineItemValue('item', 'location'), 8000);
      nlapiSetCurrentLineItemValue('item', 'quantity', String(P.q), true, true);
      nlapiSetCurrentLineItemValue('item', 'rate', String(P.r), true, true);
      await wait(400);
      nlapiCommitLineItem('item');
      await wait(400);
      const good = String(line('item')) === String(P.it) && Math.abs(+line('amount') - P.q * P.r) < 0.02 && nlapiGetFieldValue('startdate') === P.s && nlapiGetFieldValue('enddate') === P.e;
      if (!good) return say('مرسى: التعبئة لم تكتمل. راجع التواريخ والشقة والسعر قبل الحفظ.', true);
      say('مرسى: الحجز جاهز، الشقة ' + (P.u || '') + '، المجموع ' + nlapiGetFieldValue('total') + ' ر.ع. راجعه ثم اضغط Save.');
      scrollTo(0, 0);
    } catch (e) { say('مرسى: توقفت التعبئة. أكمل النموذج يدوياً.', true); }
  })();
})();
