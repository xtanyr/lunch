import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { EmployeeOrder } from '../types';
import OmskOrderForm from './OmskOrderForm';
import { sumPrices } from '../utils/omskPricing';
import Header from './Header';
import Footer from './Footer';
import ThemeSelector from './ThemeSelector';
import { useTheme } from '../theme/ThemeContext';
import { safeGetItem, safeSetItem, validateIncomingOrderData } from '../utils/localStorage';
import { SkeletonCard } from './ui/Skeleton';
import { clearOrderCancellationToken, getOrderCancellationToken, hasOrderCancellationToken, storeOrderCancellationToken } from '../utils/orderCancellation';

// Omsk-specific API functions that use SQLite
const fetchOmskOrdersFromAPI = async (date: string, address: string) => {
  const response = await fetch(`/api/omsk/orders/${date}?address=${encodeURIComponent(address)}`);
  if (!response.ok) throw new Error('Failed to fetch orders');
  return response.json();
};

const submitOmskOrderToAPI = async (order: any, onAddressDisabled: (id: string) => void) => {
  const totalPrice = sumPrices(...order.items.map((item: { price: number }) => item.price));
  
  const response = await fetch('/api/omsk/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...order, totalPrice })
  });
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = {};
  }
  if (!response.ok) {
    if (body && typeof body === 'object' && 'code' in body && body.code === 'ADDRESS_DISABLED') {
      onAddressDisabled(order.address);
    }
    const errObj = body && typeof body === 'object' && body !== null ? (body as { error?: unknown }).error : undefined;
    const msg = typeof errObj === 'string' && errObj.trim() ? errObj : 'Failed to submit order';
    throw new Error(msg);
  }
  const createdOrder = body as EmployeeOrder & { cancellationToken?: unknown };
  storeOrderCancellationToken(createdOrder.id, createdOrder.cancellationToken);
  delete createdOrder.cancellationToken;
  return createdOrder;
};

const deleteOmskOrderFromAPI = async (id: string, address: string) => {
  const token = getOrderCancellationToken(id);
  const response = await fetch(`/api/omsk/orders/${id}?address=${encodeURIComponent(address)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
    headers: token ? { 'x-order-cancellation-token': token } : {},
  });
  if (!response.ok) throw new Error('Failed to delete order');
  clearOrderCancellationToken(id);
};

const getTodayDateString = (): string => {
  const today = new Date();
  const year = today.getFullYear();
  const month = (today.getMonth() + 1).toString().padStart(2, '0');
  const day = today.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const OmskApp: React.FC = () => {
  const navigate = useNavigate();
  const { palette } = useTheme();
  
  // Load last used values from localStorage
  const getInitialEmployeeName = () => {
    return safeGetItem<string>('omsk_employeeName', '');
  };
  
  const getInitialDepartment = () => {
    return safeGetItem<string>('omsk_department', '');
  };
  
  const [currentEmployeeOrder, setCurrentEmployeeOrder] = useState<any>({
    employeeName: getInitialEmployeeName(),
    department: getInitialDepartment(),
    orderDate: getTodayDateString(),
    items: [],
    address: 'office',
  });
  
  const [allOrders, setAllOrders] = useState<EmployeeOrder[]>([]);
  const [notification, setNotification] = useState<{ type: 'success' | 'error' | 'delete-success'; message: string } | null>(null);
  
  const [selectedAggregateDate, setSelectedAggregateDate] = useState<string>(getTodayDateString());
  const [isLoadingOrders, setIsLoadingOrders] = useState<boolean>(true);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState<boolean>(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [garnishes, setGarnishes] = useState<any[]>([]);
  const [sauces, setSauces] = useState<any[]>([]);
  
  const [selectedAddress, setSelectedAddress] = useState(() => safeGetItem<string>('omsk_selectedAddress', 'office'));
  const [addressLoaded, setAddressLoaded] = useState(false);
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');
  
  const [cafes, setCafes] = useState<{ id: string; label: string }[]>([]);
  const [cafeError, setCafeError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const addressDisabled = useCallback((id: string) => {
    setSelectedAddress(current => current === id ? '' : current);
    setRefresh(n => n + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    const update = async () => {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const response = await fetch('/api/omsk/cafes', { signal: controller.signal });
        if (!response.ok) throw Error();
        const list: { id: string; label: string }[] = await response.json();
        if (!Array.isArray(list)) throw Error();
        if (controller.signal.aborted) return;
        setCafes(list);
        setSelectedAddress(id => id === 'office' || list.some(cafe => cafe.id === id) ? id : '');
        setCafeError(false);
      } catch {
        if (!controller.signal.aborted) setCafeError(true);
      } finally {
        pending = false;
        if (!controller.signal.aborted) setAddressLoaded(true);
      }
    };
    void update();
    const timer = window.setInterval(update, 30000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [refresh]);

  const addressReady = addressLoaded && !!selectedAddress && (selectedAddress === 'office' || !cafeError);

  // Initialize selectedDepartment from localStorage on mount
  useEffect(() => {
    const saved = safeGetItem<string>('selectedDepartment', '');
    if (saved) {
      setSelectedDepartment(saved);
    }
  }, []);

  // Save selectedDepartment to localStorage whenever it changes
  useEffect(() => {
    safeSetItem('selectedDepartment', selectedDepartment);
  }, [selectedDepartment]);

  // Save selectedAddress to localStorage whenever it changes (only after initial load)
  useEffect(() => {
    if (addressLoaded) {
      safeSetItem('omsk_selectedAddress', selectedAddress);
    }
  }, [selectedAddress, addressLoaded]);

  const [confirmModal, setConfirmModal] = useState<{ open: boolean; orderId?: string }>({ open: false });
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!addressReady) {
      setConfirmModal({ open: false });
      setPendingDeleteId(null);
    }
  }, [addressReady]);

  const showNotification = (type: 'success' | 'error' | 'delete-success', message: string) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), type === 'delete-success' ? 2000 : 3000);
  };

  const loadOrders = useCallback(async (date: string, address: string) => {
    setIsLoadingOrders(true);
    setFetchError(null);
    try {
      const orders = await fetchOmskOrdersFromAPI(date, address);

      // Show every order (do not hide any based on validation), so the site
      // matches the Excel export which includes all stored orders.
      const validatedOrders = Array.isArray(orders) ? orders : [];

      setAllOrders(validatedOrders);
    } catch (error) {
      console.error("Failed to fetch orders:", error);
      setFetchError("Не удалось загрузить заказы.");
      showNotification('error', "Ошибка загрузки заказов.");
    } finally {
      setIsLoadingOrders(false);
    }
  }, []);

  useEffect(() => {
    if (addressReady) loadOrders(selectedAggregateDate, selectedAddress);
  }, [addressReady, selectedAggregateDate, selectedAddress, loadOrders]);

  // Load garnishes and sauces for display
  useEffect(() => {
    const loadGarnishesSauces = async () => {
      try {
        const [garnishesRes, saucesRes] = await Promise.all([
          fetch('/api/omsk/garnishes'),
          fetch('/api/omsk/sauces')
        ]);
        const garnishesData = await garnishesRes.json();
        const saucesData = await saucesRes.json();
        // Normalize: support both { id, name } objects and pipe-delimited strings "id|name"
        const normalize = (data: any[]) => data.map((item: any) => {
          if (typeof item === 'string') {
            const [id, name] = item.split('|');
            return { id: id?.trim(), name: name?.trim() };
          }
          return { ...item, id: item.id || item.key };
        });
        setGarnishes(normalize(garnishesData));
        setSauces(normalize(saucesData));
      } catch (error) {
        console.error('Failed to load garnishes/sauces:', error);
      }
    };
    loadGarnishesSauces();
  }, []);

  const handleOrderSubmit = useCallback(() => {
    setConfirmModal({ open: true });
  }, []);

  const actuallySubmitOrder = useCallback(async () => {
    if (!currentEmployeeOrder.employeeName.trim()) {
      showNotification('error', 'Имя сотрудника обязательно.');
      setConfirmModal({ open: false });
      return;
    }
    if (!currentEmployeeOrder.department.trim()) {
      showNotification('error', 'Отдел обязателен.');
      setConfirmModal({ open: false });
      return;
    }
    if (!currentEmployeeOrder.orderDate) {
      showNotification('error', 'Дата заказа обязательна.');
      setConfirmModal({ open: false });
      return;
    }
    if (!currentEmployeeOrder.items || currentEmployeeOrder.items.length === 0) {
      showNotification('error', 'Выберите хотя бы одно блюдо.');
      setConfirmModal({ open: false });
      return;
    }
    
    setIsSubmittingOrder(true);
    setConfirmModal({ open: false });
    try {
      const newOrder = await submitOmskOrderToAPI(currentEmployeeOrder, addressDisabled);
      
      // Validate the incoming order response from API
      const orderValidation = validateIncomingOrderData(newOrder);
      if (!orderValidation.valid) {
        console.error('Invalid order data received from API:', orderValidation.errors);
        showNotification('error', 'Ошибка валидации данных заказа.');
        return;
      }
      
      setAllOrders((prevOrders: EmployeeOrder[]) => [...prevOrders, newOrder]);
      
      // Increase selected date by 1 day after successful order
      const currentDate = new Date(currentEmployeeOrder.orderDate);
      currentDate.setDate(currentDate.getDate() + 1);
      const nextDate = currentDate.toISOString().split('T')[0];
      
setSelectedAggregateDate(nextDate);
        
      // Save name and department to localStorage for next time
      safeSetItem('omsk_employeeName', currentEmployeeOrder.employeeName);
      if (currentEmployeeOrder.address.startsWith('office')) safeSetItem('omsk_department', currentEmployeeOrder.department);
      
      // Reset form with the new date
      setCurrentEmployeeOrder({
        employeeName: currentEmployeeOrder.employeeName,
        department: currentEmployeeOrder.department,
        orderDate: nextDate,
        items: [],
        address: currentEmployeeOrder.address,
      });
      
      showNotification('success', `Заказ для ${newOrder.employeeName} успешно добавлен!`);
    } catch (error) {
      console.error("Failed to submit order:", error);
      const message = error instanceof Error && error.message ? error.message : 'Ошибка отправки заказа.';
      showNotification('error', message);
    } finally {
      setIsSubmittingOrder(false);
    }
  }, [currentEmployeeOrder, addressDisabled]);

  const handleDeleteOrder = (id: string) => {
    setPendingDeleteId(id);
    setConfirmModal({ open: true, orderId: id });
  };

  const actuallyDeleteOrder = async () => {
    if (!pendingDeleteId) return;
    setDeletingOrderId(pendingDeleteId);
    setConfirmModal({ open: false });
    try {
      await deleteOmskOrderFromAPI(pendingDeleteId, selectedAddress);
      setAllOrders((prev: EmployeeOrder[]) => prev.filter((order: EmployeeOrder) => order.id !== pendingDeleteId));
      showNotification('delete-success', 'Заказ удалён.');
    } catch (error) {
      showNotification('error', 'Ошибка удаления заказа.');
    } finally {
      setDeletingOrderId(null);
      setPendingDeleteId(null);
    }
  };

  // Simple orders list display with department filtering
  const ordersForSelectedDate = allOrders
    .filter((order: EmployeeOrder) => order.orderDate === selectedAggregateDate)
    .filter((order: EmployeeOrder) => 
      selectedDepartment === 'all' || order.department === selectedDepartment
    )
    .sort((a, b) => {
      // Sort by timestamp (newest first)
      return new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime();
    });

  return (
    <div 
      className="min-h-screen flex flex-col"
      style={{ backgroundColor: palette.colors.background, color: palette.colors.text }}
    >
      <Header>
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate('/')}
            className="text-sm hover:underline"
            style={{ color: palette.colors.textSecondary }}
          >
            ← На главную
          </button>
          <ThemeSelector />
        </div>
      </Header>
      
      {/* Address Selection */}
      <div className="flex justify-center gap-3 mt-4 mb-6 flex-col sm:flex-row items-stretch sm:items-center w-full sm:w-auto">
        <button
          className={`px-6 py-3 rounded-lg font-semibold border-2 transition-all duration-150 w-full sm:w-auto ${
            selectedAddress === 'office' ? 'text-white border-transparent' : ''
          }`}
          style={{ 
            backgroundColor: selectedAddress === 'office' ? palette.colors.primary : 'transparent',
            borderColor: selectedAddress === 'office' ? palette.colors.primary : palette.colors.border
          }}
          onClick={() => setSelectedAddress('office')}
        >
          Офис
        </button>
        <select aria-label="Кофейня" className="px-4 py-3 rounded-lg border-2 font-semibold min-w-0"
          style={{ backgroundColor: palette.colors.cardBg, borderColor: selectedAddress && selectedAddress !== 'office' ? palette.colors.primary : palette.colors.border }}
          value={selectedAddress === 'office' ? '' : selectedAddress}
          disabled={!cafes.length || cafeError}
          onChange={event => setSelectedAddress(event.target.value)}>
          <option value="" disabled>{!addressLoaded ? 'Загрузка…' : cafeError ? 'Кофейни недоступны' : cafes.length ? 'Выберите кофейню' : 'Нет доступных кофеен'}</option>
          {cafes.map(cafe => <option key={cafe.id} value={cafe.id}>{cafe.label}</option>)}
        </select>
      </div>
      {cafeError ? <p role="alert" className="text-center">Не удалось загрузить кофейни. <button className="underline" onClick={() => setRefresh(n => n + 1)}>Повторить</button></p>
        : addressLoaded && !selectedAddress && <p role="status" className="text-center">Кофейня больше не принимает заказы. Выберите другой адрес.</p>}

      {/* Notification */}
      {notification && (
        <div className={`p-4 text-white text-center fixed top-0 left-0 right-0 z-50 shadow-lg rounded-lg animate-fade-in ${
          notification.type === 'success' ? 'bg-green-600' : notification.type === 'error' ? 'bg-red-600' : 'bg-neutral-700'
        }`}>
          {notification.message}
        </div>
      )}
      {fetchError && (
        <div className="p-4 bg-red-700 text-white text-center fixed top-16 left-0 right-0 z-40 shadow-lg">
          {fetchError}
        </div>
      )}

      {addressReady && <main className={`flex-grow container mx-auto p-4 md:p-8 space-y-8 ${fetchError ? 'mt-2' : 'mt-1'}`}>
        {/* Order Form */}
        <section>
          <h2 className="text-2xl font-bold mb-4" style={{ color: palette.colors.text }}>Новый заказ</h2>
          <OmskOrderForm
            currentOrder={currentEmployeeOrder}
            setCurrentOrder={setCurrentEmployeeOrder}
            onSubmit={handleOrderSubmit}
            isSubmitting={isSubmittingOrder}
            selectedAddress={selectedAddress}
            coffeeShop={cafes.find(cafe => cafe.id === selectedAddress)?.label}
            onAddressDisabled={addressDisabled}
            onNotification={(type, message) => showNotification(type, message)}
            onRandomComplete={(date) => {
              setSelectedAggregateDate(date);
              loadOrders(date, selectedAddress);
            }}
            onOrderCreated={(order) => {
              setAllOrders((prev) => [...prev, order]);
            }}
            onSubmitDirect={async (order) => {
              const result = await submitOmskOrderToAPI(order, addressDisabled);
              return result;
            }}
          />
        </section>

        {/* Orders List */}
        <section className="flex-1 overflow-visible" style={{ minHeight: '400px' }}>
          <div className="flex flex-col sm:flex-row justify-between items-start gap-3 sm:gap-4">
            <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-4 w-full sm:w-auto">
              <h2 className="text-2xl font-bold" style={{ color: palette.colors.text }}>Заказы</h2>
              <select
                value={selectedDepartment}
                onChange={(e) => setSelectedDepartment(e.target.value)}
                className="px-3 py-2 rounded border text-sm min-h-[44px] w-full sm:w-auto"
                style={{ 
                  borderColor: palette.colors.border,
                  backgroundColor: palette.colors.cardBg,
                  color: palette.colors.text
                }}
              >
                <option value="all">Все отделы</option>
                {Array.from(new Set(allOrders.map(o => o.department).filter(Boolean)))
                  .sort((a, b) => a.localeCompare(b, 'ru-RU'))
                  .map(dept => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
              </select>
            </div>
            <input
              type="date"
              value={selectedAggregateDate}
              onChange={(e) => setSelectedAggregateDate(e.target.value)}
              className="px-4 py-2 rounded-lg border w-full sm:w-auto min-h-[44px]"
              style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.cardBg, color: palette.colors.text }}
            />
          </div>
          
          {isLoadingOrders ? (
            <div className="space-y-2">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : ordersForSelectedDate.length === 0 ? (
            <div className="text-center p-4" style={{ color: palette.colors.textSecondary }}>Нет заказов на эту дату</div>
          ) : (
            <div className="space-y-2 overflow-visible" style={{ maxHeight: 'none' }}>
              <div className="text-xs p-2 rounded" style={{ backgroundColor: palette.colors.cardBg, color: palette.colors.textSecondary }}>
                Показано {ordersForSelectedDate.length} из {allOrders.length} заказов
              </div>
              {ordersForSelectedDate.map((order: EmployeeOrder) => (
                <div
                  key={order.id}
                  className="p-4 rounded-lg border flex justify-between items-center"
                  style={{ 
                    backgroundColor: palette.colors.cardBg,
                    borderColor: palette.colors.border
                  }}
                >
                  <div>
                    <div className="font-semibold" style={{ color: palette.colors.text }}>{order.employeeName}</div>
                    <div className="text-sm" style={{ color: palette.colors.textSecondary }}>{order.department}</div>
                    <div className="text-xs" style={{ color: palette.colors.textSecondary }}>
                      <div>Дата заказа: {order.orderDate}</div>
                      <div>Время заказа: {order.timestamp ? new Date(order.timestamp).toLocaleTimeString('ru-RU', { 
                        hour: '2-digit', 
                        minute: '2-digit' 
                      }) : ''}</div>
                    </div>
                    <div className="text-sm mt-1" style={{ color: palette.colors.textSecondary }}>
                      {order.items?.map((item: any, idx: number) => {
                        // Build a robust lookup: match by id, name, or the full key string
                        const resolveItem = (list: any[], value: string | undefined) => {
                          if (!value) return null;
                          return list.find(x =>
                            x.id === value ||
                            x.name === value ||
                            x.key === value ||
                            // Handle case where value IS the name already
                            (x.id && value.startsWith('garnish_') === false && value.startsWith('sauce_') === false && x.name === value)
                          ) || null;
                        };
                        const garnishItem = resolveItem(garnishes, item.garnish);
                        const sauceItem = resolveItem(sauces, item.sauce);
                        // If still not resolved, check if the value looks like an ID and try matching by suffix
                        const resolveNameFromId = (list: any[], id: string | undefined) => {
                          if (!id) return undefined;
                          const found = list.find(x => x.id === id || x.key === id);
                          if (found) return found.name;
                          // If it doesn't look like an ID (no underscore+digits pattern), treat as name directly
                          if (!/_([\d]+)$/.test(id)) return id;
                          return undefined;
                        };
                        const garnishName = garnishItem?.name || item.garnishName || resolveNameFromId(garnishes, item.garnish);
                        const sauceName = sauceItem?.name || item.sauceName || resolveNameFromId(sauces, item.sauce);
                        // Show garnish + dish on one line if garnishInSameBox is true (applies to all orders)
                        const shouldCombine = item.garnishInSameBox && garnishName;
                        
                        return (
                          <div key={item.dishId || idx} className="mb-2">
                            <div className="font-medium">
                              {shouldCombine ? (
                                <span>{garnishName} + {item.dishName} <span className="text-xs text-gray-500">(вместе)</span></span>
                              ) : (
                                <>
                                  {item.dishName}
                                  {garnishName && <span className="font-normal"> + {garnishName} <span className="text-xs text-gray-500">(отдельно)</span></span>}
                                </>
                              )}
                              {sauceName && <span className="font-normal"> + {sauceName}</span>}
                            </div>
                            {(item.protein || item.carbs || item.fats || item.grams || item.calories) && (
                              <div className="text-xs mt-1" style={{ color: palette.colors.textSecondary }}>
                                {item.protein && <span>Б: {item.protein}г </span>}
                                {item.carbs && <span>У: {item.carbs}г </span>}
                                {item.fats && <span>Ж: {item.fats}г</span>}
                                {item.grams && <span> | {item.grams}г</span>}
                                {item.calories && <span> | {item.calories}ккал</span>}
                              </div>
                            )}
                            {garnishName && (garnishItem?.composition || garnishItem?.grams || garnishItem?.calories) && (
                              <div className="text-xs mt-1" style={{ color: palette.colors.textSecondary }}>
                                {garnishItem?.composition && <span>Состав гарнира: {garnishItem.composition} | </span>}
                                {garnishItem?.grams && <span>{garnishItem.grams}г</span>}
                                {garnishItem?.grams && garnishItem?.calories && <span> / </span>}
                                {garnishItem?.calories && <span>{garnishItem.calories}ккал</span>}
                              </div>
                            )}
                            {sauceName && (sauceItem?.composition || sauceItem?.grams || sauceItem?.calories) && (
                              <div className="text-xs mt-1" style={{ color: palette.colors.textSecondary }}>
                                {sauceItem?.composition && <span>Состав соуса: {sauceItem.composition} | </span>}
                                {sauceItem?.grams && <span>{sauceItem.grams}г</span>}
                                {sauceItem?.grams && sauceItem?.calories && <span> / </span>}
                                {sauceItem?.calories && <span>{sauceItem.calories}ккал</span>}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  {hasOrderCancellationToken(order.id) && <button
                    onClick={() => handleDeleteOrder(order.id)}
                    className="text-red-500 hover:text-red-700"
                    disabled={deletingOrderId === order.id}
                  >
                    ✕
                  </button>}
                </div>
              ))}
            </div>
          )}
        </section>
      </main>}
      
      <Footer />

      {/* Confirm Modal */}
      {confirmModal.open && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div 
            className="bg-white rounded-lg p-6 max-w-sm w-full mx-4"
            style={{ backgroundColor: palette.colors.cardBg }}
          >
            <h3 className="text-lg font-semibold mb-4" style={{ color: palette.colors.text }}>
              {confirmModal.orderId ? 'Подтвердите удаление' : 'Подтвердите заказ'}
            </h3>
            <p style={{ color: palette.colors.textSecondary }}>
              {confirmModal.orderId 
                ? 'Вы уверены, что хотите удалить этот заказ?' 
                : 'Вы уверены, что хотите отправить этот заказ?'}
            </p>
            <div className="flex gap-4 mt-6">
              <button
                onClick={() => setConfirmModal({ open: false })}
                className="flex-1 px-4 py-2 rounded-lg border"
                style={{ borderColor: palette.colors.border, color: palette.colors.text }}
              >
                Отмена
              </button>
              <button
                onClick={confirmModal.orderId ? actuallyDeleteOrder : actuallySubmitOrder}
                className="flex-1 px-4 py-2 rounded-lg text-white"
                style={{ backgroundColor: palette.colors.primary }}
              >
                Да
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default OmskApp;
