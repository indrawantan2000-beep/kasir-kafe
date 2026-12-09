import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import { Armchair, ArrowUpRight, Bell, Check, ChevronDown, CircleHelp, Coffee, Croissant, CupSoda, LayoutDashboard, LogOut, Minus, MoreHorizontal, Package, Plus, Search, Settings, ShoppingBag, ShoppingBasket, Soup, Trash2, Utensils, Users, X } from 'lucide-react';
import './style.css';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;
const categories = [['Semua menu', Utensils], ['Kopi', Coffee], ['Non-kopi', CupSoda], ['Makanan', Soup], ['Pastry', Croissant]];
const money = (amount) => `Rp ${Number(amount || 0).toLocaleString('id-ID')}`;

function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    const { data, error: loginError } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (loginError) setError('Email atau password salah. Pastikan pengguna sudah dibuat di Supabase Auth.');
    else onLogin(data.session);
  }
  return <main className="login-page"><form className="login-card" onSubmit={submit}><div className="brand-icon"><Coffee size={20}/></div><h1>Masuk ke kasir</h1><p>Gunakan akun kasir yang dibuat di Supabase.</p><label>Email<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="nama@kafe.com"/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Masukkan password"/></label>{error&&<div className="login-error">{error}</div>}<button className="pay-button" disabled={busy}>{busy?'Memeriksa akun…':'Masuk'}</button>{!supabase&&<div className="login-error">Koneksi Supabase belum diatur pada deployment ini.</div>}</form></main>;
}

function App() {
  const [session, setSession] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState(null);
  const [menu, setMenu] = useState([]);
  const [tables, setTables] = useState([]);
  const [cat, setCat] = useState('Semua menu');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [type, setType] = useState('Dine in');
  const [table, setTable] = useState('');
  const [pay, setPay] = useState(false);
  const [paid, setPaid] = useState(false);
  const [method, setMethod] = useState('Tunai');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!supabase) { setAuthReady(true); return; }
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthReady(true); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession));
    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session || !supabase) { setMenu([]); setTables([]); setProfile(null); return; }
    let active = true;
    (async () => {
      setLoading(true); setMessage('');
      const [{ data: products, error: productError }, { data: tableRows, error: tableError }, { data: userProfile }] = await Promise.all([
        supabase.from('products').select('id,name,price,stock,is_available,category:categories(name)').eq('is_available', true).order('name'),
        supabase.from('cafe_tables').select('table_number,capacity').eq('is_active', true).order('table_number'),
        supabase.from('profiles').select('full_name,role').eq('id', session.user.id).maybeSingle()
      ]);
      if (!active) return;
      if (productError || tableError) setMessage('Data belum bisa dibaca. Pastikan schema dan policy Supabase sudah diterapkan.');
      setMenu((products || []).map(product => ({ ...product, category: product.category?.name || 'Lainnya', color: '#eadfd2', emoji: '☕' })));
      setTables(tableRows || []);
      setTable(current => current || String(tableRows?.[0]?.table_number || ''));
      setProfile(userProfile);
      setLoading(false);
    })();
    return () => { active = false; };
  }, [session]);

  const shown = useMemo(() => menu.filter(product => (cat === 'Semua menu' || product.category === cat) && product.name.toLowerCase().includes(search.toLowerCase())), [menu, cat, search]);
  const subtotal = cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  const tax = Math.round(subtotal * 0.1);
  const total = subtotal + tax;
  function add(product) { setCart(current => current.some(item => item.id === product.id) ? current.map(item => item.id === product.id ? { ...item, qty: item.qty + 1 } : item) : [...current, { ...product, qty: 1 }]); }
  function changeQty(id, delta) { setCart(current => current.map(item => item.id === id ? { ...item, qty: item.qty + delta } : item).filter(item => item.qty > 0)); }

  async function finish() {
    if (!cart.length || !supabase) return;
    const orderItems = cart.map(item => ({ product_id: item.id, product_name: item.name, unit_price: item.price, quantity: item.qty, subtotal: item.price * item.qty }));
    const { data: order, error } = await supabase.from('orders').insert({ order_type: type === 'Dine in' ? 'dine_in' : 'take_away', table_number: type === 'Dine in' ? Number(table) : null, status: 'pending', payment_method: method === 'Tunai' ? 'cash' : method === 'QRIS' ? 'qris' : 'debit', subtotal, tax, total, items: orderItems }).select('id').single();
    if (error) { setMessage(`Pesanan belum tersimpan: ${error.message}`); return; }
    const { error: itemError } = await supabase.from('order_items').insert(orderItems.map(item => ({ ...item, order_id: order.id })));
    if (itemError) { setMessage(`Pesanan tersimpan, tetapi rincian item gagal: ${itemError.message}`); return; }
    setPaid(true); setPay(false); setCart([]); setMessage('Pesanan tersimpan dengan status menunggu pembayaran.');
    window.setTimeout(() => setPaid(false), 3500);
  }

  if (!authReady) return <main className="login-page"><div className="login-card">Memeriksa sesi…</div></main>;
  if (!session) return <Login onLogin={setSession}/>;

  return <div className="app"><aside className="sidebar"><div className="brand"><div className="brand-icon"><Coffee size={20}/></div><div><b>kedai</b><small>COFFEE & EATERY</small></div></div><div className="side-label">MENU UTAMA</div><nav>{[[LayoutDashboard,'Ringkasan'],[ShoppingBag,'Kasir'],[Package,'Produk'],[Users,'Pelanggan']].map(([Icon,name],index)=><button className={'nav-item '+(index===1?'selected':'')} key={name}><Icon size={18}/><span>{name}</span></button>)}</nav><div className="side-bottom"><button className="nav-item"><Settings size={18}/><span>Pengaturan</span></button><div className="plan"><div className="plan-icon">✦</div><b>Siap melayani pelanggan</b><p>Menu dan meja tersimpan di Supabase.</p><div className="plan-line"><span/></div><small>AKUN <b>{profile?.role || session.user.email}</b></small></div><div className="profile"><div className="avatar">{(profile?.full_name || session.user.email || 'K')[0].toUpperCase()}</div><div><b>{profile?.full_name || session.user.email}</b><small>{profile?.role || 'Kasir'}</small></div><button className="logout" title="Keluar" onClick={()=>supabase.auth.signOut()}><LogOut size={16}/></button></div></div></aside>
    <main className="main"><header className="topbar"><div className="breadcrumbs">Kedai <span>/</span> <b>Kasir</b></div><div className="top-actions"><div className="open-status"><span/> Terhubung ke Supabase</div><button className="icon-button"><Bell size={18}/></button><button className="icon-button"><CircleHelp size={18}/></button><div className="date">{new Date().toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'})} <ChevronDown size={15}/></div></div></header>
    <section className="work"><div className="menu-panel"><div className="greeting"><div><div className="eyebrow">KASIR KAFE <span>·</span> MENU DATABASE</div><h1>Halo, {profile?.full_name?.split(' ')[0] || 'Kasir'} <span>☀️</span></h1><p>Pilih menu untuk membuat pesanan.</p></div><div className="today-card"><div><small>STATUS KONEKSI</small><b>Supabase aktif</b><span>{menu.length} menu tersedia</span></div><div className="spark">✓</div></div></div>
    <div className="section-head"><div><h2>Buat pesanan</h2><p>Pilih menu untuk menambahkan ke pesanan.</p></div><div className="order-types"><button className={type==='Dine in'?'type-active':''} onClick={()=>setType('Dine in')}><Armchair size={16}/> Dine in</button><button className={type==='Take away'?'type-active':''} onClick={()=>setType('Take away')}><ShoppingBasket size={16}/> Take away</button></div></div>
    {type==='Dine in'&&<div className="table-row"><span>MEJA</span><div className="table-select"><Armchair size={16}/><select value={table} onChange={e=>setTable(e.target.value)}>{tables.map(item=><option key={item.table_number} value={item.table_number}>Meja {String(item.table_number).padStart(2,'0')}</option>)}</select><ChevronDown size={14}/></div><span className="table-hint">{tables.length} meja aktif</span></div>}
    <div className="filters"><div className="categories">{categories.map(([name,Icon])=><button key={name} className={cat===name?'cat-active':''} onClick={()=>setCat(name)}><Icon size={16}/>{name}</button>)}</div><label className="search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cari menu..."/></label></div>
    {message&&<div className="app-message">{message}<button onClick={()=>setMessage('')}><X size={14}/></button></div>}
    {loading?<div className="data-empty">Memuat menu dan meja…</div>:shown.length?<div className="product-grid">{shown.map(product=><button className="product" key={product.id} onClick={()=>add(product)}><div className="product-art" style={{background:product.color}}><span>{product.emoji}</span><div className="add"><Plus size={18}/></div></div><div className="product-info"><div><span>{product.category}</span><h3>{product.name}</h3></div><div className="product-price"><b>{money(product.price)}</b><small>{product.stock} tersedia</small></div></div></button>)}</div>:<div className="data-empty">{message?'Tidak dapat memuat menu. Periksa koneksi dan policy Supabase.':'Belum ada produk di database.'}</div>}</div>
    <aside className="order-panel"><div className="order-title"><div><h2>Pesanan baru</h2><p>Pesanan kasir <span>·</span> Menunggu</p></div><button className="dots"><MoreHorizontal size={20}/></button></div><div className="order-meta"><div className="meta-icon">{type==='Dine in'?<Armchair size={17}/>:<ShoppingBasket size={17}/>}</div><div><b>{type==='Dine in'?`Dine in · Meja ${String(table||'—').padStart(2,'0')}`:'Take away'}</b><small>{type==='Dine in'?'Makan di tempat':'Bawa pulang'}</small></div><button onClick={()=>setType(type==='Dine in'?'Take away':'Dine in')}>Ubah</button></div><div className="cart-head"><b>Item pesanan</b><span>{cart.reduce((sum,item)=>sum+item.qty,0)} item</span></div><div className="cart-list">{!cart.length?<div className="empty"><div>🛍️</div><b>Belum ada pesanan</b><span>Pilih menu untuk memulai pesanan.</span></div>:cart.map(item=><div className="cart-item" key={item.id}><div className="mini-art" style={{background:item.color}}>{item.emoji}</div><div className="item-info"><b>{item.name}</b><small>{money(item.price)}</small><div className="qty"><button onClick={()=>changeQty(item.id,-1)}><Minus size={12}/></button><span>{item.qty}</span><button onClick={()=>changeQty(item.id,1)}><Plus size={12}/></button></div></div><div className="item-total"><button onClick={()=>setCart(cart.filter(product=>product.id!==item.id))}><Trash2 size={14}/></button><b>{money(item.price*item.qty)}</b></div></div>)}</div><div className="bill"><div><span>Subtotal</span><b>{money(subtotal)}</b></div><div><span>Pajak (10%)</span><b>{money(tax)}</b></div><div className="total"><span>Total pembayaran</span><b>{money(total)}</b></div></div><button className="pay-button" disabled={!cart.length||!table&&type==='Dine in'} onClick={()=>setPay(true)}>Lanjut ke pembayaran <ArrowUpRight size={17}/></button><div className="secure">Transaksi disimpan dengan akun kasir</div></aside></section></main>
    {pay&&<div className="overlay" onClick={()=>setPay(false)}><div className="modal" onClick={event=>event.stopPropagation()}><button className="modal-close" onClick={()=>setPay(false)}><X size={18}/></button><div className="modal-icon"><Check/></div><h2>Konfirmasi pesanan</h2><p>{type==='Dine in'?`Dine in · Meja ${String(table).padStart(2,'0')}`:'Take away'} · {cart.reduce((sum,item)=>sum+item.qty,0)} item</p><div className="modal-total"><span>Total tagihan</span><b>{money(total)}</b></div><div className="pay-method"><span>Metode pembayaran</span>{['Tunai','QRIS','Kartu debit'].map(name=><button className={method===name?'method-active':''} key={name} onClick={()=>setMethod(name)}>{name}{method===name&&<Check size={16}/>}</button>)}</div><button className="pay-button" onClick={finish}>Simpan pesanan <ArrowUpRight size={17}/></button></div></div>}{paid&&<div className="toast"><Check size={18}/> Pesanan berhasil disimpan.</div>}</div>;
}

createRoot(document.getElementById('root')).render(<App/>);
