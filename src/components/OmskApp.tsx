import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { EmployeeOrder } from '../types';
import DishNutrition from './DishNutrition';
import OrderSelect from './OrderSelect';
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
const fetchOmskOrdersFromAPI = async (date: string, address: string, signal: AbortSignal) => {
  const response = await fetch(`/api/omsk/orders/${date}?address=${encodeURIComponent(address)}`, { signal, cache: 'no-store' });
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

  const cafeName = cafes.find(cafe => cafe.id === selectedAddress)?.label;
  const [ordersRefresh, setOrdersRefresh] = useState(0);
  const refreshOrders = useCallback((date: string) => {
    setSelectedDepartment('all');
    setSelectedAggregateDate(date);
    setOrdersRefresh(n => n + 1);
  }, []);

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

  useEffect(() => {
    if (!addressReady || !selectedAggregateDate) return;
    const controller = new AbortController();
    const { signal } = controller;
    setIsLoadingOrders(true);
    setAllOrders([]);
    setFetchError(null);
    fetchOmskOrdersFromAPI(selectedAggregateDate, selectedAddress, signal)
      .then(rows => {
        if (!signal.aborted) setAllOrders(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!signal.aborted) setFetchError('Не удалось загрузить заказы.');
      })
      .finally(() => {
        if (!signal.aborted) setIsLoadingOrders(false);
      });
    return () => controller.abort();
  }, [addressReady, selectedAggregateDate, selectedAddress, ordersRefresh]);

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
      
      refreshOrders(newOrder.orderDate);
      
      // Increase selected date by 1 day after successful order
      const currentDate = new Date(currentEmployeeOrder.orderDate);
      currentDate.setDate(currentDate.getDate() + 1);
      const nextDate = currentDate.toISOString().split('T')[0];
      
        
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
  }, [currentEmployeeOrder, addressDisabled, refreshOrders]);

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
      selectedAddress !== 'office' || selectedDepartment === 'all' || order.department === selectedDepartment
    )
    .sort((a, b) => {
      // Sort by timestamp (newest first)
      return new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime();
    });

  return (
    <div 
      className="ordering omsk-order min-h-screen flex flex-col" data-theme={palette.id}
    >
      <Header>
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate('/')}
            className="order-home text-sm hover:underline"
            style={{ color: palette.colors.textSecondary }}
          >
            ← На главную
          </button>
          <ThemeSelector />
        </div>
      </Header>
      
      <div className="order-location" id="location">
        <h2>Омск</h2>
        <div className="order-places">
          <button type="button" className="office-button" aria-pressed={selectedAddress === 'office'}
            onClick={() => { setSelectedDepartment('all'); setSelectedAddress('office'); }}>Офис</button>
          <OrderSelect label="Кофейня" value={selectedAddress} options={cafes} searchable
            placeholder={!addressLoaded ? 'Загрузка…' : cafeError ? 'Кофейни недоступны' : cafes.length ? 'Выберите кофейню' : 'Нет доступных кофеен'}
            disabled={!cafes.length || cafeError}
            onChange={id => { setSelectedDepartment('all'); setSelectedAddress(id); }} />
        </div>
        {addressReady && <a className="order-jump" href="#orders">Заказы ↓</a>}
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

      {addressReady && <main className="order-layout">
        {/* Order Form */}
        <section className="order-new">
          <h2 className="text-2xl font-bold mb-4" style={{ color: palette.colors.text }}>Новый заказ</h2>
          <OmskOrderForm
            currentOrder={currentEmployeeOrder}
            setCurrentOrder={setCurrentEmployeeOrder}
            onSubmit={handleOrderSubmit}
            isSubmitting={isSubmittingOrder}
            selectedAddress={selectedAddress}
            coffeeShop={cafeName}
            onAddressDisabled={addressDisabled}
            onNotification={(type, message) => showNotification(type, message)}
            onRandomComplete={refreshOrders}
            onOrderCreated={order => refreshOrders(order.orderDate)}
            onSubmitDirect={async (order) => {
              const result = await submitOmskOrderToAPI(order, addressDisabled);
              return result;
            }}
          />
        </section>

        {/* Orders List */}
        <section className="order-history" id="orders" aria-labelledby="history-title">
          <div className="history-title">
            <h2 id="history-title">Заказы</h2>
            <span className="history-place">{cafeName || 'Офис'}</span>
            <a className="order-jump" href="#location">К меню ↑</a>
          </div>
          <div className="history-filters">
            <input type="date" aria-label="Дата заказов" value={selectedAggregateDate}
              onChange={event => {
                if (event.target.value) refreshOrders(event.target.value);
              }} />
            {selectedAddress === 'office' && <OrderSelect label="Фильтр по отделу" placeholder="Все отделы"
              value={selectedDepartment} onChange={setSelectedDepartment}
              options={[{ id: 'all', label: 'Все отделы' }, ...Array.from(new Set(allOrders.map(o => o.department).filter(Boolean)))
                .sort((a, b) => a.localeCompare(b, 'ru')).map(label => ({ id: label, label }))]} />}
          </div>
          <div className="order-results">
          {fetchError ? <p role="alert">{fetchError} <button className="underline" onClick={() => refreshOrders(selectedAggregateDate)}>Повторить</button></p>
          : isLoadingOrders ? (
            <div className="space-y-2">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : ordersForSelectedDate.length === 0 ? (
            <div className="text-center p-4" style={{ color: palette.colors.textSecondary }}>Нет заказов на эту дату</div>
          ) : (
            <div>
              <div className="text-sm mb-3" style={{ color: palette.colors.textSecondary }}>
                Показано {ordersForSelectedDate.length} из {allOrders.length} заказов
              </div>
              {ordersForSelectedDate.map((order: EmployeeOrder) => (
                <div
                  key={order.id}
                  className="order-row"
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
                        const garnishName = item.garnishName || item.garnish;
                        const sauceName = item.sauceName || item.sauce;
                        const shouldCombine = item.garnishInSameBox && garnishName;
                        
                        return (
                          <div key={item.dishId || idx} className="mb-2">
                            <div className="font-medium" style={{ color: palette.colors.text }}>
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
                            <div className="mt-1">{item.composition ? `Состав: ${item.composition}` : 'Состав не указан'}</div>
                            <DishNutrition value={item} />
                            {garnishName && (
                              <div className="mt-1">
                                Состав гарнира: {item.garnishComposition || 'не указан'}
                                <DishNutrition value={{ grams: item.garnishGrams, calories: item.garnishCalories }} />
                              </div>
                            )}
                            {sauceName && (
                              <div className="mt-1">
                                Состав соуса: {item.sauceComposition || 'не указан'}
                                <DishNutrition value={{ grams: item.sauceGrams, calories: item.sauceCalories }} />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                  {hasOrderCancellationToken(order.id) && <button
                    aria-label={'Отменить заказ · ' + order.employeeName}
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
          </div>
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
