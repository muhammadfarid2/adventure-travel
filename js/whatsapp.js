function ticketMessage(booking) {
  const total = booking.totalPrice > 0
    ? 'Rp' + Number(booking.totalPrice).toLocaleString('id-ID')
    : 'Mohon info harga';
  const message = [
    '\u{1f331} Halo Admin Adventure Travel Indonesia!',
    '',
    booking.id
      ? 'Saya ingin mengonfirmasi pesanan tiket/trip saya yang baru saja dibuat melalui website. Berikut adalah detail pemesanannya:'
      : 'Saya ingin memesan tiket/trip melalui website. Berikut adalah detail pemesanannya:',
    '',
    '\u{1f5fa}\uFE0F *DETAIL PEMESANAN:*',
    '\u{2022} ID Booking   : ' + (booking.id || 'Belum terdaftar'),
    '\u{2022} Nama Pemesan : ' + (booking.customerName || '-'),
    '\u{2022} Email        : ' + (booking.email || '-'),
    '\u{2022} No. WhatsApp : ' + (booking.phone || '-'),
    '',
    '\u{1f392} *DETAIL DESTINASI TRIP:*',
    '\u{2022} Paket Wisata : ' + (booking.destinationName || 'Belum dipilih'),
    '\u{2022} Tgl Berangkat: ' + (booking.travelDate || 'Belum dipilih'),
    '\u{2022} Jumlah Peserta: ' + (booking.participants || '-') + ' Orang',
    (booking.id ? '\u{1f4b5} Total Biaya  : ' : '\u{1f4b5} Estimasi Total Biaya : ') + total,
    '\u{2022} Catatan Khusus: ' + (booking.notes || 'Tidak ada'),
    '',
    'Mohon bantuan untuk proses verifikasi dan petunjuk pembayaran/pemberangkatan selanjutnya ya, Min. Terima kasih! \u{2728}'
  ].join('\n');
  return message;
}

function openTicketChat(message, source, phone = '6289517846680') {
  const text = encodeURIComponent(message);
  const universal = 'https://wa.me/' + phone + '?text=' + text;
  if (!/Windows|Macintosh/i.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent)) {
    window.open(universal, '_blank', 'noopener');
    return;
  }

  // Hand the UTF-8 payload directly to the installed app without a web redirect.
  document.getElementById('waAlternative')?.remove();
  const link = document.createElement('a');
  link.id = 'waAlternative';
  link.href = universal;
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = 'Aplikasi tidak terbuka? Gunakan tautan WhatsApp';
  link.style.display = 'block';
  source.after(link);
  window.location.assign('whatsapp://send?phone=' + phone + '&text=' + text);
}
