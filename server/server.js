const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs/promises');
const fsSync = require('fs');
const path = require('path');

// Load .env from project root without extra dependencies
function loadEnvFile(envPath) {
  if (!fsSync.existsSync(envPath)) return;
  const content = fsSync.readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadEnvFile(path.join(__dirname, '..', '.env'));

const ADMIN_USERNAME = process.env.ADMIN_USERNAME;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
const SESSION_SECRET = process.env.SESSION_SECRET;
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function safeEqual(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a)).digest();
  const hashB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function createToken(username) {
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: Date.now() + TOKEN_TTL_MS })
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${signature}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data || !data.u || typeof data.exp !== 'number' || Date.now() > data.exp) {
      return null;
    }
    return data.u;
  } catch {
    return null;
  }
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : '';
  const user = verifyToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  req.user = user;
  next();
}

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const DATA_DIR = path.join(__dirname, 'data');
const BILLS_FILE = path.join(DATA_DIR, 'bills.json');
const INVENTORY_FILE = path.join(DATA_DIR, 'inventory.json');
const EXPENSES_FILE = path.join(DATA_DIR, 'expenses.json');

async function saveData(file, data) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmpFile = `${file}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmpFile, file);
}

async function loadData(file) {
  try {
    const raw = await fs.readFile(file, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      throw new Error(`Expected JSON array in ${file}`);
    }
    return parsed;
  } catch (err) {
    if (err.code === 'ENOENT') {
      await saveData(file, []);
      console.log(`Created missing data file: ${file}`);
      return [];
    }
    throw new Error(`Failed to load ${file}: ${err.message}`);
  }
}

function localDateKey(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

let bills = [];
let inventory = [];
let expenses = [];

async function loadAllData() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  bills = await loadData(BILLS_FILE);
  inventory = await loadData(INVENTORY_FILE);
  expenses = await loadData(EXPENSES_FILE);
  console.log('Data loaded:', {
    bills: bills.length,
    inventory: inventory.length,
    expenses: expenses.length
  });
}

// Public login endpoint
app.post('/api/login', (req, res) => {
  const { username = '', password = '' } = req.body || {};
  if (safeEqual(username, ADMIN_USERNAME) && safeEqual(password, ADMIN_PASSWORD)) {
    const token = createToken(ADMIN_USERNAME);
    return res.json({ success: true, token, username: ADMIN_USERNAME });
  }
  return res.status(401).json({ success: false, message: 'Invalid username or password' });
});

// Require auth for all other /api routes
app.use('/api', requireAuth);

app.get('/api/auth/verify', (req, res) => {
  res.json({ valid: true, username: req.user });
});

// Bills API
app.get('/api/bills', (req, res) => res.json(bills.slice(0, 100)));

app.post('/api/bills', async (req, res) => {
  const { customerName, phone, vehicleNumber, service, amount } = req.body || {};
  const numericAmount = parseFloat(amount);
  if (!customerName || !String(customerName).trim()) {
    return res.status(400).json({ error: 'Customer name is required' });
  }
  if (!service || !String(service).trim()) {
    return res.status(400).json({ error: 'Service is required' });
  }
  if (!Number.isFinite(numericAmount) || numericAmount < 0) {
    return res.status(400).json({ error: 'Valid amount is required' });
  }

  const newBill = {
    id: Date.now(),
    customerName: String(customerName).trim(),
    phone: String(phone || '').replace(/\D/g, ''),
    vehicleNumber: String(vehicleNumber || '').trim(),
    service: String(service).trim(),
    amount: String(numericAmount),
    date: new Date().toISOString()
  };

  const nextBills = [newBill, ...bills];
  try {
    await saveData(BILLS_FILE, nextBills);
    bills = nextBills;
    res.json(newBill);
  } catch (err) {
    console.error('Error saving bill:', err);
    res.status(500).json({ error: 'Failed to save bill to disk' });
  }
});

// Inventory API
app.get('/api/inventory', (req, res) => res.json(inventory));

app.post('/api/inventory', async (req, res) => {
  const { type, size, brand, price, quantity } = req.body || {};
  const numericPrice = parseFloat(price);
  const numericQty = parseInt(quantity, 10);
  if (!type || !String(type).trim()) {
    return res.status(400).json({ error: 'Type is required' });
  }
  if (!Number.isFinite(numericPrice) || numericPrice < 0) {
    return res.status(400).json({ error: 'Valid price is required' });
  }
  if (!Number.isFinite(numericQty) || numericQty < 0) {
    return res.status(400).json({ error: 'Valid quantity is required' });
  }

  const newItem = {
    id: Date.now(),
    type: String(type).trim(),
    size: String(size || '').trim(),
    brand: String(brand || '').trim(),
    price: String(numericPrice),
    quantity: String(numericQty)
  };

  const nextInventory = [...inventory, newItem];
  try {
    await saveData(INVENTORY_FILE, nextInventory);
    inventory = nextInventory;
    res.json(newItem);
  } catch (err) {
    console.error('Error saving inventory:', err);
    res.status(500).json({ error: 'Failed to save inventory to disk' });
  }
});

app.put('/api/inventory/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const index = inventory.findIndex(i => Number(i.id) === id);
  if (index === -1) {
    return res.status(404).json({ error: 'Item not found' });
  }

  const current = inventory[index];
  const { type, size, brand, price, quantity } = req.body || {};
  const numericPrice = price !== undefined ? parseFloat(price) : parseFloat(current.price);
  const numericQty = quantity !== undefined ? parseInt(quantity, 10) : parseInt(current.quantity, 10);

  if (!Number.isFinite(numericPrice) || numericPrice < 0) {
    return res.status(400).json({ error: 'Valid price is required' });
  }
  if (!Number.isFinite(numericQty) || numericQty < 0) {
    return res.status(400).json({ error: 'Valid quantity is required' });
  }

  const updatedItem = {
    id: current.id,
    type: type !== undefined ? String(type).trim() : current.type,
    size: size !== undefined ? String(size).trim() : current.size,
    brand: brand !== undefined ? String(brand).trim() : current.brand,
    price: String(numericPrice),
    quantity: String(numericQty)
  };

  const nextInventory = inventory.slice();
  nextInventory[index] = updatedItem;
  try {
    await saveData(INVENTORY_FILE, nextInventory);
    inventory = nextInventory;
    res.json(updatedItem);
  } catch (err) {
    console.error('Error updating inventory:', err);
    res.status(500).json({ error: 'Failed to update inventory on disk' });
  }
});

app.delete('/api/inventory/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const nextInventory = inventory.filter(i => Number(i.id) !== id);
  if (nextInventory.length === inventory.length) {
    return res.status(404).json({ error: 'Item not found' });
  }
  try {
    await saveData(INVENTORY_FILE, nextInventory);
    inventory = nextInventory;
    res.json({ success: true });
  } catch (err) {
    console.error('Error deleting inventory:', err);
    res.status(500).json({ error: 'Failed to delete inventory item from disk' });
  }
});

// Expenses API
app.get('/api/expenses', (req, res) => res.json(expenses));

app.post('/api/expenses', async (req, res) => {
  const { type, amount } = req.body || {};
  const numericAmount = parseFloat(amount);
  if (!type || !String(type).trim()) {
    return res.status(400).json({ error: 'Expense type is required' });
  }
  if (!Number.isFinite(numericAmount) || numericAmount < 0) {
    return res.status(400).json({ error: 'Valid amount is required' });
  }

  const newExpense = {
    id: Date.now(),
    type: String(type).trim(),
    amount: String(numericAmount),
    date: new Date().toISOString()
  };

  const nextExpenses = [...expenses, newExpense];
  try {
    await saveData(EXPENSES_FILE, nextExpenses);
    expenses = nextExpenses;
    res.json(newExpense);
  } catch (err) {
    console.error('Error saving expense:', err);
    res.status(500).json({ error: 'Failed to save expense to disk' });
  }
});

app.delete('/api/expenses/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const nextExpenses = expenses.filter(e => Number(e.id) !== id);
  if (nextExpenses.length === expenses.length) {
    return res.status(404).json({ error: 'Expense not found' });
  }
  try {
    await saveData(EXPENSES_FILE, nextExpenses);
    expenses = nextExpenses;
    res.json({ success: true });
  } catch (err) {
    console.error('Error deleting expense:', err);
    res.status(500).json({ error: 'Failed to delete expense from disk' });
  }
});

// Dashboard
app.get('/api/dashboard', (req, res) => {
  const totalSales = bills.reduce((s, b) => s + (parseFloat(b.amount) || 0), 0);
  const totalExpenses = expenses.reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);
  const lowStock = inventory.filter(i => (parseInt(i.quantity, 10) || 0) < 5).length;
  const today = localDateKey(new Date());
  const todayRevenue = bills
    .filter(b => localDateKey(b.date) === today)
    .reduce((s, b) => s + (parseFloat(b.amount) || 0), 0);

  res.json({ totalSales, todayRevenue, totalExpenses, lowStock });
});

// Reports (filter by local date)
app.get('/api/reports', (req, res) => {
  let filteredBills = bills;
  const { dateFrom, dateTo } = req.query;

  if (dateFrom) {
    const fromDate = new Date(`${dateFrom}T00:00:00`);
    if (!Number.isNaN(fromDate.getTime())) {
      filteredBills = filteredBills.filter(b => new Date(b.date) >= fromDate);
    }
  }
  if (dateTo) {
    const toDate = new Date(`${dateTo}T23:59:59.999`);
    if (!Number.isNaN(toDate.getTime())) {
      filteredBills = filteredBills.filter(b => new Date(b.date) <= toDate);
    }
  }

  const totalRevenue = filteredBills.reduce((s, b) => s + (parseFloat(b.amount) || 0), 0);
  res.json({ bills: filteredBills, totalRevenue });
});

// Customers (aggregate from bills)
app.get('/api/customers', (req, res) => {
  const search = String(req.query.search || '').toLowerCase();
  const customerMap = {};

  bills.forEach(bill => {
    const name = String(bill.customerName || '');
    const phone = String(bill.phone || '');
    const vehicle = String(bill.vehicleNumber || '');
    const key = `${name}|${phone}|${vehicle}`.toLowerCase();
    if (search && !key.includes(search)) return;

    if (!customerMap[key]) {
      customerMap[key] = {
        name,
        phone,
        vehicle,
        bills: [],
        totalSpent: 0
      };
    }
    customerMap[key].bills.push(bill);
    customerMap[key].totalSpent += parseFloat(bill.amount) || 0;
  });

  const customers = Object.values(customerMap);
  res.json(customers.slice(0, 50));
});

const PORT = process.env.PORT || 3000;

async function startServer() {
  if (!ADMIN_USERNAME || !ADMIN_PASSWORD || !SESSION_SECRET) {
    console.error(
      'Missing required environment variables (ADMIN_USERNAME, ADMIN_PASSWORD, SESSION_SECRET). Copy .env.example to .env and fill in values.'
    );
    process.exit(1);
  }

  try {
    await loadAllData();
    app.listen(PORT, () => {
      console.log(`Tyre Shop server running on port ${PORT}`);
      console.log(`Data files: ${DATA_DIR}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

startServer();
