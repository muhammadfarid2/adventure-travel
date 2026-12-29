const page=document.querySelector('#page');
const params=new URLSearchParams(location.search);
const escapeText=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const money=n=>'Rp'+Number(n).toLocaleString('id-ID');
const dateLabel=d=>new Date(d+'T12:00:00').toLocaleDateString('id-ID',{dateStyle:'long'});
const fields={meeting:'Titik kumpul dan waktu',itinerary:'Rencana perjalanan',included:'Termasuk harga',excluded:'Biaya tambahan',gear:'Perlengkapan dan tingkat kesulitan',policy:'Ketentuan pembatalan'};
async function api(path,body){
  const res=await fetch(window.API_BASE_URL+'/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+localStorage.adventure_token},body:JSON.stringify(body)});
  if(res.status===401) throw Error('Silakan masuk kembali untuk melanjutkan.');
  const data=await res.json();
  if(!res.ok) throw Error(data.message);
  return data;
}
async function render(){
  if(params.has('id')||params.has('admin')){
    const [dest,trips]=await Promise.all([api('destinations'),params.has('admin')?api('bookings/trips'):api('bookings/trips').catch(()=>[])]);
    const find=id=>dest.find(d=>d.id===id);
    if(params.has('admin')){
      const messages=await api('bookings/contact');
      page.innerHTML=`<a href="admin.html">← Dashboard admin</a><h1>Kelola perjalanan</h1>
      <article><h2>Jadwal aktif</h2>${trips.map(t=>`<p>${escapeText(find(t.destinationId)?.name)} · ${dateLabel(t.date)} · Sisa ${t.remaining}/${t.capacity}</p>`).join('')||'Belum ada jadwal.'}</article>
      <details><summary>＋ Tambah jadwal dan rincian paket</summary><form id="schedule">
      <label>Destinasi<select name="destinationId" required>${dest.map(d=>`<option value="${d.id}">${escapeText(d.name)}</option>`).join('')}</select></label>
      <label>Tanggal<input type="date" name="date" required></label><label>Kuota<input name="capacity" type="number" min="1" max="10000" required></label>
      ${Object.entries(fields).map(([k,v])=>`<label>${v}<textarea name="${k}" maxlength="2000" required></textarea></label>`).join('')}
      <button>Terbitkan jadwal</button></form></details>
      <form id="verify"><label>Verifikasi tiket<input name="code" placeholder="Kode dari QR tiket" required></label><button>Periksa</button></form>
      <h2>Pesan masuk</h2>${messages.map(m=>`<article><strong>${escapeText(m.subject)}</strong><p>${escapeText(m.name)} · ${escapeText(m.email)}</p><p>${escapeText(m.message)}</p></article>`).join('')||'Belum ada pesan.'}`;
      return;
    }
    const d=find(params.get('id'));
    if(!d)throw Error('Destinasi tidak ditemukan.');
    const list=trips.filter(t=>t.destinationId===d.id);
    page.innerHTML=`<small>${escapeText(d.category)} / ${escapeText(d.location)}</small><h1>${escapeText(d.name)}</h1>
    <img class="cover" alt="" src="${escapeText(d.image)}"><h2>${money(d.price)} per orang · ${escapeText(d.duration)}</h2>
    <p>${escapeText(d.description)}</p><h2>Jadwal dan paket</h2>
    ${list.map((t,i)=>`<article><mark>${t.remaining} dari ${t.capacity} kursi tersedia</mark><h2>${dateLabel(t.date)}</h2>
    <details ${i?'':'open'}><summary>Rincian perjalanan</summary>${Object.entries(fields).map(([k,v])=>`<strong>${v}</strong><p>${escapeText(t.details[k])}</p>`).join('')}</details>
    ${t.remaining?`<a class="btn" href="booking.html?destination=${d.id}&trip=${t.id}">Pilih keberangkatan</a>`:'Penuh'}</article>`).join('')||'Jadwal belum tersedia. <a class="btn" href="booking.html?destination=${d.id}">Ajukan tanggal via WhatsApp</a>'}`;
    return;
  }
  const rows=await api('bookings/mine');
  page.innerHTML=`<small>AKUN SAYA · ${rows.length} PESANAN</small><h1>Perjalanan saya</h1>
    <a href="destination.html">Jelajahi destinasi →</a>
    ${rows.map(b=>`<article id="b${b.id}"><mark>${({Pending:'Menunggu pembayaran',Approved:'Lunas',Cancelled:'Dibatalkan'})[b.status]}</mark>
    <h2>${escapeText(b.destinationName)}</h2><p>${dateLabel(b.travelDate)} · ${b.participants} peserta · ${money(b.totalPrice)}</p>
    <p>${escapeText(b.customerName)}<br>ID pesanan · ${b.id}</p>
    ${b.ticket?`<strong>E-Ticket</strong><div class="qr" data-code="${b.ticket}"></div><small>${b.ticket}</small><br><button data-action="print">Cetak / simpan PDF</button>`:
    b.status==='Pending'?`${b.online?`<button data-action="pay">Bayar via Midtrans</button>`:''}
    ${b.started?'<button data-action="check">Periksa pembayaran</button>':`<button type="button" data-chat="${b.id}">Hubungi admin</button>`}` : ''}</article>`).join('')||'<p>Belum ada pesanan di akun ini.</p>'}`;
  page.querySelectorAll('[data-chat]').forEach(button=>{
    button.onclick=()=>openTicketChat(ticketMessage(rows.find(b=>b.id===button.dataset.chat)), button);
  });
  document.getElementById(location.hash.slice(1))?.scrollIntoView();
  if(page.querySelector('.qr')){
    const lib=document.createElement('script');
    lib.src='https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js';
    lib.onload=()=>page.querySelectorAll('.qr').forEach(el=>new QRCode(el,{text:el.dataset.code,width:160,height:160}));
    lib.onerror=()=>page.querySelectorAll('.qr').forEach(el=>el.textContent='QR gagal dimuat. Gunakan kode tiket di bawah.');
    document.head.append(lib);
  }
}
page.onsubmit=async e=>{
  e.preventDefault();
  const data=Object.fromEntries(new FormData(e.target));
  try{
    if(e.target.id==='verify'){
      const b=await api('bookings/ticket/'+encodeURIComponent(data.code.trim()));
      alert('Tiket valid · '+b.customerName+' · '+b.destinationName+' · '+b.travelDate+' · '+b.participants+' orang');
    }else{
      await api('bookings/trips',{...data,capacity:Number(data.capacity)});
      location.reload();
    }
  }catch(err){alert(err.message)}
};
page.onclick=async e=>{
  const action=e.target.dataset.action;
  if(!action)return;
  const card=e.target.closest('article');
  if(action==='print'){
    card.classList.add('print'); window.print(); card.classList.remove('print');return;
  }
  e.target.disabled=true;
  try{
    const data=await api('bookings/'+card.id.slice(1)+'/'+action,{});
    if(data.url)location.assign(data.url);
    else if(data.status==='Pending')alert('Pembayaran masih diproses.');
    else location.reload();
  }catch(err){alert(err.message)}
  finally{e.target.disabled=false}
};
render().catch(err=>{
  if(params.has('id')){page.innerHTML='<p>Detail paket belum tersedia.</p><a class="btn" href="booking.html">Pilih destinasi dan tanya admin</a>';return;}
  page.textContent=err.message+' ';
  page.insertAdjacentHTML('beforeend','<a href="login.html">Masuk</a>');
});
