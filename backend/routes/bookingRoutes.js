const router = require('express').Router();
const { DataTypes: T, Op } = require('sequelize');
const { randomUUID } = require('crypto');
const { sequelize } = require('../config/db');
const Booking = require('../models/Booking');
const Destination = require('../models/Destination');
const { protect, adminOnly } = require('../middleware/authMiddleware');
const admin = [protect, adminOnly];

// Separate tables keep existing bookings intact.
const Trip = sequelize.define('Departure', {
  destinationId: T.UUID, date: T.STRING, capacity: T.INTEGER, details: T.JSON
}, { indexes: [{ unique: true, fields: ['destinationId','date'] }] });
const Order = sequelize.define('Reservation', {
  bookingId: { type: T.UUID, primaryKey: true },
  userId: T.STRING, tripId: T.INTEGER, checkout: T.TEXT, ticket: T.UUID
});
const Message = sequelize.define('Inquiry', { name:T.STRING, email:T.STRING, subject:T.STRING, message:T.TEXT });
const today = () => new Date(Date.now()+7*3600000).toISOString().slice(0,10);
const endpoint = fn => async (req,res) => {
  try { res.json(await fn(req)); }
  catch (e) {
    if (e.name === 'SequelizeUniqueConstraintError') return res.status(409).json({message:'Jadwal sudah ada.'});
    if (!e.publicMessage) console.error('Booking:', e.name);
    res.status(e.publicMessage ? 400 : 500).json({ message:e.publicMessage || 'Layanan belum tersedia. Silakan coba lagi.' });
  }
};
function check(ok, publicMessage='Data belum lengkap atau tidak valid.') {
  if (!ok) throw Object.assign(new Error(), { publicMessage });
}
function field(value, max=200, optional=false) {
  if (optional && value == null) return '';
  check(typeof value === 'string' && value.length <= max && (optional || value.trim()) && !/[<>]/.test(value));
  return value.trim();
}
function email(value) {
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(field(value)));
  return value.trim();
}
async function availability(trip, transaction) {
  const used = await Booking.sum('participants',{ where:{
    destinationId:trip.destinationId, travelDate:trip.date, status:{[Op.ne]:'Cancelled'}
  }, transaction });
  return Math.max(0, trip.capacity - (used || 0));
}
router.get('/trips', endpoint(async () => {
  const list = await Trip.findAll({where:{date:{[Op.gte]:today()}},order:[['date','ASC']]});
  return Promise.all(list.map(async t => ({...t.toJSON(),remaining:await availability(t)})));
}));
router.post('/trips', admin, endpoint(async ({body}) => {
  const {destinationId,date,capacity} = body;
  check(/^\d{4}-\d{2}-\d{2}$/.test(date) && date>=today() && !isNaN(Date.parse(date)) &&
    new Date(date).toISOString().startsWith(date) && Number.isInteger(capacity) && capacity>0 && capacity<=10000);
  check(await Destination.findByPk(destinationId));
  const details = {};
  for (const k of ['meeting','itinerary','included','excluded','gear','policy']) details[k]=field(body[k],2000);
  return Trip.create({destinationId,date,capacity,details});
}));
router.post('/contact',endpoint(async ({body:b}) => {
  await Message.create({name:field(b.name),email:email(b.email),subject:field(b.subject),message:field(b.message,4000)});
  return {ok:true};
}));
router.get('/contact',admin,endpoint(()=>Message.findAll({order:[['createdAt','DESC']]})));
router.get('/',admin,endpoint(()=>Booking.findAll({order:[['createdAt','DESC']]})));
router.post('/',protect,endpoint(({body:b,user})=>sequelize.transaction(async transaction=>{
  const trip = await Trip.findByPk(b.tripId,{transaction,lock:true});
  check(trip && trip.date>=today(),'Pilih jadwal yang tersedia.');
  const d = await Destination.findByPk(trip.destinationId,{transaction});
  const n = b.participants;
  check(d && Number.isInteger(n) && n>0 && n<=100 && /^[+\d ()-]{8,22}$/.test(b.phone));
  check(n<=await availability(trip,transaction),'Kuota tidak cukup. Muat ulang jadwal.');
  const totalPrice=d.price*n;
  check(totalPrice>0 && totalPrice<=2147483647 && totalPrice===b.totalPrice,'Harga berubah. Muat ulang halaman.');
  const booking=await Booking.create({customerName:field(b.customerName),email:email(b.email),phone:field(b.phone),
    destinationId:d.id,destinationName:d.name,travelDate:trip.date,participants:n,totalPrice,notes:field(b.notes,1500,true)}, {transaction});
  await Order.create({bookingId:booking.id,userId:String(user.id),tripId:trip.id},{transaction});
  return {booking};
})));
router.get('/mine',protect,endpoint(async ({user})=>{
  const orders=await Order.findAll({where:{userId:String(user.id)}});
  const rows=await Booking.findAll({where:{id:orders.map(o=>o.bookingId)},order:[['createdAt','DESC']]});
  return rows.map(b=>{
    const o=orders.find(x=>x.bookingId===b.id);
    return {...b.toJSON(),ticket:o.ticket,online:!!process.env.MIDTRANS_SERVER_KEY,started:!!o.checkout};
  });
}));
function modify(req,action) {
  return sequelize.transaction(async transaction=>{
    const b=await Booking.findByPk(req.params.id,{transaction,lock:true});
    const o=await Order.findByPk(req.params.id,{transaction});
    check(b && b.status==='Pending','Pesanan tidak ditemukan atau sudah selesai.');
    return action(b,o,transaction);
  });
}
router.patch('/:id/status',admin,endpoint(req=>modify(req,async(b,o,transaction)=>{
  check(!o?.checkout,'Periksa transaksi Midtrans terlebih dahulu.');
  const status=req.body.status;
  check(['Approved','Cancelled'].includes(status));
  if(status==='Approved' && o) await o.update({ticket:randomUUID()},{transaction});
  return b.update({status},{transaction});
})));
router.delete('/:id',admin,endpoint(req=>sequelize.transaction(async transaction=>{
  const booking = await Booking.findByPk(req.params.id,{transaction,lock:true});
  check(booking,'Pesanan tidak ditemukan atau sudah dihapus.');
  check(booking.status==='Cancelled','Hanya pesanan yang sudah dibatalkan yang dapat dihapus.');
  await Order.destroy({where:{bookingId:booking.id},transaction});
  await booking.destroy({transaction});
  return {ok:true};
})));
router.get('/ticket/:code',admin,endpoint(async req=>{
  const o=await Order.findOne({where:{ticket:req.params.code}});
  const b=o && await Booking.findByPk(o.bookingId);
  check(b?.status==='Approved','Tiket tidak valid.');
  return b;
}));
async function gateway(host,path,body) {
  const key=process.env.MIDTRANS_SERVER_KEY;
  check(key,'Midtrans belum aktif.');
  const sandbox=process.env.MIDTRANS_PRODUCTION==='true'?'':'.sandbox';
  const res=await fetch('https://'+host+sandbox+'.midtrans.com/'+path,{
    method:body?'POST':'GET', signal:AbortSignal.timeout(10000),
    headers:{Authorization:'Basic '+Buffer.from(key+':').toString('base64'),'Content-Type':'application/json',Accept:'application/json'},
    body:body && JSON.stringify(body)
  });
  check(res.ok,'Transaksi belum dapat diperiksa. Coba lagi setelah pembayaran.');
  return res.json();
}
router.post('/:id/pay',protect,endpoint(req=>modify(req,async(b,o,transaction)=>{
  check(o?.userId===String(req.user.id) && b.travelDate>=today());
  if(!o.checkout) {
    const snap=await gateway('app','snap/v1/transactions',{transaction_details:{order_id:b.id,gross_amount:b.totalPrice}});
    check(snap.redirect_url?.startsWith('https://'));
    await o.update({checkout:snap.redirect_url},{transaction});
  }
  return {url:o.checkout};
})));
async function reconcile(req) {
  return modify(req,async(b,o,transaction)=>{
  check(o?.checkout && (o.userId===String(req.user.id)||req.user.role==='admin'));
  const s=await gateway('api','v2/'+b.id+'/status');
  check(s.order_id===b.id && Number(s.gross_amount)===b.totalPrice && s.currency==='IDR');
  if (s.transaction_status==='settlement' && (!s.fraud_status||s.fraud_status==='accept')) {
    await o.update({ticket:randomUUID()},{transaction});
    await b.update({status:'Approved'},{transaction});
  } else if(['cancel','expire','deny'].includes(s.transaction_status)) {
    await b.update({status:'Cancelled'},{transaction});
  }
  return {status:b.status};
  });
}
router.post('/:id/check',protect,endpoint(reconcile));
router.post('/notify',endpoint(async ({body})=>{
  const key=process.env.MIDTRANS_SERVER_KEY;
  const {order_id,status_code,gross_amount,signature_key}=body;
  check(key && typeof order_id==='string' && typeof signature_key==='string');
  const { createHash, timingSafeEqual }=require('node:crypto');
  const expected=createHash('sha512').update(order_id+status_code+gross_amount+key).digest();
  const received=Buffer.from(signature_key,'hex');
  check(expected.length===received.length && timingSafeEqual(expected,received));
  const b=await Booking.findByPk(order_id);
  check(b);
  if(b.status!=='Pending') return {status:b.status};
  return reconcile({params:{id:order_id},user:{role:'admin'}});
}));
module.exports=router;
