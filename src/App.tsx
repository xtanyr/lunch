import React, { lazy, Suspense, useState, useEffect, useCallback } from 'react';
import { Routes, Route, Link, Navigate, useNavigate } from 'react-router-dom';
import { EmployeeOrder, CurrentOrderItem, AggregatedOrderItem, Dish } from './types';
import { MENU_ITEMS, SIDE_DISHES, CITY_ADDRESSES, CITIES } from './constants';
import OrderForm from './components/OrderForm';
import IndividualOrdersList from './components/IndividualOrdersList';
import AggregatedOrderSummary from './components/AggregatedOrderSummary';
import Header from './components/Header';
import Footer from './components/Footer';
import { fetchOrdersFromAPI, submitOrderToAPI, deleteOrderFromAPI, fetchMenuItems, fetchSideDishes, fetchMenuConfig } from './api';
import ConfirmModal from './components/ui/ConfirmModal';
import ThemeSelector from './components/ThemeSelector';
import OrderSelect from './components/OrderSelect';
import './components/Ordering.css';
import Input from './components/ui/Input';
import { ThemeProvider, useTheme } from './theme/ThemeContext';
import { clearLegacyAdminCodes, verifyAdminSession } from './utils/adminSession';

const AdminPage = lazy(() => import('./components/AdminPage'));
const AdminAccess = lazy(() => import('./components/AdminAccess'));
const CitySelector = lazy(() => import('./components/CitySelector'));
const OmskApp = lazy(() => import('./components/OmskApp'));
const OmskAdmin = lazy(() => import('./components/OmskAdmin'));
const OmskAdminLogin = lazy(() => import('./components/OmskAdminLogin'));
const SpbApp = lazy(() => import('./components/SpbApp'));
const SpbAdmin = lazy(() => import('./components/SpbAdmin'));
const SpbAdminLogin = lazy(() => import('./components/SpbAdminLogin'));

// Component to verify admin authentication server-side
const RequireOmskAdmin: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isValid, setIsValid] = useState<boolean | null>(null);
  const navigate = useNavigate();
  
  useEffect(() => {
    let active = true;
    verifyAdminSession('omsk').then(valid => {
      if (!active) return;
      setIsValid(valid);
      if (!valid) navigate('/omsk/admin/login', { replace: true });
    }).catch(() => {
      if (!active) return;
      setIsValid(false);
      navigate('/omsk/admin/login', { replace: true });
    });
    return () => { active = false; };
  }, [navigate]);
  
  if (isValid === null || isValid === false) {
    return <div className="min-h-screen flex items-center justify-center">Проверка...</div>;
  }
  
  return <>{children}</>;
};

// Component to verify SPB admin authentication
const RequireSpbAdmin: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isValid, setIsValid] = useState<boolean | null>(null);
  const navigate = useNavigate();
  
  useEffect(() => {
    let active = true;
    verifyAdminSession('generic').then(valid => {
      if (!active) return;
      setIsValid(valid);
      if (!valid) navigate('/spb/admin/login', { replace: true });
    }).catch(() => {
      if (!active) return;
      setIsValid(false);
      navigate('/spb/admin/login', { replace: true });
    });
    return () => { active = false; };
  }, [navigate]);
  
  if (isValid === null || isValid === false) {
    return <div className="min-h-screen flex items-center justify-center">Проверка...</div>;
  }
  
  return <>{children}</>;
};

// Component to verify generic admin authentication server-side
const RequireAdmin: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isValid, setIsValid] = useState<boolean | null>(null);
  const navigate = useNavigate();
  
  useEffect(() => {
    let active = true;
    verifyAdminSession('generic').then(valid => {
      if (!active) return;
      setIsValid(valid);
      if (!valid) navigate('/admin/login', { replace: true });
    }).catch(() => {
      if (!active) return;
      setIsValid(false);
      navigate('/admin/login', { replace: true });
    });
    return () => { active = false; };
  }, [navigate]);
  
  if (isValid === null || isValid === false) {
    return <div className="min-h-screen flex items-center justify-center">Проверка...</div>;
  }
  
  return <>{children}</>;
};

const getTodayDateString = (): string => {
  const today = new Date();
  const year = today.getFullYear();
  const month = (today.getMonth() + 1).toString().padStart(2, '0');
  const day = today.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const addOneDayToDate = (dateString: string): string => {
  const date = new Date(dateString + "T00:00:00");
  date.setDate(date.getDate() + 1);
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const day = date.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
};

function getCurrentMenuDishes(menuItems: Dish[]): Dish[] {
  return menuItems.filter(item => item.isActive !== false);
}

const normalizeAddress = (address: string): string => {
  if (!address || address === 'office') return 'office';
  return address.split(':')[0];
};

const App: React.FC = () => {
  useEffect(() => clearLegacyAdminCodes(), []);

  // Migrate the Omsk address saved by the old shared city selector.
  useEffect(() => {
    try {
      if (localStorage.getItem('omsk_selectedAddress') !== null) return;
      const saved = localStorage.getItem('selectedAddress');
      if (!saved) return;
      const id = saved.startsWith('"') ? JSON.parse(saved) : saved;
      if (CITY_ADDRESSES.omsk.some(cafe => cafe.id === id && id !== 'office')) {
        localStorage.setItem('omsk_selectedAddress', JSON.stringify(id));
      }
    } catch {
      // Storage can be unavailable or contain a malformed legacy value.
    }
  }, []);

  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Загрузка…</div>}>
    <Routes>
      <Route path="/" element={
        <ThemeProvider>
          <CitySelector />
        </ThemeProvider>
      } />
      <Route path="/omsk/admin" element={
        <ThemeProvider key="omsk" omsk>
          <RequireOmskAdmin>
            <OmskAdmin />
          </RequireOmskAdmin>
        </ThemeProvider>
      } />
      <Route path="/omsk/admin/login" element={
        <ThemeProvider key="omsk" omsk>
          <OmskAdminLogin />
        </ThemeProvider>
      } />
       <Route path="/omsk/*" element={
         <ThemeProvider key="omsk" omsk>
           <OmskApp />
         </ThemeProvider>
       } />
       <Route path="/spb/admin" element={
         <ThemeProvider>
           <RequireSpbAdmin>
             <SpbAdmin />
           </RequireSpbAdmin>
         </ThemeProvider>
       } />
       <Route path="/spb/admin/login" element={
         <ThemeProvider>
           <SpbAdminLogin />
         </ThemeProvider>
       } />
       <Route path="/spb/*" element={
         <ThemeProvider>
           <SpbApp />
         </ThemeProvider>
       } />
      {CITIES.filter(c => !['omsk', 'spb'].includes(c.id)).map(c => (
        <Route key={c.id} path={'/' + c.id} element={
          <ThemeProvider><OrderPage key={c.id} city={c.id} /></ThemeProvider>
        } />
      ))}
      <Route path="*" element={<Navigate to="/" replace />} />
      <Route
        path="/admin"
        element={
          <ThemeProvider>
            <RequireAdmin>
              <AdminPage />
            </RequireAdmin>
          </ThemeProvider>
        }
      />
      <Route path="/admin/login" element={
        <ThemeProvider>
          <AdminAccess />
        </ThemeProvider>
      } />
    </Routes>
    </Suspense>
  );
};


const OrderPage: React.FC<{ city: string }> = ({ city }) => {
  const { palette } = useTheme();
  const initialEmployeeOrderState: Omit<EmployeeOrder, 'id' | 'timestamp'> & { items: CurrentOrderItem[] } = {
    employeeName: '',
    department: '',
    orderDate: getTodayDateString(),
    items: [],
    address: 'office',
  };

  const [currentEmployeeOrder, setCurrentEmployeeOrder] = useState<Omit<EmployeeOrder, 'id' | 'timestamp'> & { items: CurrentOrderItem[] }>({
    ...initialEmployeeOrderState
  });
  const [allOrders, setAllOrders] = useState<EmployeeOrder[]>([]);
  const [aggregatedOrder, setAggregatedOrder] = useState<AggregatedOrderItem[]>([]);
  const [notification, setNotification] = useState<{ type: 'success' | 'error' | 'delete-success'; message: string } | null>(null);
  const [menuItems, setMenuItems] = useState<Dish[]>([]);
  const [isLoadingMenu, setIsLoadingMenu] = useState(true);
  const [sides, setSides] = useState(SIDE_DISHES);
  const [menuConfigDishIds, setMenuConfigDishIds] = useState<string[] | null>(null);
  const [selectedAggregateDate, setSelectedAggregateDate] = useState<string>(getTodayDateString());

  const [isLoadingOrders, setIsLoadingOrders] = useState<boolean>(true);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);

  const [confirmModal, setConfirmModal] = useState<{ open: boolean; type: 'send' | 'delete'; orderId?: string }>(
    { open: false, type: 'send' }
  );
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const [selectedDept, setSelectedDept] = useState<string>('Все отделы');
  const addresses = CITY_ADDRESSES[city];
  const [selectedAddress, setSelectedAddress] = useState(() => {
    try {
      const saved = localStorage.getItem('address_' + city);
      if (saved && addresses.some(a => a.id === saved)) return saved;
    } catch { /* Storage is optional. */ }
    return addresses[0].id;
  });

  const [lastEmployeeName, setLastEmployeeName] = useState<string>('');
  const [lastDepartment, setLastDepartment] = useState<string>('');

  const showNotification = (type: 'success' | 'error' | 'delete-success', message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), type === 'delete-success' ? 2000 : 3000);
  };

  useEffect(() => {
    let active = true;
    setAllOrders([]);
    setIsLoadingOrders(true);
    setFetchError(null);
    fetchOrdersFromAPI(selectedAggregateDate, normalizeAddress(selectedAddress), city)
      .then(orders => {
        if (active) setAllOrders(orders);
      })
      .catch(error => {
        if (!active) return;
        console.error("Failed to fetch orders:", error);
        setFetchError("Не удалось загрузить заказы. Попробуйте обновить страницу.");
      })
      .finally(() => {
        if (active) setIsLoadingOrders(false);
      });
    return () => { active = false; };
  }, [selectedAggregateDate, selectedAddress, city]);

  useEffect(() => {
    const loadMenu = async () => {
      try {
        const [items, sd, config] = await Promise.all([
          fetchMenuItems(city).catch(() => []), 
          fetchSideDishes(city).catch(() => SIDE_DISHES),
          fetchMenuConfig(city).catch(() => null)
        ]);
        
        // If no items are returned from the server, fall back to default items
        const menuItemsToUse = items && items.length ? items : MENU_ITEMS;
        const sidesToUse = sd && sd.length ? sd : SIDE_DISHES;
        
        setMenuItems(menuItemsToUse);
        setSides(sidesToUse);

        if (config && Array.isArray(config.categories)) {
          const unionIds = new Set<string>();
          for (const cat of config.categories) {
            if (Array.isArray(cat.dishIds)) {
              cat.dishIds.forEach((id: string) => unionIds.add(id));
            }
          }
          setMenuConfigDishIds(Array.from(unionIds));
        } else {
          setMenuConfigDishIds(null);
        }

        // Clear any existing orders when city changes
        setCurrentEmployeeOrder(prev => ({
          ...prev,
          items: []
        }));

        setIsLoadingMenu(false);
      } catch (error) {
        console.error('Error loading menu:', error);
        setMenuItems(MENU_ITEMS);
        setSides(SIDE_DISHES);
        setMenuConfigDishIds(null);
        setIsLoadingMenu(false);
      }
    };
    
    loadMenu();
  }, [city]); // Add city as a dependency

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try { localStorage.setItem('address_' + city, selectedAddress); } catch { /* Storage is optional. */ }
      setCurrentEmployeeOrder(prev => ({
        ...prev,
        department: ''
      }));
      setSelectedDept('Все отделы');
    }
  }, [selectedAddress, city]);

  useEffect(() => {
    if (lastEmployeeName && lastDepartment && currentEmployeeOrder.items.length === 0) {
      setCurrentEmployeeOrder(prev => ({
        ...prev,
        employeeName: lastEmployeeName,
        department: lastDepartment,
      }));
    }
  }, [currentEmployeeOrder.items.length, lastEmployeeName, lastDepartment]);

  const updateCurrentOrderItems = useCallback((newItems: CurrentOrderItem[]) => {
    setCurrentEmployeeOrder((prev: Omit<EmployeeOrder, 'id' | 'timestamp'> & { items: CurrentOrderItem[] }) => ({
      ...prev,
      items: newItems,
    }));
  }, []);

  const updateCurrentOrderDetails = useCallback((field: 'employeeName' | 'department' | 'orderDate', value: string) => {
    setCurrentEmployeeOrder((prev: Omit<EmployeeOrder, 'id' | 'timestamp'> & { items: CurrentOrderItem[] }) => ({
      ...prev,
      [field]: value,
    }));
  }, []);

  const handleOrderSubmit = useCallback(() => {
    setConfirmModal({ open: true, type: 'send' });
  }, [setConfirmModal]);

  const actuallySubmitOrder = useCallback(async () => {
    if (!currentEmployeeOrder.employeeName.trim()) {
      showNotification('error', 'Имя сотрудника обязательно.');
      setConfirmModal({ open: false, type: 'send' });
      return;
    }
    if (!currentEmployeeOrder.department.trim()) {
      showNotification('error', 'Отдел обязателен.');
      setConfirmModal({ open: false, type: 'send' });
      return;
    }
    if (!currentEmployeeOrder.orderDate) {
      showNotification('error', 'Дата заказа обязательна.');
      setConfirmModal({ open: false, type: 'send' });
      return;
    }
    const orderDateObj = new Date(currentEmployeeOrder.orderDate + "T00:00:00");
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (orderDateObj.getTime() < today.getTime()) {
      showNotification('error', 'Нельзя создавать заказы на прошедшие даты.');
      setConfirmModal({ open: false, type: 'send' });
      return;
    }
    if (currentEmployeeOrder.items.length === 0) {
      showNotification('error', 'Добавьте хотя бы одно блюдо в заказ.');
      setConfirmModal({ open: false, type: 'send' });
      return;
    }
    
    const duplicate = allOrders.some(order =>
      order.employeeName.trim().toLowerCase() === currentEmployeeOrder.employeeName.trim().toLowerCase() &&
      order.department === currentEmployeeOrder.department &&
      order.orderDate === currentEmployeeOrder.orderDate
    );
    if (duplicate) {
      showNotification('error', 'Вы уже отправили заказ на этот день для этого отдела.');
      setConfirmModal({ open: false, type: 'send' });
        return;
    }
    
    setIsSubmittingOrder(true);
    setFetchError(null);
    setConfirmModal({ open: false, type: 'send' });
    try {
      const normalizedAddress = normalizeAddress(selectedAddress);
      const newOrder = await submitOrderToAPI({ ...currentEmployeeOrder, address: normalizedAddress }, city);
      if (newOrder.orderDate === selectedAggregateDate) {
        setAllOrders((prevOrders: EmployeeOrder[]) => [...prevOrders, newOrder]);
      } else {
         console.log(`Order for ${newOrder.orderDate} submitted, but current view is for ${selectedAggregateDate}. Data saved.`);
      }
      
      setLastEmployeeName(currentEmployeeOrder.employeeName);
      setLastDepartment(currentEmployeeOrder.department);
      
      const nextDate = addOneDayToDate(currentEmployeeOrder.orderDate);
      setCurrentEmployeeOrder({
        ...currentEmployeeOrder,
        orderDate: nextDate,
        department: '',
        items: [],
      });
      setSelectedDept('Все отделы');
      
      showNotification('success', `Заказ для ${newOrder.employeeName} успешно добавлен!`);
    } catch (error) {
      console.error("Failed to submit order:", error);
      setFetchError("Не удалось отправить заказ. Пожалуйста, попробуйте еще раз.");
      showNotification('error', "Ошибка отправки заказа.");
    } finally {
      setIsSubmittingOrder(false);
    }
  }, [currentEmployeeOrder, initialEmployeeOrderState, selectedAggregateDate, city, allOrders, selectedAddress]);

  const handleDeleteOrder = (id: string) => {
    setPendingDeleteId(id);
    setConfirmModal({ open: true, type: 'delete', orderId: id });
  };

  const actuallyDeleteOrder = async () => {
    if (!pendingDeleteId) return;
    setDeletingOrderId(pendingDeleteId);
    setConfirmModal({ open: false, type: 'delete' });
    try {
      const normalizedAddress = normalizeAddress(selectedAddress);
      await deleteOrderFromAPI(pendingDeleteId, normalizedAddress, city);
      setAllOrders((prev: EmployeeOrder[]) => prev.filter((order: EmployeeOrder) => order.id !== pendingDeleteId));
      showNotification('delete-success', 'Заказ удалён.');
    } catch (error) {
      showNotification('error', 'Ошибка удаления заказа.');
    } finally {
      setDeletingOrderId(null);
      setPendingDeleteId(null);
    }
  };

  useEffect(() => {
    const aggregate = () => {
      const summary: { [key: string]: AggregatedOrderItem } = {};
      
      const ordersForSelectedDate = allOrders.filter((order: EmployeeOrder) => order.orderDate === selectedAggregateDate);

      ordersForSelectedDate.forEach((order: EmployeeOrder) => {
        order.items.forEach((item: CurrentOrderItem) => {
          const dish = menuItems.find(d => d.id === item.dishId);
          if (!dish) return;

          const side = item.selectedSideId ? sides.find(s => s.id === item.selectedSideId) : undefined;
          
          const key = `${dish.id}${item.selectedSideId ? `_${item.selectedSideId}` : ''}`;

          if (summary[key]) {
            summary[key].totalQuantity += 1;
          } else {
            summary[key] = {
              dishId: dish.id,
              dishName: dish.name,
              category: dish.category,
              selectedSideId: item.selectedSideId,
              selectedSideName: side?.name,
              totalQuantity: 1,
            };
          }
        });
      });
      setAggregatedOrder(Object.values(summary).sort((a,b) => {
        if (a.category < b.category) return -1;
        if (a.category > b.category) return 1;
        return a.dishName.localeCompare(b.dishName);
      }));
    };

    if (!isLoadingOrders) {
        aggregate();
    }
  }, [allOrders, selectedAggregateDate, isLoadingOrders, menuItems, sides]);

  useEffect(() => {
    const savedName = localStorage.getItem('lunch_employeeName') || '';
    const savedDept = localStorage.getItem('lunch_department') || '';
    if (savedName || savedDept) {
      setCurrentEmployeeOrder(prev => ({
        ...prev,
        employeeName: savedName,
        department: savedDept,
      }));
    }
  }, []);

  useEffect(() => {
    if (currentEmployeeOrder.employeeName)
      localStorage.setItem('lunch_employeeName', currentEmployeeOrder.employeeName);
    if (currentEmployeeOrder.department)
      localStorage.setItem('lunch_department', currentEmployeeOrder.department);
  }, [currentEmployeeOrder.employeeName, currentEmployeeOrder.department]);

  const SuccessCheck = () => (
    <div className="flex flex-col items-center justify-center bg-green-100 bg-opacity-90 rounded-xl shadow-lg px-8 py-6 border-2 border-green-400">
      <svg className="h-12 w-12 text-green-500 animate-bounce mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
      </svg>
      <span className="text-green-700 font-semibold text-lg">Заказ успешно отправлен!</span>
    </div>
  );

  const filteredOrders = selectedDept === 'Все отделы'
    ? allOrders
    : selectedDept
      ? allOrders.filter(order => order.department === selectedDept)
      : [];

  const availableDepartments = Array.from(new Set(allOrders.map(order => order.department))).sort();

  useEffect(() => {
    if (selectedDept !== 'Все отделы' && selectedDept !== '' && !availableDepartments.includes(selectedDept)) {
      setSelectedDept('Все отделы');
    }
  }, [availableDepartments, selectedDept]);

  return (
    <div className="ordering legacy-order min-h-screen flex flex-col" data-theme={palette.id}>
      <Header><Link className="order-home" to="/">На главную</Link><ThemeSelector /></Header>
      <div className="order-location">
        <h2>{CITIES.find(c => c.id === city)?.label}</h2>
        <OrderSelect label="Кофейня" placeholder="Выберите кофейню" value={selectedAddress}
          options={addresses} searchable={addresses.length > 5} onChange={setSelectedAddress} />
        <a href="#orders" className="order-jump">Заказы ↓</a>
      </div>
      {notification && (
        <div className={`p-4 text-white text-center fixed top-0 left-0 right-0 z-50 shadow-lg rounded-lg animate-fade-in ${
          notification.type === 'success' ? 'bg-green-600' : notification.type === 'error' ? 'bg-red-600' : 'bg-neutral-700'
        }`}>
          {notification.message}
        </div>
      )}
       {fetchError && (
        <div className="p-4 text-white text-center fixed top-16 left-0 right-0 z-40 shadow-lg" style={{ backgroundColor: '#dc2626' }}>
          {fetchError}
        </div>
      )}
      <main className={`flex-grow container mx-auto p-4 md:p-8 space-y-12 ${fetchError ? 'mt-2' : 'mt-1'}`}>
        <section>
        <OrderForm
          currentOrder={currentEmployeeOrder}
          setCurrentOrder={setCurrentEmployeeOrder}
          updateCurrentOrderItems={updateCurrentOrderItems}
          updateCurrentOrderDetails={updateCurrentOrderDetails}
          onSubmit={handleOrderSubmit}
          menuItems={getCurrentMenuDishes(
            menuConfigDishIds ? menuItems.filter(m => menuConfigDishIds!.includes(m.id)) : menuItems
          )}
          sideDishes={sides}
          departments={[]}
          city={city}
          isSubmitting={isSubmittingOrder}
          address={selectedAddress}
          addressLabel={addresses.find(a => a.id === selectedAddress)?.label}
          isLoadingMenu={isLoadingMenu}
        />
        </section>
        <hr className="my-8" style={{ borderColor: palette.colors.border }} />
        <section id="orders" className="mb-4">
          <Input
            aria-label="Выберите дату для сводки"
            id="aggregateDate"
            name="aggregateDate"
            type="date"
            value={selectedAggregateDate}
            onChange={e => setSelectedAggregateDate(e.target.value)}
            className="max-w-xs text-lg font-semibold"
            style={{ 
              backgroundColor: palette.colors.cardBg,
              color: palette.colors.text,
              borderColor: palette.colors.border
            }}
          />
        </section>
        <section>

          {availableDepartments.length > 1 && <div className="mb-4 max-w-xs">
            <OrderSelect label="Отдел" placeholder="Все отделы" value={selectedDept}
              options={['Все отделы', ...availableDepartments].map(label => ({ id: label, label }))}
              onChange={setSelectedDept} />
          </div>}
          <IndividualOrdersList
            orders={filteredOrders}
            menuItems={menuItems}
            sideDishes={sides}
            onDelete={handleDeleteOrder}
            deletingId={deletingOrderId}
          />
        </section>
        <hr className="my-8" style={{ borderColor: palette.colors.border }} />
        <section>
          <h2 className="text-2xl md:text-3xl font-bold mb-6 tracking-tight" style={{ color: palette.colors.text }}>Сводный заказ</h2>
            <AggregatedOrderSummary
              aggregatedItems={aggregatedOrder}
              selectedDate={selectedAggregateDate}
              onDateChange={setSelectedAggregateDate}
              address={selectedAddress}
              city={city}
              menuItems={menuItems}
              sides={sides}
            />
        </section>
        {notification && notification.type === 'success' && (
          <div className="fixed top-20 left-1/2 transform -translate-x-1/2 z-50">
            <SuccessCheck />
          </div>
        )}
        {notification && notification.type === 'delete-success' && (
          <div className="fixed top-20 left-1/2 transform -translate-x-1/2 bg-red-500 text-white px-6 py-3 rounded-lg shadow-lg z-50 text-base animate-fade-in">
            {notification.message}
          </div>
        )}
        <ConfirmModal
          open={confirmModal.open}
          title={confirmModal.type === 'send' ? 'Подтвердите заказ' : 'Подтвердите удаление'}
          message={confirmModal.type === 'send' ? 'Вы уверены, что хотите отправить этот заказ?' : 'Вы уверены, что хотите удалить этот заказ?'}
          onConfirm={confirmModal.type === 'send' ? actuallySubmitOrder : actuallyDeleteOrder}
          onCancel={() => {
            setConfirmModal({ open: false, type: confirmModal.type });
            setPendingDeleteId(null);
          }}
          confirmText="Да"
          cancelText="Нет"
        />
      </main>
      <Footer />
    </div>
  );
};

export default App;
