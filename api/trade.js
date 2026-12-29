let cache = { at: 0 };

async function quote() {
  if (Date.now() - cache.at < 30000) return cache;
  const r = await fetch(`https://api.twelvedata.com/quote?symbol=XAU/USD&apikey=${process.env.TWELVEDATA_KEY}`);
  const q = await r.json();
  if (!Number(q.close)) throw new Error(q.message || 'Price unavailable');
  cache = { at: Date.now(), price: Number(q.close), open: q.is_market_open };
  return cache;
}

module.exports = async (req, res) => {
  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const auth = await fetch(`${url}/auth/v1/user`, {
      headers: { apikey: key, Authorization: req.headers.authorization || '' }
    });
    if (!auth.ok) return res.status(401).json({ error: 'Login required' });
    const user = await auth.json();

    const { action = 'sync', side, lots, sl, tp } = req.body || {};
    const q = await quote();
    if (!q.open) {
      if (action !== 'sync') return res.status(400).json({ error: 'Market is closed' });
      return res.json({ price: q.price, open: false });
    }
    const r = await fetch(`${url}/rest/v1/rpc/trade_action`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        p_user: user.id, p_action: action, p_price: q.price,
        p_side: side || null, p_lots: lots || null, p_sl: sl || null, p_tp: tp || null
      })
    });
    const data = await r.json();
    if (!r.ok) return res.status(400).json({ error: data.message });
    res.json({ ...data, price: q.price, open: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};
