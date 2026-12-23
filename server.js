import express from 'express';
import { validItems, validOrder, spbDishes } from './src/server/orderValidation.ts';
import fs from 'fs';
import path from 'path';
import cors from 'cors';
import { fileURLToPath } from 'url';
import XLSX from 'xlsx';
import { computeCurrentOrderTotal } from './src/server/omskExport.ts';
import { MAX_ORDER_PRICE, omskDishPrice, sumPrices } from './src/utils/omskPricing.ts';
import dotenv from 'dotenv';
import { createAdminAuth } from './src/server/adminAuth.ts';
import { parseWorkbook } from './src/server/parseWorkbook.mjs';
import { saveSupplierMenu } from './src/server/omskSupplierMenu.ts';
import { createOrderDeletionToken, matchesOrderDeletionToken } from './src/server/orderDeletion.ts';

dotenv.config();

const sharedAdminCode = process.env.LUNCH_ADMIN_CODE;
import { 
  initOmskDatabase, 
  getOrdersByDate, 
  getOrdersByDateRange,
  createOrder, 
  deleteOrder,
  hasUserOrderedToday,
  getMenuItems, 
  getMenuItemsAdmin,
  getMenuSides, 
  updateMenuItems, 
  getMenuConfig, 
  updateMenuConfig,
  getDisabledDates,
  setDisabledDates,
  addDisabledDateRange,
  removeDisabledDateRange,
  updateDisabledDateRange,
  getActiveWeek,
  setActiveWeek,
  getAllWeeks,
  getWeekMenuItems,
  getWeekMenuItemsAdmin,
  updateWeekMenuItems,
  getVeganItems,
  getVeganItemsAdmin,
  updateVeganItems,
  insertVeganItem,
  deleteVeganItem,
  getOtherItems,
  getOtherItemsAdmin,
  updateOtherItems,
  getGarnishes,
  getGarnishesAdmin,
  updateGarnishes,
  deleteGarnish,
  getSauces,
  getSaucesAdmin,
  updateSauces,
  deleteSauce,
  getPastries,
  getPastriesAdmin,
  updatePastries,
  getCustomCafes,
  insertCafe,
  getDisabledCafeKeys,
  getSetting,
  setSetting,
  addOrderLog,
  getOrderLogs,
  getOrderLogsByDate,
  omskDb
} from './src/database.ts';
import { CITY_ADDRESSES, OMSK_OFFICE_ADDRESSES } from './src/constants.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const trustedProxyAddresses = process.env.LUNCH_TRUST_PROXY
  ?.split(',')
  .map(address => address.trim())
  .filter(Boolean);
app.set('trust proxy', trustedProxyAddresses?.length ? trustedProxyAddresses : false);
const DATA_DIR = path.resolve(process.env.LUNCH_DATA_DIR || path.join(__dirname, 'data'));
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
const MENU_FILE = path.join(DATA_DIR, 'menu.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const DISABLED_DATES_FILE = path.join(DATA_DIR, 'disabled_dates.json');
const adminAuth = createAdminAuth({
  codes: {
    omsk: process.env.OMSK_ADMIN_CODE ?? sharedAdminCode,
    generic: process.env.GENERIC_ADMIN_CODE ?? sharedAdminCode,
  },
  secureCookies: process.env.NODE_ENV === 'production',
});
const requireOmskAdmin = adminAuth.require('omsk');
const requireGenericAdmin = adminAuth.require('generic');

app.use(cors());
app.use(express.json());

// Admin login, cookie verification, and logout endpoints.
app.post('/api/omsk/admin/verify', adminAuth.verify('omsk'));
app.post('/api/admin/verify', adminAuth.verify('generic'));
app.post('/api/omsk/admin/logout', adminAuth.logout('omsk'));
app.post('/api/admin/logout', adminAuth.logout('generic'));

// Serve static files from the dist directory
app.use(express.static(path.join(__dirname, 'dist')));
app.use('/m7', express.static(path.join(__dirname, 'm7')));

// Ensure data directory exists
const dataDir = DATA_DIR;
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

// Helper to read SPB menu data (period-based)
function readSpbMenuData() {
  const file = path.join(DATA_DIR, 'menu_spb.json');
  if (!fs.existsSync(file)) {
    const defaultSpbMenu = generateSpbDefaultMenu();
    fs.writeFileSync(file, JSON.stringify(defaultSpbMenu, null, 2));
    return defaultSpbMenu;
  }
  const data = fs.readFileSync(file, 'utf-8');
  try {
    // Legacy period files can be missing a comma between adjacent period objects.
    // Recover only this known syntax error in memory. Never reset a damaged menu.
    const parsed = JSON.parse(data.replace(/^(\s*\})\s*\n(?=\s*\{\s*"id"\s*:\s*"p\d+")/gm, '$1,\n'));
    
    // Migration: if old format {items, sides}, convert to period-based
    if (parsed.items && !parsed.periods) {
      const defaultSides = parsed.sides || generateSpbDefaultMenu().sides;
      const periods = [];
      const today = new Date();
      const year = today.getFullYear();
      const month = today.getMonth();
      
      for (let m = month; m < month + 2; m++) {
        const monthDate = new Date(year, m, 1);
        const monthYear = monthDate.getFullYear();
        const monthNum = monthDate.getMonth() + 1;
        const daysInMonth = new Date(monthYear, monthNum, 0).getDate();
        
        for (let startDay = 1; startDay <= daysInMonth; startDay += 2) {
          const endDay = Math.min(startDay + 1, daysInMonth);
          const periodId = `${monthYear}-${monthNum.toString().padStart(2, '0')}-p${Math.ceil(startDay/2)}`;
          const periodName = `(${startDay}-${endDay} ${monthDate.toLocaleDateString('ru-RU', { month: 'long' })})`;
          
          periods.push({
            id: periodId,
            name: periodName,
            startDate: `${monthYear}-${monthNum.toString().padStart(2, '0')}-${startDay.toString().padStart(2, '0')}`,
            endDate: `${monthYear}-${monthNum.toString().padStart(2, '0')}-${endDay.toString().padStart(2, '0')}`,
            items: JSON.parse(JSON.stringify(parsed.items)),
            isActive: 1
          });
        }
      }
      
      const migrated = { sides: defaultSides, periods };
      writeSpbMenuData(migrated);
      return migrated;
    }
    
    // Normalize period names: ensure the year is included so periods
    // from different years are distinguishable in the admin dropdown.
    if (Array.isArray(parsed.periods)) {
      parsed.periods.forEach((p) => {
        if (p && typeof p.name === 'string' && /\d{4}/.test(p.name)) return;
        if (p && p.startDate) {
          const year = p.startDate.split('-')[0];
          const base = (p.name || '').replace(/\)$/, '').trim();
          p.name = `${base} ${year})`;
        }
      });

    // Deduplicate periods by id. Duplicate ids in the array make the
    // native <select> resolve a chosen option to the wrong period
    // (the first matching value), which appeared as the dropdown
    // "selecting the wrong date". Keep the first occurrence of each id.
    const seen = new Set();
    const deduped = [];
    for (const p of parsed.periods) {
      if (!p || p.id == null) continue;
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      deduped.push(p);
    }
    const hadDuplicates = deduped.length !== parsed.periods.length;
    parsed.periods = deduped;

    // Persist the cleaned-up data so duplicate ids don't reappear.
    if (hadDuplicates) {
      writeSpbMenuData(parsed);
    }
  }

  return parsed;
  } catch (cause) {
    throw new Error('Cannot read the SPB menu. Original file preserved.', { cause });
  }
}

// Helper to write SPB menu data
function writeSpbMenuData(menuData) {
  const file = path.join(DATA_DIR, 'menu_spb.json');
  fs.writeFileSync(file, JSON.stringify(menuData, null, 2));
}

// Helper to format dates as YYYY-MM-DD in local time
function formatDateLocal(date) {
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const day = date.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Generate default SPB menu with 2-day periods starting from April 28, 2026
function generateSpbDefaultMenu() {
  const defaultSides = [
    { id: 'no_garnish', name: 'Без гарнира' },
    { id: 'grilled_vegetables', name: 'Овощи гриль' },
    { id: 'rice_with_vegetables', name: 'Рис с овощами' },
    { id: 'boiled_rice', name: 'Рис отварной' },
    { id: 'mashed_potatoes', name: 'Картофельное пюре' },
    { id: 'baked_potatoes', name: 'Запеченный картофель' },
    { id: 'steamed_vegetables', name: 'Овощи на пару' },
    { id: 'bulgur', name: 'Булгур' },
    { id: 'grechka', name: 'Гречка' },
    { id: 'spaghetti', name: 'Спагетти' },
    { id: 'ptitim', name: 'Паста пти-тим' },
    { id: 'poppy_seeds', name: 'Мак' },
    { id: 'apple', name: 'Яблоко' },
  ];

  const periods = [];
  
  // Start from April 28, 2026
  const currentDate = new Date(2026, 3, 28); // April 28, 2026 (month is 0-indexed)
  
  // Generate ~30 periods (about 2 months)
  for (let i = 0; i < 30; i++) {
    const startDate = new Date(currentDate);
    const endDate = new Date(currentDate);
    endDate.setDate(endDate.getDate() + 1);
    
    const periodId = `p_${startDate.getFullYear()}${String(startDate.getMonth() + 1).padStart(2, '0')}${String(startDate.getDate()).padStart(2, '0')}`;
    const periodName = `(${startDate.getDate()}-${endDate.getDate()} ${startDate.toLocaleDateString('ru-RU', { month: 'long' })} ${startDate.getFullYear()})`;
    
    periods.push({
      id: periodId,
      name: periodName,
      startDate: formatDateLocal(startDate),
      endDate: formatDateLocal(endDate),
      items: [],
      isActive: 1
    });
    
    // Move to next period (skip 2 days)
    currentDate.setDate(currentDate.getDate() + 2);
  }
  
  return { sides: defaultSides, periods };
}

// Get SPB period for a given date
function getSpbPeriodForDate(dateStr) {
  const menuData = readSpbMenuData();
  // Compare date strings directly to avoid timezone issues
  // Format: YYYY-MM-DD
  for (const period of menuData.periods) {
    if (dateStr >= period.startDate && dateStr <= period.endDate) {
      return period;
    }
  }
  return null;
}

// Existing default menu initialization
const initializeDefaultData = () => {
  if (!fs.existsSync(MENU_FILE)) {
    const defaultMenu = {
      items: [
        // Seed with a few example dishes so the app works out of the box
        { id: 'salad_ham', name: 'Салат ветчинный', price: 150, category: 'Салаты', composition: 'ветчина, огурцы, сыр, капуста, зелень, майонез', garnishGrams: 140, isActive: true },
        { id: 'soup_solyanka_meat', name: 'Солянка', price: 250, category: 'Горячее', composition: 'мясо, колбаски, огурцы, маслины, томаты, сметана, лимон', garnishGrams: 250, isActive: true },
        { id: 'single_salmon_roll', name: 'Ролл с семгой', price: 350, category: 'Одно блюдо', protein: 15.8, carbs: 45.2, fats: 8.3, garnishGrams: 250, isActive: true }
      ],
      sides: [
        { id: 'no_garnish', name: 'Без гарнира' },
        { id: 'grilled_vegetables', name: 'Овощи гриль' },
        { id: 'rice_with_vegetables', name: 'Рис с овощами' },
        { id: 'boiled_rice', name: 'Рис отварной' },
        { id: 'mashed_potatoes', name: 'Картофельное пюре' },
        { id: 'baked_potatoes', name: 'Запеченный картофель' },
        { id: 'steamed_vegetables', name: 'Овощи на пару' },
        { id: 'bulgur', name: 'Булгур' },
        { id: 'grechka', name: 'Гречка' },
        { id: 'spaghetti', name: 'Спагетти' },
        { id: 'ptitim', name: 'Паста пти-тим' },
        { id: 'poppy_seeds', name: 'Мак' },
        { id: 'apple', name: 'Яблоко' },
      ]
    };
    fs.writeFileSync(MENU_FILE, JSON.stringify(defaultMenu, null, 2));
  }

  if (!fs.existsSync(CONFIG_FILE)) {
    const defaultConfig = {
      categories: [
        {
          id: 'Салаты',
          name: 'Салаты',
          dishIds: ['salad_ham']
        },
        {
          id: 'Горячее',
          name: 'Горячее',
          dishIds: ['soup_solyanka_meat']
        },
        {
          id: 'Одно блюдо',
          name: 'Одно блюдо',
          dishIds: ['single_salmon_roll']
        }
      ],
      lastUpdated: new Date().toISOString()
    };
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(defaultConfig, null, 2));
  }

  if (!fs.existsSync(ORDERS_FILE)) {
    fs.writeFileSync(ORDERS_FILE, JSON.stringify([], null, 2));
  }
  
  // Initialize SPB period-based menu
  const spbMenuFile = path.join(DATA_DIR, 'menu_spb.json');
  if (!fs.existsSync(spbMenuFile)) {
    const defaultSpbMenu = generateSpbDefaultMenu();
    fs.writeFileSync(spbMenuFile, JSON.stringify(defaultSpbMenu, null, 2));
  }
};

// Helpers for per-city storage
function toSafeSegment(value) {
  if (!value) return 'default';
  return String(value).toLowerCase().replace(/[^a-zа-я0-9]/gi, '_');
}

function getMenuFileByCity(city) {
  const safeCity = toSafeSegment(city);
  return path.join(DATA_DIR, `menu_${safeCity}.json`);
}

function getConfigFileByCity(city) {
  const safeCity = toSafeSegment(city);
  return path.join(DATA_DIR, `config_${safeCity}.json`);
}

function getDisabledDatesFile(city) {
  const safeCity = toSafeSegment(city);
  return path.join(DATA_DIR, `disabled_dates_${safeCity}.json`);
}

function getOrdersFile(city, address) {
  const safeCity = toSafeSegment(city);
  const safeAddr = (!address || address === 'office') ? 'office' : toSafeSegment(address);
  return path.join(DATA_DIR, `orders_${safeCity}_${safeAddr}.json`);
}

// Helper to read orders from file by address
function readOrders(address, city) {
  const file = getOrdersFile(city, address);
  if (!fs.existsSync(file)) return [];
  const data = fs.readFileSync(file, 'utf-8');
  try {
    return JSON.parse(data);
  } catch {
    return [];
  }
}

// Helper to write orders to file by address
function writeOrders(orders, address, city) {
  const file = getOrdersFile(city, address);
  fs.writeFileSync(file, JSON.stringify(orders, null, 2));
}

function withoutCancellationTokenHash(order) {
  const publicOrder = { ...order };
  delete publicOrder.cancellationTokenHash;
  return publicOrder;
}

// Helper to read menu data
function readMenuData(city) {
  const file = city ? getMenuFileByCity(city) : MENU_FILE;
  if (!fs.existsSync(file)) {
    if (city && fs.existsSync(MENU_FILE)) {
      fs.copyFileSync(MENU_FILE, file);
    } else {
      initializeDefaultData();
    }
  }
  const data = fs.readFileSync(file, 'utf-8');
  try {
    return JSON.parse(data);
  } catch {
    return { items: [], sides: [] };
  }
}

// Helper to write menu data
function writeMenuData(menuData, city) {
  const file = city ? getMenuFileByCity(city) : MENU_FILE;
  fs.writeFileSync(file, JSON.stringify(menuData, null, 2));
}

// Helper to read config data
function readConfigData(city) {
  const file = city ? getConfigFileByCity(city) : CONFIG_FILE;
  if (!fs.existsSync(file)) {
    if (city && fs.existsSync(CONFIG_FILE)) {
      fs.copyFileSync(CONFIG_FILE, file);
    } else {
      initializeDefaultData();
    }
  }
  const data = fs.readFileSync(file, 'utf-8');
  try {
    return JSON.parse(data);
  } catch {
    return { categories: [], lastUpdated: new Date().toISOString() };
  }
}

// Helper to write config data
function writeConfigData(configData, city) {
  const file = city ? getConfigFileByCity(city) : CONFIG_FILE;
  fs.writeFileSync(file, JSON.stringify(configData, null, 2));
}

// Helper to read disabled dates range
function readDisabledDates(city) {
  const file = city ? getDisabledDatesFile(city) : DISABLED_DATES_FILE;
  if (!fs.existsSync(file)) {
    return null;
  }
  const data = fs.readFileSync(file, 'utf-8');
  try {
    const range = JSON.parse(data);
    return range && range.startDate && range.endDate ? range : null;
  } catch {
    return null;
  }
}

// Helper to write disabled dates range
function writeDisabledDates(range, city) {
  const file = city ? getDisabledDatesFile(city) : DISABLED_DATES_FILE;
  fs.writeFileSync(file, JSON.stringify(range, null, 2));
}

// Initialize default data on startup
initializeDefaultData();

// Initialize Omsk SQLite database
let omskDbReady = false;
try {
  initOmskDatabase();
  omskDbReady = true;
  console.log('Omsk SQLite database ready');
} catch (error) {
  console.error('Failed to initialize Omsk SQLite database:', error);
}

// API Routes for Omsk (using SQLite)
app.get('/api/omsk/orders/:date', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { address } = req.query;
  const { date } = req.params;
  try {
    const orders = getOrdersByDate(date, address || 'office');
    if (address === 'all') {
      const labels = omskAddressLabels();
      return res.json(orders.map(order => ({ ...order, addressLabel: labels[order.address] || order.address })));
    }
    res.json(orders);
  } catch (error) {
    console.error('Error fetching Omsk orders:', error);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// API endpoint to get user's most recent order
app.get('/api/omsk/orders/last', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  
  const { employeeName, department } = req.query;
  
  if (!employeeName || !department) {
    return res.status(400).json({ error: 'Employee name and department are required' });
  }
  
  try {
    // Get the most recent order for this user
    const stmt = omskDb.prepare(`
      SELECT * FROM omsk_orders 
      WHERE employeeName = ? AND department = ? 
      ORDER BY timestamp DESC 
      LIMIT 1
    `);
    
    const order = stmt.get(employeeName, department);
    
    if (!order) {
      return res.json(null);
    }
    
    // Parse the items JSON if it's a string
    let items = order.items;
    if (typeof items === 'string') {
      try {
        items = JSON.parse(items);
      } catch (e) {
        console.error('Error parsing order items:', e);
        return res.json(null);
      }
    }
    
    if (!validItems(items)) return res.json(null);
    res.json({
      id: order.id,
      employeeName: order.employeeName,
      department: order.department,
      orderDate: order.orderDate,
      items: items,
      address: order.address,
      timestamp: order.timestamp,
      totalPrice: order.totalPrice
    });
    
  } catch (error) {
    console.error('Error fetching last order:', error);
    res.status(500).json({ error: 'Failed to fetch last order' });
  }
});

// New endpoint for date range orders (for Excel export)
app.get('/api/omsk/orders-range', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { startDate, endDate, address } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json({ error: 'startDate and endDate are required' });
  }
  try {
    const addressParam = address ? String(address) : 'all';
    const orders = getOrdersByDateRange(String(startDate), String(endDate), addressParam);
    res.json(orders);
  } catch (error) {
    console.error('Error fetching Omsk orders range:', error);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
});

// Excel export endpoint
function resolveGarnishSauceNames(item, garnishes, sauces) {
  const garnishItem = item.garnish
    ? garnishes.find((g) => g.id === item.garnish || g.name === item.garnish)
    : null;
  const sauceItem = item.sauce
    ? sauces.find((s) => s.id === item.sauce || s.name === item.sauce)
    : null;
  const garnishName = item.garnish ? (garnishItem?.name || item.garnishName || item.garnish) : '';
  const sauceName = item.sauce ? (sauceItem?.name || item.sauceName || item.sauce) : '';
  return { garnishName, sauceName };
}

/** Update dish/garnish/sauce count maps; combine garnish+hot when garnishInSameBox. */
function addItemToExportSummaries(item, garnishes, sauces, dishSummary, garnishSummary, sauceSummary) {
  const { garnishName, sauceName } = resolveGarnishSauceNames(item, garnishes, sauces);
  const shouldCombine = item.garnishInSameBox && garnishName;

  const dishKey = shouldCombine ? `${garnishName} + ${item.dishName}` : item.dishName;
  dishSummary[dishKey] = (dishSummary[dishKey] || 0) + 1;

  if (garnishName && !item.garnishInSameBox) {
    garnishSummary[garnishName] = (garnishSummary[garnishName] || 0) + 1;
  }

  if (sauceName) {
    sauceSummary[sauceName] = (sauceSummary[sauceName] || 0) + 1;
  }
}

app.get('/api/omsk/export/excel', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  
  const { startDate, endDate, address } = req.query;
  
  if (!startDate || !endDate) {
    return res.status(400).json({ error: 'Start date and end date are required' });
  }
  
  try {
    // Get garnishes and sauces for name lookup
    const garnishes = getGarnishesAdmin();
    const sauces = getSaucesAdmin();

    // Include hidden versions so previous orders retain their menu prices.
    const weekMenuItems = omskDb.prepare('SELECT id, price FROM week_menu_items').all();
    const veganItemsAll = getVeganItemsAdmin();
    const otherItemsAll = getOtherItemsAdmin();
    const priceMaps = {
      week: {},
      vegan: {},
      other: {},
    };
    weekMenuItems.forEach(d => { priceMaps.week[d.id] = d.price; });
    veganItemsAll.forEach(d => { priceMaps.vegan[d.id] = d.price; });
    otherItemsAll.forEach(d => { priceMaps.other[d.id] = d.price; });

    const addressMap = omskAddressLabels();

    let orders;
    try {
      orders = getOrdersByDateRange(startDate, endDate, address || 'all');
    } catch (dbError) {
      console.error('Database error in getOrdersByDateRange:', dbError);
      return res.status(500).json({ error: 'Failed to fetch orders from database' });
    }
    
    const originalCount = orders.length;
    orders = orders.filter(order => validOrder(order) && order.items.length);
    const skippedOrders = originalCount - orders.length;
    for (const order of orders) {
      order.totalPrice = computeCurrentOrderTotal(order, priceMaps);
    }
    
    // Group orders by date
    const ordersByDate = Object.create(null);
    orders.forEach(order => {
      if (!ordersByDate[order.orderDate]) {
        ordersByDate[order.orderDate] = [];
      }
      ordersByDate[order.orderDate].push(order);
    });
    
    // Create workbook
    const workbook = XLSX.utils.book_new();
    
    // For each date, create a sheet
    Object.keys(ordersByDate).sort().forEach(date => {
      const dayOrders = ordersByDate[date];
      
      // Group orders by address
      const ordersByAddress = Object.create(null);
      dayOrders.forEach(order => {
        const addr = order.address || 'unknown';
        if (!ordersByAddress[addr]) {
          ordersByAddress[addr] = [];
        }
        ordersByAddress[addr].push(order);
      });
      
      const excelData = [];
      
      // Process each address
      Object.keys(ordersByAddress).sort().forEach(addr => {
        const addressOrders = ordersByAddress[addr];
        
        // Add address header
        const addressName = addressMap[addr] || addr;
        excelData.push([addressName]);
        
        // Check if this is an office address that needs department grouping
        const isOfficeAddress = addr === 'office' || addr === 'office_10' || addr === 'office_14' || addr === 'office_5';
        
        if (isOfficeAddress) {
          // Group orders by department for office addresses
          const ordersByDepartment = Object.create(null);
          addressOrders.forEach(order => {
            const dept = order.department || 'Без отдела';
            if (!ordersByDepartment[dept]) {
              ordersByDepartment[dept] = [];
            }
            ordersByDepartment[dept].push(order);
          });
          
          // Process each department
          Object.keys(ordersByDepartment).sort().forEach(dept => {
            const deptOrders = ordersByDepartment[dept];
            
            // Add department header
            excelData.push([dept]);
            
            // Track all items for department summary
            const dishSummary = Object.create(null);
            const garnishSummary = Object.create(null);
            const sauceSummary = Object.create(null);
            let deptTotal = 0;
            
            deptOrders.forEach(order => {
              deptTotal = sumPrices(deptTotal, order.totalPrice);
              
              if (!order.items || !Array.isArray(order.items)) return;
              
              order.items.forEach((item) => {
                addItemToExportSummaries(item, garnishes, sauces, dishSummary, garnishSummary, sauceSummary);
              });
            });
            
            // Add summary section for department
            excelData.push(['Итого:']);
            
            // Add dishes summary
            Object.keys(dishSummary).sort().forEach(dishName => {
              excelData.push([dishName, '', '', dishSummary[dishName]]);
            });
            
            // Add garnishes summary
            Object.keys(garnishSummary).sort().forEach(garnishName => {
              excelData.push(['', garnishName, '', garnishSummary[garnishName]]);
            });
            
            // Add sauces summary
            Object.keys(sauceSummary).sort().forEach(sauceName => {
              excelData.push(['', '', sauceName, sauceSummary[sauceName]]);
            });
            
            // Add department total
            excelData.push(['', '', '', 'Итого:', deptTotal]);
            excelData.push([]); // Empty row
          });
        } else {
          // Non-office addresses - simplified format
          // Track all items for summary
          const dishSummary = Object.create(null);
          const garnishSummary = Object.create(null);
          const sauceSummary = Object.create(null);
          
          let addressTotal = 0;
          
          // Process all orders to collect summaries
          addressOrders.forEach(order => {
            addressTotal = sumPrices(addressTotal, order.totalPrice);
            
            if (!order.items || !Array.isArray(order.items)) return;
            
            order.items.forEach((item) => {
              addItemToExportSummaries(item, garnishes, sauces, dishSummary, garnishSummary, sauceSummary);
            });
          });
          
          // Add summary section for address
          excelData.push(['Итого:']);
          
          // Add dishes summary
          Object.keys(dishSummary).sort().forEach(dishName => {
            excelData.push([dishName, '', '', dishSummary[dishName]]);
          });
          
          // Add garnishes summary
          Object.keys(garnishSummary).sort().forEach(garnishName => {
            excelData.push(['', garnishName, '', garnishSummary[garnishName]]);
          });
          
          // Add sauces summary
          Object.keys(sauceSummary).sort().forEach(sauceName => {
            excelData.push(['', '', sauceName, sauceSummary[sauceName]]);
          });
          
          // Add address total
          excelData.push(['', '', '', 'Итого:', addressTotal]);
          excelData.push([]); // Empty row
        }
      });
      
      // Day totals — same combine rules as per-address summaries (garnishInSameBox)
      const dayDishSummary = Object.create(null);
      const dayGarnishSummary = Object.create(null);
      const daySauceSummary = Object.create(null);
      
      dayOrders.forEach(order => {
        if (!order.items || !Array.isArray(order.items)) return;
        order.items.forEach((item) => {
          addItemToExportSummaries(item, garnishes, sauces, dayDishSummary, dayGarnishSummary, daySauceSummary);
        });
      });
      
      // Add totals for the day
      excelData.push(['Итого по блюдам за день']);
      excelData.push(['Итого:']);
      
      // Add dishes
      Object.keys(dayDishSummary).sort().forEach(dishName => {
        excelData.push([dishName, '', '', dayDishSummary[dishName]]);
      });
      
      // Add garnishes
      Object.keys(dayGarnishSummary).sort().forEach(garnishName => {
        excelData.push(['', garnishName, '', dayGarnishSummary[garnishName]]);
      });
      
      // Add sauces
      Object.keys(daySauceSummary).sort().forEach(sauceName => {
        excelData.push(['', '', sauceName, daySauceSummary[sauceName]]);
      });
      
      // Create worksheet
      const sheetName = date.replace(/-/g, '').slice(2);
      const worksheet = XLSX.utils.aoa_to_sheet(excelData);
      worksheet['!cols'] = [{ wch: 25 }, { wch: 20 }, { wch: 20 }, { wch: 8 }, { wch: 10 }, { wch: 10 }];
      XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    });
    
    // Create summary sheet with daily totals by address
    const summaryData = [['Наименование']];
    const allDates = Object.keys(ordersByDate).sort();
    allDates.forEach(date => summaryData[0].push(date));
    summaryData[0].push('ИТОГО');

    const addressDailyTotals = Object.create(null); // { address: { date: total, date: total, ... }, ... }
    const addressGrandTotals = Object.create(null); // { address: grandTotal, ... }
    const dailyGrandTotals = Object.create(null); // { date: total, ... }
    let overallGrandTotal = 0;

    // Initialize dailyGrandTotals
    allDates.forEach(date => dailyGrandTotals[date] = 0);

    // Populate addressDailyTotals and addressGrandTotals
    orders.forEach(order => {
      const addr = order.address || 'unknown';
      const orderDate = order.orderDate;
      const totalPrice = order.totalPrice;

      if (!addressDailyTotals[addr]) {
        addressDailyTotals[addr] = Object.create(null);
        allDates.forEach(date => addressDailyTotals[addr][date] = 0);
      }
      addressDailyTotals[addr][orderDate] = sumPrices(addressDailyTotals[addr][orderDate], totalPrice);

      addressGrandTotals[addr] = sumPrices(addressGrandTotals[addr] || 0, totalPrice);
      dailyGrandTotals[orderDate] = sumPrices(dailyGrandTotals[orderDate], totalPrice);
      overallGrandTotal = sumPrices(overallGrandTotal, totalPrice);
    });

    // Add address rows to summaryData
    Object.keys(addressDailyTotals).sort().forEach(addr => {
      const addressName = addressMap[addr] || addr;
      const row = [addressName];
      allDates.forEach(date => row.push(addressDailyTotals[addr][date]));
      row.push(addressGrandTotals[addr]);
      summaryData.push(row);
    });

    // Add "ИТОГО ПО ДНЯМ" row
    const dailyTotalRow = ['ИТОГО ПО ДНЯМ'];
    allDates.forEach(date => dailyTotalRow.push(dailyGrandTotals[date]));
    dailyTotalRow.push(overallGrandTotal);
    summaryData.push(dailyTotalRow);

    // Create summary worksheet
    if (skippedOrders) summaryData.push(['Пропущено некорректных заказов', skippedOrders]);
    const summaryWorksheet = XLSX.utils.aoa_to_sheet(summaryData);
    const summaryCols = [{ wch: 25 }]; // Width for 'Наименование' column
    for (let i = 0; i < allDates.length + 1; i++) { // +1 for 'ИТОГО' column
      summaryCols.push({ wch: 15 }); // Width for date and total columns
    }
    summaryWorksheet['!cols'] = summaryCols;
    XLSX.utils.book_append_sheet(workbook, summaryWorksheet, 'Сводка');
    
    // Send Excel file
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=omsk_orders_${startDate}_${endDate}.xlsx`);
    res.send(buffer);
    
  } catch (error) {
    console.error('Export failed:', error);
    res.status(500).json({ error: 'Export failed' });
  }
});

const builtInCafes = CITY_ADDRESSES.omsk.filter(address => address.id !== 'office');
function getOmskCafes() {
  return [...builtInCafes, ...getCustomCafes()];
}

// Reports and order history also need the names of disabled locations.
function omskAddressLabels() {
  return {
    ...Object.fromEntries(getOmskCafes().map(cafe => [cafe.id, cafe.label])),
    ...OMSK_OFFICE_ADDRESSES,
    'coffee-shop': 'Кофейня',
  };
}

const cafeKey = id => `cafe_disabled:${id}`;
const isCafeEnabled = id => getSetting(cafeKey(id)) !== '1';
const unavailableAddress = { code: 'ADDRESS_DISABLED', error: 'Кофейня недоступна для заказа. Выберите другой адрес.' };

function isOmskAddressAvailable(address) {
  return Object.hasOwn(OMSK_OFFICE_ADDRESSES, address)
    || (getOmskCafes().some(cafe => cafe.id === address) && isCafeEnabled(address));
}

app.get('/api/omsk/cafes', (req, res) => {
  if (!omskDbReady) return res.sendStatus(503);
  const disabled = getDisabledCafeKeys();
  res.set('Cache-Control', 'no-store').json(getOmskCafes().filter(cafe => !disabled.has(cafeKey(cafe.id))));
});

app.get('/api/omsk/admin/cafes', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) return res.sendStatus(503);
  const disabled = getDisabledCafeKeys();
  res.set('Cache-Control', 'no-store').json(getOmskCafes().map(cafe => ({ ...cafe, enabled: !disabled.has(cafeKey(cafe.id)) })));
});

app.post('/api/omsk/admin/cafes', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) return res.sendStatus(503);
  const input = req.body?.label;
  const label = typeof input === 'string' ? input.normalize('NFC').trim().replace(/\s+/gu, ' ') : '';
  if (!label || label.length > 100 || /[\p{Cc}\p{Cf}]/u.test(label)) {
    return res.status(400).json({ error: 'Введите название кофейни длиной от 1 до 100 символов.' });
  }
  const normalized = label.toLowerCase();
  const reserved = [...builtInCafes.map(cafe => cafe.label), ...Object.values(OMSK_OFFICE_ADDRESSES)];
  const cafe = reserved.some(name => name.toLowerCase() === normalized) ? null : insertCafe(label, normalized);
  if (!cafe) {
    return res.status(409).json({ error: 'Такой адрес уже есть. Проверьте также скрытые кофейни.' });
  }
  res.status(201).json({ ...cafe, enabled: true });
});

app.patch('/api/omsk/admin/cafes/:id', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) return res.sendStatus(503);
  const cafe = getOmskCafes().find(item => item.id === req.params.id);
  if (!cafe) return res.status(404).json({ error: 'Кофейня не найдена.' });
  const enabled = req.body?.enabled;
  if (typeof enabled !== 'boolean') return res.status(400).json({ error: 'Укажите доступность кофейни.' });
  setSetting(cafeKey(cafe.id), enabled ? '0' : '1');
  res.json({ ...cafe, enabled });
});

// Check if user can order today
app.get('/api/omsk/can-order', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  
  const { employeeName, department, orderDate, address } = req.query;
  
  if (!employeeName || !department || !orderDate || !address) {
    return res.status(400).json({ error: 'Missing required parameters' });
  }
  
  try {
    if (!isOmskAddressAvailable(address)) return res.json({ canOrder: false, ...unavailableAddress });
    // Normalize office addresses for duplicate check
    const normalizedAddress = (address === 'office_10' || address === 'office_14') ? 'office' : address;
    const hasOrderedToday = hasUserOrderedToday(employeeName, department, orderDate, normalizedAddress);
    res.json({ canOrder: !hasOrderedToday });
  } catch (error) {
    console.error('Error checking if user can order:', error);
    res.status(500).json({ error: 'Failed to check order status' });
  }
});

function priceOmskOrder(requested) {
  const weekly = getMenuItems();
  const dishes = new Map([
    ['hot', weekly], ['salad', weekly], ['soup', weekly], ['broth', weekly],
    ['vegan', getVeganItems()], ['other', getOtherItems()], ['pastry', getPastries()],
  ]);
  const garnishes = getGarnishes();
  const sauces = getSauces();
  const stale = { error: 'Меню изменилось. Обновите страницу и выберите блюда заново.' };
  const items = [];
  const selected = new Set();
  for (const item of requested) {
    const category = item?.category;
    const section = dishes.get(category);
    const dish = section?.find(d => d.id === item.dishId);
    if (!dish || (section === weekly && dish.category !== category)) return stale;
    const slot = category === 'broth' ? 'soup' : category;
    if (selected.has(slot)) return { error: 'Выберите одно блюдо в каждом разделе.' };
    selected.add(slot);
    const { protein, carbs, fats, grams, calories } = dish;
    const priced = { dishId: dish.id, category, dishName: dish.name,
      composition: dish.composition ?? '', price: omskDishPrice(dish, category) };
    for (const [field, value] of Object.entries({ protein, carbs, fats, grams, calories })) {
      if (item[field] != null && value != null) priced[field] = value;
    }
    if (item.garnish) {
      const garnish = garnishes.find(g => g.id === item.garnish);
      if (!garnish || category !== 'hot' || dish.noGarnish) return stale;
      Object.assign(priced, { garnish: garnish.id, garnishName: garnish.name,
        garnishInSameBox: item.garnishInSameBox === true, garnishComposition: garnish.composition,
        garnishGrams: garnish.grams, garnishCalories: garnish.calories });
    }
    if (item.sauce) {
      const sauce = sauces.find(s => s.id === item.sauce);
      if (!sauce || !['hot', 'vegan', 'other'].includes(category)) return stale;
      Object.assign(priced, { sauce: sauce.id, sauceName: sauce.name, sauceComposition: sauce.composition,
        sauceGrams: sauce.grams, sauceCalories: sauce.calories });
    }
    items.push(priced);
  }
  if (selected.has('pastry') && !selected.has('soup')) return { error: 'Выпечка доступна с супом или бульоном.' };
  const totalPrice = sumPrices(...items.map(item => item.price));
  if (totalPrice > MAX_ORDER_PRICE) return { error: 'Превышен лимит заказа. Измените набор блюд.' };
  return { items, totalPrice };
}

app.post('/api/omsk/orders', express.json(), (req, res) => {
  const clientIp = req.ip;
  
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { employeeName, department, orderDate, items: requested, address, floor } = req.body ?? {};
  
  if (!validOrder(req.body) || !requested.length || typeof address !== 'string') {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  if (!isOmskAddressAvailable(address)) return res.status(409).json(unavailableAddress);

  // Check if user already ordered today
  const normalizedAddress = (address === 'office_10' || address === 'office_14') ? 'office' : address;
  const hasOrderedToday = hasUserOrderedToday(employeeName, department, orderDate, normalizedAddress);
  if (hasOrderedToday) {
    return res.status(409).json({ error: 'Вы уже сделали заказ на этот день' });
  }

  // Check if order date is disabled
  const disabledRanges = getDisabledDates();
  if (disabledRanges && Array.isArray(disabledRanges)) {
    const matchingRange = disabledRanges.find(range => 
      orderDate >= range.startDate && orderDate <= range.endDate
    );
    if (matchingRange) {
      return res.status(400).json({ error: matchingRange.message || 'Заказы на эту дату заблокированы' });
    }
  }

  try {
    const { items, totalPrice, error } = priceOmskOrder(requested);
    if (error) return res.status(400).json({ error });
    const cancellation = createOrderDeletionToken();
    const newOrder = {
      id: `order-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      employeeName,
      department: department || '',
      orderDate,
      items,
      address,
      city: 'omsk',
      timestamp: new Date().toISOString(),
      totalPrice,
      cancellationTokenHash: cancellation.tokenHash,
      floor: floor || ''
    };
    createOrder(newOrder);
    
    // Log the order creation with IP
    addOrderLog(newOrder.id, 'created', employeeName, department, JSON.stringify(items), clientIp);
    
    res.status(201).json({ ...withoutCancellationTokenHash(newOrder), cancellationToken: cancellation.token });
  } catch (error) {
    console.error('Error creating Omsk order:', error);
    res.status(500).json({ error: 'Failed to create order' });
  }
});

app.delete('/api/omsk/orders/:id', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { id } = req.params;
  const clientIp = req.ip;
  try {
    // Get order details before deletion for logging
    const orderStmt = omskDb.prepare('SELECT employeeName, department, items, cancellationTokenHash FROM orders WHERE id = ?');
    const order = orderStmt.get(id);

    const isAdmin = adminAuth.hasSession(req, 'omsk');
    const cancellationToken = req.headers['x-order-cancellation-token'];
    if (!isAdmin && (!order || !matchesOrderDeletionToken(cancellationToken, order.cancellationTokenHash))) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    if (!order) return res.status(404).json({ error: 'Order not found' });
    
    deleteOrder(id);
    
    // Log the deletion with IP
    addOrderLog(id, 'deleted', order?.employeeName, order?.department, order?.items, clientIp);
    
    res.status(204).end();
  } catch (error) {
    console.error('Error deleting Omsk order:', error);
    res.status(500).json({ error: 'Failed to delete order' });
  }
});

// Get order logs
app.get('/api/omsk/order-logs', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { startDate, endDate, limit } = req.query;
  try {
    let logs;
    if (startDate && endDate) {
      logs = getOrderLogsByDate(startDate, endDate);
    } else {
      logs = getOrderLogs(limit ? parseInt(limit) : 100);
    }
    res.json(logs);
  } catch (error) {
    console.error('Error fetching order logs:', error);
    res.status(500).json({ error: 'Failed to fetch order logs' });
  }
});

// Omsk Admin API - Dishes
// Public endpoint - reading dishes is allowed without auth (for order form - filtered)
app.get('/api/omsk/dishes', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const items = getMenuItems();
    res.json(items);
  } catch (error) {
    console.error('Error fetching dishes:', error);
    res.status(500).json({ error: 'Failed to fetch dishes' });
  }
});

// Admin endpoint - returns ALL dishes including hidden ones
app.get('/api/omsk/admin/dishes', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const items = getMenuItemsAdmin();
    res.json(items);
  } catch (error) {
    console.error('Error fetching dishes (admin):', error);
    res.status(500).json({ error: 'Failed to fetch dishes' });
  }
});

app.post('/api/omsk/dishes', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { name, category, price, weekNumber, composition, protein, carbs, fats, grams, calories, isVegan, isVegetarian, noGarnish } = req.body;
  if (!name || !category) {
    return res.status(400).json({ error: 'name and category are required' });
  }
  // Validate price
  if (price !== undefined && (typeof price !== 'number' || price < 0 || price > 10000)) {
    return res.status(400).json({ error: 'Invalid price value' });
  }
  // Validate weekNumber
  if (weekNumber !== undefined && (typeof weekNumber !== 'number' || weekNumber < 1 || weekNumber > 5)) {
    return res.status(400).json({ error: 'Invalid weekNumber (must be 1-5)' });
  }
  try {
    const activeWeek = getActiveWeek();
    if (!activeWeek) return res.status(409).json({ error: 'Нет активного меню.' });
    const newDish = {
      id: `dish-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      name,
      category,
      price: price || 0,
      weekNumber: activeWeek.weekNumber,
      composition: composition || null,
      protein: protein !== undefined && protein !== '' ? parseFloat(protein) : null,
      carbs: carbs !== undefined && carbs !== '' ? parseFloat(carbs) : null,
      fats: fats !== undefined && fats !== '' ? parseFloat(fats) : null,
      grams: grams !== undefined && grams !== '' ? parseInt(grams) : null,
      calories: calories !== undefined && calories !== '' ? parseInt(calories) : null,
      isVegan: isVegan || false,
      isVegetarian: isVegetarian || false,
      isActive: true,
      noGarnish: req.body.noGarnish || false
    };
    const items = getMenuItemsAdmin();
    items.push(newDish);
    updateMenuItems(items);
    res.status(201).json(newDish);
  } catch (error) {
    console.error('Error creating dish:', error);
    res.status(500).json({ error: 'Failed to create dish' });
  }
});

app.patch('/api/omsk/dishes/:id', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { id } = req.params;
  const updates = req.body;
  try {
    const items = getMenuItemsAdmin();
    const index = items.findIndex((item) => item.id === id);
    if (index === -1) {
      return res.status(404).json({ error: 'Dish not found' });
    }
    items[index] = { ...items[index], ...updates };
    updateMenuItems(items);
    res.json(items[index]);
  } catch (error) {
    console.error('Error updating dish:', error);
    res.status(500).json({ error: 'Failed to update dish' });
  }
});

app.delete('/api/omsk/dishes/:id', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { id } = req.params;
  try {
    const items = getMenuItemsAdmin();
    const filtered = items.filter((item) => item.id !== id);
    updateMenuItems(filtered);
    res.status(204).end();
  } catch (error) {
    console.error('Error deleting dish:', error);
    res.status(500).json({ error: 'Failed to delete dish' });
  }
});

app.get('/api/omsk/menu/items', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const items = getMenuItems();
    res.json(items);
  } catch (error) {
    console.error('Error fetching Omsk menu items:', error);
    res.status(500).json({ error: 'Failed to fetch menu items' });
  }
});

app.get('/api/omsk/menu/sides', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const sides = getMenuSides();
    res.json(sides);
  } catch (error) {
    console.error('Error fetching Omsk menu sides:', error);
    res.status(500).json({ error: 'Failed to fetch menu sides' });
  }
});

app.put('/api/omsk/menu/items', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const payload = req.body;
  const items = Array.isArray(payload) ? payload : payload?.items;
  if (!Array.isArray(items)) {
    return res.status(400).json({ error: 'Items must be an array' });
  }
  try {
    const result = updateMenuItems(items);
    res.json(result);
  } catch (error) {
    console.error('Error updating Omsk menu items:', error);
    res.status(500).json({ error: 'Failed to update menu items' });
  }
});

app.get('/api/omsk/menu/config', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const config = getMenuConfig();
    res.json(config);
  } catch (error) {
    console.error('Error fetching Omsk menu config:', error);
    res.status(500).json({ error: 'Failed to fetch menu config' });
  }
});

app.put('/api/omsk/menu/config', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const config = req.body;
  if (!config.categories || !Array.isArray(config.categories)) {
    return res.status(400).json({ error: 'Config must have categories array' });
  }
  try {
    const result = updateMenuConfig(config);
    res.json(result);
  } catch (error) {
    console.error('Error updating Omsk menu config:', error);
    res.status(500).json({ error: 'Failed to update menu config' });
  }
});

app.get('/api/omsk/disabled-dates', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const range = getDisabledDates();
    res.json(range);
  } catch (error) {
    console.error('Error fetching Omsk disabled dates:', error);
    res.status(500).json({ error: 'Failed to fetch disabled dates' });
  }
});

app.put('/api/omsk/disabled-dates', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const range = req.body;
  if (range && (typeof range !== 'object' || !range.startDate || !range.endDate || !range.message)) {
    return res.status(400).json({ error: 'Invalid range format' });
  }
  try {
    const result = setDisabledDates(range);
    res.json(result);
  } catch (error) {
    console.error('Error updating Omsk disabled dates:', error);
    res.status(500).json({ error: 'Failed to update disabled dates' });
  }
});

// Add POST endpoint for adding new disabled date ranges
app.post('/api/omsk/disabled-dates', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const range = req.body;
  if (!range || !range.startDate || !range.endDate) {
    return res.status(400).json({ error: 'Start date and end date are required' });
  }
  try {
    const result = addDisabledDateRange(range);
    if (result.success) {
      res.json({ success: true, ranges: getDisabledDates() });
    } else {
      res.status(500).json(result);
    }
  } catch (error) {
    console.error('Error adding disabled date range:', error);
    res.status(500).json({ error: 'Failed to add disabled date range' });
  }
});

// DELETE endpoint for removing specific disabled date range
app.delete('/api/omsk/disabled-dates/:id', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { id } = req.params;
  try {
    const result = removeDisabledDateRange(id);
    if (result.success) {
      res.json({ success: true, ranges: getDisabledDates() });
    } else {
      res.status(500).json(result);
    }
  } catch (error) {
    console.error('Error removing disabled date range:', error);
    res.status(500).json({ error: 'Failed to remove disabled date range' });
  }
});

// PUT endpoint for updating specific disabled date range
app.put('/api/omsk/disabled-dates/:id', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { id } = req.params;
  const updatedRange = req.body;
  try {
    const result = updateDisabledDateRange(id, updatedRange);
    if (result.success) {
      res.json({ success: true, ranges: getDisabledDates() });
    } else {
      res.status(500).json(result);
    }
  } catch (error) {
    console.error('Error updating disabled date range:', error);
    res.status(500).json({ error: 'Failed to update disabled date range' });
  }
});

app.delete('/api/omsk/disabled-dates', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const result = setDisabledDates(null);
    res.json({ success: true });
  } catch (error) {
    console.error('Error removing disabled dates:', error);
    res.status(500).json({ error: 'Failed to remove disabled dates' });
  }
});

// New Omsk Week-based Menu API
// Public endpoint - reading weeks is allowed without auth
app.get('/api/omsk/weeks', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const weeks = getAllWeeks();
    res.json(weeks);
  } catch (error) {
    console.error('Error fetching weeks:', error);
    res.status(500).json({ error: 'Failed to fetch weeks' });
  }
});

app.get('/api/omsk/active-week', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const week = getActiveWeek();
    res.json(week);
  } catch (error) {
    console.error('Error fetching active week:', error);
    res.status(500).json({ error: 'Failed to fetch active week' });
  }
});

app.put('/api/omsk/active-week', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { weekNumber } = req.body;
  if (!weekNumber) {
    return res.status(400).json({ error: 'weekNumber is required' });
  }
  try {
    const result = setActiveWeek(weekNumber);
    res.json(result);
  } catch (error) {
    console.error('Error setting active week:', error);
    res.status(500).json({ error: 'Failed to set active week' });
  }
});

app.get('/api/omsk/week-menu/:weekNumber', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { weekNumber } = req.params;
  try {
    const items = getWeekMenuItems(parseInt(weekNumber));
    res.json(items);
  } catch (error) {
    console.error('Error fetching week menu:', error);
    res.status(500).json({ error: 'Failed to fetch week menu' });
  }
});

app.put('/api/omsk/week-menu/:weekNumber', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { weekNumber } = req.params;
  const items = req.body;
  try {
    const result = updateWeekMenuItems(parseInt(weekNumber), items);
    res.json(result);
  } catch (error) {
    console.error('Error updating week menu:', error);
    res.status(500).json({ error: 'Failed to update week menu' });
  }
});

// Admin endpoint - returns ALL week menu items including hidden ones
app.get('/api/omsk/admin/week-menu/:weekNumber', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { weekNumber } = req.params;
  try {
    const items = getWeekMenuItemsAdmin(parseInt(weekNumber));
    res.json(items);
  } catch (error) {
    console.error('Error fetching week menu (admin):', error);
    res.status(500).json({ error: 'Failed to fetch week menu' });
  }
});

app.get('/api/omsk/vegan-items', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const items = getVeganItems();
    res.json(items);
  } catch (error) {
    console.error('Error fetching vegan items:', error);
    res.status(500).json({ error: 'Failed to fetch vegan items' });
  }
});

// Admin endpoint - returns ALL vegan items including hidden ones
app.get('/api/omsk/admin/vegan-items', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const items = getVeganItemsAdmin();
    res.json(items);
  } catch (error) {
    console.error('Error fetching vegan items (admin):', error);
    res.status(500).json({ error: 'Failed to fetch vegan items' });
  }
});

app.put('/api/omsk/vegan-items', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const items = req.body;
  try {
    const result = updateVeganItems(items);
    res.json(result);
  } catch (error) {
    console.error('Error updating vegan items:', error);
    res.status(500).json({ error: 'Failed to update vegan items' });
  }
});

// Add individual vegan item endpoints
app.post('/api/omsk/vegan-items', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { name, price, composition, protein, carbs, fats, grams, calories, isVegan, isVegetarian, noGarnish } = req.body;
  if (!name || !price) {
    return res.status(400).json({ error: 'Name and price are required' });
  }
  
  try {
    const newItem = insertVeganItem({
      name,
      price: parseFloat(price),
      composition,
      protein: protein ? parseFloat(protein) : undefined,
      carbs: carbs ? parseFloat(carbs) : undefined,
      fats: fats ? parseFloat(fats) : undefined,
      grams: grams ? parseInt(grams) : undefined,
      calories: calories ? parseInt(calories) : undefined,
      isVegan,
      isVegetarian,
      noGarnish
    });
    res.json(newItem);
  } catch (error) {
    console.error('Error adding vegan item:', error.message);
    console.error('Full error:', error);
    res.status(500).json({ error: 'Failed to add vegan item', details: error.message });
  }
});

app.patch('/api/omsk/vegan-items/:id', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { id } = req.params;
  const { isActive } = req.body;
  
  try {
    const stmt = omskDb.prepare('UPDATE vegan_items SET isActive = ? WHERE id = ?');
    stmt.run(isActive ? 1 : 0, id);
    res.json({ success: true });
  } catch (error) {
    console.error('Error updating vegan item:', error);
    res.status(500).json({ error: 'Failed to update vegan item' });
  }
});

app.delete('/api/omsk/vegan-items/:id', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { id } = req.params;
  
  try {
    const result = deleteVeganItem(id);
    console.log(`Deleted vegan item ${id}, changes: ${result.changes}`);
    res.json({ success: true, changes: result.changes });
  } catch (error) {
    console.error('Error deleting vegan item:', error.message);
    console.error('Full error:', error);
    res.status(500).json({ error: 'Failed to delete vegan item', details: error.message });
  }
});

app.get('/api/omsk/other-items', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const items = getOtherItems();
    res.json(items);
  } catch (error) {
    console.error('Error fetching other items:', error);
    res.status(500).json({ error: 'Failed to fetch other items' });
  }
});

// Admin endpoint - returns ALL other items including hidden ones
app.get('/api/omsk/admin/other-items', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const items = getOtherItemsAdmin();
    res.json(items);
  } catch (error) {
    console.error('Error fetching other items (admin):', error);
    res.status(500).json({ error: 'Failed to fetch other items' });
  }
});

app.put('/api/omsk/other-items', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const items = req.body;
  try {
    const result = updateOtherItems(items);
    res.json(result);
  } catch (error) {
    console.error('Error updating other items:', error);
    res.status(500).json({ error: 'Failed to update other items' });
  }
});

app.get('/api/omsk/garnishes', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const items = getGarnishes();
    res.json(items);
  } catch (error) {
    console.error('Error fetching garnishes:', error);
    res.status(500).json({ error: 'Failed to fetch garnishes' });
  }
});

// Admin endpoint - returns ALL garnishes including hidden ones
app.get('/api/omsk/admin/garnishes', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const items = getGarnishesAdmin();
    res.json(items);
  } catch (error) {
    console.error('Error fetching garnishes (admin):', error);
    res.status(500).json({ error: 'Failed to fetch garnishes' });
  }
});

app.put('/api/omsk/garnishes', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const items = req.body;
  try {
    const result = updateGarnishes(items);
    res.json(result);
  } catch (error) {
    console.error('Error updating garnishes:', error);
    res.status(500).json({ error: 'Failed to update garnishes' });
  }
});

// Add individual garnish endpoints
app.post('/api/omsk/garnishes', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
const { name, grams, calories, composition, isVegan, isVegetarian, protein, carbs, fats } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }
  
  try {
    const id = `garnish_${Date.now()}`;
    const stmt = omskDb.prepare('INSERT INTO garnishes (id, name, composition, grams, calories, isVegan, isVegetarian, protein, carbs, fats) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    stmt.run(id, name, composition || null, grams || 50, calories || 0, isVegan ? 1 : 0, isVegetarian ? 1 : 0, protein || 0, carbs || 0, fats || 0);
    res.json({ id, name, composition, grams: grams || 50, calories: calories || 0, protein: protein || 0, carbs: carbs || 0, fats: fats || 0, isVegan: isVegan || false, isVegetarian: isVegetarian || false, isActive: 1 });
  } catch (error) {
    console.error('Error adding garnish:', error);
    res.status(500).json({ error: 'Failed to add garnish' });
  }
});

app.patch('/api/omsk/garnishes/:id', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { id } = req.params;
  const { isActive } = req.body;
  
  try {
    const stmt = omskDb.prepare('UPDATE garnishes SET isActive = ? WHERE id = ?');
    stmt.run(isActive ? 1 : 0, id);
    res.json({ success: true });
  } catch (error) {
    console.error('Error updating garnish:', error);
    res.status(500).json({ error: 'Failed to update garnish' });
  }
});

app.delete('/api/omsk/garnishes/:id', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { id } = req.params;
  
  try {
    const result = deleteGarnish(id);
    console.log(`Deleted garnish ${id}, changes: ${result.changes}`);
    res.json({ success: true, changes: result.changes });
  } catch (error) {
    console.error('Error deleting garnish:', error.message);
    console.error('Full error:', error);
    res.status(500).json({ error: 'Failed to delete garnish', details: error.message });
  }
});

app.get('/api/omsk/sauces', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const items = getSauces();
    res.json(items);
  } catch (error) {
    console.error('Error fetching sauces:', error);
    res.status(500).json({ error: 'Failed to fetch sauces' });
  }
});

// Admin endpoint - returns ALL sauces including hidden ones
app.get('/api/omsk/admin/sauces', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const items = getSaucesAdmin();
    res.json(items);
  } catch (error) {
    console.error('Error fetching sauces (admin):', error);
    res.status(500).json({ error: 'Failed to fetch sauces' });
  }
});

app.put('/api/omsk/sauces', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const items = req.body;
  try {
    const result = updateSauces(items);
    res.json(result);
  } catch (error) {
    console.error('Error updating sauces:', error);
    res.status(500).json({ error: 'Failed to update sauces' });
  }
});

// Add individual sauce endpoints
app.post('/api/omsk/sauces', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { name, grams, calories, composition, isVegan, isVegetarian, protein, carbs, fats } = req.body;
  if (!name) {
    return res.status(400).json({ error: 'Name is required' });
  }
  
  try {
    const id = `sauce_${Date.now()}`;
    const stmt = omskDb.prepare('INSERT INTO sauces (id, name, composition, grams, calories, protein, carbs, fats, isVegan, isVegetarian) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    stmt.run(id, name, composition || null, grams || 30, calories || 0, protein || 0, carbs || 0, fats || 0, isVegan ? 1 : 0, isVegetarian ? 1 : 0);
    res.json({ id, name, composition, grams: grams || 30, calories: calories || 0, protein: protein || 0, carbs: carbs || 0, fats: fats || 0, isVegan: isVegan || false, isVegetarian: isVegetarian || false, isActive: 1 });
  } catch (error) {
    console.error('Error adding sauce:', error);
    res.status(500).json({ error: 'Failed to add sauce' });
  }
});

app.patch('/api/omsk/sauces/:id', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { id } = req.params;
  const { isActive } = req.body;
  
  try {
    const stmt = omskDb.prepare('UPDATE sauces SET isActive = ? WHERE id = ?');
    stmt.run(isActive ? 1 : 0, id);
    res.json({ success: true });
  } catch (error) {
    console.error('Error updating sauce:', error);
    res.status(500).json({ error: 'Failed to update sauce' });
  }
});

app.delete('/api/omsk/sauces/:id', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { id } = req.params;
  
  try {
    const result = deleteSauce(id);
    console.log(`Deleted sauce ${id}, changes: ${result.changes}`);
    res.json({ success: true, changes: result.changes });
  } catch (error) {
    console.error('Error deleting sauce:', error.message);
    console.error('Full error:', error);
    res.status(500).json({ error: 'Failed to delete sauce', details: error.message });
  }
});

// Excel import for garnishes and sauces
app.post('/api/omsk/import/supplier/:action', requireOmskAdmin,
  express.raw({ type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', limit: '10mb' }), async (req, res) => {
    const { action } = req.params;
    if (!['preview', 'apply'].includes(action)) return res.sendStatus(404);
    if (!omskDbReady) return res.status(503).json({ error: 'База меню недоступна.' });
    const { sheet, week } = req.query;
    if (sheet !== undefined && typeof sheet !== 'string') return res.sendStatus(400);
    if (action === 'apply' && (typeof sheet !== 'string' || (week !== undefined && (typeof week !== 'string' || !/^[1-5]$/.test(week))))) {
      return res.status(400).json({ error: 'Проверьте параметры загрузки меню.' });
    }
    let preview;
    try {
      preview = await parseWorkbook(req.body, 'supplier', sheet);
    } catch {
      return res.status(400).json({ error: 'Не удалось прочитать лист. Проверьте файл .xlsx и повторите загрузку.' });
    }
    if (action === 'preview') return res.json(preview);
    if (preview.errors.length) return res.status(422).json({ error: preview.errors.join('\n') });
    try {
      // Older clients may still target a specific week. The current UI replaces the live menu.
      const target = week === undefined ? getActiveWeek()?.weekNumber : Number(week);
      if (!target) return res.status(409).json({ error: 'Нет активного меню. Изменения не внесены.' });
      return res.json(saveSupplierMenu(omskDb, target, preview.items));
    } catch (error) {
      console.error('Supplier menu import failed:', error);
      return res.status(500).json({ error: 'Не удалось сохранить меню. Изменения отменены.' });
    }
  });

app.post('/api/omsk/import/garnishes-sauces', requireOmskAdmin, express.raw({ type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', limit: '10mb' }), async (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }

  let parsed;
  try {
    parsed = await parseWorkbook(req.body, 'sides');
  } catch {
    return res.status(400).json({ error: 'Не удалось прочитать файл .xlsx. Проверьте формат и размер таблицы.' });
  }
  try {
    const result = { garnishes: [], sauces: [], errors: [] };
    const { garnishesData, saucesData } = parsed;
    if (garnishesData.length) {
      const garnishes = garnishesData.map((row, index) => ({
        id: row.id || `garnish_imported_${Date.now()}_${index}`,
        name: row.name || row['Название'] || row['Наименование'] || '',
        composition: row.composition || row['Состав'] || '',
        grams: parseInt(row.grams || row['Вес'] || row['грамм'] || 50),
        calories: parseInt(row.calories || row['Калории'] || row['ккал'] || 0),
        isActive: row.isActive !== false && row['Активно'] !== 'нет' ? 1 : 0
      })).filter(g => g.name);

      if (garnishes.length > 0) {
        updateGarnishes(garnishes);
        result.garnishes = garnishes;
      }
    }

    if (saucesData.length) {
      const sauces = saucesData.map((row, index) => ({
        id: row.id || `sauce_imported_${Date.now()}_${index}`,
        name: row.name || row['Название'] || row['Наименование'] || '',
        composition: row.composition || row['Состав'] || '',
        grams: parseInt(row.grams || row['Вес'] || row['грамм'] || 30),
        calories: parseInt(row.calories || row['Калории'] || row['ккал'] || 0),
        isActive: row.isActive !== false && row['Активно'] !== 'нет' ? 1 : 0
      })).filter(s => s.name);

      if (sauces.length > 0) {
        updateSauces(sauces);
        result.sauces = sauces;
      }
    }

    if (result.garnishes.length === 0 && result.sauces.length === 0) {
      return res.status(400).json({ error: 'No valid data found. Expected sheets: "Гарниры" (Garnishes) and/or "Соусы" (Sauces)' });
    }

    res.json({ success: true, message: `Imported ${result.garnishes.length} garnishes and ${result.sauces.length} sauces`, ...result });
  } catch (error) {
    console.error('Error importing garnishes/sauces:', error);
    res.status(500).json({ error: 'Failed to import garnishes/sauces', details: String(error) });
  }
});

// Admin endpoint to force-run old garnish/sauce migration
app.post('/api/omsk/admin/migrate-garnish-sauce', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }

  try {
    // Remove migration flag so it runs again
    omskDb.prepare('DELETE FROM settings WHERE key = ?').run('migration_garnish_sauce_ids');
    
    // Run the migration
    // Note: The migrateOldGarnishSauceIds function is defined in database.ts but not exported
    // So we'll manually do the migration here
    const orders = omskDb.prepare('SELECT id, items FROM orders').all();
    const existingGarnishes = omskDb.prepare('SELECT id, name FROM garnishes').all();
    const existingSauces = omskDb.prepare('SELECT id, name FROM sauces').all();
    
    const garnishIds = new Set(existingGarnishes.map((g) => g.id));
    const garnishNames = new Set(existingGarnishes.map((g) => g.name.toLowerCase()));
    const sauceIds = new Set(existingSauces.map((s) => s.id));
    const sauceNames = new Set(existingSauces.map((s) => s.name.toLowerCase()));
    
    const newGarnishes = [];
    const newSauces = [];
    
    for (const order of orders) {
      try {
        const items = JSON.parse(order.items);
        if (!Array.isArray(items)) continue;
        
        for (const item of items) {
          // Check for garnish
          if (item.garnish) {
            const garnishValue = item.garnish;
            
            if (typeof garnishValue === 'string' && garnishValue.startsWith('garnish_')) {
              if (!garnishIds.has(garnishValue)) {
                if (!newGarnishes.find(g => g.id === garnishValue)) {
                  const name = item.garnishName || 'Гарнир';
                  newGarnishes.push({ id: garnishValue, name });
                  garnishIds.add(garnishValue);
                }
              }
            } else if (typeof garnishValue === 'string' && !garnishIds.has(garnishValue) && !garnishNames.has(garnishValue.toLowerCase())) {
              if (!newGarnishes.find(g => g.name.toLowerCase() === garnishValue.toLowerCase())) {
                const id = `garnish_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                newGarnishes.push({ id, name: garnishValue });
                garnishNames.add(garnishValue.toLowerCase());
              }
            }
          }
          
          // Check for sauce
          if (item.sauce) {
            const sauceValue = item.sauce;
            
            if (typeof sauceValue === 'string' && sauceValue.startsWith('sauce_')) {
              if (!sauceIds.has(sauceValue)) {
                if (!newSauces.find(s => s.id === sauceValue)) {
                  const name = item.sauceName || 'Соус';
                  newSauces.push({ id: sauceValue, name });
                  sauceIds.add(sauceValue);
                }
              }
            } else if (typeof sauceValue === 'string' && !sauceIds.has(sauceValue) && !sauceNames.has(sauceValue.toLowerCase())) {
              if (!newSauces.find(s => s.name.toLowerCase() === sauceValue.toLowerCase())) {
                const id = `sauce_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                newSauces.push({ id, name: sauceValue });
                sauceNames.add(sauceValue.toLowerCase());
              }
            }
          }
        }
      } catch (e) {
        // Skip invalid JSON
      }
    }
    
    // Insert new garnishes
    if (newGarnishes.length > 0) {
      const insertGarnish = omskDb.prepare('INSERT OR IGNORE INTO garnishes (id, name, isActive) VALUES (?, ?, 1)');
      for (const g of newGarnishes) {
        insertGarnish.run(g.id, g.name);
      }
    }
    
    // Insert new sauces
    if (newSauces.length > 0) {
      const insertSauce = omskDb.prepare('INSERT OR IGNORE INTO sauces (id, name, isActive) VALUES (?, ?, 1)');
      for (const s of newSauces) {
        insertSauce.run(s.id, s.name);
      }
    }
    
    // Set migration flag
    omskDb.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run('migration_garnish_sauce_ids', new Date().toISOString());
    
    res.json({ 
      success: true, 
      message: `Migration complete: added ${newGarnishes.length} garnishes and ${newSauces.length} sauces`,
      garnishesAdded: newGarnishes,
      saucesAdded: newSauces
    });
  } catch (error) {
    console.error('Migration error:', error);
    res.status(500).json({ error: 'Migration failed', details: String(error) });
  }
});

// Export garnishes and sauces to Excel template
app.get('/api/omsk/export/garnishes-sauces-template', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }

  try {
    const garnishes = getGarnishes();
    const sauces = getSauces();

    const workbook = XLSX.utils.book_new();

    // Create garnishes sheet
    const garnishesData = garnishes.map(g => ({
      id: g.id,
      name: g.name,
      composition: g.composition || '',
      grams: g.grams || 50,
      calories: g.calories || 0,
      isActive: g.isActive ? 'да' : 'нет'
    }));
    const garnishesSheet = XLSX.utils.json_to_sheet(garnishesData);
    garnishesSheet['!cols'] = [{ wch: 30 }, { wch: 40 }, { wch: 10 }, { wch: 10 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(workbook, garnishesSheet, 'Гарниры');

    // Create sauces sheet
    const saucesData = sauces.map(s => ({
      id: s.id,
      name: s.name,
      composition: s.composition || '',
      grams: s.grams || 30,
      calories: s.calories || 0,
      isActive: s.isActive ? 'да' : 'нет'
    }));
    const saucesSheet = XLSX.utils.json_to_sheet(saucesData);
    saucesSheet['!cols'] = [{ wch: 30 }, { wch: 40 }, { wch: 10 }, { wch: 10 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(workbook, saucesSheet, 'Соусы');

    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename=garnishes_sauces_template.xlsx');
    res.send(buffer);
  } catch (error) {
    console.error('Error exporting garnishes/sauces template:', error);
    res.status(500).json({ error: 'Failed to export template', details: String(error) });
  }
});

// Pastries API
app.get('/api/omsk/pastries', (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const items = getPastries();
    res.json(items);
  } catch (error) {
    console.error('Error fetching pastries:', error);
    res.status(500).json({ error: 'Failed to fetch pastries' });
  }
});

// Admin endpoint - returns ALL pastries including hidden ones
app.get('/api/omsk/admin/pastries', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const items = getPastriesAdmin();
    res.json(items);
  } catch (error) {
    console.error('Error fetching pastries (admin):', error);
    res.status(500).json({ error: 'Failed to fetch pastries' });
  }
});

app.put('/api/omsk/pastries', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const items = req.body;
  try {
    const result = updatePastries(items);
    res.json(result);
  } catch (error) {
    console.error('Error updating pastries:', error);
    res.status(500).json({ error: 'Failed to update pastries' });
  }
});

// Add new pastry
app.post('/api/omsk/pastries', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  try {
    const pastry = req.body;
    const id = `pastry_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const stmt = omskDb.prepare(`
      INSERT INTO pastries (id, name, composition, grams, calories, protein, carbs, fats, isVegan, isVegetarian, isActive)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmt.run(
      id,
      pastry.name,
      pastry.composition || null,
      pastry.grams || 80,
      pastry.calories || 0,
      pastry.protein || 0,
      pastry.carbs || 0,
      pastry.fats || 0,
      pastry.isVegan ? 1 : 0,
      pastry.isVegetarian ? 1 : 0,
      1
    );
    
    // Return the created pastry
    const createdPastry = omskDb.prepare('SELECT * FROM pastries WHERE id = ?').get(id);
    res.json(createdPastry);
  } catch (error) {
    console.error('Error adding pastry:', error);
    res.status(500).json({ error: 'Failed to add pastry' });
  }
});

// Toggle pastry active status
app.patch('/api/omsk/pastries/:id', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { id } = req.params;
  const { isActive } = req.body;
  
  try {
    const stmt = omskDb.prepare('UPDATE pastries SET isActive = ? WHERE id = ?');
    stmt.run(isActive ? 1 : 0, id);
    res.json({ success: true });
  } catch (error) {
    console.error('Error toggling pastry:', error);
    res.status(500).json({ error: 'Failed to toggle pastry' });
  }
});

// Delete pastry
app.delete('/api/omsk/pastries/:id', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { id } = req.params;
  
  try {
    const stmt = omskDb.prepare('DELETE FROM pastries WHERE id = ?');
    stmt.run(id);
    res.json({ success: true });
  } catch (error) {
    console.error('Error deleting pastry:', error);
    res.status(500).json({ error: 'Failed to delete pastry' });
  }
});

app.get('/api/omsk/settings/:key', requireOmskAdmin, (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { key } = req.params;
  try {
    const value = getSetting(key);
    res.json({ key, value });
  } catch (error) {
    console.error('Error fetching setting:', error);
    res.status(500).json({ error: 'Failed to fetch setting' });
  }
});

app.put('/api/omsk/settings/:key', requireOmskAdmin, express.json(), (req, res) => {
  if (!omskDbReady) {
    return res.status(503).json({ error: 'Omsk database not available' });
  }
  const { key } = req.params;
  const { value } = req.body;
  try {
    const result = setSetting(key, value);
    res.json(result);
  } catch (error) {
    console.error('Error updating setting:', error);
    res.status(500).json({ error: 'Failed to update setting' });
  }
});

// ==================== SPB API (Period-based menu, 2-day periods) ====================

// Generate new SPB periods after the last existing one
app.post('/api/spb/periods', requireGenericAdmin, express.json(), (req, res) => {
  try {
    const { count = 20 } = req.body;
    const menuData = readSpbMenuData();
    const periods = menuData.periods || [];
    if (periods.length === 0) {
      return res.status(400).json({ error: 'No existing periods to extend from' });
    }

    const MONTH_NAMES_RU = ['январь','февраль','март','апрель','мая','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];

    // Always continue strictly after the last existing period, with a
    // fixed 2-day step. This is predictable and never creates overlapping
    // or out-of-order periods.
    const sorted = [...periods].sort((a, b) =>
      a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0
    );
    const last = sorted[sorted.length - 1];
    const lastEnd = last.endDate.split('-').map(Number);
    const cursor = new Date(lastEnd[0], lastEnd[1] - 1, lastEnd[2] + 1);

    let added = 0;
    for (let i = 0; i < count; i++) {
      const startDate = new Date(cursor);
      const endDate = new Date(cursor);
      endDate.setDate(endDate.getDate() + 1);

      const periodId = `p_${startDate.getFullYear()}${String(startDate.getMonth() + 1).padStart(2, '0')}${String(startDate.getDate()).padStart(2, '0')}`;
      const monthName = MONTH_NAMES_RU[startDate.getMonth()];

      periods.push({
        id: periodId,
        name: `(${startDate.getDate()}-${endDate.getDate()} ${monthName} ${startDate.getFullYear()})`,
        startDate: formatDateLocal(startDate),
        endDate: formatDateLocal(endDate),
        items: [],
        isActive: 1
      });

      added++;
      cursor.setDate(cursor.getDate() + 2);
    }

    menuData.periods = periods;
    writeSpbMenuData(menuData);

    res.json({ success: true, added, total: periods.length });
  } catch (error) {
    console.error('Error generating SPB periods:', error);
    res.status(500).json({ error: 'Failed to generate periods', details: String(error) });
  }
});

// Rebuild SPB periods as a clean, continuous 2-day sequence starting
// from today, covering `months` months ahead. Replaces the whole list
// (preserving menu items where the date still exists) to recover from a
// corrupted/duplicate/over-extended periods array.
app.post('/api/spb/periods/rebuild', requireGenericAdmin, express.json(), (req, res) => {
  try {
    const { months = 4 } = req.body;
    const menuData = readSpbMenuData();
    const oldPeriods = menuData.periods || [];

    const MONTH_NAMES_RU = ['январь','февраль','март','апрель','мая','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];

    // Preserve existing menu items keyed by start date.
    const itemsByStart = new Map();
    for (const p of oldPeriods) {
      if (p && p.startDate && Array.isArray(p.items) && p.items.length) {
        itemsByStart.set(p.startDate, p.items);
      }
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    // Rebuild starts from the original ordering anchor: August 6 of the
    // current year (periods are 6-7, 8-9, ...), not from today.
    const start = new Date(today.getFullYear(), 7, 6); // August 6
    const periods = [];
    const end = new Date(start.getFullYear(), start.getMonth() + months, start.getDate());
    const cursor = new Date(start);

    while (cursor < end) {
      const startDate = new Date(cursor);
      const endDate = new Date(cursor);
      endDate.setDate(endDate.getDate() + 1);
      const periodId = `p_${startDate.getFullYear()}${String(startDate.getMonth() + 1).padStart(2, '0')}${String(startDate.getDate()).padStart(2, '0')}`;
      const monthName = MONTH_NAMES_RU[startDate.getMonth()];
      periods.push({
        id: periodId,
        name: `(${startDate.getDate()}-${endDate.getDate()} ${monthName} ${startDate.getFullYear()})`,
        startDate: formatDateLocal(startDate),
        endDate: formatDateLocal(endDate),
        items: itemsByStart.get(formatDateLocal(startDate)) || [],
        isActive: 1
      });
      cursor.setDate(cursor.getDate() + 2);
    }

    menuData.periods = periods;
    writeSpbMenuData(menuData);

    res.json({ success: true, total: periods.length, from: formatDateLocal(start), to: periods[periods.length - 1].endDate });
  } catch (error) {
    console.error('Error rebuilding SPB periods:', error);
    res.status(500).json({ error: 'Failed to rebuild periods', details: String(error) });
  }
});

// Get available periods for a date range (SPB)
app.get('/api/spb/periods', (req, res) => {
  try {
    const menuData = readSpbMenuData();
    const { startDate, endDate } = req.query;
    
    let periods = menuData.periods || [];

    // Sort chronologically so the dropdown is ordered by date
    periods = [...periods].sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0));

    // Filter by date range if provided
    if (startDate && endDate) {
      periods = periods.filter(p => {
        return p.startDate <= endDate && p.endDate >= startDate;
      });
    }
    
    // Return only necessary period info
    const periodSummaries = periods.map(p => ({
      id: p.id,
      name: p.name,
      startDate: p.startDate,
      endDate: p.endDate
    }));
    
    res.json(periodSummaries);
  } catch (error) {
    console.error('Error fetching SPB periods:', error);
    res.status(500).json({ error: 'Failed to fetch periods' });
  }
});

// Get menu items for a specific SPB period
app.get('/api/spb/menu/:periodId', (req, res) => {
  try {
    const { periodId } = req.params;
    const menuData = readSpbMenuData();
    const period = menuData.periods.find(p => p.id === periodId);
    
    if (!period) {
      return res.status(404).json({ error: 'Period not found' });
    }
    
    res.json(period.items || []);
  } catch (error) {
    console.error('Error fetching SPB period menu:', error);
    res.status(500).json({ error: 'Failed to fetch period menu' });
  }
});

// Admin: Update menu items for a specific SPB period
app.put('/api/spb/menu/:periodId', requireGenericAdmin, express.json(), (req, res) => {
  try {
    const { periodId } = req.params;
    const items = req.body;
    if (!Array.isArray(items)) {
      return res.status(400).json({ error: 'Items must be an array' });
    }
    
    const menuData = readSpbMenuData();
    const periodIndex = menuData.periods.findIndex(p => p.id === periodId);
    
    if (periodIndex === -1) {
      return res.status(404).json({ error: 'Period not found' });
    }
    
    menuData.periods[periodIndex].items = items;
    writeSpbMenuData(menuData);
    
    res.json({ success: true, message: 'Period menu updated' });
  } catch (error) {
    console.error('Error updating SPB period menu:', error);
    res.status(500).json({ error: 'Failed to update period menu' });
  }
});

// Get menu items for SPB based on date (auto-selects appropriate period)
app.get('/api/spb/menu', (req, res) => {
  try {
    const { date } = req.query;
    if (!date) {
      return res.status(400).json({ error: 'Date is required' });
    }
    
    const menuData = readSpbMenuData();
    const period = getSpbPeriodForDate(date);
    
    if (!period) {
      return res.status(404).json({ error: 'No menu period found for this date' });
    }
    
    // Return both period info and items
    res.json({
      period: {
        id: period.id,
        name: period.name,
        startDate: period.startDate,
        endDate: period.endDate
      },
      items: period.items || []
    });
  } catch (error) {
    console.error('Error fetching SPB menu:', error);
    res.status(500).json({ error: 'Failed to fetch menu' });
  }
});

// SPB orders endpoints
app.get('/api/spb/orders/:date', (req, res) => {
  const { address } = req.query;
  const { date } = req.params;
  if (typeof address !== 'string' || !address.trim()) {
    return res.status(400).json({ error: 'Address is required' });
  }
  const orders = readOrders(address, 'spb')
    .filter(order => validOrder(order) && order.orderDate === date && (!order.address || order.address === address))
    .map(order => withoutCancellationTokenHash(order.address ? order : { ...order, address }));
  res.json(orders);
});

app.post('/api/spb/orders', express.json(), (req, res) => {
  const { employeeName, department, orderDate, items, address, floor } = req.body ?? {};
  if (!validOrder(req.body) || typeof address !== 'string' || !address.trim()) {
    return res.status(400).json({ error: 'Missing required fields' });
  }
  
  // Check if order date is disabled
  const disabledRange = readDisabledDates('spb');
  if (disabledRange && orderDate >= disabledRange.startDate && orderDate <= disabledRange.endDate) {
    return res.status(400).json({ error: disabledRange.message });
  }
  
  if (!CITY_ADDRESSES.spb.some(a => a.id === address)) return res.sendStatus(400);
  // Validate that order date has a menu period
  const period = getSpbPeriodForDate(orderDate);
  if (!period) {
    return res.status(400).json({ error: 'Невозможно сделать заказ на эту дату: меню не определено' });
  }
  
  if (!spbDishes(items, period)) {
    return res.status(400).json({ error: 'Выберите горячее и суп или салат из меню на эту дату.' });
  }
  const orders = readOrders(address, 'spb');
  
  // Check if person with same name already has an order for the same day at this address
  const existingOrder = orders.find(order => 
    order?.employeeName === employeeName &&
    order.orderDate === orderDate
  );
  
  if (existingOrder) {
    return res.status(400).json({ error: 'Вы уже сделали заказ на этот день' });
  }
  
  const cancellation = createOrderDeletionToken();
  const newOrder = {
    id: `order-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
    employeeName,
    department: department || '',
    orderDate,
    items,
    address,
    city: 'spb',
    timestamp: new Date().toISOString(),
    floor: floor || '',
    cancellationTokenHash: cancellation.tokenHash
  };
  orders.push(newOrder);
  writeOrders(orders, address, 'spb');
  res.status(201).json({ ...withoutCancellationTokenHash(newOrder), cancellationToken: cancellation.token });
});

app.delete('/api/spb/orders/:id', (req, res) => {
  const { id } = req.params;
  const { address } = req.query;
  let orders = readOrders(address, 'spb');
  const order = orders.find(item => item?.id === id);
  const isAdmin = adminAuth.hasSession(req, 'generic');
  const cancellationToken = req.headers['x-order-cancellation-token'];
  if (!isAdmin && (!order || !matchesOrderDeletionToken(cancellationToken, order.cancellationTokenHash))) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }
  orders = orders.filter(item => item?.id !== id);
  writeOrders(orders, address, 'spb');
  res.status(204).end();
});

// SPB Excel export endpoint
app.get('/api/spb/export/excel', requireGenericAdmin, (req, res) => {
  const { startDate, endDate, address } = req.query;
  
  if (!startDate || !endDate) {
    return res.status(400).json({ error: 'Start date and end date are required' });
  }
  
  try {
    // Create address name lookup
    const addressMap = Object.create(null);
    (CITY_ADDRESSES.spb || []).forEach(addr => {
      addressMap[addr.id] = addr.label;
    });
    
    // Load SPB menu data to get dish names and prices
    const menuData = readSpbMenuData();
    const unverified = [['Дата', 'Адрес', 'Заказ', 'Причина исключения из итогов']];
    
    // Get all orders from all SPB addresses for the date range
    const allOrders = [];
    const addressesToFetch = !address || address === 'all' ? CITY_ADDRESSES.spb.map(a => a.id) : [address];
    if (addressesToFetch.some(addr => typeof addr !== 'string' || !Object.hasOwn(addressMap, addr))) {
      return res.status(400).json({ error: 'Неизвестный адрес' });
    }
    // Older clients saved orders under the city ID without a specific cafe.
    // Show them for reconciliation only, never as an additional delivery point.
    if ((!address || address === 'all') && !Object.hasOwn(addressMap, 'spb')) addressesToFetch.push('spb');
    
    addressesToFetch.forEach(addr => {
      const orders = readOrders(addr, 'spb');
      orders.forEach(order => {
        if (typeof order?.orderDate === 'string' && (order.orderDate < startDate || order.orderDate > endDate)) return;
        const orderId = typeof order?.id === 'string' ? order.id.slice(0, 100) : '';
        const addressName = addressMap[addr] || String(addr);
        if (!validOrder(order)) {
          unverified.push(['', addressName, orderId, 'Повреждённые данные заказа']);
          return;
        }
        if (!Object.hasOwn(addressMap, addr)) {
          unverified.push([order.orderDate, 'Санкт-Петербург', orderId, 'Не указана кофейня']);
          return;
        }
        const period = menuData.periods.find(p => order.orderDate >= p.startDate && order.orderDate <= p.endDate);
        const dishes = spbDishes(order.items, period, true);
        if (!dishes || (order.address && order.address !== addr)) {
          const reason = !period ? 'Нет меню на дату заказа' :
            !dishes ? 'Состав не соответствует меню' : 'Адрес не совпадает';
          unverified.push([order.orderDate, addressName, orderId, reason]);
          return;
        }
        allOrders.push({ ...order, address: addr, dishes });
      });
    });
    
    console.log('SPB Export: Found', allOrders.length, 'orders for date range', startDate, 'to', endDate);
    
    // Group orders by date
    const ordersByDate = Object.create(null);
    allOrders.forEach(order => {
      if (!ordersByDate[order.orderDate]) {
        ordersByDate[order.orderDate] = [];
      }
      ordersByDate[order.orderDate].push(order);
    });
    
    // Create workbook
    const workbook = XLSX.utils.book_new();
    
    // For each date, create a sheet
    Object.keys(ordersByDate).sort().forEach(date => {
      const dayOrders = ordersByDate[date];
      
      // Group orders by address
      const ordersByAddress = Object.create(null);
      dayOrders.forEach(order => {
        const addr = order.address || 'unknown';
        if (!ordersByAddress[addr]) {
          ordersByAddress[addr] = [];
        }
        ordersByAddress[addr].push(order);
      });
      
      const excelData = [];
      
      // Track dish totals for the day
      const dishDayTotals = Object.create(null);
      
      // Process each address
      Object.keys(ordersByAddress).sort().forEach(addr => {
        const addressOrders = ordersByAddress[addr];
        
        // Add address header
        const addressName = addressMap[addr] || addr;
        excelData.push([addressName]);
        
        // Track all items for summary
        const dishSummary = Object.create(null);
        let addressTotal = 0;
        
        // Process all orders to collect summaries
        addressOrders.forEach(order => {
          order.dishes.forEach(dishInfo => {
            const dishName = dishInfo.name;
            const dishPrice = dishInfo.price ?? 225;
            
            const key = JSON.stringify([dishName, dishPrice]);
            for (const totals of [dishSummary, dishDayTotals]) {
              totals[key] ??= { dishName, quantity: 0, price: dishPrice };
              totals[key].quantity++;
            }
            addressTotal += dishPrice;
          });
        });
        
        // Add summary section for address
        excelData.push(['Итого:']);
        
        // Add dishes summary with prices
        Object.keys(dishSummary).sort().forEach(key => {
          const summary = dishSummary[key];
          excelData.push([summary.dishName, summary.quantity, summary.price, summary.quantity * summary.price]);
        });
        
        excelData.push(['Всего:', '', '', addressTotal]);
        
        excelData.push([]); // Empty row
      });
      
      // Add totals for the day
      excelData.push(['Итого по блюдам за день']);
      let dayTotal = 0;
      Object.keys(dishDayTotals).sort().forEach(key => {
        const dayDish = dishDayTotals[key];
        const dishTotal = dayDish.quantity * dayDish.price;
        dayTotal += dishTotal;
        excelData.push([dayDish.dishName, dayDish.quantity, dayDish.price, dishTotal]);
      });
      excelData.push(['Всего за день:', '', '', dayTotal]);
      
      // Create worksheet
      const sheetName = date.replace(/-/g, '').slice(2);
      const worksheet = XLSX.utils.aoa_to_sheet(excelData);
      worksheet['!cols'] = [{ wch: 30 }, { wch: 10 }, { wch: 10 }, { wch: 15 }];
      XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);
    });
    
    // Create summary sheet with daily totals by address
    const summaryData = [['Наименование']];
    const allDates = Object.keys(ordersByDate).sort();
    allDates.forEach(date => summaryData[0].push(date));
    summaryData[0].push('ИТОГО');

    const addressDailyTotals = Object.create(null); // { address: { date: total, date: total, ... }, ... }
    const addressGrandTotals = Object.create(null); // { address: grandTotal, ... }
    const dailyGrandTotals = Object.create(null); // { date: total, ... }
    let overallGrandTotal = 0;

    // Initialize dailyGrandTotals
    allDates.forEach(date => dailyGrandTotals[date] = 0);

    // Populate addressDailyTotals and addressGrandTotals
    allOrders.forEach(order => {
      const addr = order.address || 'unknown';
      const orderDate = order.orderDate;
      
      // Calculate order total
      const orderTotal = order.dishes.reduce((sum, dish) => sum + (dish.price ?? 225), 0);

      if (!addressDailyTotals[addr]) {
        addressDailyTotals[addr] = Object.create(null);
        allDates.forEach(date => addressDailyTotals[addr][date] = 0);
      }
      addressDailyTotals[addr][orderDate] += orderTotal;

      addressGrandTotals[addr] = (addressGrandTotals[addr] || 0) + orderTotal;
      dailyGrandTotals[orderDate] += orderTotal;
      overallGrandTotal += orderTotal;
    });

    // Add address rows to summaryData
    Object.keys(addressDailyTotals).sort().forEach(addr => {
      const addressName = addressMap[addr] || addr;
      const row = [addressName];
      allDates.forEach(date => row.push(addressDailyTotals[addr][date]));
      row.push(addressGrandTotals[addr]);
      summaryData.push(row);
    });

    // Add "ИТОГО ПО ДНЯМ" row
    const dailyTotalRow = ['ИТОГО ПО ДНЯМ'];
    allDates.forEach(date => dailyTotalRow.push(dailyGrandTotals[date]));
    dailyTotalRow.push(overallGrandTotal);
    summaryData.push(dailyTotalRow);

    // Create summary worksheet
    if (unverified.length > 1) {
      summaryData.push(['Вне итогов (см. лист «Проверить»)', unverified.length - 1]);
      const review = XLSX.utils.aoa_to_sheet(unverified);
      review['!cols'] = [15, 30, 35, 40].map(wch => ({ wch }));
      XLSX.utils.book_append_sheet(workbook, review, 'Проверить');
    }
    const summaryWorksheet = XLSX.utils.aoa_to_sheet(summaryData);
    const summaryCols = [{ wch: 25 }]; // Width for 'Наименование' column
    for (let i = 0; i < allDates.length + 1; i++) { // +1 for 'ИТОГО' column
      summaryCols.push({ wch: 12 });
    }
    summaryWorksheet['!cols'] = summaryCols;
    XLSX.utils.book_append_sheet(workbook, summaryWorksheet, 'Итого');
    
    // Generate buffer and send
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename=spb_orders_${startDate}_${endDate}.xlsx`);
    res.send(buffer);
  } catch (error) {
    console.error('SPB Export error:', error);
    res.status(500).json({ error: 'Failed to export orders' });
  }
});

// SPB menu items (for admin - legacy compatibility, still uses items array)
app.get('/api/spb/dishes', (req, res) => {
  try {
    const menuData = readSpbMenuData();
    // Return flat items from all periods (for admin view)
    const allItems = menuData.periods.flatMap(p => (p.items || []));
    res.json(allItems);
  } catch (error) {
    console.error('Error fetching SPB dishes:', error);
    res.status(500).json({ error: 'Failed to fetch dishes' });
  }
});

// SPB disabled dates (same as generic but city=spb)
app.get('/api/spb/disabled-dates', (req, res) => {
  const range = readDisabledDates('spb');
  res.json(range);
});

app.put('/api/spb/disabled-dates', requireGenericAdmin, express.json(), (req, res) => {
  const range = req.body;
  if (range && (typeof range !== 'object' || !range.startDate || !range.endDate || !range.message)) {
    return res.status(400).json({ error: 'Invalid range format' });
  }
  writeDisabledDates(range, 'spb');
  res.json({ success: true });
});

// API Routes for Orders (existing functionality)
app.get('/api/orders/:date', (req, res) => {
  const { address, city } = req.query;
  const { date } = req.params;
  const orders = readOrders(address, city).filter(o => validOrder(o) && o.orderDate === date);
  res.json(orders.map(withoutCancellationTokenHash));
});

app.post('/api/orders', express.json(), (req, res) => {
  const { employeeName, department, orderDate, items, address, city } = req.body ?? {};
  if (!validOrder(req.body) || typeof address !== 'string' || !address.trim()) {
    return res.status(400).json({ error: 'Missing required fields' });
  }

  // A city cannot contain the filename separator or alias the dedicated SPB store.
  if (city != null && (!/^[a-z0-9]+$/.test(city) || city === 'spb')) return res.sendStatus(400);
  if ((!city || city === 'omsk') && (address.startsWith('cafe_') || builtInCafes.some(cafe => cafe.id === address))) {
    if (!omskDbReady) return res.sendStatus(503);
    if (!isOmskAddressAvailable(address)) return res.status(409).json(unavailableAddress);
  }

  // Check if order date is disabled
  const disabledRange = readDisabledDates(city);
  if (disabledRange && orderDate >= disabledRange.startDate && orderDate <= disabledRange.endDate) {
    return res.status(400).json({ error: disabledRange.message });
  }

  const orders = readOrders(address, city);
  const cancellation = createOrderDeletionToken();
  const newOrder = {
    id: `order-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
    employeeName,
    department: department || '',
    orderDate,
    items,
    address,
    city: city || 'omsk',
    timestamp: new Date().toISOString(),
    cancellationTokenHash: cancellation.tokenHash,
  };
  orders.push(newOrder);
  writeOrders(orders, address, city);
  res.status(201).json({ ...withoutCancellationTokenHash(newOrder), cancellationToken: cancellation.token });
});

app.delete('/api/orders/:id', (req, res) => {
  const { id } = req.params;
  const { address, city } = req.query;
  let orders = readOrders(address, city);
  const order = orders.find(item => item?.id === id);
  const isAdmin = adminAuth.hasSession(req, 'generic');
  const cancellationToken = req.headers['x-order-cancellation-token'];
  if (!isAdmin && (!order || !matchesOrderDeletionToken(cancellationToken, order.cancellationTokenHash))) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  if (!order) {
    return res.status(404).json({ error: 'Order not found' });
  }
  orders = orders.filter(item => item?.id !== id);
  writeOrders(orders, address, city);
  res.status(204).end();
});

// API Routes for Menu Management
app.get('/api/menu/items', (req, res) => {
  try {
    const { city } = req.query;
    const menuData = readMenuData(city);
    res.json(menuData.items);
  } catch (error) {
    console.error('Error reading menu items:', error);
    res.status(500).json({ error: 'Failed to read menu items' });
  }
});

app.get('/api/menu/sides', (req, res) => {
  try {
    const { city } = req.query;
    const menuData = readMenuData(city);
    res.json(menuData.sides);
  } catch (error) {
    console.error('Error reading side dishes:', error);
    res.status(500).json({ error: 'Failed to read side dishes' });
  }
});

app.put('/api/menu/items', requireGenericAdmin, (req, res) => {
  try {
    const { city } = req.query;
    const payload = req.body;
    const items = Array.isArray(payload) ? payload : payload?.items;
    if (!Array.isArray(items)) {
      return res.status(400).json({ error: 'Items must be an array' });
    }

    // Persist items
    const prevMenu = readMenuData(city);
    const prevIds = new Set(prevMenu.items.map((it) => it.id));
    const newIds = new Set(items.map((it) => it.id));

    const addedIds = items.filter((it) => !prevIds.has(it.id)).map((it) => it.id);
    const removedIds = prevMenu.items.filter((it) => !newIds.has(it.id)).map((it) => it.id);

    const menuData = { ...prevMenu, items };
    writeMenuData(menuData, city);

    // Auto-sync config: add newly added dishes to their category; remove deleted dishes
    try {
      const cfg = readConfigData(city);
      const categoriesById = new Map(cfg.categories.map((c) => [c.id, c]));

      // Helper to ensure dish id in category
      const ensureInCategory = (categoryName, dishId) => {
        const cat = categoriesById.get(categoryName);
        if (!cat) return;
        if (!Array.isArray(cat.dishIds)) cat.dishIds = [];
        if (!cat.dishIds.includes(dishId)) cat.dishIds.push(dishId);
      };

      // Helper to remove dish id from all categories
      const removeFromAll = (dishId) => {
        for (const cat of categoriesById.values()) {
          if (Array.isArray(cat.dishIds)) {
            cat.dishIds = cat.dishIds.filter((id) => id !== dishId);
          }
        }
      };

      // Add newly added items into their categories by name (DishCategory strings)
      for (const id of addedIds) {
        const it = items.find((x) => x.id === id);
        if (!it) continue;
        // Only add if active is not explicitly false
        if (it.isActive === false) continue;
        ensureInCategory(it.category, id);
      }

      // Remove deleted ids
      for (const id of removedIds) removeFromAll(id);

      const merged = { ...cfg, categories: Array.from(categoriesById.values()), lastUpdated: new Date().toISOString() };
      writeConfigData(merged, city);
    } catch (e) {
      console.warn('Config auto-sync warning:', e);
    }

    res.json({ success: true, message: 'Menu items updated successfully', addedIds, removedIds });
  } catch (error) {
    console.error('Error updating menu items:', error);
    res.status(500).json({ error: 'Failed to update menu items' });
  }
});

app.get('/api/menu/config', (req, res) => {
  try {
    const { city } = req.query;
    const config = readConfigData(city);
    res.json(config);
  } catch (error) {
    console.error('Error reading menu config:', error);
    res.status(500).json({ error: 'Failed to read menu config' });
  }
});

app.put('/api/menu/config', requireGenericAdmin, (req, res) => {
  try {
    const { city } = req.query;
    const config = req.body;
    if (!config.categories || !Array.isArray(config.categories)) {
      return res.status(400).json({ error: 'Config must have categories array' });
    }

    const current = readConfigData(city);
    const merged = {
      ...current,
      ...config,
      lastUpdated: new Date().toISOString()
    };
    writeConfigData(merged, city);

    res.json({ success: true, message: 'Menu config updated successfully' });
  } catch (error) {
    console.error('Error updating menu config:', error);
    res.status(500).json({ error: 'Failed to update menu config' });
  }
});

// API Routes for Disabled Dates
app.get('/api/disabled-dates', (req, res) => {
  try {
    const { city } = req.query;
    const range = readDisabledDates(city);
    res.json(range);
  } catch (error) {
    console.error('Error reading disabled dates:', error);
    res.status(500).json({ error: 'Failed to read disabled dates' });
  }
});

app.put('/api/disabled-dates', requireGenericAdmin, (req, res) => {
  try {
    const { city } = req.query;
    const range = req.body;
    if (range && (typeof range !== 'object' || !range.startDate || !range.endDate || !range.message)) {
      return res.status(400).json({ error: 'Invalid range format' });
    }

    writeDisabledDates(range, city);
    res.json({ success: true, message: 'Disabled dates updated successfully' });
  } catch (error) {
    console.error('Error updating disabled dates:', error);
    res.status(500).json({ error: 'Failed to update disabled dates' });
  }
});

// Serve index.html for all non-API routes (for React Router support)
app.get(/^\/(?!api).*/, (req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
