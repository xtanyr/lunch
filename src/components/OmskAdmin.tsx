import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '../theme/ThemeContext';
import { logoutAdmin } from '../utils/adminSession';

interface Dish {
  id: string;
  name: string;
  category: string;
  weekNumber: number;
  isActive: boolean;
  composition?: string;
  protein?: number;
  carbs?: number;
  fats?: number;
  noGarnish?: boolean;
}

interface WeekMenu {
  weekNumber: number;
  isActive: boolean;
}

const AdminField: React.FC<{ id: string; label: string; children: React.ReactNode }> = ({ id, label, children }) => (
  <div className="min-w-0">
    <label htmlFor={id} className="block text-sm font-medium mb-1">{label}</label>
    {children}
  </div>
);

const AdminInput: React.FC<React.InputHTMLAttributes<HTMLInputElement> & { id: string; label: string }> = ({ id, label, ...props }) => (
  <AdminField id={id} label={label}>
    <input {...props} id={id} />
  </AdminField>
);

const AdminSelect: React.FC<React.SelectHTMLAttributes<HTMLSelectElement> & { id: string; label: string }> = ({ id, label, ...props }) => (
  <AdminField id={id} label={label}>
    <select {...props} id={id} />
  </AdminField>
);

const OmskAdmin: React.FC = () => {
  const navigate = useNavigate();
  const { palette } = useTheme();

  const handleLogout = () => {
    void logoutAdmin('omsk').catch(() => undefined).finally(() => navigate('/omsk'));
  };

  const [activeTab, setActiveTab] = useState<'weeks' | 'menu' | 'garnishes' | 'sauces' | 'pastries' | 'vegan' | 'disabled' | 'orders' | 'logs'>('weeks');
  const [weeks, setWeeks] = useState<WeekMenu[]>([]);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [garnishes, setGarnishes] = useState<any[]>([]);
  const [sauces, setSauces] = useState<any[]>([]);
  const [veganItems, setVeganItems] = useState<any[]>([]);
  const [pastries, setPastries] = useState<any[]>([]);
  const [disabledDates, setDisabledDates] = useState<any[]>([]);
  const [orderLogs, setOrderLogs] = useState<any[]>([]);
  const [logsDateFrom, setLogsDateFrom] = useState<string>('');
  const [logsDateTo, setLogsDateTo] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Selected week for viewing its dishes
  const [selectedWeekForMenu, setSelectedWeekForMenu] = useState<number | null>(null);

  // Form state for adding dishes
  const [newDish, setNewDish] = useState({
    name: '',
    category: 'hot',
    weekNumber: 1,
    composition: '',
    protein: '',
    carbs: '',
    fats: '',
    grams: '',
    calories: '',
    isVegan: false,
    isVegetarian: false,
    noGarnish: false
  });

  // Form state for editing dishes
  const [editingDishId, setEditingDishId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<any>(null);

  // Form state for adding garnishes
  const [newGarnish, setNewGarnish] = useState({
    name: '',
    composition: '',
    grams: '',
    calories: '',
    protein: '',
    carbs: '',
    fats: '',
    isVegan: false,
    isVegetarian: false
  });

  // Form state for adding sauces
  const [newSauce, setNewSauce] = useState({
    name: '',
    composition: '',
    grams: '',
    calories: '',
    isVegan: false,
    isVegetarian: false
  });

  // Form state for adding pastries
  const [newPastry, setNewPastry] = useState({
    name: '',
    composition: '',
    grams: '',
    calories: '',
    protein: '',
    carbs: '',
    fats: '',
    isVegan: false,
    isVegetarian: false
  });

  // Form state for adding vegan items
  const [newVeganItem, setNewVeganItem] = useState({
    name: '',
    price: '',
    composition: '',
    protein: '',
    carbs: '',
    fats: '',
    grams: '',
    calories: '',
    isVegan: false,
    isVegetarian: false
  });

  // Form state for disabled dates
  const [newDisabledDate, setNewDisabledDate] = useState({
    startDate: '',
    endDate: '',
    message: ''
  });

  // Date for orders
  const [selectedDate, setSelectedDate] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });

  // Date range for export
  const [exportStartDate, setExportStartDate] = useState(() => {
    const today = new Date();
    const weekAgo = new Date(today);
    weekAgo.setDate(today.getDate() - 7);
    return `${weekAgo.getFullYear()}-${String(weekAgo.getMonth() + 1).padStart(2, '0')}-${String(weekAgo.getDate()).padStart(2, '0')}`;
  });

  const [exportEndDate, setExportEndDate] = useState(() => {
    const today = new Date();
    return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  });

  const [selectedExportAddress, setSelectedExportAddress] = useState('all');

  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      // Load weeks
      const weeksRes = await fetch('/api/omsk/weeks');
      const weeksData = await weeksRes.json();
      setWeeks(weeksData);

      // Load dishes - use admin endpoint to include hidden dishes
      const dishesRes = await fetch('/api/omsk/admin/dishes', {
        headers: {  }
      });
      const dishesData = await dishesRes.json();
      setDishes(Array.isArray(dishesData) ? dishesData : []);

      // Load garnishes - use admin endpoint to include hidden items
      const garnishesRes = await fetch('/api/omsk/admin/garnishes', {
        headers: {  }
      });
      const garnishesData = await garnishesRes.json();
      setGarnishes(Array.isArray(garnishesData) ? garnishesData : []);

      // Load sauces - use admin endpoint to include hidden items
      const saucesRes = await fetch('/api/omsk/admin/sauces', {
        headers: {  }
      });
      const saucesData = await saucesRes.json();
      setSauces(Array.isArray(saucesData) ? saucesData : []);

      // Load vegan items - use admin endpoint to include hidden items
      const veganRes = await fetch('/api/omsk/admin/vegan-items', {
        headers: {  }
      });
      const veganData = await veganRes.json();
      setVeganItems(Array.isArray(veganData) ? veganData : []);

      // Load pastries - use admin endpoint to include hidden items
      const pastriesRes = await fetch('/api/omsk/admin/pastries', {
        headers: {  }
      });
      const pastriesData = await pastriesRes.json();
      setPastries(Array.isArray(pastriesData) ? pastriesData : []);

      // Load disabled dates
      const disabledRes = await fetch('/api/omsk/disabled-dates');
      const disabledData = await disabledRes.json();
      setDisabledDates(disabledData);

      // Load orders
      const ordersRes = await fetch(`/api/omsk/orders/${selectedDate}?address=all`);
      const ordersData = await ordersRes.json();
      setOrders(Array.isArray(ordersData) ? ordersData : []);
    } catch (error) {
      console.error('Failed to load data:', error);
    } finally {
      setLoading(false);
    }
  };

  const setActiveWeek = async (weekNumber: number) => {
    setSaving(true);
    try {
      const response = await fetch('/api/omsk/active-week', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',

        },
        body: JSON.stringify({ weekNumber })
      });
      if (response.ok) {
        setWeeks(weeks.map(w => ({ ...w, isActive: w.weekNumber === weekNumber })));
      }
    } catch (error) {
      console.error('Failed to set active week:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDish = async () => {
    if (!newDish.name || !newDish.category) return;

    setSaving(true);
    try {
      const response = await fetch('/api/omsk/dishes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',

        },
        body: JSON.stringify(newDish)
      });
      if (response.ok) {
        const savedDish = await response.json();
        setDishes([...dishes, savedDish]);
        setNewDish({ name: '', category: 'hot', weekNumber: 1, composition: '', protein: '', carbs: '', fats: '', grams: '', calories: '', isVegan: false, isVegetarian: false, noGarnish: false });
      }
    } catch (error) {
      console.error('Failed to save dish:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDish = async (dishId: string) => {
    setSaving(true);
    try {
      await fetch(`/api/omsk/dishes/${dishId}`, {
        method: 'DELETE',
        headers: {  }
      });
      setDishes(dishes.filter(d => d.id !== dishId));
    } catch (error) {
      console.error('Failed to delete dish:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleStartEdit = (dish: any) => {
    setEditingDishId(dish.id);
    setEditForm({ ...dish });
  };

  const handleCancelEdit = () => {
    setEditingDishId(null);
    setEditForm(null);
  };

  const handleUpdateDish = async () => {
    if (!editingDishId || !editForm?.name) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/omsk/dishes/${editingDishId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',

        },
        body: JSON.stringify(editForm)
      });
      if (response.ok) {
        const updated = await response.json();
        setDishes(dishes.map(d => d.id === editingDishId ? updated : d));
        setEditingDishId(null);
        setEditForm(null);
      }
    } catch (error) {
      console.error('Failed to update dish:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleAddGarnish = async () => {
    if (!newGarnish.name.trim()) return;

    setSaving(true);
    try {
      const response = await fetch('/api/omsk/garnishes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',

        },
        body: JSON.stringify({
          name: newGarnish.name,
          composition: newGarnish.composition,
          grams: parseInt(newGarnish.grams) || 50,
          calories: parseInt(newGarnish.calories) || 0,
          protein: parseFloat(newGarnish.protein) || 0,
          carbs: parseFloat(newGarnish.carbs) || 0,
          fats: parseFloat(newGarnish.fats) || 0,
          isVegan: newGarnish.isVegan || false,
          isVegetarian: newGarnish.isVegetarian || false
        })
      });

      if (response.ok) {
        const newGarnishData = await response.json();
        setGarnishes([...garnishes, newGarnishData]);
        setNewGarnish({ name: '', composition: '', grams: '', calories: '', protein: '', carbs: '', fats: '', isVegan: false, isVegetarian: false });
      }
    } catch (error) {
      console.error('Failed to add garnish:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleGarnish = async (garnishId: string) => {
    setSaving(true);
    try {
      const garnish = garnishes.find(g => g.id === garnishId);
      await fetch(`/api/omsk/garnishes/${garnishId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',

        },
        body: JSON.stringify({ isActive: !garnish?.isActive })
      });

      setGarnishes(garnishes.map(g =>
        g.id === garnishId ? { ...g, isActive: !g.isActive } : g
      ));
    } catch (error) {
      console.error('Failed to toggle garnish:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteGarnish = async (garnishId: string) => {
    setSaving(true);
    try {
      await fetch(`/api/omsk/garnishes/${garnishId}`, {
        method: 'DELETE',
        headers: {  }
      });
      setGarnishes(garnishes.filter(g => g.id !== garnishId));
    } catch (error) {
      console.error('Failed to delete garnish:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleAddSauce = async () => {
    if (!newSauce.name.trim()) return;

    setSaving(true);
    try {
      const response = await fetch('/api/omsk/sauces', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',

        },
        body: JSON.stringify({
          name: newSauce.name,
          composition: newSauce.composition,
          grams: parseInt(newSauce.grams) || 30,
          calories: parseInt(newSauce.calories) || 0,
          isVegan: newSauce.isVegan || false,
          isVegetarian: newSauce.isVegetarian || false
        })
      });

      if (response.ok) {
        const newSauceData = await response.json();
        setSauces([...sauces, newSauceData]);
        setNewSauce({ name: '', composition: '', grams: '', calories: '', isVegan: false, isVegetarian: false });
      }
    } catch (error) {
      console.error('Failed to add sauce:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSauce = async (sauceId: string) => {
    setSaving(true);
    try {
      const sauce = sauces.find(s => s.id === sauceId);
      await fetch(`/api/omsk/sauces/${sauceId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',

        },
        body: JSON.stringify({ isActive: !sauce?.isActive })
      });

      setSauces(sauces.map(s =>
        s.id === sauceId ? { ...s, isActive: !s.isActive } : s
      ));
    } catch (error) {
      console.error('Failed to toggle sauce:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSauce = async (sauceId: string) => {
    setSaving(true);
    try {
      await fetch(`/api/omsk/sauces/${sauceId}`, {
        method: 'DELETE',
        headers: {  }
      });
      setSauces(sauces.filter(s => s.id !== sauceId));
    } catch (error) {
      console.error('Failed to delete sauce:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleAddPastry = async () => {
    if (!newPastry.name.trim()) return;

    setSaving(true);
    try {
      const response = await fetch('/api/omsk/pastries', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',

        },
        body: JSON.stringify({
          name: newPastry.name,
          composition: newPastry.composition,
          grams: parseInt(newPastry.grams) || 80,
          calories: parseInt(newPastry.calories) || 0,
          protein: parseFloat(newPastry.protein) || 0,
          carbs: parseFloat(newPastry.carbs) || 0,
          fats: parseFloat(newPastry.fats) || 0,
          isVegan: newPastry.isVegan || false,
          isVegetarian: newPastry.isVegetarian || false
        })
      });

      if (response.ok) {
        const newPastryData = await response.json();
        setPastries([...pastries, newPastryData]);
        setNewPastry({ name: '', composition: '', grams: '', calories: '', protein: '', carbs: '', fats: '', isVegan: false, isVegetarian: false });
      }
    } catch (error) {
      console.error('Failed to add pastry:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePastry = async (pastryId: string) => {
    setSaving(true);
    try {
      const pastry = pastries.find(p => p.id === pastryId);
      await fetch(`/api/omsk/pastries/${pastryId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',

        },
        body: JSON.stringify({ isActive: !pastry?.isActive })
      });

      setPastries(pastries.map(p =>
        p.id === pastryId ? { ...p, isActive: !p.isActive } : p
      ));
    } catch (error) {
      console.error('Failed to toggle pastry:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePastry = async (pastryId: string) => {
    setSaving(true);
    try {
      await fetch(`/api/omsk/pastries/${pastryId}`, {
        method: 'DELETE',
        headers: {  }
      });
      setPastries(pastries.filter(p => p.id !== pastryId));
    } catch (error) {
      console.error('Failed to delete pastry:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleImportGarnishesSauces = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSaving(true);
    try {
      const response = await fetch('/api/omsk/import/garnishes-sauces', {
        method: 'POST',
        headers: {  },
        body: file
      });

      if (response.ok) {
        const result = await response.json();
        alert(result.message || 'Импорт успешен!');
        // Refresh data using admin endpoints to include hidden items
        const [garnishesRes, saucesRes] = await Promise.all([
          fetch('/api/omsk/admin/garnishes', { headers: {  } }),
          fetch('/api/omsk/admin/sauces', { headers: {  } })
        ]);
        const garnishesData = await garnishesRes.json();
        const saucesData = await saucesRes.json();
        setGarnishes(Array.isArray(garnishesData) ? garnishesData : []);
        setSauces(Array.isArray(saucesData) ? saucesData : []);
      } else {
        const error = await response.json();
        alert('Ошибка импорта: ' + (error.error || error.details || 'Unknown error'));
      }
    } catch (error) {
      console.error('Failed to import garnishes/sauces:', error);
      alert('Ошибка импорта');
    } finally {
      setSaving(false);
      e.target.value = ''; // Reset input
    }
  };

  const handleAddVeganItem = async () => {
    if (!newVeganItem.name.trim() || !newVeganItem.price.trim()) {
      alert('Название и цена обязательны');
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/omsk/vegan-items', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',

        },
        body: JSON.stringify({
          name: newVeganItem.name,
          price: parseFloat(newVeganItem.price),
          composition: newVeganItem.composition,
          protein: parseFloat(newVeganItem.protein) || 0,
          carbs: parseFloat(newVeganItem.carbs) || 0,
          fats: parseFloat(newVeganItem.fats) || 0,
          grams: parseInt(newVeganItem.grams) || 100,
          calories: parseInt(newVeganItem.calories) || 0,
          isVegan: newVeganItem.isVegan || false,
          isVegetarian: newVeganItem.isVegetarian || false
        })
      });

      if (response.ok) {
        const newVeganData = await response.json();
        setVeganItems([...veganItems, newVeganData]);
        setNewVeganItem({
          name: '',
          price: '',
          composition: '',
          protein: '',
          carbs: '',
          fats: '',
          grams: '',
          calories: '',
          isVegan: false,
          isVegetarian: false
        });
      }
    } catch (error) {
      console.error('Failed to add vegan item:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleVeganItem = async (itemId: string) => {
    setSaving(true);
    try {
      const item = veganItems.find(i => i.id === itemId);
      await fetch(`/api/omsk/vegan-items/${itemId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',

        },
        body: JSON.stringify({ isActive: !item?.isActive })
      });

      setVeganItems(veganItems.map(i =>
        i.id === itemId ? { ...i, isActive: !i.isActive } : i
      ));
    } catch (error) {
      console.error('Failed to toggle vegan item:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteVeganItem = async (itemId: string) => {
    setSaving(true);
    try {
      await fetch(`/api/omsk/vegan-items/${itemId}`, {
        method: 'DELETE',
        headers: {  }
      });
      setVeganItems(veganItems.filter(i => i.id !== itemId));
    } catch (error) {
      console.error('Failed to delete vegan item:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleAddDisabledDate = async () => {
    if (!newDisabledDate.startDate || !newDisabledDate.endDate) {
      alert('Начальная и конечная даты обязательны');
      return;
    }

    if (new Date(newDisabledDate.startDate) > new Date(newDisabledDate.endDate)) {
      alert('Начальная дата не может быть позже конечной');
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/omsk/disabled-dates', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',

        },
        body: JSON.stringify({
          startDate: newDisabledDate.startDate,
          endDate: newDisabledDate.endDate,
          message: newDisabledDate.message
        })
      });

      if (response.ok) {
        const result = await response.json();
        setDisabledDates(result.ranges || []);
        setNewDisabledDate({
          startDate: '',
          endDate: '',
          message: ''
        });
      }
    } catch (error) {
      console.error('Failed to add disabled date:', error);
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveDisabledDate = async (id: string) => {
    setSaving(true);
    try {
      const response = await fetch(`/api/omsk/disabled-dates/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',

        }
      });

      if (response.ok) {
        const result = await response.json();
        setDisabledDates(result.ranges || []);
      }
    } catch (error) {
      console.error('Failed to remove disabled date:', error);
    } finally {
      setSaving(false);
    }
  };

  const toggleDishActive = async (dish: Dish) => {
    setSaving(true);
    try {
      await fetch(`/api/omsk/dishes/${dish.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',

        },
        body: JSON.stringify({ isActive: !dish.isActive })
      });
      setDishes(dishes.map(d => d.id === dish.id ? { ...d, isActive: !d.isActive } : d));
    } catch (error) {
      console.error('Failed to toggle dish:', error);
    } finally {
      setSaving(false);
    }
  };

  const exportToExcel = async () => {
    setIsExporting(true);
    try {
      const params = new URLSearchParams({
        startDate: exportStartDate,
        endDate: exportEndDate,
        address: selectedExportAddress || 'all'
      });

      const response = await fetch(`/api/omsk/export/excel?${params}`, {
        headers: {

        }
      });

      if (!response.ok) {
        throw new Error('Export failed');
      }

      // Create blob from response and download
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `omsk_orders_${exportStartDate}_${exportEndDate}.xlsx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

    } catch (error) {
      console.error('Export failed:', error);
      alert('Ошибка экспорта');
    } finally {
      setIsExporting(false);
    }
  };

  const categories = ['soup', 'broth', 'hot', 'salad', 'vegan', 'garnish', 'sauce', 'other'];
  const categoryLabels: Record<string, string> = {
    soup: 'Суп',
    broth: 'Бульон',
    hot: 'Горячее',
    salad: 'Салат',
    vegan: 'Веган',
    garnish: 'Гарнир',
    sauce: 'Соусы',
    other: 'Дополнительно'
  };

  return (
    <div
      className="min-h-screen min-w-0 flex flex-col"
      style={{ backgroundColor: palette.colors.background, color: palette.colors.text }}
    >
      {/* Header */}
      <header className="p-4 shadow-md" style={{ backgroundColor: '#1f2937' }}>
        <div className="container mx-auto flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <button
              onClick={() => navigate('/omsk')}
              className="text-white hover:underline"
            >
              ← К заказам
            </button>
            <h1 className="text-xl font-bold text-white">Админ Омск</h1>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              onClick={handleLogout}
              className="text-white hover:underline text-sm"
            >
              Выйти
            </button>
          </div>
        </div>
      </header>

      {/* Tabs */}
      <div className="w-full min-w-0 overflow-x-auto border-b" style={{ borderColor: palette.colors.border }}>
        <div className="flex w-max min-w-full">
          {(['weeks', 'menu', 'garnishes', 'sauces', 'pastries', 'vegan', 'disabled', 'orders', 'logs'] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className="shrink-0 whitespace-nowrap px-6 py-3 font-medium transition"
              style={{
                borderBottom: activeTab === tab ? `2px solid ${palette.colors.primary}` : '2px solid transparent',
                color: activeTab === tab ? palette.colors.primary : palette.colors.textSecondary,
                backgroundColor: activeTab === tab ? palette.colors.cardBg : 'transparent'
              }}
            >
              {tab === 'weeks' ? 'Недели' : tab === 'menu' ? 'Меню' : tab === 'garnishes' ? 'Гарниры' : tab === 'sauces' ? 'Соусы' : tab === 'pastries' ? 'Выпечка' : tab === 'vegan' ? 'Дополнительные блюда' : tab === 'disabled' ? 'Блокировка заказов' : tab === 'orders' ? 'Заказы' : 'Логи'}
            </button>
          ))}
        </div>
      </div>

      <main className="flex-grow min-w-0 w-full container mx-auto p-4 sm:p-6">
        {loading ? (
          <div className="text-center p-8">Загрузка...</div>
        ) : (
          <>
            {/* Weeks Tab */}
            {activeTab === 'weeks' && (
              <div className="space-y-4">
                <h2 className="text-2xl font-bold mb-6">Управление неделями</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  {weeks.map(week => (
                    <button
                      key={week.weekNumber}
                      onClick={() => setActiveWeek(week.weekNumber)}
                      disabled={saving}
                      className="p-6 rounded-lg border-2 transition-all"
                      style={{
                        borderColor: week.isActive ? palette.colors.primary : palette.colors.border,
                        backgroundColor: week.isActive ? palette.colors.primary + '20' : palette.colors.cardBg
                      }}
                    >
                      <div className="text-2xl font-bold mb-2">Неделя {week.weekNumber}</div>
                      <div
                        className="text-sm px-3 py-1 rounded-full"
                        style={{
                          backgroundColor: week.isActive ? palette.colors.primary : palette.colors.border,
                          color: week.isActive ? 'white' : palette.colors.textSecondary
                        }}
                      >
                        {week.isActive ? 'Активна' : 'Неактивна'}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="mt-8 p-4 rounded-lg" style={{ backgroundColor: palette.colors.cardBg }}>
                  <h3 className="font-bold mb-2">Текущая неделя</h3>
                  <p>Активная неделя: <strong>Неделя {weeks.find(w => w.isActive)?.weekNumber || '-'}</strong></p>
                  <p className="text-sm mt-2" style={{ color: palette.colors.textSecondary }}>
                    Система автоматически использует меню активной недели для заказов.
                  </p>
                </div>

                {/* Week Menu Viewer */}
                <div className="mt-8">
                  <h3 className="font-bold mb-4">Меню недели</h3>
                  <div className="flex flex-wrap gap-2 mb-4">
                    {weeks.map(week => (
                      <button
                        key={week.weekNumber}
                        onClick={() => setSelectedWeekForMenu(week.weekNumber)}
                        className="px-4 py-2 rounded"
                        style={{
                          backgroundColor: selectedWeekForMenu === week.weekNumber ? palette.colors.primary : palette.colors.border,
                          color: selectedWeekForMenu === week.weekNumber ? 'white' : palette.colors.text
                        }}
                      >
                        Неделя {week.weekNumber}
                      </button>
                    ))}
                  </div>

                  {selectedWeekForMenu && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {categories.map(cat => {
                        const weekDishes = dishes.filter(d => d.weekNumber === selectedWeekForMenu && d.category === cat);
                        if (weekDishes.length === 0) return null;
                        return (
                          <div key={cat} className="p-4 rounded-lg" style={{ backgroundColor: palette.colors.cardBg, borderColor: palette.colors.border, borderWidth: 1 }}>
                            <h4 className="font-bold mb-2" style={{ color: palette.colors.primary }}>{categoryLabels[cat]}</h4>
                            {weekDishes.map(dish => (
                              <div key={dish.id} className="min-w-0 break-words py-1">
                                <span>{dish.name}</span>
                              </div>
                            ))}
                          </div>
                        );
                      })}
                      {dishes.filter(d => d.weekNumber === selectedWeekForMenu).length === 0 && (
                        <p style={{ color: palette.colors.textSecondary }}>Нет блюд для этой недели</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Menu Tab */}
            {activeTab === 'menu' && (
              <div className="space-y-6">
                <h2 className="text-2xl font-bold mb-6">Управление меню</h2>

                {/* Add new dish form */}
                <div className="p-4 rounded-lg" style={{ backgroundColor: palette.colors.cardBg, borderColor: palette.colors.border, borderWidth: 1 }}>
                  <h3 className="font-bold mb-4">Добавить блюдо</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
                    <AdminInput id="omsk-dish-new-name" label="Название блюда"
                      type="text"
                      placeholder="Название блюда"
                      value={newDish.name}
                      onChange={e => setNewDish({ ...newDish, name: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminSelect id="omsk-dish-new-category" label="Категория"
                      value={newDish.category}
                      onChange={e => setNewDish({ ...newDish, category: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    >
                      {categories.map(cat => (
                        <option key={cat} value={cat}>{categoryLabels[cat]}</option>
                      ))}
                    </AdminSelect>
                    <AdminSelect id="omsk-dish-new-weekNumber" label="Неделя меню"
                      value={newDish.weekNumber}
                      onChange={e => setNewDish({ ...newDish, weekNumber: parseInt(e.target.value) })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    >
                      {[1,2,3,4,5].map(w => (
                        <option key={w} value={w}>Неделя {w}</option>
                      ))}
                    </AdminSelect>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
                    <AdminInput id="omsk-dish-new-composition" label="Состав"
                      type="text"
                      placeholder="Состав"
                      value={newDish.composition}
                      onChange={e => setNewDish({ ...newDish, composition: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-dish-new-protein" label="Белки (г)"
                      type="number"
                      placeholder="Белки (г)"
                      value={newDish.protein}
                      onChange={e => setNewDish({ ...newDish, protein: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-dish-new-carbs" label="Углеводы (г)"
                      type="number"
                      placeholder="Углеводы (г)"
                      value={newDish.carbs}
                      onChange={e => setNewDish({ ...newDish, carbs: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-dish-new-fats" label="Жиры (г)"
                      type="number"
                      placeholder="Жиры (г)"
                      value={newDish.fats}
                      onChange={e => setNewDish({ ...newDish, fats: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-dish-new-grams" label="Вес (г)"
                      type="number"
                      placeholder="Вес (г)"
                      value={newDish.grams}
                      onChange={e => setNewDish({ ...newDish, grams: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-dish-new-calories" label="Калории (ккал)"
                      type="number"
                      placeholder="Калории (ккал)"
                      value={newDish.calories}
                      onChange={e => setNewDish({ ...newDish, calories: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-4 mb-4 items-center">
                    <label htmlFor="omsk-dish-new-isVegan" className="flex items-center gap-2 cursor-pointer">
                      <input id="omsk-dish-new-isVegan"
                        type="checkbox"
                        checked={newDish.isVegan}
                        onChange={e => setNewDish({ ...newDish, isVegan: e.target.checked })}
                        className="w-4 h-4 shrink-0"
                      />
                      <span>Веган</span>
                    </label>
                    <label htmlFor="omsk-dish-new-isVegetarian" className="flex items-center gap-2 cursor-pointer">
                      <input id="omsk-dish-new-isVegetarian"
                        type="checkbox"
                        checked={newDish.isVegetarian}
                        onChange={e => setNewDish({ ...newDish, isVegetarian: e.target.checked })}
                        className="w-4 h-4 shrink-0"
                      />
                      <span>Вегетарианское</span>
                    </label>
                    <label htmlFor="omsk-dish-new-noGarnish" className="flex items-center gap-2 cursor-pointer">
                      <input id="omsk-dish-new-noGarnish"
                        type="checkbox"
                        checked={newDish.noGarnish}
                        onChange={e => setNewDish({ ...newDish, noGarnish: e.target.checked })}
                        className="w-4 h-4 shrink-0"
                      />
                      <span>Без гарнира</span>
                    </label>
                  </div>
                  <button
                    onClick={handleSaveDish}
                    disabled={saving || !newDish.name}
                    className="px-4 py-2 rounded text-white font-medium"
                    style={{ backgroundColor: palette.colors.primary }}
                  >
                    {saving ? 'Сохранение...' : 'Добавить'}
                  </button>
                </div>

                {editingDishId && editForm && (
                  <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
                    <div className="p-4 sm:p-6 rounded-lg max-w-2xl min-w-0 w-full max-h-[90vh] overflow-y-auto" style={{ backgroundColor: palette.colors.cardBg, borderColor: palette.colors.border, borderWidth: 1 }}>
                      <h3 className="font-bold mb-4">Редактировать блюдо</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                        <AdminInput id="omsk-dish-edit-name" label="Название блюда"
                          type="text"
                          placeholder="Название блюда"
                          value={editForm.name || ''}
                          onChange={e => setEditForm({ ...editForm, name: e.target.value })}
                          className="w-full min-w-0 px-3 py-2 rounded border"
                          style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                        />
                        <AdminSelect id="omsk-dish-edit-category" label="Категория"
                          value={editForm.category || 'hot'}
                          onChange={e => setEditForm({ ...editForm, category: e.target.value })}
                          className="w-full min-w-0 px-3 py-2 rounded border"
                          style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                        >
                          {categories.map(cat => (
                            <option key={cat} value={cat}>{categoryLabels[cat]}</option>
                          ))}
                        </AdminSelect>
                        <AdminSelect id="omsk-dish-edit-weekNumber" label="Неделя меню"
                          value={editForm.weekNumber || 1}
                          onChange={e => setEditForm({ ...editForm, weekNumber: parseInt(e.target.value) })}
                          className="w-full min-w-0 px-3 py-2 rounded border"
                          style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                        >
                          {[1,2,3,4,5].map(w => (
                            <option key={w} value={w}>Неделя {w}</option>
                          ))}
                        </AdminSelect>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
                        <AdminField id="omsk-dish-edit-composition" label="Состав">
                          <textarea
                            id="omsk-dish-edit-composition"
                            placeholder="Состав"
                            value={editForm.composition || ''}
                            onChange={e => setEditForm({ ...editForm, composition: e.target.value })}
                            className="w-full min-w-0 px-3 py-2 rounded border"
                            style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                          />
                        </AdminField>
                        <AdminInput id="omsk-dish-edit-protein" label="Белки (г)" type="number" placeholder="Белки (г)" value={editForm.protein ?? ''} onChange={e => setEditForm({ ...editForm, protein: e.target.value })} className="w-full min-w-0 px-3 py-2 rounded border" style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }} />
                        <AdminInput id="omsk-dish-edit-carbs" label="Углеводы (г)" type="number" placeholder="Углеводы (г)" value={editForm.carbs ?? ''} onChange={e => setEditForm({ ...editForm, carbs: e.target.value })} className="w-full min-w-0 px-3 py-2 rounded border" style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }} />
                        <AdminInput id="omsk-dish-edit-fats" label="Жиры (г)" type="number" placeholder="Жиры (г)" value={editForm.fats ?? ''} onChange={e => setEditForm({ ...editForm, fats: e.target.value })} className="w-full min-w-0 px-3 py-2 rounded border" style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }} />
                        <AdminInput id="omsk-dish-edit-grams" label="Вес (г)" type="number" placeholder="Вес (г)" value={editForm.grams ?? ''} onChange={e => setEditForm({ ...editForm, grams: e.target.value })} className="w-full min-w-0 px-3 py-2 rounded border" style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }} />
                        <AdminInput id="omsk-dish-edit-calories" label="Калории (ккал)" type="number" placeholder="Калории (ккал)" value={editForm.calories ?? ''} onChange={e => setEditForm({ ...editForm, calories: e.target.value })} className="w-full min-w-0 px-3 py-2 rounded border" style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }} />
                      </div>
                      <div className="flex flex-wrap gap-4 mb-4 items-center">
                        <label htmlFor="omsk-dish-edit-isVegan" className="flex items-center gap-2 cursor-pointer">
                          <input id="omsk-dish-edit-isVegan" type="checkbox" checked={!!editForm.isVegan} onChange={e => setEditForm({ ...editForm, isVegan: e.target.checked })} className="w-4 h-4 shrink-0" />
                          <span>Веган</span>
                        </label>
                        <label htmlFor="omsk-dish-edit-isVegetarian" className="flex items-center gap-2 cursor-pointer">
                          <input id="omsk-dish-edit-isVegetarian" type="checkbox" checked={!!editForm.isVegetarian} onChange={e => setEditForm({ ...editForm, isVegetarian: e.target.checked })} className="w-4 h-4 shrink-0" />
                          <span>Вегетарианское</span>
                        </label>
                        <label htmlFor="omsk-dish-edit-noGarnish" className="flex items-center gap-2 cursor-pointer">
                          <input id="omsk-dish-edit-noGarnish" type="checkbox" checked={!!editForm.noGarnish} onChange={e => setEditForm({ ...editForm, noGarnish: e.target.checked })} className="w-4 h-4 shrink-0" />
                          <span>Без гарнира</span>
                        </label>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button onClick={handleUpdateDish} disabled={saving} className="px-4 py-2 rounded text-white font-medium" style={{ backgroundColor: palette.colors.primary }}>{saving ? 'Сохранение...' : 'Сохранить'}</button>
                        <button onClick={handleCancelEdit} className="px-4 py-2 rounded" style={{ backgroundColor: palette.colors.border, color: palette.colors.text }}>Отмена</button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Dishes by category */}
                {categories.map(category => {
                  const categoryDishes = dishes.filter(d => d.category === category);
                  if (categoryDishes.length === 0) return null;
                  return (
                    <div key={category} className="space-y-2">
                      <h3 className="text-lg font-bold" style={{ color: palette.colors.primary }}>
                        {categoryLabels[category]} ({categoryDishes.filter(d => d.isActive).length})
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {categoryDishes.filter(d => d.isActive).map(dish => (
                          <div
                            key={dish.id}
                            className="min-w-0 break-words p-3 rounded flex flex-col gap-3"
                            style={{
                              backgroundColor: palette.colors.cardBg,
                              borderColor: palette.colors.border,
                              borderWidth: 1
                            }}
                          >
                            <div>
                              <div className="font-medium">{dish.name}</div>
                              <div className="text-sm" style={{ color: palette.colors.textSecondary }}>
                                Неделя {dish.weekNumber}
                              </div>
                              {(dish.composition || dish.protein || dish.carbs || dish.fats) && (
                                <div className="text-xs" style={{ color: palette.colors.textSecondary }}>
                                  {dish.composition && <span>{dish.composition}</span>}
                                  {dish.protein && <span> Б: {dish.protein}г</span>}
                                  {dish.carbs && <span> У: {dish.carbs}г</span>}
                                  {dish.fats && <span> Ж: {dish.fats}г</span>}
                                </div>
                              )}
                            </div>
                            <div className="flex gap-2 flex-wrap">
                              <button
                                onClick={() => toggleDishActive(dish)}
                                className="text-xs px-2 py-1 rounded"
                                style={{
                                  backgroundColor: dish.isActive ? palette.colors.primary + '20' : palette.colors.border,
                                  color: palette.colors.text
                                }}
                              >
                                {dish.isActive ? 'Активно' : 'Скрыто'}
                              </button>
                              <button
                                onClick={async () => {
                                  try {
                                    await fetch(`/api/omsk/dishes/${dish.id}`, {
                                      method: 'PATCH',
                                      headers: {
                                        'Content-Type': 'application/json',

                                      },
                                      body: JSON.stringify({ noGarnish: !dish.noGarnish })
                                    });
                                    setDishes(dishes.map(d => d.id === dish.id ? { ...d, noGarnish: !d.noGarnish } : d));
                                  } catch (error) {
                                    console.error('Failed to toggle noGarnish:', error);
                                  }
                                }}
                                className="text-xs px-2 py-1 rounded"
                                style={{
                                  backgroundColor: dish.noGarnish ? '#ef4444' + '30' : palette.colors.border,
                                  color: dish.noGarnish ? '#ef4444' : palette.colors.text
                                }}
                              >
                                {dish.noGarnish ? 'Без гарнира' : 'Гарнир'}
                              </button>
                              <button
                                onClick={() => handleStartEdit(dish)}
                                className="text-xs px-2 py-1 rounded"
                                style={{ backgroundColor: palette.colors.primary + '20', color: palette.colors.text }}
                              >
                                Редактировать
                              </button>
                              <button
                                onClick={() => handleDeleteDish(dish.id)}
                                aria-label={`Удалить блюдо ${dish.name}`}
                                className="text-red-500 hover:text-red-700"
                              >
                                ✕
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Garnishes Tab */}
            {activeTab === 'garnishes' && (
              <div className="space-y-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-center mb-6">
                  <h2 className="text-2xl font-bold">Управление гарнирами</h2>
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => window.open('/api/omsk/export/garnishes-sauces-template', '_blank')}
                      className="px-3 py-1 rounded text-sm"
                      style={{ backgroundColor: palette.colors.border, color: palette.colors.text }}
                    >
                      Экспорт шаблона
                    </button>
                    <label htmlFor="omsk-garnish-sauce-import" className="px-3 py-1 rounded text-sm cursor-pointer" style={{ backgroundColor: palette.colors.primary, color: 'white' }}>
                      Импорт из Excel
                      <input
                        id="omsk-garnish-sauce-import"
                        type="file"
                        accept=".xlsx"
                        onChange={handleImportGarnishesSauces}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {/* Add new garnish form */}
                <div className="p-4 rounded-lg" style={{ backgroundColor: palette.colors.cardBg, borderColor: palette.colors.border, borderWidth: 1 }}>
                  <h3 className="font-bold mb-4">Добавить гарнир</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
                    <AdminInput id="omsk-garnish-new-name" label="Название гарнира"
                      type="text"
                      placeholder="Название гарнира"
                      value={newGarnish.name}
                      onChange={e => setNewGarnish({ ...newGarnish, name: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-garnish-new-composition" label="Состав"
                      type="text"
                      placeholder="Состав"
                      value={newGarnish.composition}
                      onChange={e => setNewGarnish({ ...newGarnish, composition: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-garnish-new-grams" label="Вес (г)"
                      type="number"
                      placeholder="Вес (г)"
                      value={newGarnish.grams}
                      onChange={e => setNewGarnish({ ...newGarnish, grams: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-garnish-new-calories" label="Калории (ккал)"
                      type="number"
                      placeholder="Калории (ккал)"
                      value={newGarnish.calories}
                      onChange={e => setNewGarnish({ ...newGarnish, calories: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-garnish-new-protein" label="Белки (г)"
                      type="number"
                      placeholder="Белки (г)"
                      value={newGarnish.protein}
                      onChange={e => setNewGarnish({ ...newGarnish, protein: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-garnish-new-carbs" label="Углеводы (г)"
                      type="number"
                      placeholder="Углеводы (г)"
                      value={newGarnish.carbs}
                      onChange={e => setNewGarnish({ ...newGarnish, carbs: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-garnish-new-fats" label="Жиры (г)"
                      type="number"
                      placeholder="Жиры (г)"
                      value={newGarnish.fats}
                      onChange={e => setNewGarnish({ ...newGarnish, fats: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-4 mb-4 items-center">
                    <label htmlFor="omsk-garnish-new-isVegan" className="flex items-center gap-2 cursor-pointer">
                      <input id="omsk-garnish-new-isVegan"
                        type="checkbox"
                        checked={newGarnish.isVegan}
                        onChange={e => setNewGarnish({ ...newGarnish, isVegan: e.target.checked })}
                        className="w-4 h-4 shrink-0"
                      />
                      <span>Веган</span>
                    </label>
                    <label htmlFor="omsk-garnish-new-isVegetarian" className="flex items-center gap-2 cursor-pointer">
                      <input id="omsk-garnish-new-isVegetarian"
                        type="checkbox"
                        checked={newGarnish.isVegetarian}
                        onChange={e => setNewGarnish({ ...newGarnish, isVegetarian: e.target.checked })}
                        className="w-4 h-4 shrink-0"
                      />
                      <span>Вегетарианское</span>
                    </label>
                    <button
                      onClick={handleAddGarnish}
                      className="px-4 py-2 rounded text-white"
                      style={{ backgroundColor: palette.colors.primary }}
                    >
                      Добавить
                    </button>
                  </div>
                </div>

                {/* Garnishes list */}
                <div className="space-y-2">
                  {garnishes.map(garnish => (
                    <div key={garnish.id} className="min-w-0 break-words p-4 rounded-lg border grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center" style={{ backgroundColor: palette.colors.cardBg, borderColor: palette.colors.border }}>
                      <div>
                        <div className="font-semibold">{garnish.name}</div>
                        {garnish.composition && (
                          <div className="text-sm" style={{ color: palette.colors.textSecondary }}>{garnish.composition}</div>
                        )}
                        {(garnish.protein || garnish.carbs || garnish.fats || garnish.grams || garnish.calories) && (
                          <div className="text-xs" style={{ color: palette.colors.textSecondary }}>
                            {garnish.protein && <span>Б: {garnish.protein}г </span>}
                            {garnish.carbs && <span>У: {garnish.carbs}г </span>}
                            {garnish.fats && <span>Ж: {garnish.fats}г</span>}
                            {garnish.grams && <span> | {garnish.grams}г</span>}
                            {garnish.calories && <span> | {garnish.calories}ккал</span>}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => handleToggleGarnish(garnish.id)}
                          className="px-3 py-1 rounded text-sm"
                          style={{
                            backgroundColor: garnish.isActive ? palette.colors.primary + '20' : palette.colors.border,
                            color: palette.colors.text
                          }}
                        >
                          {garnish.isActive ? 'Активно' : 'Скрыто'}
                        </button>
                        <button
                          onClick={() => handleDeleteGarnish(garnish.id)}
                          aria-label={`Удалить гарнир ${garnish.name}`}
                          className="text-red-500 hover:text-red-700"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Sauces Tab */}
            {activeTab === 'sauces' && (
              <div className="space-y-6">
                <h2 className="text-2xl font-bold mb-6">Управление соусами</h2>

                {/* Add new sauce form */}
                <div className="p-4 rounded-lg" style={{ backgroundColor: palette.colors.cardBg, borderColor: palette.colors.border, borderWidth: 1 }}>
                  <h3 className="font-bold mb-4">Добавить соус</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
                    <AdminInput id="omsk-sauce-new-name" label="Название соуса"
                      type="text"
                      placeholder="Название соуса"
                      value={newSauce.name}
                      onChange={e => setNewSauce({ ...newSauce, name: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-sauce-new-composition" label="Состав"
                      type="text"
                      placeholder="Состав"
                      value={newSauce.composition}
                      onChange={e => setNewSauce({ ...newSauce, composition: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-sauce-new-grams" label="Вес (г)"
                      type="number"
                      placeholder="Вес (г)"
                      value={newSauce.grams}
                      onChange={e => setNewSauce({ ...newSauce, grams: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-sauce-new-calories" label="Калории (ккал)"
                      type="number"
                      placeholder="Калории (ккал)"
                      value={newSauce.calories}
                      onChange={e => setNewSauce({ ...newSauce, calories: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-4 mb-4 items-center">
                    <label htmlFor="omsk-sauce-new-isVegan" className="flex items-center gap-2 cursor-pointer">
                      <input id="omsk-sauce-new-isVegan"
                        type="checkbox"
                        checked={newSauce.isVegan}
                        onChange={e => setNewSauce({ ...newSauce, isVegan: e.target.checked })}
                        className="w-4 h-4 shrink-0"
                      />
                      <span>Веган</span>
                    </label>
                    <label htmlFor="omsk-sauce-new-isVegetarian" className="flex items-center gap-2 cursor-pointer">
                      <input id="omsk-sauce-new-isVegetarian"
                        type="checkbox"
                        checked={newSauce.isVegetarian}
                        onChange={e => setNewSauce({ ...newSauce, isVegetarian: e.target.checked })}
                        className="w-4 h-4 shrink-0"
                      />
                      <span>Вегетарианское</span>
                    </label>
                    <button
                      onClick={handleAddSauce}
                      className="px-4 py-2 rounded text-white"
                      style={{ backgroundColor: palette.colors.primary }}
                    >
                      Добавить
                    </button>
                  </div>
                </div>

                {/* Sauces list */}
                <div className="space-y-2">
                  {sauces.map(sauce => (
                    <div key={sauce.id} className="min-w-0 break-words p-4 rounded-lg border grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center" style={{ backgroundColor: palette.colors.cardBg, borderColor: palette.colors.border }}>
                      <div>
                        <div className="font-semibold">{sauce.name}</div>
                        {sauce.composition && (
                          <div className="text-sm" style={{ color: palette.colors.textSecondary }}>{sauce.composition}</div>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => handleToggleSauce(sauce.id)}
                          className="px-3 py-1 rounded text-sm"
                          style={{
                            backgroundColor: sauce.isActive ? palette.colors.primary + '20' : palette.colors.border,
                            color: palette.colors.text
                          }}
                        >
                          {sauce.isActive ? 'Активно' : 'Скрыто'}
                        </button>
                        <button
                          onClick={() => handleDeleteSauce(sauce.id)}
                          aria-label={`Удалить соус ${sauce.name}`}
                          className="text-red-500 hover:text-red-700"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Pastries Tab */}
            {activeTab === 'pastries' && (
              <div className="space-y-6">
                <h2 className="text-2xl font-bold mb-6">Управление выпечкой</h2>

                {/* Add new pastry form */}
                <div className="p-4 rounded-lg" style={{ backgroundColor: palette.colors.cardBg, borderColor: palette.colors.border, borderWidth: 1 }}>
                  <h3 className="font-bold mb-4">Добавить выпечку</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
                    <AdminInput id="omsk-pastry-new-name" label="Название выпечки"
                      type="text"
                      placeholder="Название выпечки"
                      value={newPastry.name}
                      onChange={e => setNewPastry({ ...newPastry, name: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-pastry-new-composition" label="Состав"
                      type="text"
                      placeholder="Состав"
                      value={newPastry.composition}
                      onChange={e => setNewPastry({ ...newPastry, composition: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-pastry-new-grams" label="Вес (г)"
                      type="number"
                      placeholder="Вес (г)"
                      value={newPastry.grams}
                      onChange={e => setNewPastry({ ...newPastry, grams: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-pastry-new-calories" label="Калории (ккал)"
                      type="number"
                      placeholder="Калории (ккал)"
                      value={newPastry.calories}
                      onChange={e => setNewPastry({ ...newPastry, calories: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-pastry-new-protein" label="Белки (г)"
                      type="number"
                      placeholder="Белки (г)"
                      value={newPastry.protein}
                      onChange={e => setNewPastry({ ...newPastry, protein: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-pastry-new-carbs" label="Углеводы (г)"
                      type="number"
                      placeholder="Углеводы (г)"
                      value={newPastry.carbs}
                      onChange={e => setNewPastry({ ...newPastry, carbs: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-pastry-new-fats" label="Жиры (г)"
                      type="number"
                      placeholder="Жиры (г)"
                      value={newPastry.fats}
                      onChange={e => setNewPastry({ ...newPastry, fats: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-4 mb-4 items-center">
                    <label htmlFor="omsk-pastry-new-isVegan" className="flex items-center gap-2 cursor-pointer">
                      <input id="omsk-pastry-new-isVegan"
                        type="checkbox"
                        checked={newPastry.isVegan}
                        onChange={e => setNewPastry({ ...newPastry, isVegan: e.target.checked })}
                        className="w-4 h-4 shrink-0"
                      />
                      <span>Веган</span>
                    </label>
                    <label htmlFor="omsk-pastry-new-isVegetarian" className="flex items-center gap-2 cursor-pointer">
                      <input id="omsk-pastry-new-isVegetarian"
                        type="checkbox"
                        checked={newPastry.isVegetarian}
                        onChange={e => setNewPastry({ ...newPastry, isVegetarian: e.target.checked })}
                        className="w-4 h-4 shrink-0"
                      />
                      <span>Вегетарианское</span>
                    </label>
                    <button
                      onClick={handleAddPastry}
                      className="px-4 py-2 rounded text-white"
                      style={{ backgroundColor: palette.colors.primary }}
                    >
                      Добавить
                    </button>
                  </div>
                </div>

                {/* Pastries list */}
                <div className="space-y-2">
                  {pastries.map(pastry => (
                    <div key={pastry.id} className="min-w-0 break-words p-4 rounded-lg border grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center" style={{ backgroundColor: palette.colors.cardBg, borderColor: palette.colors.border }}>
                      <div>
                        <div className="font-semibold">{pastry.name}</div>
                        {pastry.composition && (
                          <div className="text-sm" style={{ color: palette.colors.textSecondary }}>{pastry.composition}</div>
                        )}
                        {(pastry.protein || pastry.carbs || pastry.fats || pastry.grams || pastry.calories) && (
                          <div className="text-xs" style={{ color: palette.colors.textSecondary }}>
                            {pastry.protein && <span>Б: {pastry.protein}г </span>}
                            {pastry.carbs && <span>У: {pastry.carbs}г </span>}
                            {pastry.fats && <span>Ж: {pastry.fats}г</span>}
                            {pastry.grams && <span> | {pastry.grams}г</span>}
                            {pastry.calories && <span> | {pastry.calories}ккал</span>}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          onClick={() => handleTogglePastry(pastry.id)}
                          className="px-3 py-1 rounded text-sm"
                          style={{
                            backgroundColor: pastry.isActive ? palette.colors.primary + '20' : palette.colors.border,
                            color: palette.colors.text
                          }}
                        >
                          {pastry.isActive ? 'Активно' : 'Скрыто'}
                        </button>
                        <button
                          onClick={() => handleDeletePastry(pastry.id)}
                          aria-label={`Удалить выпечку ${pastry.name}`}
                          className="text-red-500 hover:text-red-700"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Vegan Dishes Tab */}
            {activeTab === 'vegan' && (
              <div className="space-y-6">
                <h2 className="text-2xl font-bold mb-6">Управление дополнительными блюдами</h2>

                {/* Add new vegan item form */}
                <div className="p-4 rounded-lg" style={{ backgroundColor: palette.colors.cardBg, borderColor: palette.colors.border, borderWidth: 1 }}>
                  <h3 className="font-bold mb-4">Добавить дополнительное блюдо</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
                    <AdminInput id="omsk-extra-new-name" label="Название блюда"
                      type="text"
                      placeholder="Название блюда"
                      value={newVeganItem.name}
                      onChange={e => setNewVeganItem({ ...newVeganItem, name: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-extra-new-price" label="Цена (₽)"
                      type="number"
                      placeholder="Цена"
                      value={newVeganItem.price}
                      onChange={e => setNewVeganItem({ ...newVeganItem, price: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-extra-new-composition" label="Состав"
                      type="text"
                      placeholder="Состав"
                      value={newVeganItem.composition}
                      onChange={e => setNewVeganItem({ ...newVeganItem, composition: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-extra-new-protein" label="Белки (г)"
                      type="number"
                      placeholder="Белки (г)"
                      value={newVeganItem.protein}
                      onChange={e => setNewVeganItem({ ...newVeganItem, protein: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-extra-new-carbs" label="Углеводы (г)"
                      type="number"
                      placeholder="Углеводы (г)"
                      value={newVeganItem.carbs}
                      onChange={e => setNewVeganItem({ ...newVeganItem, carbs: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-extra-new-fats" label="Жиры (г)"
                      type="number"
                      placeholder="Жиры (г)"
                      value={newVeganItem.fats}
                      onChange={e => setNewVeganItem({ ...newVeganItem, fats: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-extra-new-grams" label="Вес (г)"
                      type="number"
                      placeholder="Вес (г)"
                      value={newVeganItem.grams}
                      onChange={e => setNewVeganItem({ ...newVeganItem, grams: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-extra-new-calories" label="Калории (ккал)"
                      type="number"
                      placeholder="Калории (ккал)"
                      value={newVeganItem.calories}
                      onChange={e => setNewVeganItem({ ...newVeganItem, calories: e.target.value })}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-4 mb-4 items-center">
                    <label htmlFor="omsk-extra-new-isVegan" className="flex items-center gap-2 cursor-pointer">
                      <input id="omsk-extra-new-isVegan"
                        type="checkbox"
                        checked={newVeganItem.isVegan}
                        onChange={e => setNewVeganItem({ ...newVeganItem, isVegan: e.target.checked })}
                        className="w-4 h-4 shrink-0"
                      />
                      <span>Веган</span>
                    </label>
                    <label htmlFor="omsk-extra-new-isVegetarian" className="flex items-center gap-2 cursor-pointer">
                      <input id="omsk-extra-new-isVegetarian"
                        type="checkbox"
                        checked={newVeganItem.isVegetarian}
                        onChange={e => setNewVeganItem({ ...newVeganItem, isVegetarian: e.target.checked })}
                        className="w-4 h-4 shrink-0"
                      />
                      <span>Вегетарианское</span>
                    </label>
                    <button
                      onClick={handleAddVeganItem}
                      className="px-4 py-2 rounded text-white"
                      style={{ backgroundColor: palette.colors.primary }}
                    >
                      Добавить
                    </button>
                  </div>
                </div>

                {/* Vegan items list */}
                <div className="space-y-2">
                  {veganItems.map(item => (
                    <div key={item.id} className="min-w-0 break-words p-4 rounded-lg border grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start" style={{ backgroundColor: palette.colors.cardBg, borderColor: palette.colors.border }}>
                      <div className="flex-1 min-w-0 break-words">
                        <div className="font-semibold">{item.name}</div>
                        <div className="text-sm" style={{ color: palette.colors.textSecondary }}>
                          Цена: {item.price}₽
                        </div>
                        {item.composition && (
                          <div className="text-sm" style={{ color: palette.colors.textSecondary }}>
                            Состав: {item.composition}
                          </div>
                        )}
                        {(item.protein || item.carbs || item.fats) && (
                          <div className="text-sm" style={{ color: palette.colors.textSecondary }}>
                            Б: {item.protein || 0}г, У: {item.carbs || 0}г, Ж: {item.fats || 0}г
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2 shrink-0">
                        <button
                          onClick={() => handleToggleVeganItem(item.id)}
                          className="px-3 py-1 rounded text-sm"
                          style={{
                            backgroundColor: item.isActive ? palette.colors.primary + '20' : palette.colors.border,
                            color: palette.colors.text
                          }}
                        >
                          {item.isActive ? 'Активно' : 'Скрыто'}
                        </button>
                        <button
                          onClick={() => handleDeleteVeganItem(item.id)}
                          aria-label={`Удалить дополнительное блюдо ${item.name}`}
                          className="text-red-500 hover:text-red-700"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Disabled Dates Tab */}
            {activeTab === 'disabled' && (
              <div className="space-y-6">
                <h2 className="text-2xl font-bold mb-6">Управление блокировкой заказов</h2>

                {/* Add new disabled date range form */}
                <div className="p-4 rounded-lg" style={{ backgroundColor: palette.colors.cardBg, borderColor: palette.colors.border, borderWidth: 1 }}>
                  <h3 className="font-bold mb-4">Добавить период блокировки</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
                    <div className="min-w-0">
                      <label htmlFor="omsk-disabled-start" className="block text-sm font-medium mb-1" style={{ color: palette.colors.text }}>
                        Начальная дата
                      </label>
                      <input
                        id="omsk-disabled-start"
                        type="date"
                        value={newDisabledDate.startDate}
                        onChange={e => setNewDisabledDate({ ...newDisabledDate, startDate: e.target.value })}
                        className="w-full min-w-0 px-3 py-2 rounded border"
                        style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                      />
                    </div>
                    <div className="min-w-0">
                      <label htmlFor="omsk-disabled-end" className="block text-sm font-medium mb-1" style={{ color: palette.colors.text }}>
                        Конечная дата
                      </label>
                      <input
                        id="omsk-disabled-end"
                        type="date"
                        value={newDisabledDate.endDate}
                        onChange={e => setNewDisabledDate({ ...newDisabledDate, endDate: e.target.value })}
                        className="w-full min-w-0 px-3 py-2 rounded border"
                        style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                      />
                    </div>
                    <div className="min-w-0 sm:col-span-2">
                      <label htmlFor="omsk-disabled-message" className="block text-sm font-medium mb-1" style={{ color: palette.colors.text }}>
                        Причина блокировки
                      </label>
                      <input
                        id="omsk-disabled-message"
                        type="text"
                        placeholder="Например: Праздничный день, технические работы"
                        value={newDisabledDate.message}
                        onChange={e => setNewDisabledDate({ ...newDisabledDate, message: e.target.value })}
                        className="w-full min-w-0 px-3 py-2 rounded border"
                        style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.background, color: palette.colors.text }}
                      />
                    </div>
                  </div>
                  <button
                    onClick={handleAddDisabledDate}
                    className="px-4 py-2 rounded text-white"
                    style={{ backgroundColor: palette.colors.primary }}
                  >
                    Добавить блокировку
                  </button>
                </div>

                {/* Current disabled dates */}
                <div className="space-y-2">
                  <h3 className="font-bold mb-2">Текущие блокировки</h3>
                  {disabledDates && disabledDates.length > 0 ? (
                    disabledDates.map((range: any) => (
                      <div key={range.id} className="min-w-0 break-words p-4 rounded-lg border grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start" style={{ backgroundColor: palette.colors.cardBg, borderColor: palette.colors.border }}>
                        <div>
                          <div className="font-semibold">
                            {new Date(range.startDate).toLocaleDateString('ru-RU')} - {new Date(range.endDate).toLocaleDateString('ru-RU')}
                          </div>
                          {range.message && (
                            <div className="text-sm mt-1" style={{ color: palette.colors.textSecondary }}>
                              Причина: {range.message}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2 shrink-0">
                          <button
                            onClick={() => handleRemoveDisabledDate(range.id)}
                            className="px-3 py-1 rounded text-sm bg-red-500 text-white hover:bg-red-600"
                            disabled={saving}
                          >
                            Удалить
                          </button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center p-8 border-2 border-dashed rounded-lg" style={{ borderColor: palette.colors.border }}>
                      <p style={{ color: palette.colors.textSecondary }}>
                        Нет активных блокировок заказов
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Orders Tab */}
            {activeTab === 'orders' && (
              <div className="space-y-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:justify-between lg:items-end">
                  <h2 className="text-2xl font-bold">Заказы</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                    <AdminInput id="omsk-orders-date" label="Дата заказов"
                      type="date"
                      value={selectedDate}
                      onChange={e => setSelectedDate(e.target.value)}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.cardBg, color: palette.colors.text }}
                    />
                    <button
                      onClick={() => {
                        fetch(`/api/omsk/orders/${selectedDate}?address=all`)
                          .then(res => res.json())
                          .then(data => setOrders(data));
                      }}
                      className="px-4 py-2 rounded text-white"
                      style={{ backgroundColor: palette.colors.primary }}
                    >
                      Загрузить
                    </button>
                  </div>
                </div>

                {/* Date range for export */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-end gap-4 mb-4">
                  <span className="sm:col-span-2 lg:col-span-4" style={{ color: palette.colors.text }}>Экспорт за период:</span>
                  <AdminInput id="omsk-export-start" label="Начало периода"
                    type="date"
                    value={exportStartDate}
                    onChange={e => setExportStartDate(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 rounded border"
                    style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.cardBg, color: palette.colors.text }}
                  />
                  <AdminInput id="omsk-export-end" label="Конец периода"
                    type="date"
                    value={exportEndDate}
                    onChange={e => setExportEndDate(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 rounded border"
                    style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.cardBg, color: palette.colors.text }}
                  />
                  <AdminSelect id="omsk-export-address" label="Адрес доставки"
                    value={selectedExportAddress}
                    onChange={e => setSelectedExportAddress(e.target.value)}
                    className="w-full min-w-0 px-3 py-2 rounded border"
                    style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.cardBg, color: palette.colors.text }}
                  >
                    <option value="all">Все адреса</option>
                    <option value="office">Офис</option>
                    <option value="coffee-shop">Кофейня</option>
                  </AdminSelect>
                  <button
                    onClick={exportToExcel}
                    disabled={isExporting}
                    className="px-4 py-2 rounded border"
                    style={{ borderColor: palette.colors.border, color: palette.colors.text }}
                  >
                    {isExporting ? 'Экспорт...' : 'Экспорт Excel'}
                  </button>
                </div>

                {orders.length === 0 ? (
                  <div className="text-center p-8" style={{ color: palette.colors.textSecondary }}>
                    Нет заказов на эту дату
                  </div>
                ) : (
                  <div className="space-y-2">
                    {/* Summary */}
                    <div className="p-4 rounded-lg mb-4" style={{ backgroundColor: palette.colors.cardBg }}>
                      <div className="flex justify-between items-center">
                        <span>Всего заказов: <strong>{orders.length}</strong></span>
                      </div>
                    </div>

                    {orders.map(order => (
                      <div
                        key={order.id}
                        className="p-4 rounded-lg"
                        style={{
                          backgroundColor: palette.colors.cardBg,
                          borderColor: palette.colors.border,
                          borderWidth: 1
                        }}
                      >
                        <div className="min-w-0 break-words flex flex-col gap-2 sm:flex-row sm:justify-between sm:items-start">
                          <div className="min-w-0 break-words">
                            <div className="font-bold">{order.employeeName}</div>
                            <div className="text-sm" style={{ color: palette.colors.textSecondary }}>{order.department}</div>
                            <div className="text-sm mt-1">
                              {(order.items || []).map((i: any) => {
                                const garnishName = i.garnish ? (garnishes.find(g => g.id === i.garnish || g.name === i.garnish)?.name || i.garnishName || i.garnish) : null;
                                const sauceName = i.sauce ? (sauces.find(s => s.id === i.sauce || s.name === i.sauce)?.name || i.sauceName || i.sauce) : null;
                                const parts = [i.dishName];
                                if (garnishName) parts.push(`+ ${garnishName}`);
                                if (sauceName) parts.push(`+ ${sauceName}`);
                                return parts.join(' ');
                              }).join(', ')}
                            </div>
                            <div className="text-xs mt-1" style={{ color: palette.colors.textSecondary }}>
                              {order.address} • {order.orderDate}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Logs Tab */}
            {activeTab === 'logs' && (
              <div className="space-y-6">
                <div className="flex flex-col gap-4 lg:flex-row lg:justify-between lg:items-end">
                  <h2 className="text-2xl font-bold">Логи заказов</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 items-end">
                    <AdminInput id="omsk-logs-start" label="Начало периода"
                      type="date"
                      value={logsDateFrom}
                      onChange={e => setLogsDateFrom(e.target.value)}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.cardBg, color: palette.colors.text }}
                    />
                    <AdminInput id="omsk-logs-end" label="Конец периода"
                      type="date"
                      value={logsDateTo}
                      onChange={e => setLogsDateTo(e.target.value)}
                      className="w-full min-w-0 px-3 py-2 rounded border"
                      style={{ borderColor: palette.colors.border, backgroundColor: palette.colors.cardBg, color: palette.colors.text }}
                    />
                    <button
                      onClick={async () => {
                        const params = new URLSearchParams();
                        if (logsDateFrom) params.append('startDate', logsDateFrom);
                        if (logsDateTo) params.append('endDate', logsDateTo);
                        const res = await fetch(`/api/omsk/order-logs?${params}`, {
                          headers: {  }
                        });
                        const data = await res.json();
                        setOrderLogs(Array.isArray(data) ? data : []);
                      }}
                      className="px-4 py-2 rounded text-white"
                      style={{ backgroundColor: palette.colors.primary }}
                    >
                      Загрузить
                    </button>
                  </div>
                </div>

                {orderLogs.length === 0 ? (
                  <div className="text-center p-8" style={{ color: palette.colors.textSecondary }}>
                    Нет записей
                  </div>
                ) : (
                  <div className="space-y-2">
                    {orderLogs.map((log, index) => (
                      <div
                        key={log.id || index}
                        className="p-4 rounded-lg border"
                        style={{
                          backgroundColor: palette.colors.cardBg,
                          borderColor: palette.colors.border,
                          borderLeftWidth: '4px',
                          borderLeftColor: log.action === 'created' ? '#22c55e' : '#ef4444'
                        }}
                      >
                        <div className="min-w-0 break-words flex flex-col gap-2 sm:flex-row sm:justify-between sm:items-start">
                          <div className="min-w-0 break-words">
                            <div className="font-medium">
                              {log.action === 'created' ? '✅ Создан заказ' : '❌ Удалён заказ'}
                            </div>
                            <div className="text-sm mt-1">
                              <span style={{ color: palette.colors.textSecondary }}>ID заказа:</span> {log.orderId}
                            </div>
                            <div className="text-sm">
                              <span style={{ color: palette.colors.textSecondary }}>Сотрудник:</span> {log.employeeName || 'N/A'} • {log.department || 'N/A'}
                            </div>
                            <div className="text-sm">
                              <span style={{ color: palette.colors.textSecondary }}>IP адрес:</span> {log.performedBy || 'N/A'}
                            </div>
                          </div>
                          <div className="text-xs" style={{ color: palette.colors.textSecondary }}>
                            {log.timestamp ? new Date(log.timestamp).toLocaleString('ru-RU') : 'N/A'}
                          </div>
                        </div>
                        {log.details && (
                          <div className="text-xs break-words mt-2 p-2 rounded" style={{ backgroundColor: palette.colors.background }}>
                            <span style={{ color: palette.colors.textSecondary }}>Состав:</span>
                            {(() => {
                              try {
                                const items = JSON.parse(log.details);
                                return items.map((i: any) => i.dishName).join(', ');
                              } catch {
                                return log.details;
                              }
                            })()}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default OmskAdmin;
