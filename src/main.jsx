import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import { Armchair, ArrowLeft, ArrowUpRight, Bell, Check, ChevronDown, CircleHelp, Coffee, Croissant, CupSoda, LayoutDashboard, LogOut, Minus, MoreHorizontal, Package, Plus, Search, Settings, ShoppingBag, ShoppingBasket, Soup, Trash2, Utensils, Users, X } from 'lucide-react';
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
  return <main className="login-page"><form className="login-card" onSubmit={submit}><div className="brand-icon"><Coffee size={20}/></div><h1>Masuk ke kasir</h1><p>Gunakan akun kasir yang dibuat di Supabase.</p><label>Email<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="nama@kafe.com"/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Masukkan password"/></label>{error&&<div className="login-error">{error}</div>}<button className="pay-button" disabled={busy}>{busy?'Memeriksa akunâ€¦':'Masuk'}</button>{!supabase&&<div className="login-error">Koneksi Supabase belum diatur pada deployment ini.</div>}</form></main>;
}

function TablePicker({ tables, loading, message, onSelectTable, onTakeAway }) {
  return <section className="tables-page"><div className="tables-heading"><div><div className="eyebrow">KASIR KAFE Â· DINE IN</div><h1>Pilih meja</h1><p>Pilih meja dulu, lalu tambahkan pesanan pelanggan.</p></div><button className="takeaway-button" onClick={onTakeAway}><ShoppingBasket size={17}/> Pesanan take away</button></div>{message&&<div className="app-message">{message}</div>}{loading?<div className="data-empty">Memuat mejaâ€¦</div>:tables.length?<div className="table-grid">{tables.slice(0,10).map(item=><button className="table-card" key={item.table_number} onClick={()=>onSelectTable(item.table_number)}><span className="table-card-icon"><Armchair size={23}/></span><b>Meja {String(item.table_number).padStart(2,'0')}</b><small>Kapasitas {item.capacity} orang</small><span className="table-open"><i/> Pilih meja</span></button>)}</div>:<div className="data-empty">Data meja belum tersedia. Pastikan tabel cafe_tables sudah terisi.</div>}</section>;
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
  const [screen, setScreen] = useState('tables');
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
      setMenu((products || []).map(product => ({ ...product, category: product.category?.name || 'Lainnya', color: '#eadfd2', emoji: 'â˜•' })));
      setTables((tableRows || []).slice(0, 10));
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
    setPaid(true); setPay(false); setCart([]); setScreen('tables'); setMessage('Pesanan tersimpan dengan status menunggu pembayaran.');
    window.setTimeout(() => setPaid(false), 3500);
  }

  if (!authReady) return <main className="login-page"><div className="login-card">Memeriksa sesiâ€¦</div></main>;
  if (!session) return <Login onLogin={setSession}/>;

  return <div className="app">
    <aside className="sidebar"><div className="brand"><div className="brand-icon"><Coffee size={20}/></div><div><b>kedai</b><small>COFFEE & EATERY</small></div></div><div className="side-label">MENU UTAMA</div><nav><button className="nav-item"><LayoutDashboard size={18}/><span>Ringkasan</span></button><button className="nav-item selected" onClick={()=>{setScreen('tables');setCart([]);}}><ShoppingBag size={18}/><span>Kasir</span></button><button className="nav-item"><Package size={18}/><span>Produk</span></button><button className="nav-item"><Users size={18}/><span>Pelanggan</span></button></nav><div className="side-bottom"><button className="nav-item"><Settings size={18}/><span>Pengaturan</span></button><div className="plan"><div className="plan-icon">*</div><b>Siap melayani pelanggan</b><p>Menu dan meja tersimpan di Supabase.</p><div className="plan-line"><span/></div><small>AKUN <b>{profile?.role || session.user.email}</b></small></div><div className="profile"><div className="avatar">{(profile?.full_name || session.user.email || 'K')[0].toUpperCase()}</div><div><b>{profile?.full_name || session.user.email}</b><small>{profile?.role || 'Kasir'}</small></div><button className="logout" title="Keluar" onClick={()=>{setScreen('tables');supabase.auth.signOut();}}><LogOut size={16}/></button></div></div></aside>
    <main className="main"><header className="topbar"><div className="breadcrumbs">Kedai <span>/</span> <b>{screen==='tables'?'Pilih meja':type==='Dine in'?`Meja ${String(table).padStart(2,'0')}`:'Take away'}</b></div><div className="top-actions"><div className="open-status"><span/> Terhubung ke Supabase</div><button className="icon-button"><Bell size={18}/></button><button className="icon-button"><CircleHelp size={18}/></button><div className="date">{new Date().toLocaleDateString('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric'})} <ChevronDown size={15}/></div></div></header>
    {screen==='tables'?<TablePicker tables={tables} loading={loading} message={message} onSelectTable={n=>{setType('Dine in');setTable(String(n));setCart([]);setScreen('order');setMessage('');}} onTakeAway={()=>{setType('Take away');setTable('');setCart([]);setScreen('order');setMessage('');}}/>:<section className="work"><div className="menu-panel"><div className="greeting"><div><button className="back-tables" onClick={()=>{setCart([]);setScreen('tables');}}><ArrowLeft size={15}/> Semua meja</button><div className="eyebrow">{type==='Dine in'?`DINE IN - MEJA ${String(table).padStart(2,'0')}`:'PESANAN TAKE AWAY'}</div><h1>Tambah pesanan</h1><p>Pilih menu yang dipesan pelanggan.</p></div><div className="today-card"><div><small>MENU TERSEDIA</small><b>{menu.length} menu</b><span>Supabase aktif</span></div><div className="spark">OK</div></div></div><div className="section-head"><div><h2>Daftar menu</h2><p>Pilih menu untuk menambahkan ke pesanan.</p></div></div><div className="filters"><div className="categories">{categories.map(([name,Icon])=><button key={name} className={cat===name?'cat-active':''} onClick={()=>setCat(name)}><Icon size={16}/>{name}</button>)}</div><label className="search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Cari menu..."/></label></div>{message&&<div className="app-message">{message}<button onClick={()=>setMessage('')}><X size={14}/></button></div>}{loading?<div className="data-empty">Memuat menu...</div>:shown.length?<div className="product-grid">{shown.map(p=><button className="product" key={p.id} onClick={()=>add(p)}><div className="product-art" style={{background:p.color}}><span>{p.emoji}</span><div className="add"><Plus size={18}/></div></div><div className="product-info"><div><span>{p.category}</span><h3>{p.name}</h3></div><div className="product-price"><b>{money(p.price)}</b><small>{p.stock} tersedia</small></div></div></button>)}</div>:<div className="data-empty">{message?'Tidak dapat memuat menu. Periksa koneksi Supabase.':'Belum ada produk di database.'}</div>}</div>
    <aside className="order-panel"><div className="order-title"><div><h2>Pesanan baru</h2><p>{type==='Dine in'?`Meja ${String(table).padStart(2,'0')}`:'Take away'} - Menunggu</p></div><button className="dots"><MoreHorizontal size={20}/></button></div><div className="order-meta"><div className="meta-icon">{type==='Dine in'?<Armchair size={17}/>:<ShoppingBasket size={17}/>}</div><div><b>{type==='Dine in'?`Dine in - Meja ${String(table).padStart(2,'0')}`:'Take away'}</b><small>{type==='Dine in'?'Makan di tempat':'Bawa pulang'}</small></div><button onClick={()=>{setCart([]);setScreen('tables');}}>Ubah</button></div><div className="cart-head"><b>Item pesanan</b><span>{cart.reduce((s,x)=>s+x.qty,0)} item</span></div><div className="cart-list">{!cart.length?<div className="empty"><div>🛍️</div><b>Belum ada pesanan</b><span>Pilih menu untuk memulai pesanan.</span></div>:cart.map(x=><div className="cart-item" key={x.id}><div className="mini-art" style={{background:x.color}}>{x.emoji}</div><div className="item-info"><b>{x.name}</b><small>{money(x.price)}</small><div className="qty"><button onClick={()=>changeQty(x.id,-1)}><Minus size={12}/></button><span>{x.qty}</span><button onClick={()=>changeQty(x.id,1)}><Plus size={12}/></button></div></div><div className="item-total"><button onClick={()=>setCart(cart.filter(i=>i.id!==x.id))}><Trash2 size={14}/></button><b>{money(x.price*x.qty)}</b></div></div>)}</div><div className="bill"><div><span>Subtotal</span><b>{money(subtotal)}</b></div><div><span>Pajak (10%)</span><b>{money(tax)}</b></div><div className="total"><span>Total pembayaran</span><b>{money(total)}</b></div></div><button className="pay-button" disabled={!cart.length||(!table&&type==='Dine in')} onClick={()=>setPay(true)}>Lanjut ke pembayaran <ArrowUpRight size={17}/></button><div className="secure">Transaksi disimpan dengan akun kasir</div></aside></section>}
    </main>
    {pay&&<div className="overlay" onClick={()=>setPay(false)}><div className="modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setPay(false)}><X size={18}/></button><div className="modal-icon"><Check/></div><h2>Konfirmasi pesanan</h2><p>{type==='Dine in'?`Dine in - Meja ${String(table).padStart(2,'0')}`:'Take away'} - {cart.reduce((s,x)=>s+x.qty,0)} item</p><div className="modal-total"><span>Total tagihan</span><b>{money(total)}</b></div><div className="pay-method"><span>Metode pembayaran</span>{['Tunai','QRIS','Kartu debit'].map(name=><button className={method===name?'method-active':''} key={name} onClick={()=>setMethod(name)}>{name}{method===name&&<Check size={16}/>}</button>)}</div><button className="pay-button" onClick={finish}>Simpan pesanan <ArrowUpRight size={17}/></button></div></div>}{paid&&<div className="toast"><Check size={18}/> Pesanan berhasil disimpan.</div>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
