// Tyre Shop App Logic - Vanilla JS

const API_BASE = '/api';
const PAGE_TITLES = {
  dashboard: 'Dashboard',
  billing: 'Billing',
  inventory: 'Inventory',
  expenses: 'Expenses',
  reports: 'Sales Report',
  customers: 'Customer Search'
};

let token = localStorage.getItem('tyreToken');
let currentPage = 'dashboard';

// Check auth on load
document.addEventListener('DOMContentLoaded', async () => {
  setupEventListeners();
  if (!token) {
    showLogin();
    return;
  }
  const valid = await verifyToken();
  if (valid) {
    showMainApp();
    const initialPage = window.location.hash.slice(1);
    loadPage(PAGE_TITLES[initialPage] ? initialPage : 'dashboard');
  } else {
    logout();
  }
});

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatMoney(value) {
  const num = parseFloat(value);
  return `₹${(Number.isFinite(num) ? num : 0).toLocaleString('en-IN')}`;
}

function normalizePhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return '91' + digits;
  if (digits.length === 11 && digits.startsWith('0')) return '91' + digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) return digits;
  return digits;
}

function formatReceiptDate(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const time = d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
  return `${day}-${month}-${year} ${time}`;
}

function showLogin() {
  document.getElementById('loginOverlay').classList.remove('hidden');
  document.getElementById('mainApp').style.display = 'none';
}

function showMainApp() {
  document.getElementById('loginOverlay').classList.add('hidden');
  document.getElementById('mainApp').style.display = 'flex';
}

async function verifyToken() {
  if (!token) return false;
  try {
    const res = await fetch(`${API_BASE}/auth/verify`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    return res.ok;
  } catch {
    return false;
  }
}

function setupEventListeners() {
  // Login
  document.getElementById('loginForm').addEventListener('submit', handleLogin);

  // Logout
  document.getElementById('logoutBtn').addEventListener('click', logout);

  // Navigation
  document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const page = link.getAttribute('href').slice(1);
      if (window.location.hash !== `#${page}`) {
        window.location.hash = page;
      } else {
        loadPage(page);
      }
    });
  });

  // Hash routing
  window.addEventListener('hashchange', () => {
    const hash = window.location.hash.slice(1) || 'dashboard';
    loadPage(hash);
  });

  // Billing
  document.getElementById('billForm').addEventListener('submit', handleBillSubmit);

  // Inventory
  document.getElementById('addInventoryBtn').addEventListener('click', () => showInventoryModal());
  document.getElementById('inventoryForm').addEventListener('submit', handleInventorySubmit);
  document.getElementById('cancelInventory').addEventListener('click', () => hideInventoryModal());

  // Expenses
  document.getElementById('expenseForm').addEventListener('submit', handleExpenseSubmit);

  // Reports filter
  document.getElementById('filterReports').addEventListener('click', loadReports);

  // Customer search
  document.getElementById('customerSearch').addEventListener(
    'input',
    debounce((e) => loadCustomers(e.target.value), 300)
  );

  // Print (legacy fallback)
  const printBtn = document.getElementById('printBill');
  if (printBtn) {
    printBtn.addEventListener('click', () => window.print());
  }
}

async function generatePDF(billData) {
  if (typeof html2canvas !== 'function' || !window.jspdf || !window.jspdf.jsPDF) {
    console.error('PDF libraries not loaded');
    return false;
  }

  const safeId = escapeHtml(billData.id);
  const safeName = escapeHtml(billData.customerName);
  const safePhone = escapeHtml(billData.phone);
  const safeVehicle = escapeHtml(String(billData.vehicleNumber || '').toUpperCase());
  const safeService = escapeHtml(billData.service);
  const safeAmount = escapeHtml(formatMoney(billData.amount));
  const safeDate = escapeHtml(formatReceiptDate(billData.date));

  const receipt = document.createElement('div');
  receipt.style.cssText = `
    font-family: Arial, sans-serif;
    max-width: 400px;
    margin: 20px auto;
    padding: 20px;
    background: white;
    box-shadow: 0 0 10px rgba(0,0,0,0.1);
    color: #333;
  `;
  receipt.innerHTML = `
    <div style="text-align: center; margin-bottom: 20px;">
      <h1 style="color: #1e40af; font-size: 24px; margin: 0;">TYRE SHOP</h1>
      <p style="margin: 5px 0; font-size: 14px;">Professional Tyre Services</p>
      <hr style="border: none; height: 2px; background: #1e40af; margin: 15px 0;">
    </div>

    <div style="margin-bottom: 15px;">
      <p><strong>Bill ID:</strong> #${safeId}</p>
      <p><strong>Customer:</strong> ${safeName}</p>
      <p><strong>Phone:</strong> ${safePhone}</p>
      <p><strong>Vehicle:</strong> ${safeVehicle}</p>
      <p><strong>Service:</strong> ${safeService}</p>
      <p><strong>Date:</strong> ${safeDate}</p>
    </div>

    <table style="width: 100%; border-collapse: collapse; margin: 15px 0;">
      <tr style="background: #f3f4f6;">
        <th style="padding: 10px; text-align: left; border-bottom: 2px solid #e5e7eb;">Description</th>
        <th style="padding: 10px; text-align: right; border-bottom: 2px solid #e5e7eb;">Amount</th>
      </tr>
      <tr>
        <td style="padding: 10px; border-bottom: 1px solid #e5e7eb;">${safeService}</td>
        <td style="padding: 10px; text-align: right; font-weight: bold; color: #059669;">${safeAmount}</td>
      </tr>
      <tr style="background: #f9fafb;">
        <td style="padding: 10px; font-weight: bold;">TOTAL</td>
        <td style="padding: 10px; text-align: right; font-size: 18px; font-weight: bold; color: #059669;">${safeAmount}</td>
      </tr>
    </table>

    <div style="margin-top: 20px; text-align: center; font-size: 12px; color: #666;">
      <p>Thank you for your business!</p>
      <p>Visit us again</p>
    </div>
  `;

  document.body.appendChild(receipt);

  try {
    const canvas = await html2canvas(receipt, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      width: 400,
      height: receipt.scrollHeight
    });

    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF('p', 'mm', 'a4');

    const imgData = canvas.toDataURL('image/png');
    const imgWidth = 190;
    const pageHeight = 295;
    const imgHeight = (canvas.height * imgWidth) / canvas.width;
    let heightLeft = imgHeight;
    let position = 10;

    pdf.addImage(imgData, 'PNG', 10, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;

    while (heightLeft >= 0) {
      position = heightLeft - imgHeight + 10;
      pdf.addPage();
      pdf.addImage(imgData, 'PNG', 10, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;
    }

    pdf.save(`tyre-shop-bill-${billData.id}.pdf`);
    return true;
  } catch (error) {
    console.error('PDF generation failed:', error);
    return false;
  } finally {
    if (receipt.parentNode) {
      receipt.parentNode.removeChild(receipt);
    }
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const username = document.getElementById('loginUsername').value.trim();
  const password = document.getElementById('loginPassword').value;

  try {
    const res = await fetch(`${API_BASE}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const data = await res.json();

    if (res.ok && data.success && data.token) {
      token = data.token;
      localStorage.setItem('tyreToken', token);
      document.getElementById('loginPassword').value = '';
      showMainApp();
      const target = window.location.hash.slice(1);
      loadPage(PAGE_TITLES[target] ? target : 'dashboard');
    } else {
      showError('loginError', data.message || 'Invalid username or password');
    }
  } catch {
    showError('loginError', 'Server error');
  }
}

function logout() {
  localStorage.removeItem('tyreToken');
  token = null;
  showLogin();
}

function loadPage(page) {
  const safePage = PAGE_TITLES[page] ? page : 'dashboard';
  currentPage = safePage;

  document.querySelectorAll('.page-section').forEach(s => s.classList.add('hidden'));
  document.getElementById(safePage).classList.remove('hidden');
  document.getElementById('pageTitle').textContent = PAGE_TITLES[safePage];

  document.querySelectorAll('.nav-link').forEach(link => {
    const isActive = link.getAttribute('href') === `#${safePage}`;
    link.classList.toggle('bg-indigo-500', isActive);
  });

  switch (safePage) {
    case 'dashboard': loadDashboard(); break;
    case 'inventory': loadInventory(); break;
    case 'expenses': loadExpenses(); break;
    case 'reports': loadReports(); break;
    case 'customers': loadCustomers(document.getElementById('customerSearch').value || ''); break;
  }
}

async function api(endpoint, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };
  const res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
  if (res.status === 401) {
    logout();
    throw new Error('Session expired. Please log in again.');
  }
  if (!res.ok) {
    let message = `API Error: ${res.status}`;
    try {
      const errData = await res.json();
      if (errData && (errData.error || errData.message)) {
        message = errData.error || errData.message;
      }
    } catch {
      // keep default status message
    }
    throw new Error(message);
  }
  return res.json();
}

async function loadDashboard() {
  try {
    const data = await api('/dashboard');
    document.getElementById('totalSales').textContent = formatMoney(data.totalSales);
    document.getElementById('todayRevenue').textContent = formatMoney(data.todayRevenue);
    document.getElementById('totalExpenses').textContent = formatMoney(data.totalExpenses);
    document.getElementById('lowStock').textContent = data.lowStock ?? 0;

    // Bills arrive newest-first from the server
    const bills = await api('/bills');
    const recent = bills.slice(0, 5);
    renderRecentSales(recent);
  } catch (err) {
    console.error(err);
  }
}

function renderRecentSales(bills) {
  const tbody = document.getElementById('recentSales');
  if (!bills.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="px-6 py-12 text-center text-gray-500">No recent sales</td></tr>';
    return;
  }
  tbody.innerHTML = bills.map(bill => `
    <tr class="border-t border-gray-100 hover:bg-gray-50">
      <td class="px-6 py-4 font-medium">${escapeHtml(bill.customerName)}</td>
      <td class="px-6 py-4">${escapeHtml(bill.service)}</td>
      <td class="px-6 py-4 font-bold text-green-600">${escapeHtml(formatMoney(bill.amount))}</td>
      <td class="px-6 py-4 text-sm text-gray-500">${escapeHtml(new Date(bill.date).toLocaleString('en-IN'))}</td>
    </tr>
  `).join('');
}

async function handleBillSubmit(e) {
  e.preventDefault();
  const normalizedPhone = normalizePhone(document.getElementById('customerPhone').value);
  if (normalizedPhone.length < 10) {
    alert('Please enter a valid mobile number (at least 10 digits).');
    return;
  }

  const formData = {
    customerName: document.getElementById('customerName').value.trim(),
    phone: normalizedPhone,
    vehicleNumber: document.getElementById('vehicleNumber').value.trim(),
    service: document.getElementById('service').value,
    amount: document.getElementById('billAmount').value
  };

  try {
    const newBill = await api('/bills', { method: 'POST', body: JSON.stringify(formData) });

    // Generate PDF first so popup blockers/navigation never interrupt it
    const pdfOk = await generatePDF(newBill);

    const dateStr = formatReceiptDate(newBill.date);
    const message = `Tyre Shop Bill

Customer: ${newBill.customerName}
Vehicle: ${String(newBill.vehicleNumber || '').toUpperCase()}
Service: ${newBill.service}
Amount: ${formatMoney(newBill.amount)}

Date: ${dateStr}`;

    window.open(
      `https://wa.me/${newBill.phone}?text=${encodeURIComponent(message)}`,
      '_blank',
      'noopener,noreferrer'
    );

    if (pdfOk) {
      alert('Bill created successfully! PDF downloaded and WhatsApp link opened.');
    } else {
      alert('Bill saved, but PDF download failed. Please check console or try again.');
    }

    e.target.reset();
    loadDashboard();
  } catch (err) {
    alert('Error creating bill: ' + err.message);
  }
}

async function loadInventory() {
  try {
    const inventory = await api('/inventory');
    renderInventory(inventory);
  } catch (err) {
    console.error(err);
  }
}

function renderInventory(items) {
  const tbody = document.getElementById('inventoryTable');
  if (!items.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="px-6 py-12 text-center text-gray-500">No inventory items</td></tr>';
    return;
  }

  tbody.innerHTML = items.map(item => {
    const id = Number(item.id);
    const qty = parseInt(item.quantity, 10) || 0;
    const lowStock = qty < 5;
    return `
      <tr class="border-t border-gray-100 hover:bg-gray-50 ${lowStock ? 'low-stock' : ''}">
        <td class="px-6 py-4 font-medium">${escapeHtml(item.type)}</td>
        <td class="px-6 py-4">${escapeHtml(item.size)}</td>
        <td class="px-6 py-4">${escapeHtml(item.brand)}</td>
        <td class="px-6 py-4 text-right font-bold text-green-600">${escapeHtml(formatMoney(item.price))}</td>
        <td class="px-6 py-4 text-right font-bold ${lowStock ? 'text-red-600' : ''}">${escapeHtml(qty)}</td>
        <td class="px-6 py-4">
          <button onclick="editInventory(${id})" class="text-blue-600 hover:text-blue-800 mr-3">
            <i class="fas fa-edit"></i>
          </button>
          <button onclick="deleteInventory(${id})" class="text-red-600 hover:text-red-800">
            <i class="fas fa-trash"></i>
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

window.editInventory = async (id) => {
  try {
    const item = (await api('/inventory')).find(i => Number(i.id) === Number(id));
    if (item) {
      document.getElementById('editInventoryId').value = item.id;
      document.getElementById('itemType').value = item.type;
      document.getElementById('itemSize').value = item.size;
      document.getElementById('itemBrand').value = item.brand;
      document.getElementById('itemPrice').value = item.price;
      document.getElementById('itemQuantity').value = item.quantity;
      showInventoryModal(true);
    }
  } catch (err) {
    alert('Error loading inventory item: ' + err.message);
  }
};

window.deleteInventory = async (id) => {
  if (!confirm('Delete this item?')) return;
  try {
    await api(`/inventory/${id}`, { method: 'DELETE' });
    await loadInventory();
    loadDashboard();
  } catch (err) {
    alert('Error deleting inventory item: ' + err.message);
  }
};

function showInventoryModal(edit = false) {
  document.getElementById('inventoryModal').classList.remove('hidden');
  document.getElementById('inventoryForm').querySelector('button[type="submit"]').textContent = edit ? 'Update' : 'Add';
}

function hideInventoryModal() {
  document.getElementById('inventoryModal').classList.add('hidden');
  document.getElementById('inventoryForm').reset();
  document.getElementById('editInventoryId').value = '';
}

async function handleInventorySubmit(e) {
  e.preventDefault();
  const formData = {
    type: document.getElementById('itemType').value,
    size: document.getElementById('itemSize').value.trim(),
    brand: document.getElementById('itemBrand').value.trim(),
    price: document.getElementById('itemPrice').value,
    quantity: document.getElementById('itemQuantity').value
  };
  const id = document.getElementById('editInventoryId').value;

  try {
    if (id) {
      await api(`/inventory/${id}`, { method: 'PUT', body: JSON.stringify(formData) });
    } else {
      await api('/inventory', { method: 'POST', body: JSON.stringify(formData) });
    }
    hideInventoryModal();
    await loadInventory();
    loadDashboard();
  } catch (err) {
    alert('Error saving inventory: ' + err.message);
  }
}

async function loadExpenses() {
  try {
    const expenses = await api('/expenses');
    renderExpenses(expenses);
  } catch (err) {
    console.error(err);
  }
}

function renderExpenses(expenses) {
  const tbody = document.getElementById('expensesTable');
  tbody.innerHTML = expenses.map(exp => {
    const id = Number(exp.id);
    return `
      <tr class="border-t hover:bg-gray-50">
        <td class="px-6 py-4">${escapeHtml(exp.type)}</td>
        <td class="px-6 py-4 text-right font-bold text-red-600">${escapeHtml(formatMoney(exp.amount))}</td>
        <td class="px-6 py-4 text-sm text-gray-500">${escapeHtml(new Date(exp.date).toLocaleDateString('en-IN'))}</td>
        <td class="px-6 py-4 w-20">
          <button onclick="deleteExpense(${id})" class="text-red-600 hover:text-red-800">
            <i class="fas fa-trash"></i>
          </button>
        </td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="4" class="px-6 py-12 text-center text-gray-500">No expenses</td></tr>';

  const total = expenses.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
  document.getElementById('expensesTotal').textContent = total.toLocaleString('en-IN');
}

window.deleteExpense = async (id) => {
  if (!confirm('Delete expense?')) return;
  try {
    await api(`/expenses/${id}`, { method: 'DELETE' });
    await loadExpenses();
    loadDashboard();
  } catch (err) {
    alert('Error deleting expense: ' + err.message);
  }
};

async function handleExpenseSubmit(e) {
  e.preventDefault();
  const data = {
    type: document.getElementById('expenseType').value,
    amount: document.getElementById('expenseAmount').value
  };
  try {
    await api('/expenses', { method: 'POST', body: JSON.stringify(data) });
    e.target.reset();
    await loadExpenses();
    loadDashboard();
  } catch (err) {
    alert('Error adding expense: ' + err.message);
  }
}

async function loadReports() {
  const dateFrom = document.getElementById('reportDateFrom').value;
  const dateTo = document.getElementById('reportDateTo').value;
  const params = new URLSearchParams();
  if (dateFrom) params.append('dateFrom', dateFrom);
  if (dateTo) params.append('dateTo', dateTo);

  try {
    const data = await api(`/reports?${params}`);
    renderReports(data.bills);
    document.getElementById('reportTotal').textContent = (data.totalRevenue || 0).toLocaleString('en-IN');
  } catch (err) {
    console.error(err);
  }
}

function renderReports(bills) {
  const tbody = document.getElementById('reportsTable');
  tbody.innerHTML = bills.map(bill => `
    <tr class="border-t hover:bg-gray-50">
      <td class="px-6 py-4">${escapeHtml(bill.customerName)}</td>
      <td class="px-6 py-4">${escapeHtml(String(bill.vehicleNumber || '').toUpperCase())}</td>
      <td class="px-6 py-4">${escapeHtml(bill.service)}</td>
      <td class="px-6 py-4 text-right font-bold text-green-600">${escapeHtml(formatMoney(bill.amount))}</td>
      <td class="px-6 py-4 text-sm text-gray-500">${escapeHtml(new Date(bill.date).toLocaleDateString('en-IN'))}</td>
    </tr>
  `).join('') || '<tr><td colspan="5" class="px-6 py-12 text-center text-gray-500">No sales</td></tr>';
}

async function loadCustomers(search = '') {
  const params = search ? `?search=${encodeURIComponent(search)}` : '';
  try {
    const customers = await api(`/customers${params}`);
    renderCustomers(customers);
  } catch (err) {
    console.error('Customers error:', err);
    document.getElementById('customersTable').innerHTML =
      '<tr><td colspan="5" class="px-6 py-12 text-center text-red-500">Error loading customers</td></tr>';
  }
}

function renderCustomers(customers) {
  const tbody = document.getElementById('customersTable');
  tbody.innerHTML = customers.map(cust => `
    <tr class="border-t hover:bg-gray-50">
      <td class="px-6 py-4 font-bold">${escapeHtml(cust.name)}</td>
      <td class="px-6 py-4">${escapeHtml(String(cust.vehicle || '').toUpperCase())}</td>
      <td class="px-6 py-4">${escapeHtml(cust.phone || '-')}</td>
      <td class="px-6 py-4 text-right text-lg font-bold text-green-600">${escapeHtml(formatMoney(cust.totalSpent))}</td>
      <td class="px-6 py-4">${escapeHtml(cust.bills.length)} services</td>
    </tr>
  `).join('') || '<tr><td colspan="5" class="px-6 py-12 text-center text-gray-500">No customers</td></tr>';
}

function showError(id, msg) {
  const el = document.getElementById(id);
  el.textContent = msg;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 5000);
}

function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}
