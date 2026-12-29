document.addEventListener('DOMContentLoaded', () => {
  const el = id => document.getElementById(id);
  const form = el('bookingForm'), dest = el('destinationSelect'), dates = el('dateInput');
  const preferred = el('preferredDate'), qty = el('participantsInput'), online = el('online');
  const retry = el('refreshTrips'), status = el('bookingStatus'), phone = el('phoneInput');
  const query = new URLSearchParams(location.search);
  const today = () => new Date(Date.now()+7*3600000).toISOString().slice(0,10);
  const pretty = day => new Date(day+'T12:00:00').toLocaleDateString('id-ID',{dateStyle:'long'});
  const value = id => el(id).value.trim();
  let catalog = [], trips = [], live = false, ready = false, loading = false;
  const current = () => catalog.find(d => String(d.id) === dest.value);
  const available = () => trips.filter(t => String(t.destinationId) === dest.value && t.remaining > 0 && t.date >= today());
  const trip = () => available().find(t => String(t.id) === dates.value);
  const day = () => trip()?.date || preferred.value;
  const estimate = () => formatIDR((current()?.price || 0)*Number(qty.value));
  function summary(){
    const d = current(), t = trip();
    qty.max = Math.min(100,t?.remaining || 100);
    online.hidden = !t || !getLoggedInUser();
    el('summaryDestName').textContent = d?.name || '—';
    el('summaryPricePerPerson').textContent = d ? formatIDR(d.price) : '—';
    el('summaryParticipants').textContent = qty.value+' orang';
    el('summaryTotalPrice').textContent = d ? estimate() : '—';
    el('availability').textContent = loading ? 'Mengecek jadwal. Anda tetap bisa mengajukan tanggal lewat WhatsApp.' :
      !live ? 'Katalog cadangan • Harga dan ketersediaan perlu dikonfirmasi admin. Pilih tanggal yang diinginkan.' :
      !ready ? 'Jadwal belum bisa diakses. Ajukan tanggal lewat WhatsApp agar admin mengecek kursi.' :
      !d ? 'Pilih destinasi untuk melihat jadwal dan harga.' :
      t ? 'Tersisa '+t.remaining+' kursi pada '+pretty(t.date)+'.' :
      available().length ? 'Pilih jadwal atau ajukan tanggal lain ke admin.' :
      'Belum ada jadwal dengan kursi tersedia. Ajukan tanggal ke admin untuk mencari alternatif.';
  }
  function changeDate(){
    const manual = !available().length || dates.value === 'other';
    dates.hidden = !available().length;
    dates.disabled = dates.hidden;
    preferred.hidden = preferred.disabled = !manual;
    preferred.required = manual;
    preferred.style.marginTop = manual && !dates.hidden ? '8px' : '';
    preferred.min = today();
    document.querySelector('label[for=dateInput],label[for=preferredDate]').setAttribute('for',manual?'preferredDate':'dateInput');
    summary();
  }
  function populate(selected){
    const list = available();
    dates.replaceChildren(new Option('Pilih jadwal',''));
    for(const t of list) dates.add(new Option(pretty(t.date)+' · '+t.remaining+' kursi',t.id));
    dates.add(new Option('Ajukan tanggal lain','other'));
    if(selected && Array.from(dates.options).some(o=>o.value===selected)) dates.value = selected;
    el('packageLink').hidden = !live || !ready || !current();
    el('packageLink').href = 'trip.html?id='+encodeURIComponent(dest.value);
    changeDate();
  }
  function catalogOptions(data){
    const choice = dest.value || query.get('destination');
    const previous = current()?.name;
    catalog = data;
    dest.replaceChildren(new Option('Pilih destinasi',''));
    for(const d of data) dest.add(new Option(d.name,d.id,false,
      String(d.id)===choice || d.name===choice || d.name===previous));
  }
  async function list(path){
    const r = await fetch((window.API_BASE_URL||'')+'/api/'+path,{signal:AbortSignal.timeout(7500)});
    if(!r.ok) throw Error();
    const data = await r.json();
    if(!Array.isArray(data)) throw Error();
    return data;
  }
  async function refresh(){
    loading = true;
    retry.hidden = true;
    summary();
    const [a,b] = await Promise.allSettled([list('destinations'),list('bookings/trips')]);
    const selected = dates.value || (preferred.value?'other':query.get('trip'));
    const items = a.value?.filter(d=>d?.id && d.name && Number(d.price)>0);
    live = !!items?.length;
    ready = b.status==='fulfilled';
    trips = live && ready ? b.value.filter(t=>t?.id && /^\d{4}-\d{2}-\d{2}$/.test(t.date)) : [];
    catalogOptions(live ? items : window.dummyDestinations);
    loading = false;
    retry.hidden = live && ready;
    populate(selected);
  }
  dest.onchange = () => populate('');
  dates.onchange = changeDate;
  preferred.onchange = qty.oninput = summary;
  retry.onclick = refresh;
  function validate(){
    const digits = phone.value.replace(/\D/g,'');
    phone.setCustomValidity(/^[+\d ()-]+$/.test(phone.value) && digits.length>=8 && digits.length<=15 ? '' : 'Masukkan nomor WhatsApp dengan 8–15 digit.');
    el('nameInput').setCustomValidity(value('nameInput')?'':'Isi nama lengkap.');
    preferred.min = today();
    return form.reportValidity();
  }
  phone.oninput = () => phone.setCustomValidity('');
  el('nameInput').oninput = () => el('nameInput').setCustomValidity('');
  form.addEventListener('input',()=>{status.replaceChildren(); el('waAlternative')?.remove();});
  function requestMessage(){
    return ticketMessage({
      customerName:value('nameInput'), email:value('emailInput'), phone:value('phoneInput'),
      destinationName:current()?.name, travelDate:day(), participants:qty.value,
      totalPrice:(current()?.price || 0)*Number(qty.value), notes:value('notesInput')
    });
  }
  el('helpAdmin').onclick = e => {
    e.preventDefault(); openTicketChat(requestMessage(), e.currentTarget);
  };
  form.onsubmit = e => {
    e.preventDefault();
    if(!validate()) return;
    openTicketChat(requestMessage(), form.querySelector('button[type=submit]'));
  };
  online.onclick = async () => {
    const t = trip();
    if(!t || !validate()) return;
    online.disabled = true;
    status.textContent = 'Menyimpan pesanan…';
    try {
      const r = await fetch((window.API_BASE_URL||'')+'/api/bookings',{method:'POST',signal:AbortSignal.timeout(15000),
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+localStorage.adventure_token},
        body:JSON.stringify({tripId:t.id,participants:Number(qty.value),totalPrice:current().price*Number(qty.value),
          customerName:value('nameInput'),email:value('emailInput'),phone:value('phoneInput'),notes:value('notesInput')})});
      if(r.status===401){
        online.hidden=true;
        status.innerHTML='Sesi berakhir. <a href="login.html">Masuk kembali</a> atau gunakan WhatsApp.';
        return;
      }
      const result = await r.json();
      if(r.ok && result.booking?.id) return location.assign('trip.html#b'+result.booking.id);
      if(r.status===400){
        status.textContent=result.message || 'Periksa data pemesanan.';
        await refresh();
        return;
      }
      throw Error();
    } catch {
      status.innerHTML='Status belum diketahui. Cek <a href="trip.html">Pesanan Saya</a> sebelum memesan lagi.';
    } finally { online.disabled=false; }
  };
  function answer(text){
    const d=current(), t=trip();
    if(/e-?tiket|riwayat|status|sudah pesan|kode qr/i.test(text)) return 'Untuk pesanan website, buka Pesanan Saya & Tiket setelah masuk. Setelah lunas, pilih Cetak / simpan PDF. Untuk pesanan WhatsApp, minta e-tiket di chat admin yang sama.';
    if(/bayar|transfer|lunas|qris/i.test(text)) return 'Tunggu konfirmasi kursi dan total dari admin. Untuk pesanan website, buka Pesanan Saya dan pilih Bayar via Midtrans jika tersedia. Setelah membayar, pilih Periksa pembayaran.';
    if(/harga|biaya|total|berapa/i.test(text)) return d ? d.name+' untuk '+qty.value+' orang diperkirakan '+estimate()+'. Harga per orang '+formatIDR(d.price)+'. Konfirmasikan harga akhir ke admin.' : 'Pilih destinasi dan jumlah peserta di formulir. Saya akan menghitung estimasi totalnya.';
    if(/jadwal|tanggal|kursi|kuota|berangkat/i.test(text)) return t ? d.name+' · '+pretty(t.date)+' tersisa '+t.remaining+' kursi. Ketersediaan bisa berubah.' : available().length ? available().slice(0,4).map(x=>pretty(x.date)+' · '+x.remaining+' kursi').join('; ')+'. Pilih tanggal di formulir.' : el('availability').textContent;
    if(/pesan|booking|tiket|halo|mulai/i.test(text)) return 'Isi nama, email, WhatsApp, destinasi, tanggal dan jumlah peserta. Pilih Pesan via WhatsApp, periksa rincian di chat admin, lalu tekan Kirim. Tunggu konfirmasi admin sebelum membayar.';
    return 'Saya bisa membantu soal harga, jadwal, pembayaran dan e-tiket. Untuk pertanyaan khusus, pilih Tanya admin di WhatsApp.';
  }
  function chat(text){
    const log=el('conversation');
    for(const [role,line] of [['mine',text],['bot',answer(text)]]){
      const bubble=document.createElement('p');
      bubble.className=role; bubble.textContent=line; log.append(bubble);
    }
    log.scrollTop=log.scrollHeight;
  }
  el('suggestions').onclick=e=>{if(e.target.matches('button')) chat(e.target.textContent)};
  el('ask').onsubmit=e=>{e.preventDefault();if(value('question')) chat(value('question'));e.target.reset()};
  catalogOptions(window.dummyDestinations);
  populate('');
  refresh();
});