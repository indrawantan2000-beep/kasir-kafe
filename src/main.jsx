import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import logoUrl from './assets/fourfun-logo.png';
import loginLogoUrl from './assets/fourfun-login-logo.png';
import homeLogoUrl from './assets/fourfun-home-logo.png';
import dashboardLogoUrl from './assets/fourfun-dashboard-logo.png';
import { Armchair, ArrowLeft, ArrowUpRight, Bell, Boxes, CalendarDays, Check, ChevronDown, CircleHelp, Coffee, Copy, Croissant, CupSoda, Download, History, LayoutDashboard, LogOut, Minus, Moon, MoreHorizontal, Package, Plus, QrCode, RefreshCw, Search, Settings, ShoppingBag, ShoppingBasket, Soup, Sun, Trash2, UserRound, Utensils, Users, X } from 'lucide-react';
import './style.css';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
const categories = [['Semua menu', Utensils], ['Kopi', Coffee], ['Non-kopi', CupSoda], ['Makanan', Soup], ['Pastry', Croissant]];
const money = (amount) => `Rp ${Number(amount || 0).toLocaleString('id-ID')}`;
function jakartaDateKey(date = new Date()) {
  const values = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function shiftDateKey(dateKey, days) {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
function jakartaPeriodBounds(period, selectedStartDate, selectedEndDate = selectedStartDate) {
  const today = jakartaDateKey();
  const startDate = period === 'yesterday' ? shiftDateKey(today, -1) : period === 'thisMonth' ? `${today.slice(0, 7)}-01` : period === 'date' ? (selectedStartDate || today) : today;
  const endDate = period === 'date' ? (selectedEndDate || selectedStartDate || today) : startDate;
  const exclusiveEndDate = period === 'thisMonth' ? (() => { const [year, month] = today.slice(0, 7).split('-').map(Number); return month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`; })() : shiftDateKey(endDate, 1);
  return { start: new Date(`${startDate}T00:00:00+07:00`).toISOString(), end: new Date(`${exclusiveEndDate}T00:00:00+07:00`).toISOString() };
}
const hasMahjongRates = table => [table.rate_hour_1, table.rate_hour_2, table.rate_hour_3plus].every(rate => Number.isInteger(rate) && rate >= 0);
const tableDisplayName = (number) => `Regular ${String(number || '').padStart(2, '0')}`;
const mahjongTableName = table => {
  const name = table?.name?.trim();
  const number = table?.table_number;
  const seedName = 'Meja Mahjong ' + String(number ?? '').padStart(2, '0');
  return name && name !== seedName ? name : tableDisplayName(number);
};
const orderTableName = (order, tables = []) => {
  const items = Array.isArray(order.items) ? order.items : [];
  const savedName = items.find(item => isMahjongRentalItem(item) && item.table_name)?.table_name;
  const table = tables.find(item => item.table_number === order.table_number);
  return savedName || (table ? mahjongTableName(table) : tableDisplayName(order.table_number));
};

const displayOrderItemName = (item) => {
  if (isMahjongRentalItem(item) && item.table_name) return 'Sewa Mahjong ' + item.table_name;
  const name = String(item?.product_name || item?.name || 'Menu');
  if (!name.startsWith('Sewa Mahjong')) return name;
  const tableNumber = name.match(/Meja\s*(\d+)/i)?.[1];
  return tableNumber ? `Sewa Mahjong ${tableDisplayName(tableNumber)}` : name;
};
const receiptEscape = (value) => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
function openReceiptWindow() {
  if (/android/i.test(navigator.userAgent)) return null;
  try { return window.open('', '_blank', 'popup,width=420,height=720'); }
  catch { return null; }
}
const receiptBluetoothServices = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb'
];
function receiptEntertainmentFee(order) {
  return (Array.isArray(order.items) ? order.items : []).reduce((sum, item) =>
    sum + (isMahjongRentalItem(item) ? Number(item.entertainment_fee || 0) : 0), 0);
}

function receiptItems(order) {
  const items = Array.isArray(order.items) ? order.items : [];
  return items.filter(item => {
    const amount = Number(item.subtotal ?? Number(item.unit_price || 0) * Number(item.quantity || 1));
    return !isMahjongRentalItem(item) || amount !== 0;
  });
}

function encodeThermalReceipt(order, logoBytes = []) {
  const columns = 32;
  const bytes = [];
  const command = (...values) => bytes.push(...values);
  const text = value => {
    const ascii = String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/×/g, 'x').replace(/[·•]/g, '-').replace(/−/g, '-').replace(/[^\x20-\x7e]/g, '?');
    for (let i = 0; i < ascii.length; i += 1) bytes.push(ascii.charCodeAt(i));
  };
  const lineBreak = () => command(10);
  const wrap = value => {
    const words = String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/×/g, 'x').replace(/[·•]/g, '-').replace(/[^\x20-\x7e]/g, '?').trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let current = '';
    for (const word of words) {
      if (!current) current = word;
      else if (`${current} ${word}`.length <= columns) current += ` ${word}`;
      else { lines.push(current); current = word; }
      while (current.length > columns) { lines.push(current.slice(0, columns)); current = current.slice(columns); }
    }
    if (current) lines.push(current);
    return lines;
  };
  const centered = value => { command(27, 97, 1); wrap(value).forEach(row => { text(row); lineBreak(); }); command(27, 97, 0); };
  const rule = char => { text(char.repeat(columns)); lineBreak(); };
  const row = (label, value) => {
    const right = String(value ?? '');
    const left = String(label ?? '').slice(0, Math.max(0, columns - right.length - 1));
    text(`${left}${' '.repeat(Math.max(1, columns - left.length - right.length))}${right}`);
    lineBreak();
  };
  const moneyText = value => money(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e]/g, '?');
  const orderNumber = order.order_number || String(order.id || '').slice(0, 8);
  const orderType = order.order_type === 'dine_in'
    ? (isMahjongOrder(order) ? `Mahjong ${orderTableName(order)}` : `Dine in ${orderTableName(order)}`)
    : 'Take away';
  const payment = order.payment_method === 'cash' ? 'Tunai' : order.payment_method === 'qris' ? 'QRIS' : 'Kartu debit';
  const date = new Date(order.paid_at || order.created_at || Date.now()).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' });

  command(27, 64);
  command(27, 97, 1);
  if (logoBytes.length) { command(...logoBytes); lineBreak(); }
  command(27, 97, 0);
  rule('=');
  row('Transaksi', `#${orderNumber}`);
  row('Jenis', orderType);
  row('Waktu', date);
  rule('-');
  receiptItems(order).forEach(item => {
    const quantity = Number(item.quantity || 1);
    const name = displayOrderItemName(item);
    wrap(name).forEach(part => { text(part); lineBreak(); });
    const detail = isMahjongRentalItem(item) ? `${quantity} jam` : `${quantity} x ${moneyText(item.unit_price)}`;
    const amount = Number(item.subtotal ?? Number(item.unit_price || 0) * quantity);
    row(`  ${detail}`, moneyText(amount));
  });
  rule('-');
  row('Subtotal', moneyText(order.subtotal));
  row('PPN 10%', moneyText(order.tax));
  row('Pembayaran', payment);
  rule('=');
  command(27, 69, 1, 29, 33, 1);
  row('TOTAL', moneyText(order.total));
  command(29, 33, 0, 27, 69, 0);
  rule('=');
  command(27, 97, 1);
  centered('Terima kasih telah berkunjung!');
  command(27, 97, 0, 10, 10, 10, 10, 29, 86, 66, 0);
  return new Uint8Array(bytes);
}
function encodeKitchenChecker(order, logoBytes = []) {
  const columns = 32;
  const bytes = [];
  const command = (...values) => bytes.push(...values);
  const plain = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/×/g, 'x').replace(/[·•]/g, '-').replace(/[^\x20-\x7e]/g, '?');
  const write = value => { for (const character of plain(value)) bytes.push(character.charCodeAt(0)); };
  const newline = () => command(10);
  const wrap = value => {
    const words = plain(value).trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let line = '';
    for (const word of words) {
      if (!line) line = word;
      else if (`${line} ${word}`.length <= columns) line += ` ${word}`;
      else { lines.push(line); line = word; }
      while (line.length > columns) { lines.push(line.slice(0, columns)); line = line.slice(columns); }
    }
    if (line) lines.push(line);
    return lines;
  };
  const centered = value => { command(27,97,1); wrap(value).forEach(line=>{write(line);newline();}); command(27,97,0); };
  const rule = () => { write('-'.repeat(columns)); newline(); };
  const orderName = order.order_type === 'take_away' ? `Take away #${order.order_number || ''}` : order.order_type === 'mahjong_active' ? `Meja Mahjong ${String(order.table_number).padStart(2,'0')}` : `Meja ${order.table_number || '-'}`;
  command(27,64);
  if (logoBytes.length) { command(27,97,1); command(...logoBytes); newline(); }
  command(27,69,1); centered(order.prep_station === 'waiter' ? 'CHECKER WAITER' : 'CHECKER DAPUR'); command(27,69,0);
  centered(orderName);
  centered(new Date(order.created_at || Date.now()).toLocaleString('id-ID',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'short'}));
  rule();
  for (const item of order.items || []) {
    wrap(item.product_name || item.name || 'Menu').forEach(line=>{write(line);newline();});
    command(27,69,1); write(`QTY: ${Number(item.quantity || 1)}`); command(27,69,0); newline();
    if (item.notes) { write('  REMARK:'); newline(); wrap(item.notes).forEach(line=>{write(`  ${line}`);newline();}); }
  }
  rule(); command(10,10,10,10,29,86,66,0);
  return new Uint8Array(bytes);
}
async function makeReceiptLogoBytes() {
  const image = new Image();
  image.src = logoUrl;
  await image.decode();
  const width = 256;
  const height = Math.max(1, Math.round(image.height * width / image.width));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Logo struk tidak dapat disiapkan.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  const bytesPerRow = width / 8;
  const result = [0x1d, 0x76, 0x30, 0, bytesPerRow & 255, bytesPerRow >> 8, height & 255, height >> 8];
  for (let y = 0; y < height; y += 1) {
    for (let byteIndex = 0; byteIndex < bytesPerRow; byteIndex += 1) {
      let value = 0;
      for (let bit = 0; bit < 8; bit += 1) {
        const index = (y * width + byteIndex * 8 + bit) * 4;
        const luminance = 0.3 * pixels[index] + 0.59 * pixels[index + 1] + 0.11 * pixels[index + 2];
        if (pixels[index + 3] > 40 && luminance < 150) value |= 128 >> bit;
      }
      result.push(value);
    }
  }
  return result;
}
function printReceiptInWindow(printWindow, order) {
  if (!printWindow || printWindow.closed) return false;
  const items = receiptItems(order);
  const itemRows = items.map(item => {
    const quantity = Number(item.quantity || 1);
    const amount = Number(item.subtotal ?? Number(item.unit_price || 0) * quantity);
    const quantityText = isMahjongRentalItem(item) ? `${quantity} jam` : `${quantity} × ${receiptEscape(money(item.unit_price))}`;
    return `<div class="item"><div><b>${receiptEscape(displayOrderItemName(item))}</b><small>${quantityText}</small></div><strong>${receiptEscape(money(amount))}</strong></div>`;
  }).join('');
  const orderType = order.order_type === 'dine_in'
    ? (isMahjongOrder(order) ? `Mahjong · ${orderTableName(order)}` : `Dine in · ${orderTableName(order)}`)
    : 'Take away';
  const payment = order.payment_method === 'cash' ? 'Tunai' : order.payment_method === 'qris' ? 'QRIS' : 'Kartu debit';
  const date = new Date(order.paid_at || order.created_at || Date.now()).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' });
  const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Struk #${receiptEscape(order.order_number || String(order.id || '').slice(0, 8))}</title><style>
    @page{size:58mm auto;margin:0}*{box-sizing:border-box}body{width:48mm;margin:0 auto;padding:2mm 0;color:#17231a;font:12px Arial,sans-serif}.brand{text-align:center;padding-bottom:12px;border-bottom:1px dashed #788278}.brand b{font-size:18px;letter-spacing:1px}.brand p{margin:4px 0 0;font-size:10px;letter-spacing:1.5px}.meta{padding:10px 0;border-bottom:1px dashed #788278;line-height:1.6}.meta div{display:flex;justify-content:space-between;gap:8px}.items{padding:5px 0;border-bottom:1px dashed #788278}.item{display:flex;justify-content:space-between;gap:8px;padding:6px 0}.item>div{display:grid;gap:3px}.item small{font-size:10px;color:#566158}.item strong,.totals b{white-space:nowrap}.totals{padding:8px 0;border-bottom:1px dashed #788278}.totals div{display:flex;justify-content:space-between;padding:4px 0}.totals .grand{margin-top:4px;padding-top:8px;border-top:1px solid #aeb6ae;font-size:15px;font-weight:bold}.thanks{text-align:center;padding-top:12px;font-size:10px}@media screen{body{margin:16px auto;padding:12px;background:#fff;box-shadow:0 2px 16px #0002}}
    </style></head><body><header class="brand"><b>FOURFUN</b><p>MAHJONG · CAFE · SOCIAL</p></header><section class="meta"><div><span>Transaksi</span><b>#${receiptEscape(order.order_number || String(order.id || '').slice(0, 8))}</b></div><div><span>Jenis</span><span>${receiptEscape(orderType)}</span></div><div><span>Waktu</span><span>${receiptEscape(date)}</span></div></section><section class="items">${itemRows || '<small>Rincian item tidak tersedia.</small>'}</section><section class="totals"><div><span>Subtotal</span><b>${receiptEscape(money(order.subtotal))}</b></div><div><span>PPN 10%</span><b>${receiptEscape(money(order.tax))}</b></div><div><span>Pembayaran</span><b>${receiptEscape(payment)}</b></div><div class="grand"><span>Total</span><b>${receiptEscape(money(order.total))}</b></div></section><footer class="thanks">Terima kasih telah berkunjung!<br>FOURFUN Mahjong · Cafe · Social</footer><script>window.addEventListener('load',()=>setTimeout(()=>{window.focus();window.print()},350));window.addEventListener('afterprint',()=>setTimeout(()=>window.close(),250));</script></body></html>`;
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
  return true;
}
function printKitchenCheckerInWindow(order) {
  const printWindow = openReceiptWindow();
  if (!printWindow) return false;
  const rows = (order.items || []).map(item=>`<div class="item"><b>${receiptEscape(item.product_name || item.name || 'Menu')} × ${Number(item.quantity || 1)}</b>${item.notes?`<div class="remark">Remark: ${receiptEscape(item.notes)}</div>`:''}</div>`).join('');
  const table = order.order_type === 'take_away' ? `Take away #${order.order_number || ''}` : order.order_type === 'mahjong_active' ? `Meja Mahjong ${String(order.table_number).padStart(2,'0')}` : `Meja ${order.table_number || '-'}`;
  printWindow.document.open();
  printWindow.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Checker dapur</title><style>@page{size:58mm auto;margin:0}*{box-sizing:border-box}body{width:48mm;margin:0 auto;padding:3mm 0;font:13px Arial,sans-serif;color:#111}.brand{text-align:center;font-size:17px;font-weight:800}.center{text-align:center}.line{border-top:1px dashed #111;margin:8px 0}.item{padding:7px 0;border-bottom:1px solid #ccc}.remark{font-weight:700;margin:5px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}@media screen{body{margin:16px auto;padding:12px;background:white;box-shadow:0 2px 14px #0002}}</style></head><body><div class="brand">${order.prep_station === 'waiter' ? 'CHECKER WAITER' : 'CHECKER DAPUR'}</div><h3 class="center">${receiptEscape(table)}</h3><p class="center">${receiptEscape(new Date(order.created_at||Date.now()).toLocaleString('id-ID',{hour:'2-digit',minute:'2-digit',day:'2-digit',month:'short'}))}</p><div class="line"></div>${rows}<div class="line"></div><script>window.addEventListener('load',()=>setTimeout(()=>{window.focus();window.print()},250));window.addEventListener('afterprint',()=>setTimeout(()=>window.close(),250));</script></body></html>`);
  printWindow.document.close();
  return true;
}
function printReceipt(order) {
  const printWindow = openReceiptWindow();
  return printReceiptInWindow(printWindow, order);
}
const calculateMahjongBilledHours = (startedAt, endedAt) => {
  const minutes = Math.max(0, Math.ceil((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 60000));
  return Math.max(1, Math.ceil(Math.max(0, minutes - 15) / 60));
};
const isMahjongRentalItem = (item) => String(item?.product_name || item?.name || '').startsWith('Sewa Mahjong');
const isMahjongOrder = (order) => Array.isArray(order?.items) && order.items.some(isMahjongRentalItem);
const hasRestoItems = (order) => Array.isArray(order?.items) && order.items.some(item => !isMahjongRentalItem(item));
const calculateMahjongAmount = (startedAt, endedAt, rates) => {
  const billedHours = calculateMahjongBilledHours(startedAt, endedAt);
  return Number(rates.rate_hour_1 || 0) + (billedHours >= 2 ? Number(rates.rate_hour_2 || 0) : 0) + Math.max(0, billedHours - 2) * Number(rates.rate_hour_3plus || 0);
};
const aggregatePeakHours = (rows = [], timestampField = 'created_at') => {
  const totals = new Map();
  rows.forEach(row => {
    const timestamp = row[timestampField];
    if (!timestamp) return;
    const hour = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', hourCycle: 'h23' }).format(new Date(timestamp));
    totals.set(hour, (totals.get(hour) || 0) + 1);
  });
  return [...totals.entries()].map(([hour, count]) => ({ hour, count })).sort((a, b) => b.count - a.count || a.hour.localeCompare(b.hour));
};
const formatElapsed = (milliseconds) => {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${Math.floor(minutes / 60)}j ${String(minutes % 60).padStart(2, '0')}m ${String(seconds % 60).padStart(2, '0')}dtk`;
};

function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    let data; let loginError;
    if (username.includes('@')) ({ data, error: loginError } = await supabase.auth.signInWithPassword({ email: username, password }));
    else {
      const { data: loginData, error } = await supabase.functions.invoke('manage-accounts', { body: { action: 'login', username, password } });
      loginError = error || (loginData?.error ? new Error(loginData.error) : null);
      if (!loginError && loginData?.session) {
        const result = await supabase.auth.setSession(loginData.session);
        data = result.data;
        loginError = result.error;
      }
    }
    setBusy(false);
    if (loginError || !data?.session) setError('Username atau password salah. Periksa kembali data login.');
    else onLogin(data.session);
  }
  return <main className="login-page"><form className="login-card" onSubmit={submit}><div className="login-logo-wrap"><img className="login-logo" src={loginLogoUrl} alt="Fourfun Mahjong Cafe"/></div><h1>Masuk ke kasir</h1><p>Masuk menggunakan username dan password.</p><label>Username atau email<input autoComplete="username" required value={username} onChange={e=>setUsername(e.target.value)} placeholder="username"/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Masukkan password"/></label>{error&&<div className="login-error">{error}</div>}<button className="pay-button" disabled={busy}>{busy?'Memeriksa akun…':'Masuk'}</button>{!supabase&&<div className="login-error">Koneksi Supabase belum diatur pada deployment ini.</div>}</form></main>;
}

function TablePicker({ tables, loading, message, onSelectTable, onTakeAway }) {
  return <section className="tables-page"><div className="tables-heading"><div><div className="eyebrow">KASIR KAFE Â· DINE IN</div><h1>Pilih meja</h1><p>Pilih meja dulu, lalu tambahkan pesanan pelanggan.</p></div><button className="takeaway-button" onClick={onTakeAway}><ShoppingBasket size={17}/> Pesanan take away</button></div>{message&&<div className="app-message">{message}</div>}{loading?<div className="data-empty">Memuat mejaâ€¦</div>:tables.length?<div className="table-grid">{tables.map(item=><button className="table-card" key={item.table_number} onClick={()=>onSelectTable(item.table_number)}><span className="table-card-icon"><Armchair size={23}/></span><b>{tableDisplayName(item.table_number)}</b><small>Kapasitas {item.capacity} orang</small><span className="table-open"><i/> Pilih meja</span></button>)}</div>:<div className="data-empty">Data meja belum tersedia. Pastikan tabel cafe_tables sudah terisi.</div>}</section>;
}

function DashboardPanel({ stats, onMahjong, onPrintReceipt, rentalReady, rentalStatusMessage, clock, isAdmin, period, setPeriod, customStart, setCustomStart, customEnd, setCustomEnd }) {
  const [selectedOrder,setSelectedOrder]=useState(null);
  const [selectedRevenueDate,setSelectedRevenueDate]=useState('');
  const [selectedPeakDate,setSelectedPeakDate]=useState('');
  const cards = [
    { icon: 'Rp', value: money(stats.todayRevenue), label: `Pendapatan ${stats.periodLabel||'hari ini'}`, tone: 'green' },
    { icon: '#', value: String(stats.totalTransactions||0), label: 'Total Transaksi', tone: 'blue' },
    { icon: 'M', value: money(stats.mahjongRevenue), label: 'Pendapatan Mahjong', tone: 'cyan' },
    { icon: 'R', value: money(stats.restoRevenue), label: 'Pendapatan resto', tone: 'orange' },
    { icon: '◷', value: `${stats.averageHours} jam`, label: 'Rata2 Durasi Sesi', tone: 'purple' }
  ];
  const dailyRevenue = stats.dailyRevenue || [];
  const maxDailyRevenue = Math.max(1, ...dailyRevenue.map(item => item.mahjong + item.resto));
  const defaultRevenueDate = [...dailyRevenue].reverse().find(item => item.total > 0)?.date || dailyRevenue[dailyRevenue.length - 1]?.date || '';
  const selectedDailyRevenue = dailyRevenue.find(item => item.date === selectedRevenueDate) || dailyRevenue.find(item => item.date === defaultRevenueDate);
  const selectedDailyRevenueLabel = selectedDailyRevenue ? new Date(`${selectedDailyRevenue.date}T12:00:00+07:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' }) : '';
  const maxMenu = Math.max(1, ...stats.topMenus.map(item => item.quantity));
  const dailyPeakActivity = stats.dailyPeakActivity || [];
  const maxDailyPeakActivity = Math.max(1, ...dailyPeakActivity.map(item => item.mahjong + item.resto));
  const defaultPeakDate = [...dailyPeakActivity].reverse().find(item => item.mahjong + item.resto > 0)?.date || dailyPeakActivity[dailyPeakActivity.length - 1]?.date || '';
  const selectedPeakActivity = dailyPeakActivity.find(item => item.date === selectedPeakDate) || dailyPeakActivity.find(item => item.date === defaultPeakDate);
  const selectedPeakDateLabel = selectedPeakActivity ? new Date(`${selectedPeakActivity.date}T12:00:00+07:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' }) : '';
  return <section className="dashboard-page">
     <div className="dashboard-title"><div><div className="eyebrow">RINGKASAN OPERASIONAL</div><h1>Dashboard</h1><p>Aktivitas Mahjong dan resto {stats.periodLabel||'hari ini'}.</p></div><div className="dashboard-actions"><button className="takeaway-button" onClick={onMahjong}>Buka kasir</button></div></div>
     <div className="dashboard-range"><b>Periode</b>{isAdmin?<><div className="dashboard-range-presets">{[['today','Hari ini'],['yesterday','Kemarin'],['thisMonth','Bulan ini'],['lastMonth','Bulan lalu'],['custom','Pilih tanggal']].map(([key,label])=><button key={key} className={period===key?'range-active':''} onClick={()=>setPeriod(key)}>{label}</button>)}</div>{period==='custom'&&<div className="dashboard-custom-range"><label>Dari<input type="date" value={customStart} onChange={event=>setCustomStart(event.target.value)}/></label><label>Sampai<input type="date" value={customEnd} onChange={event=>setCustomEnd(event.target.value)}/></label></div>}</>:<span className="dashboard-today-only">Hari ini</span>}</div>
    {rentalReady===false&&<div className="dashboard-notice">{rentalStatusMessage}</div>}
    <div className="dashboard-stats">{cards.map(card=><article className={`stat-card ${card.tone}`} key={card.label}><div className="stat-icon">{card.icon}</div><b>{card.value}</b><span>{card.label}</span></article>)}</div>
    <div className="dashboard-grid">
      <article className="dash-card daily-revenue-card"><header><b>Pendapatan per tanggal</b><small>{stats.periodLabel||'hari ini'}</small></header><div className="daily-revenue-content"><div className="split-total">{money(stats.todayRevenue)}</div><div className="daily-revenue-legend"><span><i className="daily-legend-mahjong"/>Mahjong</span><span><i className="daily-legend-resto"/>Resto</span></div><div className="daily-revenue-scroll"><div className="daily-revenue-chart">{dailyRevenue.map(item=>{const dateLabel=new Date(`${item.date}T12:00:00+07:00`).toLocaleDateString('id-ID',{day:'numeric',month:'short',timeZone:'Asia/Jakarta'});const selected=(selectedDailyRevenue?.date===item.date);return <button type="button" className={`daily-revenue-day${selected?' selected':''}`} key={item.date} title={`${dateLabel} · Mahjong ${money(item.mahjong)} · Resto ${money(item.resto)}`} aria-label={`${dateLabel}: Mahjong ${money(item.mahjong)}, Resto ${money(item.resto)}`} onClick={()=>setSelectedRevenueDate(item.date)}><span className="daily-revenue-stack"><i className="daily-bar-mahjong" style={{height:`${item.mahjong/maxDailyRevenue*100}%`}}/><i className="daily-bar-resto" style={{height:`${item.resto/maxDailyRevenue*100}%`}}/></span><small>{item.date.slice(-2)}</small></button>})}</div></div>{selectedDailyRevenue&&<div className="daily-revenue-detail"><b>Tanggal {selectedDailyRevenueLabel}</b><span>Mahjong <strong>{money(selectedDailyRevenue.mahjong)}</strong></span><span>Resto <strong>{money(selectedDailyRevenue.resto)}</strong></span></div>}</div></article>
      <article className="dash-card payment-method-card"><header><b>Metode pembayaran</b><small>Transaksi {stats.periodLabel||'hari ini'}</small></header><div className="payment-chart">{[['Tunai',stats.cash,'cash'],['QRIS',stats.qris,'qris'],['Kartu',stats.card,'card']].map(([name,value,tone])=><div className="payment-row" key={name}><div><span>{name}</span><b>{money(value)}</b></div><div className="bar-track"><i className={`bar-${tone}`} style={{width:`${Math.round(value/(stats.todayRevenue||1)*100)}%`}}/></div></div>)}</div></article>
      <article className="dash-card top-menu-card"><header><b>Menu terlaris {stats.periodLabel||'hari ini'}</b><small>Resto</small></header><div className="top-menu-list">{stats.topMenus.length?stats.topMenus.map((item,index)=><div className="top-menu-row" key={item.name}><span>{index+1}</span><b>{item.name}</b><div className="bar-track"><i style={{width:`${Math.round(item.quantity/maxMenu*100)}%`}}/></div><small>{item.quantity}x</small></div>):<div className="chart-empty">Belum ada pesanan resto pada periode ini.</div>}</div></article>
      <article className="dash-card peak-hours-card"><header><b>Jam ramai per tanggal</b><small>{stats.periodLabel||'hari ini'} · WIB</small></header><div className="daily-revenue-content"><div className="daily-revenue-legend"><span><i className="daily-legend-mahjong"/>Sesi Mahjong</span><span><i className="daily-legend-resto"/>Pesanan resto</span></div><div className="daily-revenue-scroll"><div className="daily-revenue-chart">{dailyPeakActivity.map(item=>{const dateLabel=new Date(`${item.date}T12:00:00+07:00`).toLocaleDateString('id-ID',{day:'numeric',month:'short',timeZone:'Asia/Jakarta'});const selected=(selectedPeakActivity?.date===item.date);const mahjongPeakLabel=item.mahjongPeak?`${String(item.mahjongPeak.hour).padStart(2,'0')}.00–${String(item.mahjongPeak.hour).padStart(2,'0')}.59 (${item.mahjongPeak.count} sesi)`:'belum ada sesi';const restoPeakLabel=item.restoPeak?`${String(item.restoPeak.hour).padStart(2,'0')}.00–${String(item.restoPeak.hour).padStart(2,'0')}.59 (${item.restoPeak.count} pesanan)`:'belum ada pesanan';return <button type="button" className={`daily-revenue-day${selected?' selected':''}`} key={item.date} title={`${dateLabel} · Mahjong: ${item.mahjong} sesi, ramai ${mahjongPeakLabel} · Resto: ${item.resto} pesanan, ramai ${restoPeakLabel}`} aria-label={`${dateLabel}: ${item.mahjong} sesi Mahjong dan ${item.resto} pesanan resto`} onClick={()=>setSelectedPeakDate(item.date)}><span className="daily-revenue-stack"><i className="daily-bar-mahjong" style={{height:`${item.mahjong/maxDailyPeakActivity*100}%`}}/><i className="daily-bar-resto" style={{height:`${item.resto/maxDailyPeakActivity*100}%`}}/></span><small>{item.date.slice(-2)}</small></button>})}</div></div>{selectedPeakActivity&&<div className="daily-activity-detail"><b>Tanggal {selectedPeakDateLabel}</b><div><span><i className="daily-legend-mahjong"/>Mahjong · {selectedPeakActivity.mahjong} sesi</span><strong>{selectedPeakActivity.mahjongPeak?`Ramai ${String(selectedPeakActivity.mahjongPeak.hour).padStart(2,'0')}.00–${String(selectedPeakActivity.mahjongPeak.hour).padStart(2,'0')}.59 · ${selectedPeakActivity.mahjongPeak.count} sesi`:'Belum ada sesi'}</strong></div><div><span><i className="daily-legend-resto"/>Resto · {selectedPeakActivity.resto} pesanan</span><strong>{selectedPeakActivity.restoPeak?`Ramai ${String(selectedPeakActivity.restoPeak.hour).padStart(2,'0')}.00–${String(selectedPeakActivity.restoPeak.hour).padStart(2,'0')}.59 · ${selectedPeakActivity.restoPeak.count} pesanan`:'Belum ada pesanan'}</strong></div></div>}</div></article>      <article className="dash-card recent-card"><header><b>Penjualan terakhir</b><button onClick={onMahjong}>Buka Kasir</button></header>{stats.recentOrders.length?<div className="recent-list">{stats.recentOrders.map(order=><button type="button" className="recent-row" key={order.id} onClick={()=>setSelectedOrder(order)}><span className="recent-type">{order.order_type==='dine_in'?orderTableName(order):'Take away'}</span><b>#{order.order_number || String(order.id).slice(0,6)}</b><small>{new Date(order.paid_at||order.created_at).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}</small><strong>{money(order.total)}</strong></button>)}</div>:<div className="chart-empty">Belum ada transaksi pada periode ini.</div>}</article>
      <article className="dash-card active-card"><header><b>Meja Mahjong aktif</b><button onClick={onMahjong}>Lihat semua</button></header>{stats.activeTables.length?<div className="active-table-list">{stats.activeTables.map(item=><div className="active-table-row" key={item.id}><span className="active-dot"/><b>{mahjongTableName(item)}</b><small>{formatElapsed(clock-new Date(item.started_at).getTime())}</small><strong>{money(calculateMahjongAmount(item.started_at, clock, item))}</strong></div>)}</div>:<div className="chart-empty">Belum ada sesi Mahjong aktif.</div>}</article>
    </div>
    {selectedOrder&&<div className="overlay" onClick={()=>setSelectedOrder(null)}><section className="modal order-detail-modal" role="dialog" aria-modal="true" aria-label="Detail penjualan" onClick={event=>event.stopPropagation()}><button className="modal-close" onClick={()=>setSelectedOrder(null)}><X size={18}/></button><div className="eyebrow">DETAIL PENJUALAN</div><h2>Transaksi #{selectedOrder.order_number||String(selectedOrder.id).slice(0,6)}</h2><p>{selectedOrder.order_type==='dine_in'?orderTableName(selectedOrder):'Take away'} · {new Date(selectedOrder.paid_at||selectedOrder.created_at).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short'})}</p><div className="order-detail-items">{Array.isArray(selectedOrder.items)&&selectedOrder.items.length?selectedOrder.items.map((item,index)=><div key={`${selectedOrder.id}-${index}`}><span>{displayOrderItemName(item)} × {item.quantity||1}{isMahjongRentalItem(item)?' jam':''}</span><b>{money(item.subtotal??Number(item.unit_price||0)*Number(item.quantity||1))}</b></div>):<span className="muted">Rincian item tidak tersedia.</span>}</div><div className="order-detail-totals"><div><span>Subtotal</span><b>{money(selectedOrder.subtotal)}</b></div><div><span>PPN 10%</span><b>{money(selectedOrder.tax)}</b></div><div><span>Pembayaran</span><b>{selectedOrder.payment_method==='cash'?'Tunai':selectedOrder.payment_method==='qris'?'QRIS':'Kartu debit'}</b></div><div className="order-detail-grand"><span>Total</span><b>{money(selectedOrder.total)}</b></div></div><button type="button" className="receipt-manual-button" onClick={()=>onPrintReceipt(selectedOrder)}>Cetak struk</button></section></div>}
  </section>;
}

function MahjongTables({ tables, sessions, clock, onSelect, onTakeAway, storeClosed, isAdmin, canManageStore, onAddTable, storeOpening, onCloseStore, onOpenStore }) {
  return <section className="tables-page"><div className="tables-heading"><div><div className="eyebrow">KASIR · SEWA MEJA PER JAM</div><h1>Kasir</h1><p>Pilih meja untuk sesi Mahjong, atau buat pesanan take away.</p></div><div className="mahjong-table-actions"><span className="rental-count">{sessions.length} meja sedang dipakai</span>{isAdmin&&<button className="takeaway-button" onClick={onAddTable}><Plus size={16}/> Tambah meja</button>}<button className="takeaway-button" disabled={storeClosed} onClick={onTakeAway}><ShoppingBasket size={16}/> Pesanan take away</button>{canManageStore&&<button className={`store-close-button ${storeClosed?'store-open-button':''}`} disabled={storeOpening} onClick={storeClosed?onOpenStore:onCloseStore}>{storeOpening?'Membuka toko…':storeClosed?'Buka toko':'Tutup toko'}</button>}</div></div>{storeClosed&&<div className="store-closed-banner">Toko sedang ditutup. Penjualan baru hanya bisa dimulai setelah toko dibuka.</div>}{tables.length?<div className="table-grid">{tables.map(table=>{const active=sessions.find(item=>item.table_id===table.id);return <div className="table-card-wrap" key={table.id}><button className={`table-card ${active?'occupied':'available'}`} disabled={storeClosed} onClick={()=>onSelect(table)}><span className="table-card-icon">{mahjongTableName(table).match(/\p{L}/u)?.[0].toUpperCase() || 'M'}</span><b>{mahjongTableName(table)}</b><small>{money(table.rate_hour_1)}/jam pertama</small><span className="table-open"><i/>{active?'Sedang dipakai':'Meja Kosong'}</span>{active&&<small className="table-duration">{formatElapsed(clock-new Date(active.started_at).getTime())}</small>}</button></div>})}</div>:<div className="data-empty">Jalankan supabase/mahjong-rental.sql untuk membuat 10 meja dan sesi sewa.</div>}</section>;
}

function localDateInput(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}

function dateKeyOffset(dateKey, offset) {
  const date = new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth()+1).padStart(2,'0')}-${String(date.getUTCDate()).padStart(2,'0')}`;
}

function businessDateInput(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'
  }).formatToParts(date);
  const part = Object.fromEntries(parts.map(item => [item.type, item.value]));
  const dateKey = `${part.year}-${part.month}-${part.day}`;
  return Number(part.hour) < 6 ? dateKeyOffset(dateKey, -1) : dateKey;
}

function businessDayStart(dateKey) {
  return new Date(`${dateKey}T06:00:00+07:00`);
}

function getDashboardDateRange(period, customStart, customEnd) {
  const businessToday = businessDateInput(new Date());
  const [year, month] = businessToday.split('-').map(Number);
  const today = businessDayStart(businessToday);
  const tomorrow = businessDayStart(dateKeyOffset(businessToday, 1));
  if (period === 'yesterday') return { start: businessDayStart(dateKeyOffset(businessToday, -1)), end: today, label: 'kemarin' };
  if (period === 'thisMonth') return { start: businessDayStart(`${year}-${String(month).padStart(2,'0')}-01`), end: businessDayStart(`${month === 12 ? year + 1 : year}-${String(month === 12 ? 1 : month + 1).padStart(2,'0')}-01`), label: 'bulan ini' };
  if (period === 'lastMonth') {
    const previous = new Date(Date.UTC(year, month - 2, 1));
    const previousYear = previous.getUTCFullYear(); const previousMonth = previous.getUTCMonth() + 1;
    return { start: businessDayStart(`${previousYear}-${String(previousMonth).padStart(2,'0')}-01`), end: businessDayStart(`${year}-${String(month).padStart(2,'0')}-01`), label: 'bulan lalu' };
  }
  if (period === 'custom') {
    if (!customStart || !customEnd) return null;
    const start = businessDayStart(customStart); const end = businessDayStart(dateKeyOffset(customEnd, 1));
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return null;
    return { start, end, label: 'rentang tanggal' };
  }
  return { start: today, end: tomorrow, label: 'hari ini' };
}

function businessDatesInRange(start, end) {
  const firstDate = businessDateInput(start);
  const lastDate = businessDateInput(new Date(end.getTime() - 1));
  const dates = [];
  for (let date = firstDate; date <= lastDate; date = dateKeyOffset(date, 1)) dates.push(date);
  return dates;
}

function buildDailyRevenueRows(orders, sessions, start, end) {
  const dates = businessDatesInRange(start, end);

  const orderTotals = new Map();
  const entertainmentTotals = new Map();
  (orders || []).filter(order => order.status === 'paid').forEach(order => {
    const date = businessDateInput(new Date(order.paid_at || order.created_at));
    orderTotals.set(date, (orderTotals.get(date) || 0) + Number(order.total || 0));
    entertainmentTotals.set(date, (entertainmentTotals.get(date) || 0) + receiptEntertainmentFee(order));
  });
  const rentalTotals = new Map();
  (sessions || []).forEach(row => {
    const date = businessDateInput(new Date(row.ended_at));
    rentalTotals.set(date, (rentalTotals.get(date) || 0) + Number(row.total_amount || 0));
  });

  return dates.map(date => {
    const mahjong = (rentalTotals.get(date) || 0) + (entertainmentTotals.get(date) || 0);
    const orderTotal = orderTotals.get(date) || 0;
    const total = orderTotal || mahjong;
    return { date, mahjong, resto: Math.max(0, orderTotal - mahjong), total };
  });
}

function buildDailyPeakActivityRows(sessions, restoOrders, start, end) {
  const dates = businessDatesInRange(start, end);
  const rows = new Map(dates.map(date => [date, { date, mahjongHours: new Map(), restoHours: new Map() }]));
  const addActivity = (source, timestampField, target) => (source || []).forEach(item => {
    const timestamp = new Date(item[timestampField]);
    const date = businessDateInput(timestamp);
    const row = rows.get(date);
    if (!row) return;
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jakarta', hour: '2-digit', hourCycle: 'h23' }).format(timestamp));
    const counts = row[target];
    counts.set(hour, (counts.get(hour) || 0) + 1);
  });
  addActivity(sessions, 'started_at', 'mahjongHours');
  addActivity(restoOrders, 'created_at', 'restoHours');

  const busiest = hours => [...hours.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0] || null;
  return dates.map(date => {
    const row = rows.get(date);
    const mahjongPeak = busiest(row.mahjongHours);
    const restoPeak = busiest(row.restoHours);
    const mahjong = [...row.mahjongHours.values()].reduce((sum, count) => sum + count, 0);
    const resto = [...row.restoHours.values()].reduce((sum, count) => sum + count, 0);
    return {
      date, mahjong, resto,
      mahjongPeak: mahjongPeak ? { hour: mahjongPeak[0], count: mahjongPeak[1] } : null,
      restoPeak: restoPeak ? { hour: restoPeak[0], count: restoPeak[1] } : null
    };
  });
}

function StoreClosingDialog({ onClose, onConfirm, saving }) {
  const businessDate = businessDateInput(new Date());
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState('');
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [actualCash, setActualCash] = useState('');
  const [actualQris, setActualQris] = useState('');
  const [actualDebit, setActualDebit] = useState('');
  const [notes, setNotes] = useState('');
  useEffect(() => {
    let active = true;
    supabase.rpc('get_store_day_summary', { p_business_date: businessDate }).then(({ data, error }) => {
      if (!active) return;
      if (error) setSummaryError(`Ringkasan belum dapat dimuat: ${error.message}. Pastikan SQL penutupan toko sudah dijalankan.`);
      else setSummary(data);
      setLoadingSummary(false);
    });
    return () => { active = false; };
  }, [businessDate]);
  const cash = Math.max(0, Math.floor(Number(actualCash) || 0));
  const qris = Math.max(0, Math.floor(Number(actualQris) || 0));
  const debit = Math.max(0, Math.floor(Number(actualDebit) || 0));
  const expected = Number(summary?.expected_total || 0);
  const actual = cash + qris + debit;
  const difference = actual - expected;
  const inputsComplete = [actualCash,actualQris,actualDebit].every(value=>value.trim()!=='');
  const numberInput = (label, expectedValue, value, setValue) => <label className="closing-method"><span><b>{label}</b><small>Seharusnya {money(expectedValue)}</small></span><input required type="number" min="0" step="1" value={value} onChange={event=>setValue(event.target.value)} placeholder="Jumlah aktual"/></label>;
  return <div className="overlay" onClick={()=>!saving&&onClose()}><form className="modal store-closing-modal" role="dialog" aria-modal="true" aria-label="Tutup toko" onClick={event=>event.stopPropagation()} onSubmit={event=>{event.preventDefault();onConfirm({businessDate,cash,qris,debit,notes});}}>
    <button type="button" className="modal-close" onClick={onClose} disabled={saving}><X size={18}/></button><div className="eyebrow">TUTUP OPERASIONAL</div><h2>Tutup toko hari ini</h2><p>Periode operasional dihitung dari pukul 06.00 sampai pukul 06.00 berikutnya. Masukkan jumlah aktual agar sistem dapat membandingkannya dengan transaksi tersimpan.</p>
    {summaryError?<div className="settings-error">{summaryError}</div>:loadingSummary?<div className="data-empty">Menghitung omzet hari ini…</div>:<>
      {summary.active_sessions>0&&<div className="settings-error">Masih ada {summary.active_sessions} sesi Mahjong aktif. Selesaikan semua sesi sebelum tutup toko.</div>}
      <div className="closing-expected"><span>Omzet seharusnya</span><b>{money(expected)}</b></div>
      <div className="closing-methods">{numberInput('Tunai',summary.expected_cash,actualCash,setActualCash)}{numberInput('QRIS',summary.expected_qris,actualQris,setActualQris)}{numberInput('Kartu debit/kredit',summary.expected_debit,actualDebit,setActualDebit)}</div>
      <label className="closing-notes">Catatan (opsional)<textarea rows="2" maxLength="500" value={notes} onChange={event=>setNotes(event.target.value)} placeholder="Contoh: selisih karena uang kembalian"/></label>
      <div className={`closing-difference ${difference===0?'balanced':difference>0?'surplus':'shortage'}`}><span>Aktual {money(actual)} · Selisih</span><b>{difference>0?'+':''}{money(difference)}</b></div>
      <small className="closing-help">Selisih positif berarti lebih, negatif berarti kurang.</small>
    </>}
    <div className="closing-actions"><button type="button" onClick={onClose}>Batal</button><button type="submit" className="pay-button" disabled={saving||loadingSummary||!inputsComplete||!!summaryError||Number(summary?.active_sessions)>0}>{saving?'Menyimpan penutupan…':'Konfirmasi tutup toko'}</button></div>
  </form></div>;
}

function HistoryDayDetail({ closing, date, orders, loading, error, onBack }) {
  const totals = orders.reduce((result, order) => {
    const amount = Number(order.total || 0);
    result.revenue += amount;
    result.subtotal += Number(order.subtotal || 0);
    result.tax += Number(order.tax || 0);
    result.cash += order.payment_method === 'cash' ? amount : 0;
    result.qris += order.payment_method === 'qris' ? amount : 0;
    result.card += order.payment_method === 'debit' ? amount : 0;
    return result;
  }, { revenue: 0, subtotal: 0, tax: 0, cash: 0, qris: 0, card: 0 });
  const dateLabel = new Date(`${date}T12:00:00+07:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const differenceTone = Number(closing.difference) === 0 ? 'balanced' : Number(closing.difference) > 0 ? 'surplus' : 'shortage';
  return <section className="history-detail-page">
    <header className="history-detail-header"><button className="history-back-button" onClick={onBack}><ArrowLeft size={16}/> Kembali ke daftar tanggal</button><div><div className="eyebrow">LAPORAN TUTUP TOKO</div><h1>{dateLabel}</h1><p>Periode 06.00 hingga 06.00 hari berikutnya · Ditutup {new Date(closing.closed_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })}{closing.notes ? ` · Catatan: ${closing.notes}` : ''}</p></div></header>
    <section className={`history-reconciliation ${differenceTone}`}><div className="history-recon-heading"><div><div className="eyebrow">REKONSILIASI HARIAN</div><h2>Omzet dan uang aktual</h2></div><span className={`history-recon-status ${differenceTone}`}>{Number(closing.difference) === 0 ? 'Seimbang' : Number(closing.difference) > 0 ? 'Lebih' : 'Kurang'}</span></div><div className="history-recon-total"><article><span>Omzet seharusnya</span><b>{money(closing.expected_total)}</b></article><article><span>Uang aktual dihitung</span><b>{money(closing.actual_total)}</b></article><article><span>Selisih akhir</span><b>{Number(closing.difference) > 0 ? '+' : ''}{money(closing.difference)}</b></article></div><div className="history-method-grid">{[['Tunai', 'expected_cash', 'actual_cash'], ['QRIS', 'expected_qris', 'actual_qris'], ['Kartu debit/kredit', 'expected_debit', 'actual_debit']].map(([label, expectedKey, actualKey]) => { const expected = Number(closing[expectedKey] || 0); const actual = Number(closing[actualKey] || 0); const diff = actual - expected; return <article key={label}><b>{label}</b><div><span>Seharusnya</span><strong>{money(expected)}</strong></div><div><span>Aktual</span><strong>{money(actual)}</strong></div><div className="history-method-diff"><span>Selisih</span><strong>{diff > 0 ? '+' : ''}{money(diff)}</strong></div></article>; })}</div></section>
    <section className="history-sales-section"><div className="history-section-heading"><div><div className="eyebrow">RINGKASAN PENJUALAN</div><h2>Penjualan hari itu</h2></div><span>{loading ? 'Memuat…' : `${orders.length} transaksi`}</span></div>{!loading && <div className="history-sales-summary"><article><span>Omzet transaksi termuat</span><b>{money(totals.revenue)}</b></article><article><span>Subtotal menu/sewa</span><b>{money(totals.subtotal)}</b></article><article><span>PPN 10%</span><b>{money(totals.tax)}</b></article><article><span>Tunai</span><b>{money(totals.cash)}</b></article><article><span>QRIS</span><b>{money(totals.qris)}</b></article><article><span>Kartu debit/kredit</span><b>{money(totals.card)}</b></article></div>}
      {!loading && !error && totals.revenue !== Number(closing.expected_total) && <div className="history-data-warning">Jumlah detail transaksi yang termuat berbeda dari omzet penutupan. Periksa rincian di bawah atau akses data transaksi.</div>}
      <div className="history-transactions"><div className="history-section-heading"><div><h2>Rincian transaksi</h2><p>Daftar pesanan, item, jumlah, metode pembayaran, dan total.</p></div><span>{loading ? 'Memuat rincian…' : `${orders.length} transaksi`}</span></div>{error ? <div className="app-message">{error}</div> : loading ? <div className="data-empty">Memuat rincian transaksi…</div> : orders.length ? <div className="history-transaction-list">{orders.map(order => { const items = Array.isArray(order.items) ? order.items : []; const orderType = order.order_type === 'take_away' ? 'Take away' : items.some(item => (item.product_name || '').startsWith('Sewa Mahjong')) ? `Mahjong · ${orderTableName(order)}` : `Dine in · ${orderTableName(order)}`; const payment = order.payment_method === 'cash' ? 'Tunai' : order.payment_method === 'qris' ? 'QRIS' : 'Kartu debit/kredit'; return <article className="history-transaction" key={order.id}><header><div><b>Transaksi #{order.order_number || String(order.id).slice(0, 8)}</b><span>{orderType}</span></div><div className="history-transaction-meta"><span>{new Date(order.paid_at || order.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span><span className="payment-pill">{payment}</span></div></header><div className="history-transaction-items">{items.length ? items.map((item, index) => { const quantity = Number(item.quantity || 1); const unitPrice = Number(item.unit_price || 0); const lineTotal = Number(item.subtotal ?? unitPrice * quantity); return <div key={`${order.id}-${index}`}><span><b>{displayOrderItemName(item)}</b><small>{isMahjongRentalItem(item) ? `× ${quantity} jam` : `${quantity} × ${money(unitPrice)}`}</small></span><strong>{money(lineTotal)}</strong></div>; }) : <span className="muted">Rincian item tidak tersedia.</span>}</div><footer><div><span>Subtotal</span><b>{money(order.subtotal)}</b></div><div><span>PPN 10%</span><b>{money(order.tax)}</b></div><div className="history-transaction-total"><span>Total dibayar</span><b>{money(order.total)}</b></div></footer></article>; })}</div> : <div className="data-empty">Belum ada rincian transaksi yang dapat ditampilkan untuk tanggal ini.</div>}</div>
    </section>
  </section>;
}

function HistoryPage({ isAdmin }) {
  const businessToday = businessDateInput(new Date());
  const currentMonth = businessToday.slice(0, 7);
  const [month, setMonth] = useState(currentMonth);
  const [closings, setClosings] = useState([]);
  const [selectedDate, setSelectedDate] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const selectedClosing = closings.find(item => item.business_date === selectedDate) || null;
  const [year, monthNumber] = month.split('-').map(Number);
  const monthStart = new Date(year, monthNumber - 1, 1);
  const daysInMonth = new Date(year, monthNumber, 0).getDate();
  const monthLabel = monthStart.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

  useEffect(() => {
    if (!supabase) { setLoadingHistory(false); setHistoryError('Koneksi Supabase belum tersedia.'); return; }
    let active = true;
    const firstDate = `${month}-01`;
    const lastDate = `${month}-${String(daysInMonth).padStart(2, '0')}`;
    setLoadingHistory(true);
    setHistoryError('');
    supabase.from('store_closings').select('*').gte('business_date', firstDate).lte('business_date', lastDate).order('business_date', { ascending: true }).then(({ data, error }) => {
      if (!active) return;
      if (error) setHistoryError(`Daftar tutup toko gagal dimuat: ${error.message}`);
      setClosings(data || []);
      setLoadingHistory(false);
    });
    return () => { active = false; };
  }, [month, daysInMonth, isAdmin]);

  useEffect(() => {
    if (!selectedClosing || !selectedDate || !supabase) { setOrders([]); return; }
    let active = true;
    const start = businessDayStart(selectedDate);
    const end = businessDayStart(dateKeyOffset(selectedDate, 1));
    setLoadingOrders(true);
    setHistoryError('');
    supabase.from('orders').select('id,order_number,order_type,table_number,status,payment_method,subtotal,tax,total,items,created_at,paid_at').eq('status', 'paid').gte('created_at', start.toISOString()).lt('created_at', end.toISOString()).order('created_at', { ascending: false }).then(({ data, error }) => {
      if (!active) return;
      if (error) setHistoryError(`Detail penjualan gagal dimuat: ${error.message}`);
      setOrders(data || []);
      setLoadingOrders(false);
    });
    return () => { active = false; };
  }, [selectedDate, selectedClosing?.id]);

  function shiftMonth(delta) {
    const next = new Date(year, monthNumber - 1 + delta, 1);
    const nextKey = localDateInput(next).slice(0, 7);
    if (nextKey > currentMonth) return;
    setMonth(nextKey);
    setSelectedDate(null);
    setHistoryError('');
  }
  const dates = Array.from({ length: daysInMonth }, (_, index) => {
    const day = index + 1;
    const date = `${month}-${String(day).padStart(2, '0')}`;
    return { day, date, closing: closings.find(item => item.business_date === date) };
  });

  if (selectedClosing) return <HistoryDayDetail closing={selectedClosing} date={selectedDate} orders={orders} loading={loadingOrders} error={historyError} onBack={() => { setSelectedDate(null); setHistoryError(''); }} />;
  return <section className="daily-history history-list-page">
    <div className="history-heading"><div><div className="eyebrow">LAPORAN KASIR</div><h1>Riwayat harian</h1><p>Pilih tanggal tutup toko untuk membuka detail lengkap penjualan.</p></div></div>
    <div className="history-month-toolbar"><button type="button" disabled={!isAdmin} onClick={() => shiftMonth(-1)} aria-label="Bulan sebelumnya"><ArrowLeft size={15}/></button><h2>{monthLabel}</h2><button type="button" disabled={!isAdmin || month >= currentMonth} onClick={() => shiftMonth(1)} aria-label="Bulan berikutnya"><ArrowLeft className="month-next-icon" size={15}/></button></div>
    {historyError && <div className="app-message">{historyError}</div>}
    {loadingHistory ? <div className="data-empty">Memuat tanggal tutup toko...</div> : <div className="history-days-list">{dates.map(({ day, date, closing }) => <button type="button" key={date} className={`history-day-row ${closing ? 'is-closed' : ''}`} disabled={!closing} onClick={() => { setSelectedDate(date); setLoadingOrders(true); setHistoryError(''); }}><span className="history-day-number">{String(day).padStart(2, '0')}</span><span className="history-day-name">{new Date(`${date}T00:00:00`).toLocaleDateString('id-ID', { weekday: 'long' })}</span><span className={`history-day-status ${closing ? 'closed' : ''}`}>{closing ? 'Toko ditutup' : date > businessToday ? 'Belum tiba' : !isAdmin && date !== businessToday ? '—' : 'Belum tutup toko'}</span>{closing ? <><span className="history-day-revenue">Omzet {money(closing.expected_total)}</span><span className={`history-day-difference ${Number(closing.difference) < 0 ? 'negative' : ''}`}>Selisih {Number(closing.difference) > 0 ? '+' : ''}{money(closing.difference)}</span><ArrowUpRight size={16}/></> : <span className="history-day-empty">—</span>}</button>)}</div>}
  </section>;
}

function ActivityPeriodFilter({ period, setPeriod, startDate, setStartDate, endDate, setEndDate }) {
  return <div className="dashboard-range activity-period-range"><b>Periode</b><div className="dashboard-range-presets">{[['today', 'Today'], ['yesterday', 'Yesterday'], ['thisMonth', 'This month'], ['date', 'Pilih tanggal']].map(([key, label]) => <button type="button" key={key} className={period === key ? 'range-active' : ''} onClick={() => setPeriod(key)}>{label}</button>)}</div>{period === 'date' && <div className="dashboard-custom-range"><label>Dari tanggal<input type="date" value={startDate} max={endDate || undefined} onChange={event => setStartDate(event.target.value)}/></label><label>Sampai tanggal<input type="date" value={endDate} min={startDate || undefined} onChange={event => setEndDate(event.target.value)}/></label></div>}</div>;
}

function ActivityLogPage({ mahjongTables = [] }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [displayLimit, setDisplayLimit] = useState(10);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState('today');
  const [startDate, setStartDate] = useState(jakartaDateKey());
  const [endDate, setEndDate] = useState(jakartaDateKey());
  const bounds = jakartaPeriodBounds(period, startDate, endDate);

  async function loadEntries() {
    if (!supabase) { setError('Koneksi Supabase belum tersedia.'); setLoading(false); return; }
    setLoading(true);
    setError('');
    const { data, error: queryError } = await supabase.from('activity_logs').select('*').gte('created_at', bounds.start).lt('created_at', bounds.end).order('created_at', { ascending: false }).range(0, 49);
    if (queryError) setError(`Log aktivitas gagal dimuat: ${queryError.message}`);
    setEntries(filterActivityEntries(data || []));
    setOffset((data || []).length);
    setHasMore((data || []).length === 50);
    setDisplayLimit(10);
    setLoading(false);
  }

  function filterActivityEntries(rows) {
    return rows.filter(entry => {
      if (entry.table_name === 'products' && entry.action === 'UPDATE' && /^Stok .+ diubah:/.test(entry.summary)) return false;
      if (entry.table_name === 'mahjong_sessions' && entry.action !== 'INSERT' && !/ (ditutup|dibatalkan) · /.test(entry.summary)) return false;
      if (entry.table_name === 'orders' && entry.action === 'UPDATE') return false;
      return true;
    });
  }

  async function loadMoreEntries() {
    if (!supabase || loadingMore) return;
    if (!hasMore) { setDisplayLimit(current => current + 50); return; }
    setLoadingMore(true);
    const nextOffset = offset;
    const { data, error: queryError } = await supabase.from('activity_logs').select('*').gte('created_at', bounds.start).lt('created_at', bounds.end).order('created_at', { ascending: false }).range(nextOffset, nextOffset + 49);
    if (queryError) setError(`Log berikutnya gagal dimuat: ${queryError.message}`);
    else {
      setEntries(current => [...current, ...filterActivityEntries(data || [])]);
      setOffset(nextOffset + (data || []).length);
      setHasMore((data || []).length === 50);
      setDisplayLimit(current => current + 50);
    }
    setLoadingMore(false);
  }

  useEffect(() => { loadEntries(); }, [period, startDate, endDate]);
  const visibleEntries = entries.filter(entry => `${entry.actor_name} ${entry.actor_role || ''} ${entry.summary}`.toLowerCase().includes(search.toLowerCase()));
  const shownEntries = visibleEntries.slice(0, displayLimit);
  const actionLabel = entry => entry.table_name === 'orders' ? 'Pembelian' : entry.table_name === 'mahjong_sessions' ? (entry.summary.includes(' dibatalkan · ') ? 'Sesi dibatalkan' : entry.action === 'INSERT' ? 'Sesi dimulai' : 'Sesi ditutup') : ({ INSERT: 'Ditambahkan', UPDATE: 'Diubah', DELETE: 'Dihapus' }[entry.action] || entry.action);
  const friendlySummary = entry => {
    if (entry.table_name !== 'orders' || !entry.details?.after) return entry.summary;
    const order = entry.details.after;
    const items = Array.isArray(order.items) ? order.items : [];
    const mahjongRental = items.find(item => String(item.product_name || '').startsWith('Sewa Mahjong'));
    const tableLabel = order.table_number ? orderTableName(order, mahjongTables) : '';
    const location = order.order_type === 'take_away' ? 'Take away' : `Meja ${tableLabel}`;
    const soldItems = items.filter(item => !String(item.product_name || '').startsWith('Sewa Mahjong'));
    if (soldItems.length) return `${location} beli ${soldItems.map(item => `${item.product_name || 'Menu'} × ${item.quantity || 1}`).join(', ')}`;
    return mahjongRental ? `${location} selesai sewa × ${mahjongRental.quantity || 1} jam` : entry.summary;
  };

  return <section className="activity-log-page">
    <div className="activity-log-heading"><div><div className="eyebrow">AUDIT OPERASIONAL</div><h1>Log aktivitas</h1><p>Perubahan data utama, akun yang melakukannya, dan waktu kejadian.</p></div><button type="button" className="activity-log-refresh" onClick={loadEntries} disabled={loading}><RefreshCw size={15}/>{loading ? 'Memuat…' : 'Muat ulang'}</button></div>
    <ActivityPeriodFilter period={period} setPeriod={setPeriod} startDate={startDate} setStartDate={setStartDate} endDate={endDate} setEndDate={setEndDate}/>
    <label className="activity-log-search"><Search size={17}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Cari aktivitas, nama akun, atau data…"/></label>
    {error && <div className="activity-log-notice">{error}. Pastikan <b>supabase/activity-logs.sql</b> sudah dijalankan di SQL Editor.</div>}
    {loading ? <div className="data-empty">Memuat log aktivitas…</div> : visibleEntries.length ? <><div className="activity-log-list">{shownEntries.map(entry => <article className="activity-log-entry" key={entry.id}>
        <div className={`activity-log-action action-${String(entry.action).toLowerCase()}`}><History size={16}/><span>{actionLabel(entry)}</span></div>
        <div className="activity-log-content"><div className="activity-log-summary"><b>{friendlySummary(entry)}</b></div>
          <div className="activity-log-meta"><span className="activity-log-actor"><UserRound size={13}/>{entry.actor_name}{entry.actor_role ? ` · ${entry.actor_role}` : ''}</span><time dateTime={entry.created_at}>{new Date(entry.created_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Jakarta' })}</time></div>
        </div>
      </article>)}</div>{(hasMore || visibleEntries.length > displayLimit) && <button type="button" className="activity-load-more" onClick={loadMoreEntries} disabled={loadingMore}>{loadingMore ? 'Memuat…' : `Muat 50 lagi · ${shownEntries.length} dari ${visibleEntries.length}${hasMore ? '+' : ''}`}</button>}</> : <div className="data-empty">{entries.length ? 'Tidak ada aktivitas yang cocok dengan pencarian.' : 'Belum ada aktivitas yang tercatat.'}</div>}
  </section>;
}

function InventoryPage({products,loading,onSaveStock,onLoadStockHistory}) {
  const [search,setSearch]=useState('');
  const [drafts,setDrafts]=useState({});
  const [savingId,setSavingId]=useState(null);
  const [stockHistory,setStockHistory]=useState([]);
  const [historyLoading,setHistoryLoading]=useState(true);
  const [historyLoadingMore,setHistoryLoadingMore]=useState(false);
  const [historyHasMore,setHistoryHasMore]=useState(false);
  const [historyDisplayLimit,setHistoryDisplayLimit]=useState(10);
  const [historyOffset,setHistoryOffset]=useState(0);
  const [historyError,setHistoryError]=useState('');
  const [historyPeriod,setHistoryPeriod]=useState('today');
  const [historyStartDate,setHistoryStartDate]=useState(jakartaDateKey());
  const [historyEndDate,setHistoryEndDate]=useState(jakartaDateKey());
  const historyBounds=jakartaPeriodBounds(historyPeriod,historyStartDate,historyEndDate);
  const visible=products.filter(product=>`${product.name} ${product.category||''}`.toLowerCase().includes(search.toLowerCase()));
  function currentStock(product){return drafts[product.id]??String(product.stock??0);}
  async function refreshHistory(){
    const result=await onLoadStockHistory(0,49,historyBounds.start,historyBounds.end);
    setStockHistory(result.data||[]);
    setHistoryOffset((result.data||[]).length);
    setHistoryHasMore((result.data||[]).length===50);
    setHistoryDisplayLimit(10);
    setHistoryError(result.error?`Riwayat stok gagal dimuat: ${result.error.message}`:'');
    setHistoryLoading(false);
  }
  async function loadMoreStockHistory(){
    if(historyLoadingMore)return;
    if(!historyHasMore){setHistoryDisplayLimit(current=>current+50);return;}
    setHistoryLoadingMore(true);
    const result=await onLoadStockHistory(historyOffset,historyOffset+49,historyBounds.start,historyBounds.end);
    if(result.error)setHistoryError(`Riwayat stok gagal dimuat: ${result.error.message}`);
    else{const rows=result.data||[];setStockHistory(current=>[...current,...rows]);setHistoryOffset(current=>current+rows.length);setHistoryHasMore(rows.length===50);setHistoryDisplayLimit(current=>current+50);}
    setHistoryLoadingMore(false);
  }
  useEffect(()=>{let active=true;setHistoryLoading(true);onLoadStockHistory(0,49,historyBounds.start,historyBounds.end).then(result=>{if(!active)return;const rows=result.data||[];setStockHistory(rows);setHistoryOffset(rows.length);setHistoryHasMore(rows.length===50);setHistoryDisplayLimit(10);setHistoryError(result.error?`Riwayat stok gagal dimuat: ${result.error.message}`:'');setHistoryLoading(false);}).catch(error=>{if(!active)return;setHistoryError(`Riwayat stok gagal dimuat: ${error.message}`);setHistoryLoading(false);});return()=>{active=false};},[historyPeriod,historyStartDate,historyEndDate]);
  async function save(product){const value=Math.max(0,Math.floor(Number(currentStock(product))||0));setSavingId(product.id);const saved=await onSaveStock(product,value);setSavingId(null);if(saved){setDrafts(current=>{const next={...current};delete next[product.id];return next;});await refreshHistory();}}
  return <section className="inventory-page"><div className="inventory-heading"><div><div className="eyebrow">PENGELOLAAN PERSEDIAAN</div><h1>Inventory</h1><p>Atur jumlah stok menu yang tersedia di kafe.</p></div><div className="inventory-count"><Boxes size={18}/><b>{products.length} produk</b></div></div><label className="inventory-search"><Search size={17}/><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Cari nama produk..."/></label>{loading?<div className="data-empty">Memuat produk...</div>:visible.length?<div className="inventory-list">{visible.map(product=>{const value=currentStock(product);return <article className="inventory-row" key={product.id}><div className="inventory-product-image">{product.image_url?<img src={product.image_url} alt=""/>:<span>☕</span>}</div><div className="inventory-product-name"><b>{product.name}</b><small>{product.category||'Tanpa kategori'} · {product.is_available?'Aktif':'Nonaktif'}</small></div><div className={`stock-state ${Number(value)<=5?'stock-low':''}`}>{Number(value)<=5?'Stok menipis':'Stok tersedia'}</div><div className="stock-controls"><button aria-label={`Kurangi stok ${product.name}`} onClick={()=>setDrafts(current=>({...current,[product.id]:String(Math.max(0,(Number(currentStock(product))||0)-1))}))}>−</button><input aria-label={`Jumlah stok ${product.name}`} type="number" min="0" step="1" value={value} onChange={event=>setDrafts(current=>({...current,[product.id]:event.target.value}))}/><button aria-label={`Tambah stok ${product.name}`} onClick={()=>setDrafts(current=>({...current,[product.id]:String((Number(currentStock(product))||0)+1)}))}>+</button></div><button className="stock-save" disabled={savingId===product.id||Number(value)===Number(product.stock)} onClick={()=>save(product)}>{savingId===product.id?'Menyimpan...':'Simpan'}</button></article>})}</div>:<div className="data-empty">Produk tidak ditemukan.</div>}<section className="stock-history"><header><div><h2>Riwayat penambahan stok</h2><p>Catatan stok yang ditambahkan beserta akun dan waktunya.</p></div><span>{stockHistory.length} aktivitas dimuat</span></header><ActivityPeriodFilter period={historyPeriod} setPeriod={setHistoryPeriod} startDate={historyStartDate} setStartDate={setHistoryStartDate} endDate={historyEndDate} setEndDate={setHistoryEndDate}/>{historyLoading?<div className="stock-history-empty">Memuat riwayat stok...</div>:historyError?<div className="stock-history-empty">{historyError}. Jalankan <b>supabase/stock-restock-history.sql</b> di SQL Editor.</div>:stockHistory.length?<><div className="stock-history-list">{stockHistory.slice(0,historyDisplayLimit).map(entry=><article className="stock-history-row" key={entry.id}><div className="stock-history-product"><b>{entry.product_name}</b><small>Stok {entry.previous_stock} → {entry.new_stock}</small></div><span className="stock-history-quantity">+{entry.quantity_added}</span><div className="stock-history-actor"><b>{entry.actor_name}</b><small>{new Date(entry.created_at).toLocaleString('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Bangkok'})}</small></div></article>)}</div>{(historyHasMore||stockHistory.length>historyDisplayLimit)&&<button type="button" className="activity-load-more" onClick={loadMoreStockHistory} disabled={historyLoadingMore}>{historyLoadingMore?"Memuat…":`Muat 50 lagi · ${Math.min(historyDisplayLimit,stockHistory.length)} dari ${stockHistory.length}${historyHasMore?"+":""}`}</button>}</>:<div className="stock-history-empty">Belum ada penambahan stok.</div>}</section></section>;
}
function SettingsPage({profile,isAdmin,bootstrapEligible,onBootstrap,onChangePassword,onCreateAccount,onListAccounts,onLogout,onInstallApp,onConnectPrinter,printerStatus,printerMessage}) {
  const [currentPassword,setCurrentPassword]=useState('');
  const [newPassword,setNewPassword]=useState('');
  const [confirmPassword,setConfirmPassword]=useState('');
  const [accountForm,setAccountForm]=useState({fullName:'',username:'',password:'',role:'cashier'});
  const [accounts,setAccounts]=useState([]);
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [installMessage,setInstallMessage]=useState('');
  useEffect(()=>{if(isAdmin) onListAccounts().then(result=>{if(result.error)setError(result.error);else setAccounts(result.data||[]);});},[isAdmin]);
  async function changePassword(event){event.preventDefault();setNotice('');setError('');if(newPassword.length<8){setError('Password baru minimal 8 karakter.');return;}if(newPassword!==confirmPassword){setError('Konfirmasi password belum sama.');return;}setBusy(true);const result=await onChangePassword(currentPassword,newPassword);setBusy(false);if(result.error){setError(result.error);return;}setCurrentPassword('');setNewPassword('');setConfirmPassword('');setNotice('Password berhasil diganti.');}
  async function createAccount(event){event.preventDefault();setNotice('');setError('');if(accountForm.password.length<8){setError('Password akun minimal 8 karakter.');return;}setBusy(true);const result=await onCreateAccount(accountForm);setBusy(false);if(result.error){setError(result.error);return;}setAccountForm({fullName:'',username:'',password:'',role:'cashier'});setNotice(`Akun ${result.data?.username||accountForm.username} berhasil dibuat.`);const refreshed=await onListAccounts();if(!refreshed.error)setAccounts(refreshed.data||[]);}
  async function bootstrap(){setBusy(true);setError('');const result=await onBootstrap();setBusy(false);if(result.error)setError(result.error);else setNotice('Akun ini sekarang menjadi Admin.');}
  return <section className="settings-page"><div className="settings-heading"><div><div className="eyebrow">AKUN DAN AKSES</div><h1>Pengaturan</h1><p>Kelola password dan akun staf kafe.</p></div><span className="settings-role">{isAdmin?'Admin':profile?.role==='cashier'?'Karyawan':profile?.role==='kitchen'?'Kitchen':'Kasir'}</span></div>
    {notice&&<div className="settings-notice">{notice}</div>}{error&&<div className="settings-error">{error}</div>}
    {bootstrapEligible&&!isAdmin&&<article className="settings-card bootstrap-admin"><div><h2>Jadikan akun ini Admin</h2><p>Akun ini satu-satunya akun dan belum ada Admin. Aktifkan hak Admin untuk mulai mengelola staf dan pengaturan.</p></div><button className="pay-button" disabled={busy} onClick={bootstrap}>{busy?'Memproses...':'Aktifkan Admin'}</button></article>}
     <article className="settings-card"><div className="settings-card-heading"><div><h2>Ganti password</h2><p>Perbarui password akun yang sedang masuk.</p></div></div><form className="settings-form password-form" onSubmit={changePassword}><label>Password saat ini<input type="password" autoComplete="current-password" required value={currentPassword} onChange={event=>setCurrentPassword(event.target.value)}/></label><label>Password baru<input type="password" autoComplete="new-password" minLength="8" required value={newPassword} onChange={event=>setNewPassword(event.target.value)} placeholder="Minimal 8 karakter"/></label><label>Ulangi password baru<input type="password" autoComplete="new-password" minLength="8" required value={confirmPassword} onChange={event=>setConfirmPassword(event.target.value)}/></label><button className="pay-button" disabled={busy}>Simpan password</button></form></article>
     <article className="settings-card printer-settings-card"><div className="settings-card-heading"><div><h2>Printer struk Bluetooth</h2><p>Hubungkan printer sekali. Setelah itu struk tercetak otomatis saat transaksi selesai.</p></div><span className={`printer-status printer-status-${printerStatus}`}>{printerStatus==='connected'?'Terhubung':printerStatus==='saved'?'Siap digunakan':printerStatus==='connecting'?'Menghubungkan…':printerStatus==='unsupported'?'Tidak didukung':'Belum terhubung'}</span></div><div className="printer-settings-actions"><button type="button" className="pay-button" onClick={onConnectPrinter} disabled={printerStatus==='connecting'}>{printerStatus==='connecting'?'Menghubungkan…':printerStatus==='connected'||printerStatus==='saved'?'Pilih printer lain':'Hubungkan printer'}</button><small>Pastikan Bluetooth aktif, printer sudah dipasangkan di pengaturan Android, dan gunakan Chrome Android terbaru.</small></div>{printerMessage&&<p className="printer-settings-message">{printerMessage}</p>}</article>
     <article className="settings-card settings-mobile-account-actions"><div className="settings-card-heading"><div><h2>Akses aplikasi</h2><p>Pasang aplikasi atau keluar dari akun ini.</p></div></div><div className="settings-account-buttons"><button type="button" className="pay-button" onClick={async()=>setInstallMessage(await onInstallApp())}><Download size={17}/>Download APP</button><button type="button" className="settings-logout-button" onClick={onLogout}><LogOut size={17}/>Keluar</button></div>{installMessage&&<p className="settings-install-message">{installMessage}</p>}</article>
    {isAdmin&&<article className="settings-card"><div className="settings-card-heading"><div><h2>Tambah akun</h2><p>Buat akun menggunakan username dan password tanpa email. Karyawan kasir membuka Kasir, sedangkan akun Kitchen hanya membuka Kitchen Display.</p></div></div><form className="settings-form account-form" onSubmit={createAccount}><label>Nama lengkap<input required maxLength="100" value={accountForm.fullName} onChange={event=>setAccountForm(current=>({...current,fullName:event.target.value}))} placeholder="Nama karyawan"/></label><label>Username<input required minLength="3" maxLength="32" pattern="[A-Za-z0-9._-]+" value={accountForm.username} onChange={event=>setAccountForm(current=>({...current,username:event.target.value}))} placeholder="contoh: kasir01"/></label><label>Jenis akun<select value={accountForm.role} onChange={event=>setAccountForm(current=>({...current,role:event.target.value}))}><option value="owner">Admin</option><option value="cashier">Karyawan kasir</option><option value="kitchen">Kitchen / Dapur</option></select></label><label>Password awal<input type="password" minLength="8" required value={accountForm.password} onChange={event=>setAccountForm(current=>({...current,password:event.target.value}))} placeholder="Minimal 8 karakter"/></label><button className="pay-button" disabled={busy}>{busy?'Membuat akun...':'Buat akun'}</button></form><div className="accounts-list"><h3>Akun staf</h3>{accounts.length?accounts.map(account=><div className="account-row" key={account.id}><div><b>{account.full_name||account.username}</b><small>Username: {account.username}</small></div><span>{['owner','manager'].includes(account.role)?'Admin':account.role==='kitchen'?'Kitchen':'Karyawan'}</span></div>):<p>Belum ada akun staf.</p>}</div></article>}
  </section>;
}

function ProductCategoryDropdown({ categories, value, onChange }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const selected = categories.find(category => String(category.id) === String(value));
  useEffect(() => {
    if (!open) return undefined;
    const closeOnOutsideClick = event => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnEscape = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);
  return <div className={`product-category-dropdown${open ? ' is-open' : ''}`} ref={rootRef}>
    <button type="button" className="product-category-trigger" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen(current => !current)}>
      <span className={selected ? '' : 'placeholder'}>{selected?.name || 'Pilih kategori'}</span><ChevronDown size={16}/>
    </button>
    {open && <div className="product-category-options" role="listbox" aria-label="Pilih kategori">
      <button type="button" role="option" aria-selected={!value} className={!value ? 'selected' : ''} onClick={() => { onChange(''); setOpen(false); }}>Pilih kategori{!value && <Check size={15}/>}</button>
      {categories.map(category => <button type="button" role="option" aria-selected={String(category.id) === String(value)} className={String(category.id) === String(value) ? 'selected' : ''} key={category.id} onClick={() => { onChange(String(category.id)); setOpen(false); }}>{category.name}{String(category.id) === String(value) && <Check size={15}/>}</button>)}
    </div>}
  </div>;
}

function ProductsPage({ products, productCategories, loading, onSave, onToggleActive, onDelete }) {
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', category_id: '', description: '', price: '', prep_station: 'waiter' });
  const [imageFile, setImageFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deactivating, setDeactivating] = useState(null);
  const [deactivateBusy, setDeactivateBusy] = useState(false);
  const [search, setSearch] = useState('');
  function openProduct(product = null) {
    setEditing(product || {});
    setForm(product ? { id: product.id, name: product.name, category_id: product.category_id || '', description: product.description || '', price: String(product.price), prep_station: product.prep_station || 'waiter', image_url: product.image_url || '', remove_image: false } : { name: '', category_id: '', description: '', price: '', prep_station: 'waiter', image_url: '', remove_image: false });
    setImageFile(null); setPreview(product?.image_url || '');
  }
  async function submit(event) {
    event.preventDefault(); setSaving(true);
    const saved = await onSave(form, imageFile);
    setSaving(false);
    if (saved) { setEditing(null); setPreview(''); setImageFile(null); }
  }
  async function confirmDelete() {
    if (!deleting || deleteBusy) return;
    setDeleteBusy(true);
    await onDelete(deleting);
    setDeleteBusy(false);
    setDeleting(null);
  }
  async function confirmDeactivate() {
    if (!deactivating || deactivateBusy) return;
    setDeactivateBusy(true);
    const saved = await onToggleActive(deactivating, false);
    setDeactivateBusy(false);
    if (saved) setDeactivating(null);
  }
  const visible = products.filter(product => `${product.name} ${product.category || ''}`.toLowerCase().includes(search.toLowerCase()));
  return <section className="products-page"><div className="products-header"><div><div className="eyebrow">KATALOG KAFE</div><h1>Produk & Menu</h1><p>Atur nama, foto, kategori, harga, dan status menu.</p></div><button className="pay-button products-add" onClick={()=>openProduct()}><Plus size={17}/> Tambah produk</button></div><div className="products-toolbar"><label className="search"><Search size={17}/><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Cari produk..."/></label><span>{products.filter(item=>item.is_available).length} menu aktif</span></div>{loading?<div className="data-empty">Memuat produk...</div>:visible.length?<div className="products-admin-grid">{visible.map(product=><article className={`product-admin-card ${product.is_available?'':'inactive'}`} key={product.id}><div className="product-admin-photo">{product.image_url?<img src={product.image_url} alt={product.name}/>:<span>☕</span>}<small>{product.is_available?'Aktif':'Nonaktif'}</small></div><div className="product-admin-info"><span>{product.category || 'Tanpa kategori'} · {product.prep_station === 'kitchen' ? 'Kitchen' : 'Waiter'}</span><h2>{product.name}</h2><p>{money(product.price)}</p></div><div className="product-admin-actions"><button onClick={()=>openProduct(product)}>Ubah</button>{product.is_available?<button className="danger-link" onClick={()=>setDeactivating(product)}>Nonaktifkan</button>:<button onClick={()=>onToggleActive(product,true)}>Aktifkan</button>}<button className="danger-link" onClick={()=>setDeleting(product)}>Hapus</button></div></article>)}</div>:<div className="data-empty">Belum ada produk. Tekan “Tambah produk” untuk mulai.</div>}{editing!==null&&<div className="overlay" onClick={()=>!saving&&setEditing(null)}><form className="product-modal" onSubmit={submit} onClick={event=>event.stopPropagation()}><button type="button" className="modal-close" onClick={()=>setEditing(null)}><X size={18}/></button><div className="eyebrow">{form.id?'UBAH MENU':'MENU BARU'}</div><h2>{form.id?'Ubah produk':'Tambah produk'}</h2><label>Nama menu<input required maxLength={100} value={form.name} onChange={event=>setForm(current=>({...current,name:event.target.value}))} placeholder="Contoh: Es kopi susu"/></label><div className="product-form-row"><label>Kategori<ProductCategoryDropdown categories={productCategories} value={form.category_id} onChange={category_id=>setForm(current=>({...current,category_id}))}/></label><label>Tujuan pesanan<select value={form.prep_station} onChange={event=>setForm(current=>({...current,prep_station:event.target.value}))}><option value="kitchen">Kitchen</option><option value="waiter">Waiter</option></select></label></div><label>Harga (Rp)<input type="number" min="0" step="1" required value={form.price} onChange={event=>setForm(current=>({...current,price:event.target.value}))} placeholder="25000"/></label><label>Foto menu<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event=>{const file=event.target.files?.[0];if(file){setImageFile(file);setPreview(URL.createObjectURL(file));}}}/><small>JPG, PNG, WebP · maksimal 5 MB</small></label>{preview&&<div className="product-photo-preview"><img src={preview} alt="Pratinjau foto produk"/><button type="button" onClick={()=>{setImageFile(null);setPreview('');setForm(current=>({...current,remove_image:true}));}}>Hapus foto</button></div>}<label>Deskripsi<textarea rows="3" value={form.description} onChange={event=>setForm(current=>({...current,description:event.target.value}))} placeholder="Keterangan menu (opsional)"/></label><div className="product-modal-actions"><button type="button" onClick={()=>setEditing(null)}>Batal</button><button type="submit" className="product-save-button" disabled={saving}>{saving?'Menyimpan...':'Simpan produk'}</button></div></form></div>}{deactivating&&<div className="overlay" onClick={()=>!deactivateBusy&&setDeactivating(null)}><section className="delete-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="deactivate-confirm-title" onClick={event=>event.stopPropagation()}><div className="delete-confirm-icon"><Package size={20}/></div><h2 id="deactivate-confirm-title">Nonaktifkan menu?</h2><p>Menu <b>{deactivating.name}</b> tidak akan tersedia di kasir sampai diaktifkan kembali.</p><div className="delete-confirm-actions"><button type="button" disabled={deactivateBusy} onClick={()=>setDeactivating(null)}>Tidak</button><button type="button" className="delete-confirm-yes" disabled={deactivateBusy} onClick={confirmDeactivate}>{deactivateBusy?'Memproses…':'Ya, nonaktifkan'}</button></div></section></div>}{deleting&&<div className="overlay" onClick={()=>!deleteBusy&&setDeleting(null)}><section className="delete-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-confirm-title" onClick={event=>event.stopPropagation()}><div className="delete-confirm-icon"><Trash2 size={20}/></div><h2 id="delete-confirm-title">Hapus menu?</h2><p>Menu <b>{deleting.name}</b> akan dihapus permanen dari katalog. Rincian transaksi lama tetap tersimpan.</p><div className="delete-confirm-actions"><button type="button" disabled={deleteBusy} onClick={()=>setDeleting(null)}>Tidak</button><button type="button" className="delete-confirm-yes" disabled={deleteBusy} onClick={confirmDelete}>{deleteBusy ? 'Menghapus...' : 'Ya, hapus'}</button></div></section></div>}</section>;
}

function KitchenDisplayPage({ client, mahjongTables = [], isAdmin, canProcess = true, onPrepareKitchenPrint, onPrintChecker }) {
  const [tickets, setTickets] = useState([]);
  const [selectedStation, setSelectedStation] = useState('kitchen');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState(null);
  const refreshLock = useRef(false);
  const [busyItem, setBusyItem] = useState(null);
  const [error, setError] = useState('');
  async function refresh(manual = false) {
    if (refreshLock.current) return;
    refreshLock.current = true;
    setRefreshing(true);
    try {
      const { data, error: loadError } = await client.rpc('kds_list_tickets');
          if (loadError) setError(`KDS belum siap: ${loadError.message}. Jalankan supabase/switch-table-kitchen-remarks.sql.`);
      else { setError(''); setTickets(data || []); setLastRefreshed(new Date()); }
    } catch (loadError) {
      setError(`Pesanan gagal diperbarui: ${loadError.message || 'periksa koneksi lalu coba lagi.'}`);
    } finally {
      if (manual) await new Promise(resolve => window.setTimeout(resolve, 280));
      setLoading(false);
      setRefreshing(false);
      refreshLock.current = false;
    }
  }
  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 3000);
    return () => window.clearInterval(timer);
  }, []);
  async function setStatus(item, status) {
    if (busyItem) return;
    setBusyItem(item.item_id);
    try {
      const printerReady = status === 'preparing' ? await onPrepareKitchenPrint?.() : true;
      const { error: updateError } = await client.rpc('kds_set_item_status', { p_item_id: item.item_id, p_status: status });
      if (updateError) setError(`Status pesanan gagal diperbarui: ${updateError.message}`);
      else {
        await refresh();
        if (status === 'preparing') {
          if (printerReady === false) setError('Pesanan mulai dimasak, tetapi checker tidak tercetak. Hubungkan printer dari menu Akun.');
          else if (!await onPrintChecker?.({ ...item, table_name: orderTitle(item), items: [item] })) setError('Pesanan mulai dimasak, tetapi checker gagal tercetak. Periksa printer di menu Akun.');
        }
      }
    } finally { setBusyItem(null); }
  }
  async function startAllInOrder(group) {
    if (busyItem) return;
    setBusyItem(group.key);
    setError('');
    let partialError = '';
    try {
      const printerReady = await onPrepareKitchenPrint?.();
      for (const item of group.items) {
        const { error: updateError } = await client.rpc('kds_set_item_status', { p_item_id: item.item_id, p_status: 'preparing' });
        if (updateError) {
          partialError = `Sebagian pesanan belum dapat dimulai: ${updateError.message}`;
          break;
        }
      }
      await refresh();
      if (partialError) setError(partialError);
      else if (printerReady === false) setError('Pesanan mulai dimasak, tetapi checker tidak tercetak. Hubungkan printer dari menu Akun.');
      else if (!await onPrintChecker?.({ ...group.items[0], table_name: group.title, items: group.items, notes: [...new Set(group.items.map(item=>item.notes?.trim()).filter(Boolean))].join(' / ') })) setError('Pesanan mulai dimasak, tetapi checker gagal tercetak. Periksa printer di menu Akun.');
    } catch (error) {
      setError(`Pesanan belum dapat dimulai: ${error.message || 'periksa koneksi lalu coba lagi.'}`);
    } finally {
      setBusyItem(null);
    }
  }
  const stages = [['new', 'Baru'], ['preparing', 'Memasak'], ['ready', 'Siap']];
  const timeLabel = value => new Date(value).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const stationTickets = tickets.filter(item => (item.prep_station || 'kitchen') === selectedStation);
  const menuTotals = [...stationTickets.filter(item => item.prep_status !== 'ready').reduce((totals, item) => {
    const current = totals.get(item.product_name) || { name: item.product_name, quantity: 0 };
    current.quantity += Number(item.quantity || 0);
    totals.set(item.product_name, current);
    return totals;
  }, new Map()).values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name, 'id'));
  const orderTitle = item => item.order_type === 'mahjong_active'
    ? orderTableName(item, mahjongTables)
    : item.order_type === 'dine_in' ? `Meja ${item.table_number}` : `Take away · #${item.order_number}`;
  return <section className="kds-page">
    <div className="kds-heading"><div><div className="eyebrow">RESTO · OPERASIONAL</div><h1>Kitchen Display System</h1><p>Pilih antrean Kitchen atau Waiter untuk melihat dan memproses pesanannya.</p></div><div className="kds-refresh-wrap"><small className="kds-refresh-time" aria-live="polite">{refreshing?'Memperbarui pesanan…':lastRefreshed?`Diperbarui ${timeLabel(lastRefreshed)}`:''}</small><button type="button" className="kds-refresh" onClick={()=>refresh(true)} disabled={refreshing}><RefreshCw className={refreshing?'kds-refresh-icon is-spinning':'kds-refresh-icon'} size={15}/>{refreshing?'Memuat…':'Segarkan'}</button></div></div>
    {error&&<div className="app-message">{error}</div>}
    {!loading&&<div className="kds-station-tabs" role="tablist" aria-label="Antrean berdasarkan tujuan"><button type="button" role="tab" aria-selected={selectedStation==='kitchen'} className={selectedStation==='kitchen'?'active':''} onClick={()=>setSelectedStation('kitchen')}>Kitchen <span>{tickets.filter(item=>(item.prep_station||'kitchen')==='kitchen'&&item.prep_status!=='ready').length}</span></button><button type="button" role="tab" aria-selected={selectedStation==='waiter'} className={selectedStation==='waiter'?'active':''} onClick={()=>setSelectedStation('waiter')}>Waiter <span>{tickets.filter(item=>item.prep_station==='waiter'&&item.prep_status!=='ready').length}</span></button></div>}
    {!loading&&menuTotals.length>0&&<section className="kds-menu-summary"><div className="kds-menu-summary-title"><b>Total menu di antrean</b><small>{menuTotals.reduce((sum, item) => sum + item.quantity, 0)} item</small></div><div className="kds-menu-total-list">{menuTotals.map(item=><div className="kds-menu-total" key={item.name}><span>{item.name}</span><b>× {item.quantity}</b></div>)}</div></section>}
    {loading?<div className="data-empty">Memuat pesanan dapur...</div>:<div className="kds-columns">{stages.map(([status,label])=>{
      const stageTickets = stationTickets.filter(ticket=>ticket.prep_status===status);
      const groups = status==='ready'
        ? stageTickets.map(item=>({key:item.item_id,title:orderTitle(item),created_at:item.ready_at||item.created_at,items:[item]}))
          .sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))
        : [...stageTickets.reduce((map, item)=>{
          const key = `${item.order_id || item.order_number}:${item.order_type}:${item.table_number || ''}`;
          if (!map.has(key)) map.set(key, { key, title: orderTitle(item), created_at: item.created_at, items: [] });
          map.get(key).items.push(item);
          return map;
        }, new Map()).values()];
      return <section className={`kds-column kds-${status}`} key={status}><header><h2>{label}</h2><span>{groups.length}</span></header><div className="kds-ticket-list">{groups.length?groups.map(group=><article className="kds-ticket" key={group.key}><div className="kds-ticket-head"><div><b>{group.title}</b><time>{timeLabel(group.created_at)}</time></div>{canProcess&&status==='new'&&<button type="button" className="kds-order-start-all" disabled={busyItem!==null} onClick={()=>startAllInOrder(group)}>{busyItem===group.key?'Memulai…':'Mulai semua'}</button>}</div><div className="kds-order-items">{group.items.map(item=><div className="kds-order-item" key={item.item_id}><div><b>{item.product_name}</b><span>× {item.quantity}</span>{item.notes&&<small className="kds-ticket-note"><b>Remark:</b> {item.notes}</small>}</div>{canProcess&&status==='new'&&<button type="button" disabled={busyItem!==null} onClick={()=>setStatus(item,'preparing')}>Mulai</button>}{canProcess&&status==='preparing'&&<button type="button" disabled={busyItem!==null} onClick={()=>setStatus(item,'ready')}>Siap</button>}{canProcess&&status==='ready'&&<button type="button" disabled={busyItem!==null} onClick={()=>setStatus(item,'new')}>Kembalikan</button>}</div>)}</div></article>):<div className="kds-empty">Belum ada pesanan.</div>}</div></section>;
    })}</div>}
    <p className="kds-access-note">{isAdmin?'Admin dapat memantau antrean Kitchen dan Waiter dari sini.':'Pilih tab Kitchen atau Waiter untuk melihat antrean sesuai tujuan menu.'}</p>
  </section>;
}

function PublicQrOrderingPage({ client, token }) {
  const [qrTable, setQrTable] = useState(null);
  const [products, setProducts] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState(null);
  const groups = useMemo(() => {
    const byCategory = new Map();
    for (const product of products) {
      const name = product.category?.trim() || 'Lainnya';
      if (!byCategory.has(name)) byCategory.set(name, []);
      byCategory.get(name).push(product);
    }
    return [...byCategory];
  }, [products]);
  const [cart, setCart] = useState({});
  const [itemNotes, setItemNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  useEffect(() => {
    let active = true;
    (async () => {
      if (!client) { setMessage('Menu belum dapat dimuat. Coba lagi nanti.'); setLoading(false); return; }
      const { data, error } = await client.rpc('qr_public_menu', { p_token: token });
      if (!active) return;
      if (error) setMessage(error.message);
      else { setQrTable(data?.table_number ? { table_number: data.table_number, name: data.table_name } : null); setProducts(data?.products || []); }
      setLoading(false);
    })();
    return () => { active = false; };
  }, [client, token]);
  const lines = products.filter(product => Number(cart[product.id] || 0) > 0).map(product => ({ ...product, quantity: Number(cart[product.id]), notes: itemNotes[product.id] || '' }));
  const subtotal = lines.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0);
  const tax = Math.round(subtotal * 0.1);
  const setQuantity = (id, quantity) => {
    const product = products.find(item => item.id === id);
    if (product && Number(product.stock) <= 0) return;
    setCart(current => ({ ...current, [id]: Math.max(0, Math.min(Number(product?.stock ?? 40), 40, quantity)) }));
  };
  async function submit() {
    if (!lines.length || sending) return;
    setSending(true);
    setMessage('');
    const { error } = await client.rpc('qr_submit_order', {
      p_token: token,
      p_items: lines.map(item => ({ product_id: item.id, quantity: item.quantity, notes: item.notes })),
      p_notes: ''
    });
    if (error) setMessage(error.message || 'Pesanan gagal dikirim. Coba lagi.');
    else { setSent(true); setCart({}); setItemNotes({}); }
    setSending(false);
  }
  return <main className="qr-customer-page"><header className="qr-customer-header"><img src={dashboardLogoUrl} alt="Fourfun Mahjong Cafe"/><span>Pesan dari meja</span></header><section className="qr-customer-content"><div className="qr-customer-intro"><div className="eyebrow">PESANAN MEJA</div><h1>{qrTable ? mahjongTableName(qrTable) : 'Menu Fourfun'}</h1><p>Pilih menu, lalu kirim pesanan ke kasir untuk disetujui.</p></div>{sent&&<div className="qr-customer-success"><Check size={18}/><div><b>Pesanan sudah dikirim ke kasir.</b><span>Tunggu konfirmasi kasir sebelum pesanan disiapkan.</span></div><button type="button" onClick={()=>setSent(false)}>Pesan lagi</button></div>}{message&&<div className="app-message">{message}</div>}{loading?<div className="data-empty">Memuat menu…</div>:<>
    {groups.length>1&&<div className="qr-category-tabs" role="group" aria-label="Kategori menu">
      <button type="button" aria-pressed={selectedCategory===null} onClick={()=>setSelectedCategory(null)}>Semua menu</button>
      {groups.map(([name])=><button type="button" key={name} aria-pressed={selectedCategory===name} onClick={()=>setSelectedCategory(name)}>{name}</button>)}
    </div>}
    {groups.filter(([name])=>selectedCategory===null||name===selectedCategory).map(([name,items])=>(
      <section key={name} className="qr-category-section">
        <h2>{name}</h2>
        <div className="qr-customer-menu">{items.map(product=>{const outOfStock=Number(product.stock)<=0;return <article className={`qr-customer-product ${outOfStock?'qr-product-out-of-stock':''}`} key={product.id}>{product.image_url?<img src={product.image_url} alt=""/>:<div className="qr-customer-product-placeholder"><Coffee size={20}/></div>}<div className="qr-customer-product-info"><b>{product.name}</b><span>{money(product.price)}</span>{outOfStock&&<strong className="qr-out-of-stock-label">Stok habis</strong>}{Number(cart[product.id]||0)>0&&<label className="qr-item-remark">Remark menu<textarea value={itemNotes[product.id]||''} onChange={event=>setItemNotes(current=>({...current,[product.id]:event.target.value.slice(0,500)}))} maxLength={500} placeholder="Contoh: tanpa gula"/></label>}</div><div className="qr-customer-quantity"><button type="button" aria-label={`Kurangi ${product.name}`} disabled={outOfStock||!cart[product.id]} onClick={()=>setQuantity(product.id, Number(cart[product.id] || 0) - 1)}><Minus size={15}/></button><span>{cart[product.id] || 0}</span><button type="button" aria-label={`Tambah ${product.name}`} disabled={outOfStock||Number(cart[product.id]||0)>=Number(product.stock)} onClick={()=>setQuantity(product.id, Number(cart[product.id] || 0) + 1)}><Plus size={15}/></button></div></article>})}</div>
      </section>
    ))}
    <section className="qr-customer-checkout"><div className="qr-item-remarks-hint">Tambahkan remark pada setiap menu yang dipilih.</div><div><span>{lines.reduce((sum,item)=>sum+item.quantity,0)} item · termasuk pajak</span><b>{money(subtotal + tax)}</b></div><button type="button" className="pay-button" disabled={!lines.length || sending} onClick={submit}>{sending?'Mengirim pesanan…':'Kirim pesanan ke kasir'}</button></section></>}</section></main>;
}

function QrManagerPage({ client }) {
  const [tables, setTables] = useState([]);
  const [tokens, setTokens] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyTable, setBusyTable] = useState(null);
  const [message, setMessage] = useState('');
  const [copiedTable, setCopiedTable] = useState(null);
  useEffect(() => {
    let active = true;
    (async () => {
      const [{ data: tableRows, error: tableError }, { data: tokenRows, error: tokenError }] = await Promise.all([
        client.from('mahjong_tables').select('table_number,name').eq('is_active', true).order('table_number'),
        client.rpc('qr_list_table_tokens')
      ]);
      if (!active) return;
      if (tableError || tokenError) setMessage(tableError?.message || tokenError?.message || 'QR meja gagal dimuat.');
      setTables(tableRows || []);
      setTokens(Object.fromEntries((tokenRows || []).map(row => [row.table_number, row.token_value])));
      setLoading(false);
    })();
    return () => { active = false; };
  }, [client]);
  const makeUrl = token => `${window.location.origin}${window.location.pathname}?qr=${encodeURIComponent(token)}`;
  const makeImage = token => `https://api.qrserver.com/v1/create-qr-code/?size=320x320&margin=10&data=${encodeURIComponent(makeUrl(token))}`;
  async function generate(tableNumber) {
    setBusyTable(tableNumber);
    setMessage('');
    const random = new Uint8Array(32);
    window.crypto.getRandomValues(random);
    const token = btoa(String.fromCharCode(...random)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
    const { error } = await client.rpc('qr_rotate_table_token', { p_table_number: tableNumber, p_token: token });
    if (error) setMessage(error.message);
    else setTokens(current => ({ ...current, [tableNumber]: token }));
    setBusyTable(null);
  }
  async function copyQrLink(tableNumber, token) {
    const url = makeUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedTable(tableNumber);
      window.setTimeout(() => setCopiedTable(current => current === tableNumber ? null : current), 1800);
    } catch {
      setMessage('Link QR gagal disalin. Buka halaman melalui HTTPS lalu coba lagi.');
    }
  }
  async function downloadQr(tableNumber, token) {
    try {
      const response = await fetch(makeImage(token));
      if (!response.ok) throw new Error('Gambar QR gagal dimuat.');
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `fourfun-qr-meja-${String(tableNumber).padStart(2, '0')}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (error) {
      setMessage(`QR gagal diunduh: ${error.message}`);
    }
  }
  return <section className="qr-manager-page"><div className="qr-manager-heading"><div><div className="eyebrow">PESANAN PELANGGAN</div><h1>QR meja</h1><p>Setiap QR membuka menu untuk meja tertentu. Cetak dan letakkan di meja.</p></div><button type="button" className="kds-refresh" onClick={()=>window.print()}><QrCode size={16}/> Cetak QR</button></div>{message&&<div className="app-message">{message}</div>}{loading?<div className="data-empty">Memuat meja…</div>:<div className="qr-manager-grid">{tables.map(table=>{const token=tokens[table.table_number];return <article className="qr-manager-card" key={table.table_number}><div><b>{mahjongTableName(table)}</b></div>{token?<img className="qr-manager-image" src={makeImage(token)} alt={`QR pesanan meja ${table.table_number}`}/>:<div className="qr-manager-placeholder"><QrCode size={30}/><span>QR belum dibuat</span></div>}{token&&<div className="qr-manager-actions"><button type="button" onClick={()=>downloadQr(table.table_number,token)}><Download size={15}/> Unduh</button><button type="button" onClick={()=>copyQrLink(table.table_number,token)}>{copiedTable===table.table_number?<Check size={15}/>:<Copy size={15}/>} {copiedTable===table.table_number?'Tersalin':'Salin link'}</button></div>}<button type="button" className="pay-button" disabled={busyTable===table.table_number} onClick={()=>generate(table.table_number)}>{busyTable===table.table_number?'Membuat QR…':token?'Ganti QR':'Buat QR'}</button></article>;})}</div>}</section>;
}

function QrCashierQueue({ client, mahjongTables = [], onAccepted, onProcessed, isAdmin, onManageQr, onPendingCount, directActions = false }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [message, setMessage] = useState('');
  async function refresh() {
    const { data, error } = await client.rpc('qr_list_cashier_orders');
    if (error) setMessage(`Antrean QR gagal dimuat: ${error.message}`);
    else { setOrders(data || []); onPendingCount?.((data || []).filter(order => order.status === 'pending').length); setMessage(''); }
    setLoading(false);
  }
  useEffect(() => { refresh(); const timer = window.setInterval(refresh, 3000); return () => window.clearInterval(timer); }, [client]);
  async function act(order, action) {
    if (busyId) return;
    setBusyId(order.request_id);
    const { data, error } = action === 'approve'
      ? await client.rpc('qr_approve_order', { p_request_id: order.request_id })
      : await client.rpc('qr_reject_order', { p_request_id: order.request_id });
    if (!error && action === 'approve') { setMessage(`Pesanan diterima dan ditambahkan ke bill ${orderTableName(order, mahjongTables)}.`); onAccepted?.(data); setSelectedOrder(null); onProcessed?.(); }
    else if (!error) { setSelectedOrder(null); onProcessed?.(); }
    await refresh();
    if (error) {
      const needsSession = action === 'approve' && /belum memiliki sesi aktif/i.test(error.message);
      setMessage(needsSession
        ? `${orderTableName(order, mahjongTables)} belum memiliki sesi aktif. Mulai sesi di Kasir, lalu terima pesanan lagi.`
        : error.message);
    }
    setBusyId(null);
  }
  const pendingOrders = orders.filter(order => order.status === 'pending');
  const renderOrders = list => list.length
    ? <div className={`qr-cashier-list ${directActions?'qr-notification-list':''}`}>{list.map(order=>directActions?<article className="qr-notification-row" key={order.request_id}><div className="qr-notification-summary"><b>{orderTableName(order, mahjongTables)}</b><span>{(order.items || []).map(item=>`${item.product_name} × ${item.quantity}`).join(', ')}</span><small>{money(order.total)} · {new Date(order.created_at).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}</small></div><div className="qr-notification-actions"><button type="button" className="qr-reject-button" disabled={busyId!==null} onClick={()=>act(order,'reject')}>Tolak</button><button type="button" className="pay-button" disabled={busyId!==null} onClick={()=>act(order,'approve')}>{busyId===order.request_id?'Menerima…':'Terima'}</button></div></article>:<button type="button" className="qr-order-row" key={order.request_id} onClick={()=>setSelectedOrder(order)}><b>{orderTableName(order, mahjongTables)}</b><span>{(order.items || []).map(item=>`${item.product_name} × ${item.quantity}`).join(', ')}</span><strong>{money(order.total)}</strong><time>{new Date(order.created_at).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}</time></button>)}</div>
    : <div className="qr-queue-empty">Belum ada pesanan QR yang menunggu.</div>;
  if (loading && !orders.length) return <section className="qr-cashier-panel"><div className="qr-cashier-panel-head"><h2>Pesanan QR</h2></div><div className="qr-queue-empty">Memuat antrean…</div></section>;
  return <><section className={`qr-cashier-panel ${directActions?'qr-notification-panel':''}`}><div className="qr-cashier-panel-head"><div><h2>{directActions?'Pesanan masuk':'Pesanan QR'}</h2>{!directActions&&<p>Terima pesanan QR untuk menambahkannya ke bill meja Mahjong.</p>}</div><div className="qr-cashier-tools"><span>{pendingOrders.length} menunggu</span>{isAdmin&&onManageQr&&<button type="button" onClick={onManageQr}><QrCode size={15}/> Kelola QR meja</button>}</div></div>{message&&<div className="qr-queue-message">{message}</div>}{renderOrders(pendingOrders)}</section>{!directActions&&selectedOrder&&<div className="overlay qr-order-detail-overlay" onClick={()=>busyId===null&&setSelectedOrder(null)}><section className="modal qr-order-detail" role="dialog" aria-modal="true" aria-labelledby="qr-order-detail-title" onClick={event=>event.stopPropagation()}><button type="button" className="modal-close" aria-label="Tutup detail pesanan" disabled={busyId!==null} onClick={()=>setSelectedOrder(null)}><X size={18}/></button><div className="eyebrow">PESANAN QR MASUK</div><h2 id="qr-order-detail-title">{orderTableName(selectedOrder, mahjongTables)}</h2><p>Waktu pesan {new Date(selectedOrder.created_at).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit'})}</p><div className="qr-cashier-items">{(selectedOrder.items||[]).map((item,index)=><div key={`${item.product_id}-${index}`}><span>{item.product_name} × {item.quantity}{item.notes&&<small className="qr-cashier-note">Remark: {item.notes}</small>}</span><b>{money(item.subtotal)}</b></div>)}</div>{selectedOrder.notes&&<p className="qr-cashier-note">Catatan umum: {selectedOrder.notes}</p>}<div className="qr-cashier-total"><span>Total termasuk pajak</span><b>{money(selectedOrder.total)}</b></div>{message&&<div className="qr-queue-message">{message}</div>}<div className="qr-cashier-actions"><button type="button" className="qr-reject-button" disabled={busyId!==null} onClick={()=>act(selectedOrder,'reject')}>Tolak</button><button type="button" className="pay-button" disabled={busyId!==null} onClick={()=>act(selectedOrder,'approve')}>{busyId===selectedOrder.request_id?'Menerima…':'Terima pesanan'}</button></div></section></div>}</>;
}

function App() {
  const bluetoothPrinterRef = useRef({ device: null, characteristic: null, disconnectHandler: null });
  const bluetoothPrintLock = useRef(false);
  const [printerStatus, setPrinterStatus] = useState('checking');
  const [printerMessage, setPrinterMessage] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [refreshSplashVisible, setRefreshSplashVisible] = useState(true);
  const refreshSplashStartedAt = useRef(Date.now());
  const [profile, setProfile] = useState(null);
  const [bootstrapEligible, setBootstrapEligible] = useState(false);
  const [menu, setMenu] = useState([]);
  const [allProducts, setAllProducts] = useState([]);
  const [productCategories, setProductCategories] = useState([]);
  const [tables, setTables] = useState([]);
  const [mahjongTables, setMahjongTables] = useState([]);
  const [mahjongSessions, setMahjongSessions] = useState([]);
  const [selectedMahjongTable, setSelectedMahjongTable] = useState(null);
  const [showSwitchTable, setShowSwitchTable] = useState(false);
  const [switchingMahjongTable, setSwitchingMahjongTable] = useState(false);
  const [mahjongKitchenRemarks, setMahjongKitchenRemarks] = useState({});
  const [rateDraft, setRateDraft] = useState({ rate_hour_1: '', rate_hour_2: '', rate_hour_3plus: '' });
  const [savingRates, setSavingRates] = useState(false);
  const [mahjongCart, setMahjongCart] = useState([]);
  const [updatingMahjongCart, setUpdatingMahjongCart] = useState(false);
  const [sendingMahjongKitchen, setSendingMahjongKitchen] = useState(false);
  const mahjongCartUpdateLock = useRef(false);
  const [finishingMahjong, setFinishingMahjong] = useState(false);
  const [mahjongSessionMenuOpen, setMahjongSessionMenuOpen] = useState(false);
  const [showCancelSessionConfirm, setShowCancelSessionConfirm] = useState(false);
  const [cancellingMahjong, setCancellingMahjong] = useState(false);
  const [mahjongPay, setMahjongPay] = useState(false);
  const [rentalReady, setRentalReady] = useState(null);
  const [rentalStatusMessage, setRentalStatusMessage] = useState('');
  const [storeIsOpen, setStoreIsOpen] = useState(null);
  const [storeClosing, setStoreClosing] = useState(null);
  const [showStoreClosing, setShowStoreClosing] = useState(false);
  const [closingStore, setClosingStore] = useState(false);
  const [openingStore, setOpeningStore] = useState(false);
  const [stats, setStats] = useState({ todayRevenue: 0, restoRevenue: 0, mahjongRevenue: 0, occupancy: 0, averageHours: 0, lowStock: 0, totalTransactions: 0, cash: 0, qris: 0, card: 0, topMenus: [], recentOrders: [], activeTables: [], peakHoursMahjong: [], peakHoursResto: [], dailyRevenue: [], dailyPeakActivity: [] });
  const [dashboardPeriod, setDashboardPeriod] = useState('today');
  const [customStart, setCustomStart] = useState(()=>businessDateInput(new Date()));
  const [customEnd, setCustomEnd] = useState(()=>businessDateInput(new Date()));
  const [clock, setClock] = useState(Date.now());
  const [darkMode, setDarkMode] = useState(() => typeof window !== 'undefined' && window.localStorage.getItem('fourfun-theme') === 'dark');
  const [cat, setCat] = useState('Semua menu');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);

  const [type, setType] = useState('Dine in');
  const [table, setTable] = useState('');
  const [screen, setScreenState] = useState(() => {
    if (typeof window === 'undefined') return 'dashboard';
    const saved = window.localStorage.getItem('fourfun-last-screen');
    return ['dashboard', 'mahjong', 'history', 'inventory', 'products', 'settings', 'log', 'kds', 'qr-manager'].includes(saved) ? saved : 'dashboard';
  });
  const [pay, setPay] = useState(false);
  const [paid, setPaid] = useState(false);
  const [method, setMethod] = useState('Tunai');
  const [loading, setLoading] = useState(false);
  const [dataReloadToken, setDataReloadToken] = useState(0);
  const [qrPendingCount, setQrPendingCount] = useState(0);
  const seenQrPendingIds = useRef(null);
  const [qrAnnouncementToken, setQrAnnouncementToken] = useState(0);
  const [message, setMessage] = useState('');
  const [showKitchenLeaveConfirm, setShowKitchenLeaveConfirm] = useState(false);
  const [kitchenLeaveTarget, setKitchenLeaveTarget] = useState(null);
  const [pendingKitchenCount, setPendingKitchenCount] = useState(0);
  const [checkingKitchenLeave, setCheckingKitchenLeave] = useState(false);
  const isAdmin = profile?.role === 'owner' || profile?.role === 'manager';
  const isKitchen = profile?.role === 'kitchen';
  const canManageStore = isAdmin || profile?.role === 'cashier';
  async function requestScreenNavigation(target) {
    if (target === screen || screen !== 'mahjong-table' || !selectedMahjongSession || !supabase) { setScreenState(target); return; }
    setCheckingKitchenLeave(true);
    try {
      const { data, error } = await supabase.rpc('kds_mahjong_pending_count', { p_session_id: selectedMahjongSession.id });
      if (error) { setMessage(`Belum dapat memeriksa pesanan Kitchen: ${error.message}`); return; }
      const count = Number(data || 0);
      if (count > 0) { setPendingKitchenCount(count); setKitchenLeaveTarget(target); setShowKitchenLeaveConfirm(true); }
      else setScreenState(target);
    } finally { setCheckingKitchenLeave(false); }
  }
  async function requestSafeRefresh() {
    if (screen !== 'mahjong-table' || !selectedMahjongSession || !supabase) { window.location.reload(); return; }
    setCheckingKitchenLeave(true);
    try {
      const { data, error } = await supabase.rpc('kds_mahjong_pending_count', { p_session_id: selectedMahjongSession.id });
      if (error) { setMessage('Belum dapat memeriksa pesanan Kitchen: ' + error.message); return; }
      const count = Number(data || 0);
      if (count > 0) { setPendingKitchenCount(count); setKitchenLeaveTarget('__refresh__'); setShowKitchenLeaveConfirm(true); }
      else window.location.reload();
    } finally { setCheckingKitchenLeave(false); }
  }
  async function confirmKitchenSendBeforeLeave() {
    const target = kitchenLeaveTarget;
    const sent = await sendMahjongOrderToKitchen();
    if (!sent) return;
    setShowKitchenLeaveConfirm(false); setKitchenLeaveTarget(null);
    if (target === '__refresh__') window.location.reload();
    else if (target) setScreenState(target);
  }
  function continueKitchenLeave() {
    const target = kitchenLeaveTarget;
    setShowKitchenLeaveConfirm(false); setKitchenLeaveTarget(null); setMahjongKitchenRemarks({});
    if (target === '__refresh__') window.location.reload();
    else if (target) setScreenState(target);
  }
  function setScreen(target) {
    const next = typeof target === 'function' ? target(screen) : target;
    void requestScreenNavigation(next);
  }
  const canOpenSettings = isAdmin || isKitchen || bootstrapEligible;

  useEffect(() => {
    if (!session || isKitchen || !('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) return;
    if (qrPendingCount <= 0) {
      window.speechSynthesis.cancel();
      return;
    }
    let active = true;
    let reminderTimer;
    const announce = () => {
      if (!active || qrPendingCount <= 0) return;
      window.speechSynthesis.cancel();
      const announcement = new SpeechSynthesisUtterance('Pesanan baru diterima');
      announcement.lang = 'id-ID';
      announcement.rate = 1;
      announcement.volume = 1;
      announcement.onend = () => {
        if (active && qrPendingCount > 0) reminderTimer = window.setTimeout(announce, 1000);
      };
      window.speechSynthesis.resume();
      window.speechSynthesis.speak(announcement);
    };
    announce();
    return () => { active = false; window.clearTimeout(reminderTimer); };
  }, [qrPendingCount, qrAnnouncementToken, session, isKitchen]);

  useEffect(() => {
    if (!session || !supabase || isKitchen) { setQrPendingCount(0); return; }
    let active = true;
    const refreshQrCount = async () => {
      const { data, error } = await supabase.rpc('qr_list_cashier_orders');
      if (active && !error) {
        const pendingIds = new Set((data || []).filter(order => order.status === 'pending').map(order => order.request_id));
        const previousIds = seenQrPendingIds.current;
        if (previousIds === null ? pendingIds.size > 0 : [...pendingIds].some(id => !previousIds.has(id))) {
          setQrAnnouncementToken(value => value + 1);
        }
        seenQrPendingIds.current = pendingIds;
        setQrPendingCount(pendingIds.size);
      }
    };
    refreshQrCount();
    const timer = window.setInterval(refreshQrCount, 3000);
    return () => { active = false; window.clearInterval(timer); };
  }, [session, supabase, isKitchen, dataReloadToken]);

  useEffect(() => {
    if (isKitchen && screen !== 'kds' && screen !== 'settings') setScreen('kds');
  }, [isKitchen, screen]);

  useEffect(() => {
    if (!navigator.bluetooth?.requestDevice) {
      setPrinterStatus('unsupported');
      setPrinterMessage('Cetak Bluetooth langsung perlu Chrome Android dan halaman HTTPS.');
      return;
    }
    let active = true;
    setPrinterStatus('connecting');
    setPrinterMessage('Memeriksa printer Bluetooth yang pernah dipilih…');
    (async () => {
      try {
        const savedId = window.localStorage.getItem('fourfun-printer-device-id');
        const devices = typeof navigator.bluetooth.getDevices === 'function' ? await navigator.bluetooth.getDevices() : [];
        const device = devices.find(item => item.id === savedId);
        if (device) {
          await getBluetoothWriteCharacteristic(device);
          if (!active) return;
          setPrinterStatus('connected');
          setPrinterMessage(`Printer ${device.name || 'Bluetooth'} tersambung kembali.`);
        } else if (active) {
          setPrinterStatus('disconnected');
          setPrinterMessage('Hubungkan printer dari menu Akun pada perangkat yang akan mencetak.');
        }
      } catch (error) {
        if (!active) return;
        setPrinterStatus('disconnected');
        setPrinterMessage(`Printer belum tersambung: ${error?.message || 'Hubungkan dari menu Akun.'}`);
      }
    })();
    return () => { active = false; };
  }, []);

  async function getBluetoothWriteCharacteristic(device) {
    const saved = bluetoothPrinterRef.current;
    if (saved.device === device && saved.characteristic && device.gatt?.connected) return saved.characteristic;
    if (!device?.gatt) throw new Error('Printer Bluetooth tidak tersedia.');
    const server = device.gatt.connected ? device.gatt : await device.gatt.connect();
    const services = await server.getPrimaryServices();
    for (const service of services) {
      let characteristics = [];
      try { characteristics = await service.getCharacteristics(); } catch { continue; }
      const characteristic = characteristics.find(item => item.properties.writeWithoutResponse || item.properties.write);
      if (characteristic) {
        const previous = bluetoothPrinterRef.current;
        if (previous.device && previous.device !== device && previous.disconnectHandler) {
          previous.device.removeEventListener('gattserverdisconnected', previous.disconnectHandler);
        }
        const disconnectHandler = previous.device === device && previous.disconnectHandler
          ? previous.disconnectHandler
          : () => {
            bluetoothPrinterRef.current = { ...bluetoothPrinterRef.current, characteristic: null };
            setPrinterStatus('disconnected');
            setPrinterMessage('Printer terputus. Hubungkan kembali dari menu Akun.');
          };
        device.addEventListener('gattserverdisconnected', disconnectHandler);
        bluetoothPrinterRef.current = { device, characteristic, disconnectHandler };
        return characteristic;
      }
    }
    throw new Error('Printer terhubung, tetapi tidak memiliki jalur tulis struk yang didukung.');
  }

  async function requestBluetoothPrinter() {
    if (!navigator.bluetooth?.requestDevice) {
      setPrinterStatus('unsupported');
      setPrinterMessage('Browser ini tidak mendukung Bluetooth. Gunakan Chrome di HP Android melalui HTTPS.');
      return false;
    }
    setPrinterStatus('connecting');
    setPrinterMessage('Pilih printer thermal 58 mm dari daftar Bluetooth.');
    try {
      const device = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: receiptBluetoothServices });
      await getBluetoothWriteCharacteristic(device);
      window.localStorage.setItem('fourfun-printer-device-id', device.id);
      setPrinterStatus('connected');
      setPrinterMessage(`Printer ${device.name || 'Bluetooth'} tersambung. Transaksi berikutnya akan mencetak struk otomatis.`);
      return true;
    } catch (error) {
      setPrinterStatus('disconnected');
      if (error?.name === 'NotFoundError') setPrinterMessage('Pemilihan printer dibatalkan.');
      else setPrinterMessage(`Printer gagal tersambung: ${error?.message || 'Periksa Bluetooth dan coba lagi.'}`);
      return false;
    }
  }

  async function connectBluetoothPrinter() { return requestBluetoothPrinter(); }

  async function prepareBluetoothPrinterForPayment() {
    if (!/android/i.test(navigator.userAgent)) return true;
    const device = bluetoothPrinterRef.current.device;
    if (device) {
      try {
        await getBluetoothWriteCharacteristic(device);
        setPrinterStatus('connected');
        return true;
      } catch (error) {
        setPrinterStatus('disconnected');
        setPrinterMessage(`Printer belum siap: ${error?.message || 'Hubungkan kembali dari menu Akun.'}`);
        return false;
      }
    }
    // Request permission before any network/database awaits so Chrome still recognizes the payment tap.
    return requestBluetoothPrinter();
  }

  async function printOrderToBluetooth(order) {
    if (bluetoothPrintLock.current) return false;
    bluetoothPrintLock.current = true;
    try {
      if (!navigator.bluetooth) throw new Error('Browser ini tidak mendukung Bluetooth. Gunakan Chrome di HP Android.');
      const device = bluetoothPrinterRef.current.device;
      if (!device) throw new Error('Printer belum terhubung. Pilih printer Bluetooth dari menu Akun.');
      const characteristic = await getBluetoothWriteCharacteristic(device);
      let logoBytes = [];
      try { logoBytes = await makeReceiptLogoBytes(); } catch { /* Cetak tetap berjalan tanpa logo jika aset gagal dimuat. */ }
      const data = encodeThermalReceipt(order, logoBytes);
      const withoutResponse = characteristic.properties.writeWithoutResponse && typeof characteristic.writeValueWithoutResponse === 'function';
      const chunkSize = withoutResponse ? 180 : 100;
      for (let offset = 0; offset < data.length; offset += chunkSize) {
        const chunk = data.slice(offset, offset + chunkSize);
        if (withoutResponse) await characteristic.writeValueWithoutResponse(chunk);
        else if (typeof characteristic.writeValueWithResponse === 'function') await characteristic.writeValueWithResponse(chunk);
        else await characteristic.writeValue(chunk);
        await new Promise(resolve => window.setTimeout(resolve, withoutResponse ? 25 : 5));
      }
      setPrinterStatus('connected');
      setPrinterMessage(`Struk berhasil dicetak melalui ${device.name || 'printer Bluetooth'}.`);
      return true;
    } catch (error) {
      setPrinterStatus('disconnected');
      setPrinterMessage(`Struk belum tercetak: ${error?.message || 'Printer tidak merespons.'}`);
      bluetoothPrinterRef.current = { ...bluetoothPrinterRef.current, characteristic: null };
      return false;
    } finally { bluetoothPrintLock.current = false; }
  }

  async function prepareKitchenPrinter() {
    if (!/android/i.test(navigator.userAgent)) return true;
    return prepareBluetoothPrinterForPayment();
  }

  async function printKitchenChecker(order) {
    if (!/android/i.test(navigator.userAgent)) return printKitchenCheckerInWindow(order);
    if (bluetoothPrintLock.current) return false;
    bluetoothPrintLock.current = true;
    try {
      const device = bluetoothPrinterRef.current.device;
      if (!device) throw new Error('Printer belum terhubung dari menu Akun.');
      const characteristic = await getBluetoothWriteCharacteristic(device);
      let logoBytes = [];
      try { logoBytes = await makeReceiptLogoBytes(); } catch { /* Cetak checker tetap berjalan tanpa logo. */ }
      const data = encodeKitchenChecker(order, logoBytes);
      const withoutResponse = characteristic.properties.writeWithoutResponse && typeof characteristic.writeValueWithoutResponse === 'function';
      const chunkSize = withoutResponse ? 180 : 100;
      for (let offset = 0; offset < data.length; offset += chunkSize) {
        const chunk = data.slice(offset, offset + chunkSize);
        if (withoutResponse) await characteristic.writeValueWithoutResponse(chunk);
        else if (typeof characteristic.writeValueWithResponse === 'function') await characteristic.writeValueWithResponse(chunk);
        else await characteristic.writeValue(chunk);
        await new Promise(resolve => window.setTimeout(resolve, withoutResponse ? 25 : 5));
      }
      setPrinterStatus('connected');
      setPrinterMessage(`Checker dapur tercetak melalui ${device.name || 'printer Bluetooth'}.`);
      return true;
    } catch (error) {
      setPrinterStatus('disconnected');
      setPrinterMessage(`Checker dapur gagal dicetak: ${error?.message || 'Printer tidak merespons.'}`);
      bluetoothPrinterRef.current = { ...bluetoothPrinterRef.current, characteristic: null };
      return false;
    } finally { bluetoothPrintLock.current = false; }
  }

  useEffect(() => {
    if (!session || !profile || loading) return;
    const allowedScreens = profile?.role === 'kitchen' ? ['kds', 'settings'] : isAdmin ? ['dashboard', 'mahjong', 'history', 'inventory', 'products', 'settings', 'log', 'kds', 'qr-manager'] : profile?.role === 'cashier' ? ['dashboard', 'mahjong', 'settings', 'kds'] : ['dashboard', 'mahjong', 'settings'];
    const savedScreen = window.localStorage.getItem('fourfun-last-screen');
    const safeScreen = profile?.role === 'kitchen' ? 'kds' : ['mahjong-table', 'order', 'resto-tables'].includes(savedScreen) ? 'mahjong' : savedScreen;
    if (allowedScreens.includes(safeScreen)) setScreen(safeScreen);
  }, [session, profile, loading, isAdmin]);

  useEffect(() => {
    if (!session || !profile) return;
    const persistedScreen = ['mahjong-table', 'order', 'resto-tables'].includes(screen) ? 'mahjong' : screen;
    window.localStorage.setItem('fourfun-last-screen', persistedScreen);
  }, [screen, session, profile]);

  useEffect(() => {
    const captureInstallPrompt = event => { event.preventDefault(); setInstallPrompt(event); };
    const clearInstallPrompt = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', captureInstallPrompt);
    window.addEventListener('appinstalled', clearInstallPrompt);
    if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});
    return () => {
      window.removeEventListener('beforeinstallprompt', captureInstallPrompt);
      window.removeEventListener('appinstalled', clearInstallPrompt);
    };
  }, []);

  async function installApp() {
    if (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone) return 'Aplikasi sudah terpasang di perangkat ini.';
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      setInstallPrompt(null);
      return choice?.outcome === 'accepted' ? 'Aplikasi berhasil dipasang.' : 'Pemasangan dibatalkan.';
    }
    return /iPad|iPhone|iPod/.test(navigator.userAgent)
      ? 'Di Safari, tekan Bagikan lalu pilih Tambahkan ke Layar Utama.'
      : 'Buka menu browser (⋮), lalu pilih Instal aplikasi atau Tambahkan ke layar utama.';
  }

  async function logout() {
    setMobileMenuOpen(false);
    setScreen('dashboard');
    if (supabase) await supabase.auth.signOut();
  }

  useEffect(() => { window.localStorage.setItem('fourfun-theme', darkMode ? 'dark' : 'light'); }, [darkMode]);

  useLayoutEffect(() => {
    const pageColor = darkMode ? '#101411' : '#f4f8f3';
    const mobileHeaderColor = window.matchMedia('(max-width: 760px)').matches;
    const browserColor = mobileHeaderColor ? '#194d32' : pageColor;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', browserColor);
    document.documentElement.style.backgroundColor = pageColor;
    document.documentElement.style.colorScheme = darkMode ? 'dark' : 'light';
    document.body.style.background = pageColor;
  }, [darkMode]);

  useEffect(() => {
    if (!supabase) { setAuthReady(true); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!authReady) return undefined;
    const remainingSplashTime = Math.max(0, 500 - (Date.now() - refreshSplashStartedAt.current));
    const timeout = window.setTimeout(() => setRefreshSplashVisible(false), remainingSplashTime);
    return () => window.clearTimeout(timeout);
  }, [authReady]);

  useEffect(() => {
    if (!session || !supabase) { setStoreClosing(null); setStoreIsOpen(null); return; }
    let active = true;
    const loadStoreStatus = async () => {
      const [{ data: status, error: statusError }, { data: closing }] = await Promise.all([
        supabase.from('store_status').select('is_open').eq('singleton', true).maybeSingle(),
        supabase.from('store_closings').select('*').eq('business_date', businessDateInput(new Date())).maybeSingle()
      ]);
      if (active) {
        if (!statusError && status) setStoreIsOpen(status.is_open);
        setStoreClosing(closing || null);
      }
    };
    loadStoreStatus();
    const timer = window.setInterval(loadStoreStatus, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, [session, dataReloadToken]);

  useEffect(() => {
    if (!session || !supabase) { setMenu([]); setAllProducts([]); setProductCategories([]); setTables([]); setProfile(null); return; }
    let active = true;
    (async () => {
      setLoading(true); setMessage('');
      setRentalReady(null); setRentalStatusMessage('');
      const businessToday = businessDateInput(new Date());
      const startOfDay = businessDayStart(businessToday);
      const endOfDay = businessDayStart(dateKeyOffset(businessToday, 1));
      const [{ data: products, error: productError }, { data: categoryRows }, { data: tableRows, error: tableError }, { data: userProfile }, { data: orders }, { data: rentalTables, error: rentalTablesError }, { data: activeSessions, error: activeSessionsError }, { data: completedSessions }, { data: startedTodaySessions }] = await Promise.all([
        supabase.from('products').select('id,name,category_id,description,price,stock,image_url,is_available,prep_station,category:categories(name)').order('name'),
        supabase.from('categories').select('id,name,sort_order').order('sort_order'),
        supabase.from('cafe_tables').select('table_number,capacity').eq('is_active', true).order('table_number'),
        supabase.from('profiles').select('full_name,role').eq('id', session.user.id).maybeSingle(),
        supabase.from('orders').select('id,order_number,order_type,status,payment_method,subtotal,tax,total,items,created_at,paid_at,table_number').gte('created_at', startOfDay.toISOString()).lt('created_at', endOfDay.toISOString()).order('created_at', { ascending: false }),
        supabase.from('mahjong_tables').select('*').eq('is_active', true).order('table_number'),
        supabase.from('mahjong_sessions').select('*').eq('status', 'active'),
        supabase.from('mahjong_sessions').select('*').eq('status', 'completed').gte('ended_at', startOfDay.toISOString()).lt('ended_at', endOfDay.toISOString()),
        supabase.from('mahjong_sessions').select('started_at').in('status', ['active','completed']).gte('started_at', startOfDay.toISOString()).lt('started_at', endOfDay.toISOString())
      ]);
      if (!active) return;
      if (productError || tableError) setMessage('Data belum bisa dibaca. Pastikan schema dan policy Supabase sudah diterapkan.');
      const productRows = (products || []).map(product => ({ ...product, category: product.category?.name || 'Lainnya', color: '#eadfd2', emoji: '\u2615' }));
      setAllProducts(productRows);
      setProductCategories(categoryRows || []);
      setMenu(productRows.filter(product => product.is_available));
      setTables((tableRows || []).slice(0, 10));
      setTable(current => current || String(tableRows?.[0]?.table_number || ''));
      setMahjongTables(rentalTables || []);
      setMahjongSessions(activeSessions || []);
      const rentalDataError = rentalTablesError || activeSessionsError;
      const rentalSchemaMissing = [rentalTablesError, activeSessionsError].some(error => error?.code === '42P01' || error?.code === 'PGRST205');
      setRentalReady(!rentalDataError);
      if (rentalDataError) setRentalStatusMessage(rentalSchemaMissing
        ? 'Data sewa Mahjong belum tersambung. Jalankan supabase/mahjong-rental.sql di SQL Editor untuk menyiapkan 10 meja dan tarif.'
        : 'Data sewa Mahjong belum dapat dimuat. Periksa koneksi internet, lalu coba refresh kembali.');
      setProfile(userProfile);
      const { data: accountStatus } = await supabase.functions.invoke('manage-accounts', { body: { action: 'status' } });
      if (active) { setBootstrapEligible(Boolean(accountStatus?.bootstrapEligible)); if (!userProfile && accountStatus?.bootstrapEligible) setProfile({ role: 'cashier', full_name: session.user.user_metadata?.full_name || session.user.email || '' }); }

      const validOrders = (orders || []).filter(order => order.status === 'paid');
      const restoRevenue = validOrders.reduce((sum, order) => sum + Number(order.total || 0), 0);
      const rentalsRevenue = (completedSessions || []).reduce((sum, item) => sum + Number(item.total_amount || 0), 0);
      const topMenuTotals = new Map();
      validOrders.forEach(order => (Array.isArray(order.items) ? order.items : []).forEach(item => {
        const name = item.product_name || item.name || 'Menu';
        topMenuTotals.set(name, (topMenuTotals.get(name) || 0) + Number(item.quantity || 0));
      }));
      const activeRows = (activeSessions || []).map(item => {
        const tableRow = (rentalTables || []).find(row => row.id === item.table_id);
        return { ...item, table_number: tableRow?.table_number || 0, elapsed: formatElapsed(Date.now() - new Date(item.started_at).getTime()), amount: calculateMahjongAmount(item.started_at, Date.now(), item) };
      });
      const completed = completedSessions || [];
      const averageMs = completed.length ? completed.reduce((sum, item) => sum + (new Date(item.ended_at).getTime() - new Date(item.started_at).getTime()), 0) / completed.length : 0;
      setStats({
        todayRevenue: restoRevenue + rentalsRevenue,
        restoRevenue,
        mahjongRevenue: rentalsRevenue,
        occupancy: rentalTables?.length ? Math.round((activeRows.length / rentalTables.length) * 100) : 0,
        averageHours: Math.round(averageMs / 360000) / 10,
        lowStock: (products || []).filter(product => Number(product.stock) <= 5).length,
        cash: validOrders.filter(order => order.payment_method === 'cash').reduce((sum, order) => sum + Number(order.total || 0), 0),
        qris: validOrders.filter(order => order.payment_method === 'qris').reduce((sum, order) => sum + Number(order.total || 0), 0),
        card: validOrders.filter(order => order.payment_method === 'debit').reduce((sum, order) => sum + Number(order.total || 0), 0),
        topMenus: [...topMenuTotals.entries()].map(([name, quantity]) => ({ name, quantity })).sort((a, b) => b.quantity - a.quantity),
        recentOrders: validOrders,
        peakHoursMahjong: aggregatePeakHours(startedTodaySessions || [], 'started_at'),
        peakHoursResto: aggregatePeakHours(validOrders.filter(order => !isMahjongOrder(order)), 'created_at'),
        dailyPeakActivity: buildDailyPeakActivityRows(startedTodaySessions || [], validOrders.filter(hasRestoItems), startOfDay, endOfDay),
        activeTables: activeRows
      });
      setLoading(false);
    })();
    return () => { active = false; };
  }, [session]);

  useEffect(() => {
    if (!session || !supabase || loading || screen !== 'dashboard') return;
    const selectedPeriod = isAdmin ? dashboardPeriod : 'today';
    const range = getDashboardDateRange(selectedPeriod, customStart, customEnd);
    if (!range) return;
    let active = true;
    (async () => {
      const startIso = range.start.toISOString();
      const endIso = range.end.toISOString();
      const [{ data: orders }, { data: completedRows }, { data: activeRows }, { data: rentalTables }, { data: products }, { data: startedSessions }] = await Promise.all([
        supabase.from('orders').select('id,order_number,order_type,table_number,status,payment_method,subtotal,tax,total,items,created_at,paid_at').gte('created_at',startIso).lt('created_at',endIso).order('created_at',{ascending:false}),
        supabase.from('mahjong_sessions').select('id,started_at,ended_at,total_amount,table_id').eq('status','completed').gte('ended_at',startIso).lt('ended_at',endIso),
        supabase.from('mahjong_sessions').select('*').eq('status','active'),
        supabase.from('mahjong_tables').select('id,table_number,name').eq('is_active',true),
        supabase.from('products').select('stock'),
        supabase.from('mahjong_sessions').select('started_at').in('status',['active','completed']).gte('started_at',startIso).lt('started_at',endIso)
      ]);
      if (!active) return;
      const paidOrders = (orders||[]).filter(order=>order.status==='paid');
      const orderRevenue = paidOrders.reduce((sum,order)=>sum+Number(order.total||0),0);
      const mahjongRevenue = (completedRows||[]).reduce((sum,row)=>sum+Number(row.total_amount||0),0) + paidOrders.reduce((sum,order)=>sum+receiptEntertainmentFee(order),0);
      const topMenus = new Map();
      paidOrders.forEach(order=>(Array.isArray(order.items)?order.items:[]).forEach(item=>{
        const name=item.product_name||item.name||'Menu';
        if (name.startsWith('Sewa Mahjong')) return;
        topMenus.set(name,(topMenus.get(name)||0)+Number(item.quantity||0));
      }));
      const tableRows=activeRows||[];
      const activeTableDetails=tableRows.map(row=>{
        const tableRow=(rentalTables||[]).find(tableItem=>tableItem.id===row.table_id);
        return {...row,table_number:tableRow?.table_number||0,name:tableRow?.name};
      });
      const completed=completedRows||[];
      const averageMs=completed.length?completed.reduce((sum,row)=>sum+(new Date(row.ended_at).getTime()-new Date(row.started_at).getTime()),0)/completed.length:0;
      setStats({
        todayRevenue:orderRevenue||mahjongRevenue,
        restoRevenue:Math.max(0,orderRevenue-mahjongRevenue),
        mahjongRevenue,
        totalTransactions: paidOrders.length,
        occupancy:(rentalTables||[]).length?Math.round(tableRows.length/(rentalTables||[]).length*100):0,
        averageHours:Math.round(averageMs/360000)/10,
        lowStock:(products||[]).filter(product=>Number(product.stock)<=5).length,
        cash:paidOrders.filter(order=>order.payment_method==='cash').reduce((sum,order)=>sum+Number(order.total||0),0),
        qris:paidOrders.filter(order=>order.payment_method==='qris').reduce((sum,order)=>sum+Number(order.total||0),0),
        card:paidOrders.filter(order=>order.payment_method==='debit').reduce((sum,order)=>sum+Number(order.total||0),0),
        topMenus:[...topMenus.entries()].map(([name,quantity])=>({name,quantity})).sort((a,b)=>b.quantity-a.quantity),
        recentOrders:paidOrders,
        peakHoursMahjong:aggregatePeakHours(startedSessions||[],'started_at'),
        peakHoursResto:aggregatePeakHours(paidOrders.filter(order=>!isMahjongOrder(order)),'created_at'),
        activeTables:activeTableDetails,
        dailyRevenue:buildDailyRevenueRows(paidOrders,completedRows||[],range.start,range.end),
        dailyPeakActivity:buildDailyPeakActivityRows(startedSessions||[],paidOrders.filter(hasRestoItems),range.start,range.end),
        periodLabel:range.label
      });
    })();
    return ()=>{active=false;};
  }, [session,loading,isAdmin,dashboardPeriod,customStart,customEnd,screen]);

  useEffect(() => {
    if (!session || !profile || loading) return;
    if (profile.role === 'kitchen') {
      if (!['kds', 'settings'].includes(screen)) setScreen('kds');
      return;
    }
    if (isAdmin) return;
    const allowedScreens = ['dashboard','mahjong','mahjong-table','order','settings','kds'];
    if (!allowedScreens.includes(screen)) setScreen('mahjong');
  }, [session, profile, loading, isAdmin, bootstrapEligible, screen]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (session && supabase) {
        supabase.from('mahjong_sessions').select('*').eq('status', 'active').then(({ data, error }) => {
          if (!error) setMahjongSessions(data || []);
        });
      }
    }, 10000);
    return () => window.clearInterval(timer);
  }, [session]);

  const shown = useMemo(() => menu.filter(product => (cat === 'Semua menu' || product.category === cat) && product.name.toLowerCase().includes(search.toLowerCase())), [menu, cat, search]);
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  const tax = Math.round(subtotal * 0.1);
  const total = subtotal + tax;
  const selectedMahjongSession = mahjongSessions.find(item => item.table_id === selectedMahjongTable?.id);
  useEffect(() => {
    if (!selectedMahjongSession || !Array.isArray(selectedMahjongSession.food_items)) return;
    setMahjongCart(selectedMahjongSession.food_items.map(item => {
      const product = allProducts.find(row => row.id === item.product_id) || {};
      return { ...product, id: item.product_id, name: item.product_name, price: Number(item.unit_price), qty: Number(item.quantity) };
    }));
  }, [selectedMahjongSession?.id, selectedMahjongSession?.food_items, allProducts]);
  useEffect(() => {
    if (screen !== 'mahjong-table' || !selectedMahjongSession || !supabase) return;
    let active = true;
    const refreshStock = async () => {
      const { data, error } = await supabase.from('products').select('id,stock').eq('is_available', true);
      if (error || !active) return;
      const stocks = new Map((data || []).map(row => [row.id, Number(row.stock || 0)]));
      setAllProducts(current => current.map(product => stocks.has(product.id) ? { ...product, stock: stocks.get(product.id) } : product));
      setMenu(current => current.map(product => stocks.has(product.id) ? { ...product, stock: stocks.get(product.id) } : product));
    };
    refreshStock();
    const timer = window.setInterval(refreshStock, 10000);
    return () => { active = false; window.clearInterval(timer); };
  }, [screen, selectedMahjongSession?.id]);
  const currentMahjongCharge = selectedMahjongSession ? calculateMahjongAmount(selectedMahjongSession.started_at, clock, selectedMahjongSession) : 0;
  const mahjongFoodSubtotal = mahjongCart.reduce((sum, item) => sum + item.price * item.qty, 0);
  const mahjongSubtotal = currentMahjongCharge + mahjongFoodSubtotal;
  const mahjongTax = Math.round(mahjongSubtotal / 10);
  const mahjongBillTotal = mahjongSubtotal + mahjongTax;
  function add(product) {
    if (Number(product.stock) <= 0) { setMessage(`Stok ${product.name} habis.`); return; }
    const existing = cart.find(item => item.id === product.id);
    if (existing && existing.qty >= Number(product.stock)) { setMessage(`Stok ${product.name} hanya tersisa ${product.stock}.`); return; }
    setCart(current => current.some(item => item.id === product.id) ? current.map(item => item.id === product.id ? { ...item, qty: item.qty + 1 } : item) : [...current, { ...product, qty: 1 }]);
  }
  function changeQty(id, delta) {
    const item = cart.find(row => row.id === id);
    const product = allProducts.find(row => row.id === id);
    if (delta > 0 && item && item.qty + delta > Number(product?.stock || 0)) { setMessage(product?.stock ? `Stok ${item.name} hanya tersisa ${product.stock}.` : `Stok ${item?.name || 'produk'} habis.`); return; }
    setCart(current => current.map(row => row.id === id ? { ...row, qty: row.qty + delta } : row).filter(row => row.qty > 0));
  }
  async function reloadProducts() {
    const { data, error } = await supabase.from('products').select('id,name,category_id,description,price,stock,image_url,is_available,prep_station,category:categories(name)').order('name');
    if (error) { setMessage(`Tidak bisa memuat produk: ${error.message}`); return false; }
    const rows = (data || []).map(product => ({ ...product, category: product.category?.name || 'Lainnya', color: '#eadfd2', emoji: '\u2615' }));
    setAllProducts(rows); setMenu(rows.filter(product => product.is_available));
    return true;
  }
  async function saveProduct(form, imageFile) {
    if (!supabase) return false;
    const previousImageUrl = form.image_url || '';
    let imageUrl = form.remove_image ? null : form.image_url || null;
    if (imageFile) {
      if (imageFile.size > 5 * 1024 * 1024 || !['image/jpeg','image/png','image/webp'].includes(imageFile.type)) { setMessage('Foto harus JPG, PNG, atau WebP dan maksimal 5 MB.'); return false; }
      const extension = imageFile.type === 'image/jpeg' ? 'jpg' : imageFile.type.split('/')[1];
      const path = `${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from('product-images').upload(path, imageFile, { contentType: imageFile.type, upsert: false });
      if (uploadError) { setMessage(`Foto gagal diunggah: ${uploadError.message}. Pastikan SQL product-management.sql sudah dijalankan.`); return false; }
      imageUrl = supabase.storage.from('product-images').getPublicUrl(path).data.publicUrl;
    }
    const payload = { name: form.name.trim(), category_id: form.category_id || null, description: form.description.trim() || null, price: Number(form.price), prep_station: form.prep_station === 'kitchen' ? 'kitchen' : 'waiter', image_url: imageUrl, is_available: true };
    const query = form.id ? supabase.from('products').update(payload).eq('id', form.id) : supabase.from('products').insert(payload);
    const { error } = await query;
    if (error) { setMessage(`Produk gagal disimpan: ${error.message}. Pastikan SQL product-management.sql sudah dijalankan.`); return false; }
    const oldImagePath = previousImageUrl.split('/storage/v1/object/public/product-images/')[1]?.split('?')[0];
    if (oldImagePath && imageUrl !== previousImageUrl) await supabase.storage.from('product-images').remove([decodeURIComponent(oldImagePath)]);
    await reloadProducts(); setMessage(form.id ? 'Produk berhasil diperbarui.' : 'Produk baru berhasil ditambahkan.'); return true;
  }
  async function toggleProductActive(product, isAvailable) {
    if (!isAdmin || !supabase) return false;
    const { error } = await supabase.from('products').update({ is_available: isAvailable }).eq('id', product.id);
    if (error) { setMessage(`Status produk gagal diubah: ${error.message}. Pastikan SQL product-management.sql sudah dijalankan.`); return false; }
    const refreshed = await reloadProducts();
    if (!refreshed) return false;
    setMessage(isAvailable ? 'Produk diaktifkan kembali.' : 'Produk dinonaktifkan.');
    return true;
  }
  async function deleteProduct(product) {
    if (!isAdmin || !supabase) return;
    const { data, error } = await supabase.from('products').delete().eq('id', product.id).select('id').maybeSingle();
    if (error) { setMessage(`Produk gagal dihapus: ${error.message}. Pastikan SQL product-delete.sql sudah dijalankan.`); return; }
    if (!data) { setMessage('Produk tidak terhapus. Pastikan akun ini Admin dan SQL product-delete.sql sudah dijalankan.'); return; }
    const imagePath = product.image_url?.split('/storage/v1/object/public/product-images/')[1]?.split('?')[0];
    if (imagePath) {
      const { error: imageError } = await supabase.storage.from('product-images').remove([decodeURIComponent(imagePath)]);
      if (imageError) { await reloadProducts(); setMessage(`Produk dihapus, tetapi foto lama gagal dihapus: ${imageError.message}`); return; }
    }
    if (await reloadProducts()) setMessage(`Produk ${product.name} dihapus.`);
  }
  async function saveStock(product, stock) {
    if (!supabase) return false;
    const { error } = await supabase.from('products').update({ stock }).eq('id', product.id);
    if (error) { setMessage(`Stok ${product.name} gagal disimpan: ${error.message}`); return false; }
    const rows = allProducts.map(item => item.id === product.id ? { ...item, stock } : item);
    setAllProducts(rows); setMenu(rows.filter(item => item.is_available));
    setStats(current => ({ ...current, lowStock: rows.filter(item => Number(item.stock) <= 5).length }));
    setMessage(`Stok ${product.name} diperbarui menjadi ${stock}.`);
    return true;
  }

  async function loadStockHistory(from = 0, to = 49, start = null, end = null) {
    if (!supabase) return { data: [], error: new Error('Supabase belum tersambung.') };
    let query = supabase.from('stock_restock_history').select('id,product_name,previous_stock,new_stock,quantity_added,actor_name,created_at');
    if (start && end) query = query.gte('created_at', start).lt('created_at', end);
    return await query.order('created_at', { ascending: false }).range(from, to);
  }

  async function printReceiptForOrder(order) {
    const isAndroid = /android/i.test(navigator.userAgent);
    const printerReady = isAndroid && !bluetoothPrinterRef.current.device ? await requestBluetoothPrinter() : true;
    const printed = isAndroid ? (printerReady ? await printOrderToBluetooth(order) : false) : printReceipt(order);
    if (!printed) setMessage(isAndroid ? 'Struk belum tercetak. Periksa koneksi printer Bluetooth lalu coba Cetak struk lagi.' : 'Jendela cetak diblokir browser. Izinkan pop-up lalu tekan Cetak struk lagi.');
  }

  const [tableDialog, setTableDialog] = useState(null);
  const [tableDialogBusy, setTableDialogBusy] = useState(false);
  const [tableDialogError, setTableDialogError] = useState('');

  function openTableDialog(table = null) {
    setTableDialogError('');
    setTableDialog({ table, name: '' });
  }

  async function submitTableDialog(event) {
    event.preventDefault();
    if (!tableDialog || tableDialogBusy) return;
    setTableDialogBusy(true);
    setTableDialogError('');
    try {
      if (tableDialog.table) await deleteMahjongTable(tableDialog.table);
      else await addMahjongTable(tableDialog.name);
      setTableDialog(null);
    } catch (error) {
      setTableDialogError(error.message);
    } finally {
      setTableDialogBusy(false);
    }
  }

  async function addMahjongTable(name) {
    if (!isAdmin || !supabase) return;
    if (!name?.trim()) return;
    const { data: latest, error: lookupError } = await supabase.from('mahjong_tables').select('table_number').order('table_number', { ascending: false }).limit(1).maybeSingle();
    if (lookupError) throw new Error(lookupError.message);
    const nextNumber = (latest?.table_number ?? 0) + 1;
    const tableName = name.trim();
    const { data, error } = await supabase.from('mahjong_tables').insert({ table_number: nextNumber, name: tableName, rate_hour_1: 60000, rate_hour_2: 40000, rate_hour_3plus: 30000 }).select('*').single();
    if (error) throw new Error(`Meja gagal ditambahkan: ${error.message}`);
    setMahjongTables(current => [...current, data].sort((a, b) => a.table_number - b.table_number));
    setMessage(`${data.name} berhasil ditambahkan.`);
  }

  async function deleteMahjongTable(table) {
    if (!isAdmin || !supabase) return;
    if (mahjongSessions.some(session => session.table_id === table.id && session.status === 'active')) throw new Error('Meja yang sedang dipakai tidak bisa dihapus.');
    const { error } = await supabase.rpc('archive_mahjong_table', { p_table_id: table.id });
    if (error) throw new Error(`Meja gagal dihapus: ${error.message}`);
    setMahjongTables(current => current.filter(item => item.id !== table.id));
    setSelectedMahjongTable(null);
    setScreenState('mahjong');
    setMessage(`${table.name || `Regular ${table.table_number}`} berhasil dihapus.`);
  }
  async function saveMahjongRates() {
    if (!isAdmin || !selectedMahjongTable || !supabase || savingRates) return;
    const rates = Object.fromEntries(Object.entries(rateDraft).map(([key, value]) => [key, Math.max(0, Math.floor(Number(value) || 0))]));
    setSavingRates(true);
    const { data, error } = await supabase.from('mahjong_tables').update(rates).eq('id', selectedMahjongTable.id).select().single();
    setSavingRates(false);
    if (error) { setMessage(`Tarif gagal disimpan: ${error.message}. Pastikan SQL pengaturan tarif sudah dijalankan.`); return; }
    setMahjongTables(current => current.map(table => table.id === data.id ? data : table));
    setSelectedMahjongTable(data);
    setRateDraft({ rate_hour_1: String(data.rate_hour_1), rate_hour_2: String(data.rate_hour_2), rate_hour_3plus: String(data.rate_hour_3plus) });
    setMessage('Tarif meja berhasil disimpan.');
  }

  async function confirmStoreClose({ businessDate, cash, qris, debit, notes }) {
    if (!supabase || !canManageStore || closingStore) return;
    setClosingStore(true);
    try {
      const { data, error } = await supabase.rpc('close_store_day', {
        p_business_date: businessDate,
        p_actual_cash: cash,
        p_actual_qris: qris,
        p_actual_debit: debit,
        p_notes: notes || null
      });
      if (error) { setMessage(`Toko belum ditutup: ${error.message}`); return; }
      setStoreClosing(data);
      setStoreIsOpen(false);
      setShowStoreClosing(false);
      setScreen(isAdmin ? 'history' : 'mahjong');
      setMessage('');
    } finally { setClosingStore(false); }
  }
  async function openStoreManually() {
    if (!supabase || !canManageStore || openingStore) return;
    setOpeningStore(true);
    try {
      const { error } = await supabase.rpc('open_store_day');
      if (error) { setMessage(`Toko belum dapat dibuka: ${error.message}`); return; }
      setStoreIsOpen(true);
      setStoreClosing(null);
      setMessage('Toko berhasil dibuka. Kasir siap menerima pesanan.');
    } catch (error) {
      setMessage(`Toko belum dapat dibuka: ${error.message || 'Periksa koneksi lalu coba lagi.'}`);
    } finally { setOpeningStore(false); }
  }
  async function changeMahjongQty(id, delta) {
    if (!selectedMahjongSession || !supabase || mahjongCartUpdateLock.current || !delta) return;
    const product = allProducts.find(row => row.id === id) || mahjongCart.find(row => row.id === id);
    mahjongCartUpdateLock.current = true;
    setUpdatingMahjongCart(true);
    try {
      let { data, error } = await supabase.rpc('adjust_mahjong_food_stock', {
        p_session_id: selectedMahjongSession.id, p_product_id: id, p_delta: delta
      });
      if (error) {
        const detail = error.message || '';
        if (detail.toLowerCase().includes('stock') || detail.toLowerCase().includes('stok')) {
          const { data: latest } = await supabase.from('products').select('stock').eq('id', id).maybeSingle();
          if (latest) {
            const latestStock = Number(latest.stock || 0);
            setAllProducts(current => current.map(row => row.id === id ? { ...row, stock: latestStock } : row));
            setMenu(current => current.map(row => row.id === id ? { ...row, stock: latestStock } : row));
            if (latestStock > 0) {
              ({ data, error } = await supabase.rpc('adjust_mahjong_food_stock', { p_session_id: selectedMahjongSession.id, p_product_id: id, p_delta: delta }));
              if (!error) {
                // Continue with the successful server response below.
              } else setMessage(`Stok ${product?.name || 'produk'} tercatat ${latestStock}, tetapi Supabase menolak pesanan: ${error.message || 'error tidak diketahui'}`);
            } else setMessage(`Stok ${product?.name || 'produk'} sudah habis; pesanan tidak berubah.`);
          } else setMessage(`Stok ${product?.name || 'produk'} berubah; pesanan tidak berubah. Coba pilih lagi.`);
        } else setMessage(`Pesanan belum tersimpan: ${detail}`);
        if (error) return;
      }
      const foodItems = data?.food_items || [];
      setMahjongCart(foodItems.map(item => {
        const row = allProducts.find(entry => entry.id === item.product_id) || (item.product_id === product?.id ? product : {});
        return { ...row, id: item.product_id, name: item.product_name, price: Number(item.unit_price), qty: Number(item.quantity) };
      }));
      setMahjongSessions(current => current.map(item => item.id === selectedMahjongSession.id ? { ...item, food_items: foodItems } : item));
      if (product && Number.isFinite(Number(data?.stock))) {
        const rows = allProducts.map(item => item.id === product.id ? { ...item, stock: Number(data.stock) } : item);
        setAllProducts(rows);
        setMenu(rows.filter(item => item.is_available));
        setStats(current => ({ ...current, lowStock: rows.filter(item => Number(item.stock) <= 5).length }));
      }
      setMessage('');
    } finally { mahjongCartUpdateLock.current = false; setUpdatingMahjongCart(false); }
  }
  function addMahjongFood(product) {
    changeMahjongQty(product.id, 1);
  }

  async function sendMahjongOrderToKitchen() {
    if (!selectedMahjongSession || sendingMahjongKitchen) return;
    setSendingMahjongKitchen(true);
    try {
      const { data, error } = await supabase.rpc('kds_send_mahjong_order_with_remark', { p_session_id: selectedMahjongSession.id, p_notes: mahjongKitchenRemarks });
      if (error) { setMessage(`Pesanan belum terkirim ke KDS: ${error.message}`); return false; }
      else { setMessage(Number(data) > 0 ? `${data} menu berhasil dikirim ke KDS.` : 'Tidak ada menu baru untuk dikirim ke KDS.'); if (Number(data) > 0) setMahjongKitchenRemarks({}); return true; }
    } catch (error) {
      setMessage(`Pesanan belum terkirim ke KDS: ${error.message || 'periksa koneksi lalu coba lagi.'}`); return false;
    } finally { setSendingMahjongKitchen(false); }
  }

  async function switchMahjongSessionTable(targetTable) {
    if (!selectedMahjongSession || !targetTable || switchingMahjongTable) return;
    setSwitchingMahjongTable(true);
    try {
      const { data, error } = await supabase.rpc('switch_mahjong_session_table', {
        p_session_id: selectedMahjongSession.id,
        p_target_table_number: targetTable.table_number
      });
      if (error) { setMessage(`Meja tidak berhasil dipindahkan: ${error.message}`); return; }
      const nextTable = mahjongTables.find(item => item.id === data?.table_id) || targetTable;
      setMahjongSessions(current => current.map(item => item.id === selectedMahjongSession.id ? { ...item, table_id: nextTable.id } : item));
      setSelectedMahjongTable(nextTable);
      setRateDraft({ rate_hour_1: String(selectedMahjongSession.rate_hour_1), rate_hour_2: String(selectedMahjongSession.rate_hour_2), rate_hour_3plus: String(selectedMahjongSession.rate_hour_3plus) });
      setShowSwitchTable(false);
      setMessage(`Sesi dipindahkan ke ${mahjongTableName(nextTable)}. Waktu dan pesanan tetap tersimpan.`);
    } catch (error) {
      setMessage(`Meja tidak berhasil dipindahkan: ${error.message || 'Periksa koneksi lalu coba lagi.'}`);
    } finally { setSwitchingMahjongTable(false); }
  }

  async function startMahjongSession(tableRow) {
    if (!tableRow || !supabase) return;
    if (!hasMahjongRates(tableRow)) { setMessage('Tarif meja belum disiapkan. Masukkan tarif Rp 0 atau lebih.'); return; }
    const payload = { table_id: tableRow.id, rate_hour_1: tableRow.rate_hour_1, rate_hour_2: tableRow.rate_hour_2, rate_hour_3plus: tableRow.rate_hour_3plus };
    const { data, error } = await supabase.from('mahjong_sessions').insert(payload).select().single();
    if (error) { setMessage(`Sesi tidak dapat dimulai: ${error.message}`); return; }
    setMahjongSessions(current => [...current, data]);
    setScreen('mahjong-table');
  }

  async function cancelMahjongSession(rental) {
    if (!isAdmin || !rental || !supabase || cancellingMahjong) return;
    setCancellingMahjong(true);
    try {
      const { data, error } = await supabase.rpc('cancel_mahjong_session', { p_session_id: rental.id });
      if (error) {
        setShowCancelSessionConfirm(false);
        setMessage(`Sesi belum dibatalkan: ${error.message}. Pastikan supabase/cancel-mahjong-session.sql sudah dijalankan.`);
        return;
      }
      const restored = new Map((data?.restored_stocks || []).map(item => [item.product_id, item.stock]));
      if (restored.size) {
        setAllProducts(current => current.map(product => restored.has(product.id) ? { ...product, stock: restored.get(product.id) } : product));
        setMenu(current => current.map(product => restored.has(product.id) ? { ...product, stock: restored.get(product.id) } : product));
      }
      setMahjongSessions(current => current.filter(item => item.id !== rental.id));
      setStats(current => {
        const activeTables = current.activeTables.filter(item => item.id !== rental.id);
        return { ...current, activeTables, occupancy: mahjongTables.length ? Math.round(activeTables.length / mahjongTables.length * 100) : 0 };
      });
      setMahjongCart([]);
      setMahjongSessionMenuOpen(false);
      setShowCancelSessionConfirm(false);
      setScreen('mahjong');
      setMessage('Sesi dibatalkan. Stok menu dikembalikan dan penjualan tidak dihitung.');
    } catch (error) {
      setMessage('Pembatalan sesi gagal. Periksa koneksi lalu coba lagi.');
    } finally {
      setCancellingMahjong(false);
    }
  }
  async function finishMahjongSession(rental) {
    if (!rental || !supabase || finishingMahjong) return;
    const isAndroid = /android/i.test(navigator.userAgent);
    const receiptWindow = isAndroid ? null : openReceiptWindow();
    setFinishingMahjong(true);
    try {
      const printerReady = isAndroid ? await prepareBluetoothPrinterForPayment() : true;
      const paymentMethod = method === 'Tunai' ? 'cash' : method === 'QRIS' ? 'qris' : 'debit';
      const productIds = [...new Set(mahjongCart.map(item => item.id).filter(Boolean))];
      let existingProductIds = new Set();
      if (productIds.length) {
        const { data: existingProducts, error: lookupError } = await supabase.from('products').select('id').in('id', productIds);
        if (!lookupError) existingProductIds = new Set((existingProducts || []).map(item => item.id));
      }
      const foodItemsSnapshot = mahjongCart.map(item => ({
        product_id: existingProductIds.has(item.id) ? item.id : null,
        product_name: item.name,
        unit_price: item.price,
        quantity: item.qty,
        prep_station: item.prep_station === 'kitchen' ? 'kitchen' : 'waiter'
      }));
      const { data: bill, error } = await supabase.rpc('finish_mahjong_session', { p_session_id: rental.id, p_payment_method: paymentMethod, p_food_items: foodItemsSnapshot });
      if (error) { receiptWindow?.close(); setMessage(`Tagihan belum tersimpan: ${error.message}`); return; }
      const endedAt = new Date().toISOString();
      const rentalAmount = Number(bill.rental_amount || 0);
      const foodSubtotal = Number(bill.food_subtotal || 0);
      const billTotal = Number(bill.total || 0);
      const { data: savedOrder } = await supabase.from('orders').select('id,order_number,order_type,table_number,status,payment_method,subtotal,tax,total,items,created_at,paid_at').eq('id', bill.order_id).maybeSingle();
      const billedHours = calculateMahjongBilledHours(rental.started_at, endedAt);
      const recentOrder = savedOrder || { id: bill.order_id, order_number: bill.order_number, order_type: 'dine_in', table_number: selectedMahjongTable.table_number, status: 'paid', payment_method: paymentMethod, subtotal: rentalAmount + foodSubtotal, tax: Number(bill.food_tax || 0) + Number(bill.entertainment_fee || 0), total: billTotal, items: [{ product_name: `Sewa Mahjong ${mahjongTableName(selectedMahjongTable)}`, quantity: billedHours, unit_price: Math.round(rentalAmount / billedHours), subtotal: rentalAmount, table_name: mahjongTableName(selectedMahjongTable), entertainment_fee: bill.entertainment_fee }, ...mahjongCart.map(item => ({ product_name: item.name, quantity: item.qty, unit_price: item.price, subtotal: item.price * item.qty }))], created_at: endedAt, paid_at: endedAt };
      const receiptReady = isAndroid ? (printerReady ? await printOrderToBluetooth(recentOrder) : false) : printReceiptInWindow(receiptWindow, recentOrder);
    setMahjongSessions(current => current.filter(item => item.id !== rental.id));
    setStats(current => ({ ...current, todayRevenue: current.todayRevenue + billTotal, totalTransactions: current.totalTransactions + 1, mahjongRevenue: current.mahjongRevenue + rentalAmount + Number(bill.entertainment_fee || 0), restoRevenue: current.restoRevenue + foodSubtotal + Number(bill.food_tax || 0), activeTables: current.activeTables.filter(item => item.id !== rental.id), occupancy: mahjongTables.length ? Math.round(((current.activeTables.length - 1) / mahjongTables.length) * 100) : 0, recentOrders: [recentOrder, ...current.recentOrders] }));
    setMahjongCart([]);
    setMahjongPay(false);
    setScreenState('mahjong');
    setMessage(receiptReady?`Sesi selesai. Tagihan ${money(billTotal)} tersimpan dan struk dikirim ke printer (#${bill.order_number}).`: /android/i.test(navigator.userAgent)?`Tagihan ${money(billTotal)} tersimpan, tetapi struk belum tercetak. Periksa koneksi printer di menu Akun.`:`Tagihan ${money(billTotal)} tersimpan, tetapi jendela cetak diblokir. Cetak ulang dari detail transaksi di Dashboard.`);
    } finally { setFinishingMahjong(false); }
  }

  async function finish() {
    if (!cart.length || !supabase) return;
    const isAndroid = /android/i.test(navigator.userAgent);
    const receiptWindow = isAndroid ? null : openReceiptWindow();
    const printerReady = isAndroid ? await prepareBluetoothPrinterForPayment() : true;
    const orderItems = cart.map(item => ({ product_id: item.id, product_name: item.name, unit_price: item.price, quantity: item.qty, subtotal: item.price * item.qty, notes: (item.notes || '').trim(), prep_station: item.prep_station === 'kitchen' ? 'kitchen' : 'waiter' }));
    const paymentMethod = method === 'Tunai' ? 'cash' : method === 'QRIS' ? 'qris' : 'debit';
    const paidAt = new Date().toISOString();
    const { data: order, error } = await supabase.from('orders').insert({ order_type: type === 'Dine in' ? 'dine_in' : 'take_away', table_number: type === 'Dine in' ? Number(table) : null, status: 'paid', payment_method: paymentMethod, subtotal, tax, total, items: orderItems, notes: null, paid_at: paidAt, created_by: session.user.id }).select('id,order_number').single();
    if (error) { receiptWindow?.close(); setMessage(`Pesanan belum tersimpan: ${error.message}`); return; }
    if (type === 'Take away') {
      const quantities = new Map();
      orderItems.forEach(item => quantities.set(item.product_id, (quantities.get(item.product_id) || 0) + item.quantity));
      const applyStock = products => products.map(product => quantities.has(product.id) ? { ...product, stock: Math.max(0, Number(product.stock || 0) - quantities.get(product.id)) } : product);
      setAllProducts(applyStock);
      setMenu(applyStock);
    }
    const { error: itemError } = await supabase.from('order_items').insert(orderItems.map(item => ({ ...item, order_id: order.id })));
    if (itemError) { receiptWindow?.close(); setMessage(`Pesanan tersimpan, tetapi rincian item gagal: ${itemError.message}`); return; }
    const receiptOrder = { id: order.id, order_number: order.order_number, order_type: type === 'Dine in' ? 'dine_in' : 'take_away', table_number: type === 'Dine in' ? Number(table) : null, status: 'paid', payment_method: paymentMethod, subtotal, tax, total, items: orderItems, created_at: paidAt, paid_at: paidAt };
    const receiptReady = isAndroid ? (printerReady ? await printOrderToBluetooth(receiptOrder) : false) : printReceiptInWindow(receiptWindow, receiptOrder);
    setStats(current => {
      const menuTotals = new Map(current.topMenus.map(item => [item.name, item.quantity]));
      orderItems.forEach(item => menuTotals.set(item.product_name, (menuTotals.get(item.product_name) || 0) + item.quantity));
      return { ...current, todayRevenue: current.todayRevenue + total, totalTransactions: current.totalTransactions + 1, restoRevenue: current.restoRevenue + total, cash: current.cash + (paymentMethod === 'cash' ? total : 0), qris: current.qris + (paymentMethod === 'qris' ? total : 0), card: current.card + (paymentMethod === 'debit' ? total : 0), topMenus: [...menuTotals.entries()].map(([name, quantity]) => ({ name, quantity })).sort((a, b) => b.quantity - a.quantity), recentOrders: [receiptOrder, ...current.recentOrders] };
    });
    setPaid(true); setPay(false); setCart([]); setOrderRemark(''); setScreen(type==='Take away'?'mahjong':'resto-tables'); setMessage(receiptReady?'Pembayaran berhasil disimpan dan struk dikirim ke printer.':/android/i.test(navigator.userAgent)?'Pembayaran tersimpan, tetapi struk belum tercetak. Periksa koneksi printer di menu Akun.':'Pembayaran tersimpan, tetapi jendela cetak diblokir. Cetak ulang struk dari Dashboard.');
    window.setTimeout(() => setPaid(false), 3500);
  }

  async function loadAccounts() {
    const { data, error } = await supabase.functions.invoke('manage-accounts', { body: { action: 'list' } });
    let detail = data?.error || '';
    if (error && !detail) { try { detail = (await error.context?.json())?.error || error.message; } catch { detail = error.message; } }
    return { data: data?.accounts || [], error: detail };
  }
  async function changeOwnPassword(currentPassword, newPassword) {
    const { error: verifyError } = await supabase.auth.signInWithPassword({ email: session.user.email, password: currentPassword });
    if (verifyError) return { error: 'Password saat ini salah.' };
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    return { error: error?.message || '' };
  }
  async function createStaffAccount(account) {
    const { data, error } = await supabase.functions.invoke('manage-accounts', { body: { action: 'create', fullName: account.fullName, username: account.username, password: account.password, role: account.role } });
    let detail = data?.error || '';
    if (error && !detail) { try { detail = (await error.context?.json())?.error || error.message; } catch { detail = error.message; } }
    return { data: data?.account, error: detail };
  }
  async function bootstrapCurrentAdmin() {
    const { data, error } = await supabase.functions.invoke('manage-accounts', { body: { action: 'bootstrap' } });
    if (error || data?.error) return { error: error?.message || data.error };
    setProfile(current => ({ ...(current || {}), role: 'owner' }));
    setBootstrapEligible(false);
    return { error: '' };
  }

  const guestQrToken = new URLSearchParams(window.location.search).get('qr');
  if (guestQrToken) return <PublicQrOrderingPage client={supabase} token={guestQrToken}/>;
  if (!authReady || refreshSplashVisible) return <main className={`login-page refresh-page${darkMode ? ' dark' : ''}`} aria-label="Memuat aplikasi"><div className="refresh-logo-wrap"><img src={darkMode ? dashboardLogoUrl : logoUrl} alt="Fourfun Mahjong Cafe"/><span aria-hidden="true"/></div></main>;
  if (!session) return <Login onLogin={nextSession=>{setSession(nextSession);setScreen('dashboard');}}/>;

  return <div className={`app ${screen==='dashboard'?'dashboard-mode':''} ${darkMode?'dark-mode':''}`}>
    <aside className="sidebar"><button type="button" className="brand brand-home" aria-label="Kembali ke Dashboard" title="Kembali ke Dashboard" onClick={()=>{setDashboardPeriod('today');setScreen('dashboard');}}><div className="brand-logo-wrap"><img className="brand-logo" src={dashboardLogoUrl} alt="Fourfun Mahjong Cafe"/></div></button><div className="side-label">MENU UTAMA</div><nav>
  {(isAdmin||profile?.role==='cashier')&&<button className={`nav-item ${screen==='dashboard'?'selected':''}`} onClick={()=>{setDashboardPeriod('today');setScreen('dashboard');}}><LayoutDashboard size={18}/><span>Dashboard</span></button>}
  {!isKitchen&&
  <button className={`nav-item ${screen==='mahjong'||screen==='mahjong-table'?'selected':''}`} onClick={()=>setScreen('mahjong')}><Armchair size={18}/><span>Kasir</span></button>
  }
  {(isAdmin||isKitchen||profile?.role==='cashier')&&<button className={`nav-item ${screen==='kds'?'selected':''}`} onClick={()=>setScreen('kds')}><Soup size={18}/><span>Resto</span></button>}
  {isAdmin&&<button className={`nav-item ${screen==='history'?'selected':''}`} onClick={()=>setScreen('history')}><CalendarDays size={18}/><span>Riwayat</span></button>}{isAdmin&&<><button className={`nav-item ${screen==='inventory'?'selected':''}`} onClick={()=>setScreen('inventory')}><Boxes size={18}/><span>Stok</span></button><button className={`nav-item ${screen==='products'?'selected':''}`} onClick={()=>setScreen('products')}><Package size={18}/><span>Produk</span></button><button className={`nav-item ${screen==='log'?'selected':''}`} onClick={()=>setScreen('log')}><History size={18}/><span>Log aktivitas</span></button></>}
</nav><div className="side-bottom">{canOpenSettings&&<button className={`nav-item ${screen==='settings'?'selected':''}`} onClick={()=>setScreen('settings')}><Settings size={18}/><span>Pengaturan</span></button>}<div className="profile"><div className="avatar">{(profile?.full_name || session.user.email || 'K')[0].toUpperCase()}</div><div><b>{profile?.full_name || session.user.email}</b><small>{isAdmin?'Admin':profile?.role==='cashier'?'Karyawan':profile?.role==='kitchen'?'Kitchen':'Kasir'}</small></div><button className="logout" title="Keluar" onClick={()=>{setScreen('dashboard');supabase.auth.signOut();}}><LogOut size={16}/></button></div></div></aside>
    <main className="main"><header className="topbar"><button type="button" className="mobile-brand-home" aria-label="Kembali ke Dashboard" title="Kembali ke Dashboard" onClick={()=>{setDashboardPeriod('today');setScreen('dashboard');}}><img src={dashboardLogoUrl} alt="Fourfun Mahjong Cafe"/></button><div className="breadcrumbs">Kedai <span>/</span> <b>{screen==='dashboard'?'Dashboard':screen==='history'?'Riwayat harian':screen==='log'?'Log aktivitas':screen==='kds'?'Kitchen Display':screen==='settings'?'Pengaturan':screen==='inventory'?'Inventory':screen==='mahjong'?'Kasir':screen==='mahjong-table'?mahjongTableName(selectedMahjongTable):screen==='resto-tables'?'Pilih meja resto':type==='Dine in'?tableDisplayName(table):'Take away'}</b></div><div className="top-actions"><button type="button" className="icon-button notification-button" aria-label={qrPendingCount ? `Pesanan QR menunggu: ${qrPendingCount}. Buka Kasir` : "Buka Kasir"} title={qrPendingCount ? `${qrPendingCount} pesanan QR menunggu` : "Buka Kasir"} aria-expanded={notificationOpen} onClick={()=>setNotificationOpen(value=>!value)}><Bell size={18}/>{qrPendingCount>0&&<span className="notification-count">{qrPendingCount>99?"99+":qrPendingCount}</span>}</button><button type="button" className="icon-button refresh-button" title="Refresh halaman" aria-label="Refresh halaman" onClick={requestSafeRefresh} disabled={checkingKitchenLeave}><RefreshCw size={17}/></button><button className="icon-button"><CircleHelp size={18}/></button><button type="button" className="icon-button theme-toggle" title={darkMode?'Gunakan mode terang':'Gunakan mode gelap'} aria-label={darkMode?'Gunakan mode terang':'Gunakan mode gelap'} onClick={()=>setDarkMode(current=>!current)}>{darkMode?<Sun size={18}/>:<Moon size={18}/>}</button><div className="date">{new Date(clock).toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'})} <span className="header-time">{new Date(clock).toLocaleTimeString('id-ID',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</span> <ChevronDown size={15}/></div><div className="mobile-menu-wrap"><button type="button" className="mobile-menu-toggle" aria-label={mobileMenuOpen?'Tutup menu tambahan':'Buka menu tambahan'} aria-expanded={mobileMenuOpen} onClick={()=>setMobileMenuOpen(current=>!current)}><span></span><span></span><span></span></button></div></div></header>{notificationOpen&&<section className="notification-popover" aria-label="Pesanan masuk"><div className="notification-popover-heading"><b>Notifikasi pesanan</b><button type="button" onClick={()=>setNotificationOpen(false)}>Tutup</button></div><QrCashierQueue client={supabase} mahjongTables={mahjongTables} isAdmin={isAdmin} directActions onPendingCount={setQrPendingCount} onAccepted={()=>setDataReloadToken(value=>value+1)} onProcessed={()=>setNotificationOpen(false)}/></section>}
    {message&&screen!=='order'&&<div className="app-message">{message}<button onClick={()=>setMessage('')}><X size={14}/></button></div>}{screen==='qr-manager'?<QrManagerPage client={supabase}/>:screen==='dashboard'?<DashboardPanel stats={stats} clock={clock} onMahjong={()=>setScreen('mahjong')} onPrintReceipt={printReceiptForOrder} rentalReady={rentalReady} rentalStatusMessage={rentalStatusMessage} isAdmin={isAdmin} period={isAdmin?dashboardPeriod:'today'} setPeriod={setDashboardPeriod} customStart={customStart} setCustomStart={setCustomStart} customEnd={customEnd} setCustomEnd={setCustomEnd}/>:screen==='mahjong'?<><QrCashierQueue client={supabase} mahjongTables={mahjongTables} isAdmin={isAdmin} onManageQr={()=>setScreen('qr-manager')} onPendingCount={setQrPendingCount} onAccepted={()=>setDataReloadToken(value=>value+1)}/><MahjongTables tables={mahjongTables} onAddTable={()=>openTableDialog()} sessions={mahjongSessions} clock={clock} storeClosed={storeIsOpen === false || (storeIsOpen == null && storeClosing?.business_date === businessDateInput(new Date()))} isAdmin={isAdmin} canManageStore={canManageStore} storeOpening={openingStore} onCloseStore={()=>setShowStoreClosing(true)} onOpenStore={openStoreManually} onTakeAway={()=>{setType('Take away');setTable('');setCart([]);setScreen('order');setMessage('');}} onSelect={row=>{setMahjongKitchenRemarks({});setSelectedMahjongTable(row);setRateDraft({rate_hour_1:String(row.rate_hour_1),rate_hour_2:String(row.rate_hour_2),rate_hour_3plus:String(row.rate_hour_3plus)});setMahjongCart(mahjongSessions.find(item=>item.table_id===row.id)?.food_items?.map(item=>({...menu.find(product=>product.id===item.product_id),id:item.product_id,name:item.product_name,price:item.unit_price,qty:item.quantity}))||[]);setScreen('mahjong-table');setMessage('');}}/></>:screen==='mahjong-table'&&selectedMahjongTable?<section className="session-detail"><button className="back-tables" onClick={()=>setScreen('mahjong')}><ArrowLeft size={15}/> Semua meja Mahjong</button>{selectedMahjongSession?<section className="mahjong-work"><div className="mahjong-menu-panel"><div className="mahjong-kitchen-send-row"><span>Kirim pesanan ke Kitchen dan Waiter setelah menu lengkap.</span><button type="button" className="pay-button" disabled={sendingMahjongKitchen||updatingMahjongCart||!mahjongCart.some(item=>["kitchen","waiter"].includes(allProducts.find(product=>product.id===item.id)?.prep_station))} onClick={sendMahjongOrderToKitchen}>{sendingMahjongKitchen?"Mengirim...":"Kirim ke KDS"}</button></div><div className="mahjong-menu-heading"><div><div className="eyebrow">SEWA {mahjongTableName(selectedMahjongTable)}</div><h1>Tambah pesanan</h1><p>Pilih makanan dan minuman untuk pelanggan.</p></div><div className="today-card"><div><small>WAKTU BERJALAN</small><b>{formatElapsed(clock-new Date(selectedMahjongSession.started_at).getTime())}</b><span>Perkiraan sewa {money(currentMahjongCharge)}</span></div><div className="spark">LIVE</div></div></div><div className="mahjong-menu-section-title"><h2>Daftar menu</h2><p>Pilih menu untuk menambahkannya ke tagihan meja.</p></div><div className="filters"><div className="categories">{categories.map(([name,Icon])=><button key={name} className={cat===name?'cat-active':''} onClick={()=>setCat(name)}><Icon size={16}/>{name}</button>)}</div><label className="search"><Search size={17}/><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Cari menu..."/></label></div>{loading?<div className="data-empty">Memuat menu...</div>:shown.length?<div className="product-grid">{shown.map(product=><button className={`product ${Number(product.stock)<=0?'stock-out':''}`} key={product.id} onClick={()=>addMahjongFood(product)} disabled={updatingMahjongCart} aria-label={Number(product.stock)<=0?`${product.name}, stok habis`:`Tambah ${product.name}`}><div className="product-art" style={{background:product.color}}>{product.image_url?<img src={product.image_url} alt={product.name}/>:<span>{product.emoji}</span>}<div className="add">{Number(product.stock)<=0?'!':<Plus size={18}/>}</div></div><div className="product-info"><div><span>{product.category}</span><h3>{product.name}</h3></div><div className="product-price"><b>{money(product.price)}</b><small className={Number(product.stock)<=0?'stock-empty':''}>{Number(product.stock)>0?`${product.stock} tersedia`:'Stok habis'}</small></div></div></button>)}</div>:<div className="data-empty">{menu.length?'Menu tidak ditemukan.':'Belum ada produk di database.'}</div>}</div><aside className="order-panel mahjong-session-order"><div className="order-title"><div><h2>Pesanan baru</h2><p>{mahjongTableName(selectedMahjongTable)} - Sewa Mahjong</p></div><button type="button" className="switch-table-button" onClick={()=>setShowSwitchTable(true)}>Pindah meja</button>{isAdmin&&<div className="session-menu-wrap"><button type="button" className="dots" aria-label="Opsi sesi" aria-expanded={mahjongSessionMenuOpen} onClick={()=>setMahjongSessionMenuOpen(open=>!open)}><MoreHorizontal size={20}/></button>{mahjongSessionMenuOpen&&<div className="session-actions-menu"><button type="button" className="cancel-session-action" disabled={cancellingMahjong} onClick={()=>{setMahjongSessionMenuOpen(false);setShowCancelSessionConfirm(true);}}>{cancellingMahjong?"Membatalkan…":"Batalkan sesi"}</button></div>}</div>}</div><div className="order-meta"><div className="meta-icon"><Armchair size={17}/></div><div><b>{mahjongTableName(selectedMahjongTable)}</b><small>Meja reguler</small></div></div><div className="cart-head"><b>Item pesanan</b><span>{mahjongCart.reduce((sum,item)=>sum+item.qty,0)} item</span></div><div className="cart-list">{!mahjongCart.length?<div className="empty"><div>🛍️</div><b>Belum ada pesanan</b><span>Pilih menu untuk memulai pesanan.</span></div>:mahjongCart.map(item=><div className="cart-item" key={item.id}>{item.image_url?<div className="mini-art"><img src={item.image_url} alt=""/></div>:<div className="mini-art" style={{background:item.color||'#eadfd2'}}>{item.emoji||'☕'}</div>}<div className="item-info"><b>{item.name}</b><small>{money(item.price)}</small><div className="qty"><button onClick={()=>changeMahjongQty(item.id,-1)} disabled={updatingMahjongCart}><Minus size={12}/></button><span>{item.qty}</span><button onClick={()=>changeMahjongQty(item.id,1)} disabled={updatingMahjongCart}><Plus size={12}/></button></div><label className="item-remark-field">Remark menu<textarea value={mahjongKitchenRemarks[item.id]||''} maxLength={500} onChange={event=>setMahjongKitchenRemarks(current=>({...current,[item.id]:event.target.value.slice(0,500)}))} placeholder="Contoh: tanpa bawang"/></label></div><div className="item-total"><button onClick={()=>changeMahjongQty(item.id,-item.qty)} disabled={updatingMahjongCart} title="Hapus item"><Trash2 size={14}/></button><b>{money(item.price*item.qty)}</b></div></div>)}</div><div className="bill"><div><span>Sewa Mahjong</span><b>{money(currentMahjongCharge)}</b></div><div><span>Makanan & minuman</span><b>{money(mahjongFoodSubtotal)}</b></div><div><span>PPN 10%</span><b>{money(mahjongTax)}</b></div><div className="total"><span>Total tagihan</span><b>{money(mahjongBillTotal)}</b></div></div><button className="pay-button mahjong-finish" disabled={finishingMahjong||updatingMahjongCart} onClick={()=>setMahjongPay(true)}>{finishingMahjong?'Menyimpan tagihan…':<>Selesaikan sesi & tagih <ArrowUpRight size={17}/></>}</button><div className="secure">Bill sewa dan menu tersimpan bersama transaksi</div></aside></section>:<><div className="session-heading"><div className="table-card-icon">R</div><div><div className="eyebrow">MEJA REGULER</div><h1>{mahjongTableName(selectedMahjongTable)}</h1><p>Siap untuk disewa</p></div></div><div className="rate-cards">{[["rate_hour_1","Jam pertama"],["rate_hour_2","Jam kedua"],["rate_hour_3plus","Jam ke-3 dan seterusnya"]].map(([key,label])=><div key={key}><small>{label}</small>{isAdmin?<label className="rate-input"><span>Rp</span><input type="number" min="0" step="1000" value={rateDraft[key]} onChange={event=>setRateDraft(current=>({...current,[key]:event.target.value}))}/></label>:<b>{money(selectedMahjongTable[key])}</b>}</div>)}</div><div className="session-start-actions">{isAdmin&&<button className="start-session-button rate-save-button" disabled={savingRates||Object.values(rateDraft).some(value=>value===""||!Number.isFinite(Number(value))||Number(value)<0)} onClick={saveMahjongRates}>{savingRates?"Menyimpan tarif…":"Simpan tarif"}</button>}<button className="start-session-button" disabled={!rentalReady||!hasMahjongRates(selectedMahjongTable)} onClick={()=>startMahjongSession(selectedMahjongTable)}>Mulai sewa meja</button>{isAdmin&&<button type="button" className="start-session-button delete-table-button" aria-label="Hapus meja" title="Hapus meja" onClick={()=>openTableDialog(selectedMahjongTable)}><Trash2 size={18}/></button>}</div></>}</section>:screen==='kds'?<KitchenDisplayPage client={supabase} mahjongTables={mahjongTables} isAdmin={isAdmin} onPrepareKitchenPrint={prepareKitchenPrinter} canProcess={isAdmin||isKitchen} onPrintChecker={printKitchenChecker}/>:screen==='kds'?<KitchenDisplayPage client={supabase} mahjongTables={mahjongTables} isAdmin={isAdmin} onPrepareKitchenPrint={prepareKitchenPrinter} canProcess={isAdmin||isKitchen} onPrintChecker={printKitchenChecker}/>:screen==='settings'?<SettingsPage profile={profile} isAdmin={isAdmin} bootstrapEligible={bootstrapEligible} onBootstrap={bootstrapCurrentAdmin} onChangePassword={changeOwnPassword} onCreateAccount={createStaffAccount} onListAccounts={loadAccounts} onLogout={logout} onInstallApp={installApp} onConnectPrinter={connectBluetoothPrinter} printerStatus={printerStatus} printerMessage={printerMessage}/>:screen==='history'?<HistoryPage isAdmin={isAdmin}/>:screen==='log'?<ActivityLogPage mahjongTables={mahjongTables}/>:screen==='inventory'?<InventoryPage products={allProducts} loading={loading} onSaveStock={saveStock} onLoadStockHistory={loadStockHistory}/>:screen==='products'?<ProductsPage products={allProducts} productCategories={productCategories} loading={loading} onSave={saveProduct} onToggleActive={toggleProductActive} onDelete={deleteProduct}/>:screen==='resto-tables'?<TablePicker tables={tables} loading={loading} message={message} onSelectTable={n=>{setType('Dine in');setTable(String(n));setCart([]);setScreen('order');setMessage('');}} onTakeAway={()=>{setType('Take away');setTable('');setCart([]);setScreen('order');setMessage('');}}/>:<section className="work"><div className={`menu-panel ${type==='Take away'?'mahjong-menu-panel':''}`}><div className="greeting"><div><button className="back-tables" onClick={()=>{setCart([]);setScreen(type==='Take away'?'mahjong':'resto-tables');}}><ArrowLeft size={15}/> Semua meja</button><div className="eyebrow">{type==='Dine in'?`Dine in - ${tableDisplayName(table)}`:'PESANAN TAKE AWAY'}</div><h1>Tambah pesanan</h1><p>Pilih menu yang dipesan pelanggan.</p></div><div className="today-card"><div><small>MENU TERSEDIA</small><b>{menu.length} menu</b><span>Supabase aktif</span></div><div className="spark">OK</div></div></div><div className="section-head"><div><h2>Daftar menu</h2><p>Pilih menu untuk menambahkan ke pesanan.</p></div></div><div className="filters"><div className="categories">{categories.map(([name,Icon])=><button key={name} className={cat===name?'cat-active':''} onClick={()=>setCat(name)}><Icon size={16}/>{name}</button>)}</div><label className="search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cari menu..."/></label></div>{message&&<div className="app-message">{message}<button onClick={()=>setMessage('')}><X size={14}/></button></div>}{loading?<div className="data-empty">Memuat menu...</div>:shown.length?<div className="product-grid">{shown.map(p=><button className={`product ${Number(p.stock)<=0?'stock-out':''}`} key={p.id} onClick={()=>add(p)} aria-label={Number(p.stock)<=0?`${p.name}, stok habis`:`Tambah ${p.name}`}><div className="product-art" style={{background:p.color}}>{p.image_url?<img src={p.image_url} alt={p.name}/>:<span>{p.emoji}</span>}<div className="add">{Number(p.stock)<=0?'!':<Plus size={18}/>}</div></div><div className="product-info"><div><span>{p.category}</span><h3>{p.name}</h3></div><div className="product-price"><b>{money(p.price)}</b><small className={Number(p.stock)<=0?'stock-empty':''}>{Number(p.stock)>0?`${p.stock} tersedia`:'Stok habis'}</small></div></div></button>)}</div>:<div className="data-empty">{message?'Tidak dapat memuat menu. Periksa koneksi Supabase.':'Belum ada produk di database.'}</div>}</div>
    <aside className="order-panel"><div className="order-title"><div><h2>Pesanan baru</h2><p>{type==='Dine in'?tableDisplayName(table):'Take away'} - Menunggu</p></div><button className="dots"><MoreHorizontal size={20}/></button></div><div className="order-meta"><div className="meta-icon">{type==='Dine in'?<Armchair size={17}/>:<ShoppingBasket size={17}/>}</div><div><b>{type==='Dine in'?`Dine in - ${tableDisplayName(table)}`:'Take away'}</b><small>{type==='Dine in'?'Makan di tempat':'Bawa pulang'}</small></div><button onClick={()=>{setCart([]);setScreen(type==='Take away'?'mahjong':'resto-tables');}}>Ubah</button></div><div className="cart-head"><b>Item pesanan</b><span>{cart.reduce((s,x)=>s+x.qty,0)} item</span></div><div className="cart-list">{!cart.length?<div className="empty"><div>🛍️</div><b>Belum ada pesanan</b><span>Pilih menu untuk memulai pesanan.</span></div>:cart.map(x=><div className="cart-item" key={x.id}>{x.image_url?<div className="mini-art"><img src={x.image_url} alt=""/></div>:<div className="mini-art" style={{background:x.color}}>{x.emoji}</div>}<div className="item-info"><b>{x.name}</b><small>{money(x.price)}</small><div className="qty"><button onClick={()=>changeQty(x.id,-1)}><Minus size={12}/></button><span>{x.qty}</span><button onClick={()=>changeQty(x.id,1)}><Plus size={12}/></button></div><label className="item-remark-field">Remark menu<textarea value={x.notes||''} maxLength={500} onChange={event=>setCart(current=>current.map(item=>item.id===x.id?{...item,notes:event.target.value.slice(0,500)}:item))} placeholder="Contoh: tanpa gula"/></label></div><div className="item-total"><button onClick={()=>setCart(cart.filter(i=>i.id!==x.id))}><Trash2 size={14}/></button><b>{money(x.price*x.qty)}</b></div></div>)}</div><div className="bill"><div><span>Subtotal</span><b>{money(subtotal)}</b></div><div><span>PPN 10%</span><b>{money(tax)}</b></div><div className="total"><span>Total pembayaran</span><b>{money(total)}</b></div></div><button className="pay-button" disabled={!cart.length||(!table&&type==='Dine in')} onClick={()=>setPay(true)}>Lanjut ke pembayaran <ArrowUpRight size={17}/></button><div className="secure">Transaksi disimpan dengan akun kasir</div></aside></section>}
    </main>{mobileMenuOpen&&<><button type="button" className="mobile-drawer-scrim" aria-label="Tutup menu" onClick={()=>setMobileMenuOpen(false)}></button><aside className="mobile-drawer" aria-label="Menu tambahan"><div className="mobile-drawer-heading"><div><span className="eyebrow">MENU TAMBAHAN</span><h2>Menu</h2></div><button type="button" aria-label="Tutup menu" onClick={()=>setMobileMenuOpen(false)}><X size={19}/></button></div>{isAdmin?<nav>{[['kds',Soup,'Kitchen Display'],['inventory',Boxes,'Inventory'],['products',Package,'Produk'],['log',History,'Log aktivitas']].map(([target,Icon,label])=><button key={target} className={screen===target?'selected':''} onClick={()=>{setScreen(target);setMobileMenuOpen(false);}}><Icon size={19}/><span>{label}</span><ArrowUpRight size={15}/></button>)}</nav>:<div className="mobile-drawer-empty"><Boxes size={22}/><b>Menu tambahan</b><span>Inventory dan Produk tersedia untuk akun Admin.</span></div>}<div className="mobile-drawer-footer">Fourfun Mahjong Cafe</div></aside></>}<nav className={`mobile-bottom-nav ${isAdmin?'':'mobile-bottom-nav-employee'}`} aria-label="Navigasi utama mobile">
      {!isKitchen&&(isAdmin||profile?.role==='cashier')&&<button className={screen==='dashboard'?'active':''} onClick={()=>{setDashboardPeriod('today');setScreen('dashboard');setMobileMenuOpen(false);}}><LayoutDashboard size={19}/><span>Dashboard</span></button>}
      {isKitchen?<button className={screen==='kds'?'active':''} onClick={()=>{setScreen('kds');setMobileMenuOpen(false);}}><Soup size={19}/><span>Dapur</span></button>:<button className={screen==='mahjong'||screen==='mahjong-table'||screen==='resto-tables'||screen==='order'?'active':''} onClick={()=>{setScreen('mahjong');setMobileMenuOpen(false);}}><Armchair size={19}/><span>Kasir</span></button>}
      {isAdmin&&<button className={screen==='history'?'active':''} onClick={()=>{setScreen('history');setMobileMenuOpen(false);}}><CalendarDays size={19}/><span>Riwayat</span></button>}
      <button className={screen==='settings'?'active':''} onClick={()=>{setScreen('settings');setMobileMenuOpen(false);}}><UserRound size={19}/><span>Akun</span></button>
    </nav>
    {isAdmin && tableDialog && <div className="overlay" onClick={()=>!tableDialogBusy&&setTableDialog(null)}>
      <form className="modal table-action-modal" role="dialog" aria-modal="true" aria-labelledby="table-dialog-title" onClick={event=>event.stopPropagation()} onSubmit={submitTableDialog} onKeyDown={event=>{if(event.key==='Escape'&&!tableDialogBusy)setTableDialog(null);}}>
        <h2 id="table-dialog-title">{tableDialog.table?'Hapus meja?':'Tambah meja'}</h2>
        {tableDialog.table
          ? <p>Hapus {tableDialog.table.name || tableDisplayName(tableDialog.table.table_number)} dari daftar meja?</p>
          : <label>Nama meja<input autoFocus required maxLength={100} disabled={tableDialogBusy} value={tableDialog.name} onChange={event=>setTableDialog({...tableDialog,name:event.target.value})}/></label>}
        {tableDialogError&&<p role="alert">{tableDialogError}</p>}
        <div className="cancel-session-actions">
          <button type="button" autoFocus={Boolean(tableDialog.table)} disabled={tableDialogBusy} onClick={()=>setTableDialog(null)}>Batal</button>
          <button type="submit" className="pay-button" disabled={tableDialogBusy||(!tableDialog.table&&!tableDialog.name.trim())}>{tableDialogBusy?'Memproses…':tableDialog.table?'Hapus meja':'Tambah meja'}</button>
        </div>
      </form>
    </div>}
    {showStoreClosing&&canManageStore&&<StoreClosingDialog onClose={()=>setShowStoreClosing(false)} onConfirm={confirmStoreClose} saving={closingStore}/>}{pay&&<div className="overlay" onClick={()=>setPay(false)}><div className="modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setPay(false)}><X size={18}/></button><div className="modal-icon"><Check/></div><h2>Konfirmasi pesanan</h2><p>{type==='Dine in'?`Dine in - ${tableDisplayName(table)}`:'Take away'} - {cart.reduce((s,x)=>s+x.qty,0)} item</p><div className="modal-total"><span>Total tagihan</span><b>{money(total)}</b></div><div className="pay-method"><span>Metode pembayaran</span>{['Tunai','QRIS','Kartu debit'].map(name=><button className={method===name?'method-active':''} key={name} onClick={()=>setMethod(name)}>{name}{method===name&&<Check size={16}/>}</button>)}</div><button className="pay-button" onClick={finish}>Simpan pesanan <ArrowUpRight size={17}/></button></div></div>}{mahjongPay&&<div className="overlay" onClick={()=>!finishingMahjong&&setMahjongPay(false)}><div className="modal mahjong-payment-modal" onClick={event=>event.stopPropagation()}><button className="modal-close" onClick={()=>setMahjongPay(false)} disabled={finishingMahjong}><X size={18}/></button><div className="modal-icon"><Check/></div><h2>Selesaikan sesi</h2><p>{mahjongTableName(selectedMahjongTable)} · Tagihan sewa dan menu</p><div className="modal-total"><span>Total tagihan</span><b>{money(mahjongBillTotal)}</b></div><div className="pay-method"><span>Pilih metode pembayaran</span>{['Tunai','QRIS','Kartu debit'].map(name=><button className={method===name?'method-active':''} key={name} onClick={()=>setMethod(name)}>{name}{method===name&&<Check size={16}/>}</button>)}</div><button className="pay-button" disabled={finishingMahjong||updatingMahjongCart} onClick={()=>finishMahjongSession(selectedMahjongSession)}>{finishingMahjong?'Menyimpan tagihan…':'Konfirmasi & tagih'}</button></div></div>}{showKitchenLeaveConfirm&&<div className="overlay kitchen-leave-confirm-overlay" onClick={()=>!sendingMahjongKitchen&&setShowKitchenLeaveConfirm(false)}><section className="modal kitchen-leave-confirm" role="dialog" aria-modal="true" aria-labelledby="kitchen-leave-title" onClick={event=>event.stopPropagation()}><button type="button" className="modal-close" disabled={sendingMahjongKitchen} onClick={()=>setShowKitchenLeaveConfirm(false)}><X size={18}/></button><div className="eyebrow">PESANAN BELUM DIKIRIM</div><h2 id="kitchen-leave-title">Kirim ke KDS dulu?</h2><p>Ada {pendingKitchenCount} item menu yang belum dikirim ke KDS dari sesi {mahjongTableName(selectedMahjongTable)}.</p><div className="kitchen-leave-actions"><button type="button" className="pay-button" disabled={sendingMahjongKitchen} onClick={confirmKitchenSendBeforeLeave}>{sendingMahjongKitchen?'Mengirim…':'Kirim ke KDS'}</button></div></section></div>}{showSwitchTable&&<div className="overlay" onClick={()=>!switchingMahjongTable&&setShowSwitchTable(false)}><section className="modal switch-table-modal" role="dialog" aria-modal="true" aria-labelledby="switch-table-title" onClick={event=>event.stopPropagation()}><button type="button" className="modal-close" disabled={switchingMahjongTable} onClick={()=>setShowSwitchTable(false)}><X size={18}/></button><div className="eyebrow">PINDAH MEJA</div><h2 id="switch-table-title">Pindahkan sesi ke meja</h2><p>Waktu sewa, tagihan, pesanan, dan status Kitchen tetap mengikuti sesi ini.</p><div className="switch-table-options">{mahjongTables.filter(candidate=>candidate.id!==selectedMahjongTable?.id&&!mahjongSessions.some(active=>active.id!==selectedMahjongSession?.id&&active.table_id===candidate.id)).map(candidate=><button type="button" key={candidate.id} disabled={switchingMahjongTable} onClick={()=>switchMahjongSessionTable(candidate)}>{mahjongTableName(candidate)}{switchingMahjongTable?' Memindahkan...':''}</button>)}</div></section></div>}{showCancelSessionConfirm&&<div className="overlay cancel-session-overlay" onClick={()=>!cancellingMahjong&&setShowCancelSessionConfirm(false)}><section className="modal cancel-session-modal" role="dialog" aria-modal="true" aria-labelledby="cancel-session-title" onClick={event=>event.stopPropagation()}><button type="button" className="modal-close" aria-label="Tutup" disabled={cancellingMahjong} onClick={()=>setShowCancelSessionConfirm(false)}><X size={18}/></button><div className="eyebrow">BATAL BUKA SESI</div><h2 id="cancel-session-title">Batalkan sesi?</h2><p>Sesi {mahjongTableName(selectedMahjongTable)} dan semua pesanan menu akan dibatalkan. Stok yang sudah dicadangkan dikembalikan. Sesi ini tidak dihitung sebagai penjualan.</p>{mahjongCart.length>0&&<div className="cancel-session-items"><b>Menu yang dibatalkan</b><span>{mahjongCart.map(item=>`${item.name} × ${item.qty}`).join(', ')}</span></div>}<div className="cancel-session-actions"><button type="button" disabled={cancellingMahjong} onClick={()=>setShowCancelSessionConfirm(false)}>Tidak</button><button type="button" className="pay-button" disabled={cancellingMahjong} onClick={()=>cancelMahjongSession(selectedMahjongSession)}>{cancellingMahjong?'Membatalkan…':'Ya, batalkan'}</button></div></section></div>}{paid&&<div className="toast"><Check size={18}/> Pesanan berhasil disimpan.</div>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);

