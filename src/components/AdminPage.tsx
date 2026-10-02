import React, { useState, useEffect } from 'react';
import { Dish, SideDish, MenuConfig } from '../types';
import { MENU_ITEMS, SIDE_DISHES, CITIES } from '../constants';
import { fetchMenuItems, fetchSideDishes, updateMenuItems, fetchMenuConfig, updateMenuConfig } from '../api';
import AdminMenuManager from './AdminMenuManager';
import AdminMenuConfig from './AdminMenuConfig';
import AdminOrderControl from './AdminOrderControl';
import Select from './ui/Select';
import { logoutAdmin } from '../utils/adminSession';

const AdminPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'items' | 'config' | 'orders'>('items');
  const [selectedCity, setSelectedCity] = useState<string>(() => {
    try { return localStorage.getItem('city') || Object.keys(CITIES)[0]; }
    catch { return Object.keys(CITIES)[0]; }
  });
  const [menuItems, setMenuItems] = useState<Dish[]>([]);
  const [sideDishes, setSideDishes] = useState<SideDish[]>([]);
  const [menuConfig, setMenuConfig] = useState<MenuConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, [selectedCity]);

  const handleCityChange = (newCity: string) => {
    setSelectedCity(newCity);
    try { localStorage.setItem('city', newCity); } catch {}
  };

  const handleLogout = async () => {
    await logoutAdmin('generic').catch(() => undefined);
    window.location.href = '/admin/login';
  };

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const [items, sides, config] = await Promise.all([
        fetchMenuItems(selectedCity),
        fetchSideDishes(selectedCity),
        fetchMenuConfig(selectedCity).catch(() => null)
      ]);
      
      setMenuItems(items || []);
      setSideDishes(sides || []);
      setMenuConfig(config);
    } catch (err) {
      console.error('Failed to load admin data:', err);
      setError('Не удалось загрузить данные. Проверьте подключение к серверу.');
      
      // Fallback to default data on error
      setMenuItems(MENU_ITEMS);
      setSideDishes(SIDE_DISHES);
      setMenuConfig(null);
    } finally {
      setLoading(false);
    }
  };

  const handleMenuItemsUpdate = async (updatedItems: Dish[]) => {
    try {
      await updateMenuItems(updatedItems, selectedCity);
      setMenuItems(updatedItems);
      // Reload to ensure we have the latest data
      await loadData();
    } catch (err) {
      console.error('Failed to update menu items:', err);
      setError('Не удалось обновить список блюд.');
    }
  };

  const handleMenuConfigUpdate = async (updatedConfig: MenuConfig) => {
    try {
      await updateMenuConfig(updatedConfig, selectedCity);
      setMenuConfig(updatedConfig);
      // Reload to ensure we have the latest data
      await loadData();
    } catch (err) {
      console.error('Failed to update menu config:', err);
      setError('Не удалось обновить конфигурацию меню.');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[var(--color-background)] flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#ff4139] mx-auto mb-4"></div>
          <p className="text-[var(--color-text-secondary)]">Загрузка данных...</p>
        </div>
      </div>
    );
  }
  return (
    <div className="container mx-auto min-h-screen p-4 bg-[var(--color-background)] text-[var(--color-text)]">
      <div className="flex flex-col gap-4 mb-6 sm:flex-row sm:justify-between sm:items-end">
        <h1 className="text-2xl font-bold">Панель администратора</h1>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-end">
          <div className="w-full sm:w-56 sm:shrink-0">
            <Select
              id="city-selector"
              label="Город"
              value={selectedCity}
              onChange={handleCityChange}
              className="w-full"
              options={CITIES}
            />
          </div>
          <button type="button" onClick={() => void handleLogout()} className="self-start shrink-0 px-3 py-2 text-sm text-[var(--color-text)] hover:opacity-80 underline">
            Выйти
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border-l-4 border-red-500 p-4 mb-4">
          <div className="flex">
            <div className="flex-shrink-0">
              <svg className="h-5 w-5 text-red-500" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
              </svg>
            </div>
            <div className="ml-3">
              <p className="text-sm text-red-700">{error}</p>
            </div>
            <div className="ml-auto pl-3">
              <div className="-mx-1.5 -my-1.5">
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="inline-flex rounded-md p-1.5 text-red-500 hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-red-50 focus:ring-red-600"
                >
                  <span className="sr-only">Закрыть</span>
                  <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="min-w-0 bg-white shadow rounded-lg">
        <div className="overflow-x-auto rounded-t-lg border-b border-[var(--color-border)] bg-[var(--color-card-bg)]">
          <nav className="flex w-max min-w-full -mb-px" aria-label="Разделы админки">
            <button
              type="button"
              onClick={() => setActiveTab('items')}
              aria-pressed={activeTab === 'items'}
              className={`shrink-0 whitespace-nowrap py-4 px-6 text-center border-b-2 font-medium text-sm ${activeTab === 'items' ? 'border-[var(--color-primary)] text-[var(--color-primary)]' : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text)] hover:border-[var(--color-border)]'}`}
            >
              Управление меню
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('config')}
              aria-pressed={activeTab === 'config'}
              className={`shrink-0 whitespace-nowrap py-4 px-6 text-center border-b-2 font-medium text-sm ${activeTab === 'config' ? 'border-[var(--color-primary)] text-[var(--color-primary)]' : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text)] hover:border-[var(--color-border)]'}`}
            >
              Настройки меню
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              aria-pressed={activeTab === 'orders'}
              className={`shrink-0 whitespace-nowrap py-4 px-6 text-center border-b-2 font-medium text-sm ${activeTab === 'orders' ? 'border-[var(--color-primary)] text-[var(--color-primary)]' : 'border-transparent text-[var(--color-text-secondary)] hover:text-[var(--color-text)] hover:border-[var(--color-border)]'}`}
            >
              Управление заказами
            </button>
          </nav>
        </div>

        <div className="min-w-0 p-4 sm:p-6 text-black">
          {activeTab === 'items' && (
            <AdminMenuManager
              menuItems={menuItems}
              sideDishes={sideDishes}
              onMenuItemsUpdate={handleMenuItemsUpdate}
            />
          )}
          {activeTab === 'config' && menuConfig && (
            <AdminMenuConfig
              menuConfig={menuConfig}
              menuItems={menuItems}
              onMenuConfigUpdate={handleMenuConfigUpdate}
            />
          )}
          {activeTab === 'orders' && (
            <AdminOrderControl selectedCity={selectedCity} />
          )}
        </div>
      </div>
    </div>
  );
};

export default AdminPage;
