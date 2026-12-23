import React, { useState, useEffect } from 'react';
import DishNutrition from './DishNutrition';
import OrderDates from './OrderDates';
import OrderSelect from './OrderSelect';
import { useTheme } from '../theme/ThemeContext';
import { FLOOR_10_DEPARTMENTS, FLOOR_14_DEPARTMENTS, FLOOR_5_DEPARTMENTS } from '../constants';
import { SkeletonForm } from './ui/Skeleton';
import { getLastOrder, setLastOrder } from '../utils/localStorage';
import { buildRandomOrderItems } from '../utils/omskRandomOrder';
import { MAX_ORDER_PRICE, omskDishPrice, sumPrices } from '../utils/omskPricing';
import { getDisabledRanges, getOrderDateBlockInfo, getSelectedDateBlockInfo } from '../utils/orderDateBlock';

// Types for the new Omsk ordering system
interface DishItem {
  id: string;
  name: string;
  category: string;
  price: number;
  composition?: string;
  protein?: number;
  carbs?: number;
  fats?: number;
  grams?: number;
  calories?: number;
  isVegan?: boolean | number;
  isVegetarian?: boolean | number;
  noGarnish?: boolean | number;
}

interface OrderItem {
  dishId: string;
  dishName: string;
  category: string;
  price: number;
  garnish?: string;
  garnishName?: string;
  garnishComposition?: string;
  garnishGrams?: number;
  garnishCalories?: number;
  sauce?: string;
  sauceName?: string;
  sauceComposition?: string;
  sauceGrams?: number;
  sauceCalories?: number;
  protein?: number;
  carbs?: number;
  fats?: number;
  grams?: number;
  calories?: number;
  isVegan?: boolean | number;
  isVegetarian?: boolean | number;
  garnishInSameBox?: boolean; // New field to indicate if garnish should be in same box as dish
}

interface OmskOrderFormProps {
  currentOrder: any;
  setCurrentOrder: React.Dispatch<React.SetStateAction<any>>;
  onSubmit: () => void;
  isSubmitting: boolean;
  selectedAddress?: string;
  coffeeShop?: string;
  onAddressDisabled?: (address: string) => void;
  onNotification?: (type: 'success' | 'error', message: string) => void;
  onRandomComplete?: (date: string) => void;
  onOrderCreated?: (order: any) => void;
  onSubmitDirect?: (order: any) => Promise<any>;
}

// API functions
const fetchOmskMenu = async () => {
  const [week, vegan, other, garnishes, sauces, pastries, disabled] = await Promise.all([
    fetch('/api/omsk/active-week').then(r => r.json()),
    fetch('/api/omsk/vegan-items').then(r => r.json()),
    fetch('/api/omsk/other-items').then(r => r.json()),
    fetch('/api/omsk/garnishes').then(r => r.json()),
    fetch('/api/omsk/sauces').then(r => r.json()),
    fetch('/api/omsk/pastries').then(r => r.json()),
    fetch('/api/omsk/disabled-dates').then(r => r.json()),
  ]);

  let weekMenu: DishItem[] = [];
  if (week && week.weekNumber) {
    weekMenu = await fetch(`/api/omsk/week-menu/${week.weekNumber}`).then(r => r.json());
  }

  return { weekMenu, veganItems: vegan, otherItems: other, garnishes, sauces, pastries, disabledDates: disabled };
};

const OmskOrderForm: React.FC<OmskOrderFormProps> = ({
  currentOrder,
  setCurrentOrder,
  onSubmit,
  isSubmitting,
  selectedAddress = 'office',
  coffeeShop = '',
  onAddressDisabled,
  onNotification,
  onRandomComplete,
  onOrderCreated,
  onSubmitDirect,
}) => {
  const { palette } = useTheme();

  if (!currentOrder) {
    return <div>Loading...</div>;
  }

  // Floor selection state
  const [selectedFloor, setSelectedFloor] = useState<string>('');

  // Get departments based on selected floor
  const getFloorDepartments = () => {
    if (selectedFloor === '10') return FLOOR_10_DEPARTMENTS;
    if (selectedFloor === '14') return FLOOR_14_DEPARTMENTS;
    if (selectedFloor === '5') return FLOOR_5_DEPARTMENTS;
    return FLOOR_10_DEPARTMENTS;
  };

  // Auto-set department when coffee shop is selected
  useEffect(() => {
    if (selectedAddress !== 'office' && coffeeShop) {
      setCurrentOrder((prev: any) => ({ ...prev, department: coffeeShop, address: selectedAddress }));
    } else if (selectedAddress === 'office') {
      setCurrentOrder((prev: any) => ({
        ...prev, address: selectedAddress,
        department: prev.address?.startsWith('office') ? prev.department : '',
      }));
    }
  }, [selectedAddress, coffeeShop, setCurrentOrder]);

  const isCoffeeShop = selectedAddress !== 'office';

  const [weekMenu, setWeekMenu] = useState<DishItem[]>([]);
  const [veganItems, setVeganItems] = useState<DishItem[]>([]);
  const [otherItems, setOtherItems] = useState<DishItem[]>([]);
  const [garnishes, setGarnishes] = useState<any[]>([]);
  const [sauces, setSauces] = useState<any[]>([]);
  const [pastries, setPastries] = useState<any[]>([]);
  const [disabledDates, setDisabledDates] = useState<any>(null);
  const [hasOrderedToday, setHasOrderedToday] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Selected items state
  const [selectedSoup, setSelectedSoup] = useState<DishItem | null>(null);
  const [selectedPastry, setSelectedPastry] = useState<string>('');
  const [selectedHotDish, setSelectedHotDish] = useState<DishItem | null>(null);
  const [selectedSalad, setSelectedSalad] = useState<DishItem | null>(null);
  const [selectedVegan, setSelectedVegan] = useState<DishItem | null>(null);
  const [selectedOther, setSelectedOther] = useState<DishItem | null>(null);
  const [selectedGarnish, setSelectedGarnish] = useState<string>('');
  const [selectedHotSauce, setSelectedHotSauce] = useState<string>('');
  const [selectedVeganSauce, setSelectedVeganSauce] = useState<string>('');
  const [selectedOtherSauce, setSelectedOtherSauce] = useState<string>('');
  const [savedOrder, setSavedOrder] = useState<any>(null);

  const [selectedDates, setSelectedDates] = useState<string[]>([]);

  const [sendingBatch, setSendingBatch] = useState(false);
  const [randomExpanded, setRandomExpanded] = useState(false);
  const [isGeneratingRandom, setIsGeneratingRandom] = useState(false);
  const busy = isSubmitting || isGeneratingRandom || sendingBatch;

  useEffect(() => {
    const loadMenu = async () => {
      try {
        const data = await fetchOmskMenu();
        setWeekMenu(data.weekMenu);
        setVeganItems(data.veganItems);
        setOtherItems(data.otherItems);
        setGarnishes(data.garnishes);
        setSauces(data.sauces);
        setPastries(data.pastries || []);
        setDisabledDates(data.disabledDates);
      } catch (err) {
        setError('Failed to load menu');
      } finally {
        setIsLoading(false);
      }
    };
    loadMenu();
  }, []);

  useEffect(() => {
    let active = true;
    setSavedOrder(null);
    const loadLastOrder = async () => {
      if (!currentOrder?.employeeName || !currentOrder?.department) {
        return;
      }

      try {
        const saved = await getLastOrder(currentOrder.employeeName, currentOrder.department);
        if (active && saved && saved.items && saved.items.length > 0) {
          setSavedOrder(saved);
        }
      } catch (error) {
        console.error('Error loading last order:', error);
      }
    };

    loadLastOrder();
    return () => { active = false; };
  }, [currentOrder.employeeName, currentOrder.department]);

  // Check if user has already ordered on all selected dates
  useEffect(() => {
    const controller = new AbortController();
    const checkIfUserOrdered = async () => {
      if (!currentOrder?.employeeName || !currentOrder?.department || !selectedAddress || selectedDates.length === 0) {
        setHasOrderedToday(false);
        return;
      }

      try {
        const results = await Promise.all(
          selectedDates.map(async (date) => {
            const params = new URLSearchParams({
              employeeName: currentOrder.employeeName,
              department: currentOrder.department,
              orderDate: date,
              address: selectedAddress,
            });
            const response = await fetch(`/api/omsk/can-order?${params}`, { signal: controller.signal });
            const data = await response.json();
            if (!controller.signal.aborted && data.code === 'ADDRESS_DISABLED') onAddressDisabled?.(selectedAddress);
            return data.canOrder === true;
          })
        );
        // Block only when every selected date already has an order
        if (!controller.signal.aborted) setHasOrderedToday(results.every((canOrder) => !canOrder));
      } catch (error) {
        if (!controller.signal.aborted) console.error('Error checking if user ordered:', error);
      }
    };

    checkIfUserOrdered();
    return () => controller.abort();
  }, [currentOrder.employeeName, currentOrder.department, selectedDates, selectedAddress, onAddressDisabled]);

  // Match server: block when all selected dates fall in disabled ranges (see POST /api/omsk/orders)
  const orderDateBlock = getSelectedDateBlockInfo(selectedDates, disabledDates);
  const isOrderingDisabled = orderDateBlock.blocked;

  // Get dishes by category
  const soupDishes = weekMenu.filter(d => d.category === 'soup');
  const brothDishes = weekMenu.filter(d => d.category === 'broth');
  const hotDishes = weekMenu.filter(d => d.category === 'hot');
  const saladDishes = weekMenu.filter(d => d.category === 'salad');

  const totalPrice = sumPrices(
    omskDishPrice(selectedSoup, selectedSoup?.category ?? 'soup'),
    omskDishPrice(selectedHotDish, 'hot'), omskDishPrice(selectedSalad, 'salad'),
    omskDishPrice(selectedVegan, 'vegan'), omskDishPrice(selectedOther, 'other'),
  );
  const hasAnySelection = selectedSoup || selectedHotDish || selectedSalad || selectedVegan || selectedOther || !!selectedPastry || selectedGarnish || selectedHotSauce || selectedVeganSauce || selectedOtherSauce;
  const canSubmit = hasAnySelection && totalPrice <= MAX_ORDER_PRICE;

  function exceedsLimit(dish: DishItem, category: string, previous: DishItem | null, previousCategory = category) {
    return sumPrices(totalPrice, -omskDishPrice(previous, previousCategory), omskDishPrice(dish, category)) > MAX_ORDER_PRICE;
  }

  const renderSauceSelector = (
    title: string,
    selectedSauceId: string,
    setSelectedSauceId: React.Dispatch<React.SetStateAction<string>>
  ) => (
    <div className="mt-4">
      <h3 className="text-lg font-semibold mb-2" style={{ color: palette.colors.text }}>
        {title}
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
        {sauces.map(sauce => {
          const wouldExceed = totalPrice > MAX_ORDER_PRICE;
          const isSelected = selectedSauceId === sauce.id;
          return (
          <button
            key={sauce.id}
            aria-pressed={isSelected}
            onClick={() => {
              if (!wouldExceed || isSelected) {
                setSelectedSauceId(isSelected ? '' : sauce.id);
              }
            }}
            disabled={wouldExceed && !isSelected}
            className="p-3 text-left transition-colors disabled:cursor-not-allowed"
            style={{
              color: wouldExceed && !isSelected ? palette.colors.textSecondary : palette.colors.text
            }}
          >
            <div className="font-medium">
              {sauce.name}
              {(sauce.isVegan || sauce.isVegetarian) ? (
                <span className="ml-2">
                  {sauce.isVegan ? <span className="text-green-600">🌱</span> : null}
                  {!sauce.isVegan && sauce.isVegetarian ? <span className="text-green-500">🥬</span> : null}
                </span>
              ) : null}
            </div>
            {sauce.composition && (
              <div className="text-xs mt-1" style={{ color: palette.colors.textSecondary }}>
                {sauce.composition}
              </div>
            )}
            <DishNutrition value={sauce} />
          </button>
        );
        })}
      </div>
    </div>
  );

  // Validate combination
  const validateCombination = (): string | null => {
    const hasSoup = !!selectedSoup;
    const hasPastry = !!selectedPastry;
    const hasHot = !!selectedHotDish;
    const hasSalad = !!selectedSalad;
    const hasVegan = !!selectedVegan;
    const hasOther = !!selectedOther;
    const hasGarnish = !!selectedGarnish;
    const hasSauce = !!selectedHotSauce || !!selectedVeganSauce || !!selectedOtherSauce;

    // Pastry requires soup or broth
    if (hasPastry && !hasSoup) {
      return 'Выпечка только к супу или бульону';
    }

    // Allow any combination that has at least one main item (soup, hot dish, salad, vegan, or other)
    // Garnish is only allowed with a hot dish, sauce is allowed with hot/vegan/other
    if (hasSoup || hasHot || hasSalad || hasVegan || hasOther) {
      if (hasGarnish && !hasHot) {
        return 'Гарнир доступен только с горячим блюдом';
      }
      if (selectedHotSauce && !hasHot) {
        return 'Соус для горячего доступен только с горячим блюдом';
      }
      if (selectedVeganSauce && !hasVegan) {
        return 'Соус для дополнительного блюда доступен только при выборе этого блюда';
      }
      if (selectedOtherSauce && !hasOther) {
        return 'Соус для раздела "Дополнительно" доступен только при выборе этого блюда';
      }
      if (hasSauce && !hasHot && !hasVegan && !hasOther) {
        return 'Соусы доступны только с горячим или дополнительным блюдом';
      }
      return null;
    }

    return null; // Allow empty order
  };

  const validationError = validateCombination();

  // Reset all selections
  const resetSelections = () => {
    setSelectedSoup(null);
    setSelectedPastry('');
    setSelectedHotDish(null);
    setSelectedSalad(null);
    setSelectedVegan(null);
    setSelectedOther(null);
    setSelectedGarnish('');
    setSelectedHotSauce('');
    setSelectedVeganSauce('');
    setSelectedOtherSauce('');
  };

  // Quick reorder handler
  const handleQuickReorder = () => {
    if (!savedOrder) return;

    setCurrentOrder((prev: any) => ({
      ...prev,
      employeeName: savedOrder.employeeName || prev.employeeName,
      department: coffeeShop || savedOrder.department || prev.department,
    }));

    if (savedOrder.items && savedOrder.items.length > 0) {
      resetSelections();
      savedOrder.items.forEach((item: any) => {
        const itemCategory = item.category;

        if (itemCategory === 'soup' || itemCategory === 'broth') {
          const dish = weekMenu.find(d => d.id === item.dishId);
          if (dish) setSelectedSoup(dish);
        } else if (itemCategory === 'hot') {
          const dish = weekMenu.find(d => d.id === item.dishId);
          if (dish) {
            setSelectedHotDish(dish);
            if (item.garnish) {
              const garnishMatch = garnishes.find(g => g.id === item.garnish || g.id === item.garnishName);
              if (garnishMatch) setSelectedGarnish(garnishMatch.id);
            }
            if (item.sauce) {
              const sauceMatch = sauces.find(s => s.id === item.sauce || s.id === item.sauceName);
              if (sauceMatch) setSelectedHotSauce(sauceMatch.id);
            }
          }
        } else if (itemCategory === 'salad') {
          const dish = weekMenu.find(d => d.id === item.dishId) || saladDishes.find(d => d.id === item.dishId);
          if (dish) setSelectedSalad(dish);
        } else if (itemCategory === 'vegan') {
          const dish = veganItems.find(d => d.id === item.dishId);
          if (dish) {
            setSelectedVegan(dish);
            if (item.sauce) {
              const sauceMatch = sauces.find(s => s.id === item.sauce || s.id === item.sauceName);
              if (sauceMatch) setSelectedVeganSauce(sauceMatch.id);
            }
          }
        } else if (itemCategory === 'other') {
          const dish = otherItems.find(d => d.id === item.dishId);
          if (dish) {
            setSelectedOther(dish);
            if (item.sauce) {
              const sauceMatch = sauces.find(s => s.id === item.sauce || s.id === item.sauceName);
              if (sauceMatch) setSelectedOtherSauce(sauceMatch.id);
            }
          }
        } else if (itemCategory === 'pastry') {
          const pastry = pastries.find(p => p.id === item.dishId);
          if (pastry) setSelectedPastry(pastry.id);
        }
      });
    }

    if (savedOrder.orderDate && savedOrder.orderDate !== currentOrder.orderDate) {
      const savedDate = new Date(savedOrder.orderDate);
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      if (savedDate < today) {
        const newDate = today.toISOString().split('T')[0];
        setCurrentOrder((prev: any) => ({ ...prev, orderDate: newDate }));
      }
    }
  };

  const submitRandomOrderToAPI = async (order: any) => {
    const totalPrice = sumPrices(...order.items.map((item: OrderItem) => item.price));
    const response = await fetch('/api/omsk/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...order, totalPrice })
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to submit random order');
    }
    return response.json();
  };

  const handleRandomOrder = async () => {
    if (selectedAddress === 'office' && !selectedFloor) {
      onNotification?.('error', 'Выберите этаж');
      return;
    }
    if (selectedDates.length === 0) {
      onNotification?.('error', 'Выберите хотя бы одну дату');
      return;
    }
    if (!currentOrder.employeeName || !currentOrder.department) {
      onNotification?.('error', 'Введите имя сотрудника и отдел');
      return;
    }

    setIsGeneratingRandom(true);
    try {
      const [weekRes, veganRes, otherRes, garnishRes, sauceRes, pastryRes, disabledRes] = await Promise.all([
        fetch('/api/omsk/active-week').then((r) => r.json()),
        fetch('/api/omsk/vegan-items').then((r) => r.json()),
        fetch('/api/omsk/other-items').then((r) => r.json()),
        fetch('/api/omsk/garnishes').then((r) => r.json()),
        fetch('/api/omsk/sauces').then((r) => r.json()),
        fetch('/api/omsk/pastries').then((r) => r.json()),
        fetch('/api/omsk/disabled-dates').then((r) => r.json()),
      ]);

      let weekMenu: any[] = [];
      if (weekRes && weekRes.weekNumber) {
        const menuRes = await fetch(`/api/omsk/week-menu/${weekRes.weekNumber}`);
        weekMenu = await menuRes.json();
      }

      const menuData = {
        weekMenu,
        veganItems: veganRes,
        otherItems: otherRes,
        garnishes: garnishRes,
        sauces: sauceRes,
        pastries: pastryRes,
        disabledDates: disabledRes,
      };

      const dates = [...selectedDates].sort();

      let successCount = 0;
      let skipCount = 0;
      let lastOrderedDate = dates[0];
      let previousDayDishIds: string[] = [];
      let previousDayCategories: string[] = [];

      for (const date of dates) {
        const disabledRanges = getDisabledRanges(menuData.disabledDates);
        const isDisabled = disabledRanges.some((range) => date >= range.startDate && date <= range.endDate);
        if (isDisabled) {
          skipCount++;
          continue;
        }

        try {
          const canOrderRes = await fetch(
            `/api/omsk/can-order?employeeName=${encodeURIComponent(currentOrder.employeeName)}&department=${encodeURIComponent(currentOrder.department)}&orderDate=${date}&address=${encodeURIComponent(selectedAddress)}`
          );
          const canOrderData = await canOrderRes.json();
          if (canOrderData.code === 'ADDRESS_DISABLED') {
            onAddressDisabled?.(selectedAddress);
            return;
          }
          if (!canOrderData.canOrder) {
            skipCount++;
            continue;
          }
        } catch (e) {
          skipCount++;
          continue;
        }

        const items = buildRandomOrderItems(menuData, previousDayDishIds, previousDayCategories);
        if (!items || items.length === 0) {
          skipCount++;
          continue;
        }

        // Remember chosen dishes/categories so the next day avoids repeating them
        previousDayDishIds = items.map((i: any) => i.dishId).filter(Boolean);
        previousDayCategories = items
          .map((i: any) => i.category)
          .filter((c: string) => c && !['garnish', 'sauce', 'pastry'].includes(c));

        try {
          const order = {
            employeeName: currentOrder.employeeName,
            department: currentOrder.department,
            orderDate: date,
            items,
            address: selectedAddress === 'office' ? `office_${selectedFloor}` : selectedAddress,
          };

          await submitRandomOrderToAPI(order);
          successCount++;
          lastOrderedDate = date;
        } catch (e) {
          console.error(`Failed to submit random order for ${date}:`, e);
        }
      }

      if (successCount > 0) {
        onNotification?.('success', `Случайных заказов создано: ${successCount}${skipCount > 0 ? ` (пропущено ${skipCount})` : ''}`);
        onRandomComplete?.(lastOrderedDate);
      } else if (skipCount > 0) {
        onNotification?.('error', `Не удалось создать заказы (пропущено ${skipCount} дат)`);
      } else {
        onNotification?.('error', 'Не удалось создать заказы');
      }
    } catch (error) {
      console.error('Random order error:', error);
      onNotification?.('error', 'Ошибка генерации случайных заказов');
    } finally {
      setIsGeneratingRandom(false);
    }
  };

  const handleSubmit = async () => {
    // Validate floor selection for office orders
    if (selectedAddress === 'office' && !selectedFloor) {
      alert('Пожалуйста, выберите этаж');
      return;
    }
    if (selectedAddress === 'office' && !currentOrder.department) {
      alert('Пожалуйста, выберите отдел');
      return;
    }

    // Build order items
    const items: OrderItem[] = [];

    if (selectedSoup) {
      items.push({
        dishId: selectedSoup.id,
        dishName: selectedSoup.name,
        category: selectedSoup.category,
        price: omskDishPrice(selectedSoup, selectedSoup.category),
        protein: selectedSoup.protein,
        carbs: selectedSoup.carbs,
        fats: selectedSoup.fats,
      });
    }
    if (selectedPastry) {
      const pastryItem = pastries.find(p => p.id === selectedPastry);
      items.push({
        dishId: selectedPastry,
        dishName: pastryItem?.name || 'Выпечка',
        category: 'pastry',
        price: 0,
      });
    }
    if (selectedHotDish) {
      const garnishItem = garnishes.find(g => g.id === selectedGarnish);
      const sauceItem = sauces.find(s => s.id === selectedHotSauce);
      items.push({
        dishId: selectedHotDish.id,
        dishName: selectedHotDish.name,
        category: 'hot',
        price: omskDishPrice(selectedHotDish, 'hot'),
        protein: selectedHotDish.protein,
        carbs: selectedHotDish.carbs,
        fats: selectedHotDish.fats,
        grams: selectedHotDish.grams,
        calories: selectedHotDish.calories,
        ...(selectedGarnish && garnishItem ? {
          garnish: garnishItem.id,
          garnishName: garnishItem.name,
          garnishComposition: garnishItem.composition,
          garnishGrams: garnishItem.grams,
          garnishCalories: garnishItem.calories
        } : {}),
        ...(selectedHotSauce && sauceItem ? {
          sauce: sauceItem.id,
          sauceName: sauceItem.name,
          sauceComposition: sauceItem.composition,
          sauceGrams: sauceItem.grams,
          sauceCalories: sauceItem.calories
        } : {}),
        garnishInSameBox: true,
      });
    }
    if (selectedSalad) {
      items.push({
        dishId: selectedSalad.id,
        dishName: selectedSalad.name,
        category: 'salad',
        price: omskDishPrice(selectedSalad, 'salad'),
        protein: selectedSalad.protein,
        carbs: selectedSalad.carbs,
        fats: selectedSalad.fats,
        grams: selectedSalad.grams,
        calories: selectedSalad.calories,
      });
    }
    if (selectedVegan) {
      const sauceItem = sauces.find(s => s.id === selectedVeganSauce);
      items.push({
        dishId: selectedVegan.id,
        dishName: selectedVegan.name,
        category: 'vegan',
        price: omskDishPrice(selectedVegan, 'vegan'),
        protein: selectedVegan.protein,
        carbs: selectedVegan.carbs,
        fats: selectedVegan.fats,
        grams: selectedVegan.grams,
        calories: selectedVegan.calories,
        ...(selectedVeganSauce && sauceItem ? {
          sauce: sauceItem.id,
          sauceName: sauceItem.name,
          sauceComposition: sauceItem.composition,
          sauceGrams: sauceItem.grams,
          sauceCalories: sauceItem.calories
        } : {}),
      });
    }
    if (selectedOther) {
      const sauceItem = sauces.find(s => s.id === selectedOtherSauce);
      items.push({
        dishId: selectedOther.id,
        dishName: selectedOther.name,
        category: 'other',
        price: omskDishPrice(selectedOther, 'other'),
        protein: selectedOther.protein,
        carbs: selectedOther.carbs,
        fats: selectedOther.fats,
        grams: selectedOther.grams,
        calories: selectedOther.calories,
        ...(selectedOtherSauce && sauceItem ? {
          sauce: sauceItem.id,
          sauceName: sauceItem.name,
          sauceComposition: sauceItem.composition,
          sauceGrams: sauceItem.grams,
          sauceCalories: sauceItem.calories
        } : {}),
      });
    }

    const hasSelection = items.length > 0;
    if (!hasSelection) {
      alert('Выберите хотя бы одно блюдо');
      return;
    }

    if (selectedDates.length === 0) {
      alert('Выберите дату заказа');
      return;
    }

    const datesToSubmit = [...selectedDates];
    const address = selectedAddress === 'office' ? `office_${selectedFloor}` : selectedAddress;

    if (datesToSubmit.length === 1) {
      const date = datesToSubmit[0];
      setCurrentOrder((prev: any) => ({ ...prev, orderDate: date, items, address }));
      setLastOrder({
        employeeName: currentOrder.employeeName,
        department: currentOrder.department,
        items,
        address,
        orderDate: date
      });
      resetSelections();
      onSubmit();
      // Keep the next day ready only when it accepts orders.
      const baseDate = new Date(`${date}T00:00:00`);
      baseDate.setDate(baseDate.getDate() + 1);
      const nextDay = `${baseDate.getFullYear()}-${String(baseDate.getMonth() + 1).padStart(2, '0')}-${String(baseDate.getDate()).padStart(2, '0')}`;
      setSelectedDates(getOrderDateBlockInfo(nextDay, disabledDates).blocked ? [] : [nextDay]);
      return;
    }

    if (!onSubmitDirect) {
      alert('Пакетная отправка не настроена');
      return;
    }

    let successCount = 0;
    let skipCount = 0;

    setSendingBatch(true);
    try {
      for (const date of datesToSubmit) {
        try {
          const canOrderRes = await fetch(
            `/api/omsk/can-order?employeeName=${encodeURIComponent(currentOrder.employeeName)}&department=${encodeURIComponent(currentOrder.department)}&orderDate=${date}&address=${encodeURIComponent(selectedAddress)}`
          );
          const canOrderData = await canOrderRes.json();
          if (canOrderData.code === 'ADDRESS_DISABLED') {
            onAddressDisabled?.(selectedAddress);
            return;
          }
          if (!canOrderData.canOrder) {
            skipCount++;
            continue;
          }

          const order = {
            employeeName: currentOrder.employeeName,
            department: currentOrder.department,
            orderDate: date,
            items,
            address,
          };

          const created = await onSubmitDirect(order);
          successCount++;
          onOrderCreated?.(created);
        } catch (e) {
          console.error(`Failed to submit order for ${date}:`, e);
        }
      }
    } finally {
      setSendingBatch(false);
    }

    if (successCount > 0) {
      onNotification?.('success', `Заказов создано: ${successCount}${skipCount > 0 ? ` (пропущено ${skipCount})` : ''}`);
      setCurrentOrder({
        ...currentOrder,
        items: [],
        orderDate: datesToSubmit[datesToSubmit.length - 1],
        address,
      });
      resetSelections();
      setSelectedDates([]);
    } else if (skipCount > 0) {
      onNotification?.('error', `Не удалось создать заказы (пропущено ${skipCount} дат)`);
    } else {
      onNotification?.('error', 'Не удалось создать заказы');
    }
  };

  if (isLoading) {
    return <SkeletonForm />;
  }

  if (error) {
    return (
      <div className="flex justify-center items-center p-8">
        <div className="text-lg text-red-500">{error}</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className={'order-fields' + (isCoffeeShop ? ' is-cafe' : '')}>
        <div>
          <label htmlFor="order-name">Имя сотрудника</label>
          <input id="order-name" placeholder="Имя и фамилия" autoComplete="name"
            type="text"
            value={currentOrder.employeeName}
            onChange={(e) => setCurrentOrder({ ...currentOrder, employeeName: e.target.value })}
            className="w-full px-4 py-2 rounded-lg border"
            style={{
              borderColor: palette.colors.border,
              backgroundColor: palette.colors.cardBg,
              color: palette.colors.text
            }}
            required
          />
        </div>
        {!isCoffeeShop && <>
          <div>
            <span>Этаж</span>
            <OrderSelect label="Этаж" value={selectedFloor} placeholder="Этаж"
              options={['5', '10', '14'].map(id => ({ id, label: id + ' этаж' }))}
              onChange={floor => {
                if (floor === selectedFloor) return;
                setSelectedFloor(floor);
                setCurrentOrder((prev: any) => ({ ...prev, department: '' }));
              }} />
          </div>
          <div className="order-dept">
            <span>Отдел</span>
            <OrderSelect label="Отдел" value={selectedFloor ? currentOrder.department : ''} placeholder="Отдел"
              disabled={!selectedFloor} searchable={getFloorDepartments().length > 6}
              options={getFloorDepartments().map(label => ({ id: label, label }))}
              onChange={department => setCurrentOrder({ ...currentOrder, department })} />
          </div>
        </>}
        <OrderDates dates={selectedDates} onChange={setSelectedDates} disabledDates={disabledDates}
          disabled={busy} />
      </div>

      {/* Dish Selection */}
      <div className="order-menu space-y-4">
        {/* Random Order */}
        <div>
          <button
            type="button"
            onClick={() => setRandomExpanded(!randomExpanded)}
            className="flex items-center font-semibold"
            aria-expanded={randomExpanded}
          >
            <span>Случайный заказ на период</span>
            <svg
              className={`w-5 h-5 transition-transform duration-300 ${randomExpanded ? 'rotate-180' : ''}`}
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          <div
            inert={!randomExpanded}
            className="transition-all duration-300 ease-in-out"
            style={{
              maxHeight: randomExpanded ? '600px' : '0',
              opacity: randomExpanded ? 1 : 0,
              overflow: 'hidden'
            }}
          >
            <div className="py-2 space-y-4">
              <div className="text-sm" style={{ color: palette.colors.textSecondary }}>
                {selectedDates.length > 0
                  ? `Выбрано дат: ${selectedDates.length}. Будет создан максимально возможный заказ на каждую из них.`
                  : 'Сначала добавьте даты в поле выбора дат выше.'}
              </div>
              <button
                onClick={handleRandomOrder}
                disabled={busy || selectedDates.length === 0 || !currentOrder.employeeName || !currentOrder.department}
                className="w-full py-3 rounded-lg font-semibold text-white transition-all disabled:opacity-50"
                style={{
                  backgroundColor:
                    !isGeneratingRandom && selectedDates.length > 0 && currentOrder.employeeName && currentOrder.department
                      ? palette.colors.primary
                      : palette.colors.border,
                }}
              >
                {isGeneratingRandom ? 'Генерация...' : 'Случайный заказ'}
              </button>
            </div>
          </div>
        </div>

        {/* Soup / Broth */}
        {soupDishes.length > 0 && (
          <div>
            <h3 className="text-lg font-semibold mb-2" style={{ color: palette.colors.text }}>
              Суп
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {soupDishes.map(dish => {
                const wouldExceed = exceedsLimit(dish, dish.category, selectedSoup, selectedSoup?.category);
                const isSelected = selectedSoup?.id === dish.id;
                return (
                <button
                  key={dish.id}
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (!wouldExceed || isSelected) {
                      setSelectedSoup(isSelected ? null : dish);
                      if (isSelected) setSelectedPastry('');
                    }
                  }}
                  disabled={wouldExceed && !isSelected}
                  className={`p-3 text-left transition-colors ${wouldExceed && !isSelected ? 'opacity-40 cursor-not-allowed' : ''}`}
                  style={{
                    color: wouldExceed && !isSelected ? palette.colors.textSecondary : palette.colors.text
                  }}
                >
                  <div className="font-medium">
                    {dish.name}
                    {(dish.isVegan || dish.isVegetarian) ? (
                      <span className="ml-2">
                        {dish.isVegan ? <span className="text-green-600">🌱</span> : null}
                        {!dish.isVegan && dish.isVegetarian ? <span className="text-green-500">🥬</span> : null}
                      </span>
                    ) : null}
                  </div>
                  {dish.composition && (
                    <div className="text-xs mt-1" style={{ color: palette.colors.textSecondary }}>
                      {dish.composition}
                    </div>
                  )}
                  <DishNutrition value={dish} />
                </button>
              );
              })}
            </div>

            {/* Pastry option - appears when soup/broth is selected */}
            {selectedSoup && pastries.length > 0 && (
              <div className="mt-3">
                <label className="text-sm font-medium" style={{ color: palette.colors.text }}>
                  Выберите выпечку (бесплатно):
                </label>
                <OrderSelect label="Выпечка" value={selectedPastry} onChange={setSelectedPastry}
                  placeholder="Без выпечки" options={[{ id: '', label: 'Без выпечки' }, ...pastries.map(p => ({
                    id: p.id, label: p.name + (p.isVegan ? ' 🌱' : p.isVegetarian ? ' 🥬' : '')
                  }))]} />
              </div>
            )}
          </div>
        )}

        {/* Broth dishes */}
        {brothDishes.length > 0 && (
          <div>
            <h3 className="text-lg font-semibold mb-2" style={{ color: palette.colors.text }}>
              Бульон
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {brothDishes.map(dish => {
                const wouldExceed = exceedsLimit(dish, dish.category, selectedSoup, selectedSoup?.category);
                const isSelected = selectedSoup?.id === dish.id;
                return (
                <button
                  key={dish.id}
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (!wouldExceed || isSelected) {
                      setSelectedSoup(isSelected ? null : dish);
                      if (isSelected) setSelectedPastry('');
                    }
                  }}
                  disabled={wouldExceed && !isSelected}
                  className={`p-3 text-left transition-colors ${wouldExceed && !isSelected ? 'opacity-40 cursor-not-allowed' : ''}`}
                  style={{
                    color: wouldExceed && !isSelected ? palette.colors.textSecondary : palette.colors.text
                  }}
                >
                  <div className="font-medium">
                    {dish.name}
                    {(dish.isVegan || dish.isVegetarian) ? (
                      <span className="ml-2">
                        {dish.isVegan ? <span className="text-green-600">🌱</span> : null}
                        {!dish.isVegan && dish.isVegetarian ? <span className="text-green-500">🥬</span> : null}
                      </span>
                    ) : null}
                  </div>
                  {dish.composition && (
                    <div className="text-xs mt-1" style={{ color: palette.colors.textSecondary }}>
                      {dish.composition}
                    </div>
                  )}
                  <DishNutrition value={dish} />
                </button>
              );
              })}
            </div>
          </div>
        )}

        {/* Hot Dish */}
        {hotDishes.length > 0 && (
          <div>
            <h3 className="text-lg font-semibold mb-2" style={{ color: palette.colors.text }}>
              Горячее
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {hotDishes.map(dish => {
                const wouldExceed = exceedsLimit(dish, 'hot', selectedHotDish);
                const isSelected = selectedHotDish?.id === dish.id;
                return (
                <button
                  key={dish.id}
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (!wouldExceed || isSelected) {
                      setSelectedHotDish(isSelected ? null : dish);
                      setSelectedGarnish('');
                      setSelectedHotSauce('');
                    }
                  }}
                  disabled={wouldExceed && !isSelected}
                  className={`p-3 text-left transition-colors ${wouldExceed && !isSelected ? 'opacity-40 cursor-not-allowed' : ''}`}
                  style={{
                    color: wouldExceed && !isSelected ? palette.colors.textSecondary : palette.colors.text
                  }}
                >
                  <div className="font-medium">
                    {dish.name}
                    {(dish.isVegan || dish.isVegetarian) ? (
                      <span className="ml-2">
                        {dish.isVegan ? <span className="text-green-600">🌱</span> : null}
                        {!dish.isVegan && dish.isVegetarian ? <span className="text-green-500">🥬</span> : null}
                      </span>
                    ) : null}
                    {dish.noGarnish ? (
                      <span className="ml-2 text-xs text-neutral-500">(без гарнира)</span>
                    ) : null}
                  </div>
                  {dish.composition && (
                    <div className="text-xs mt-1" style={{ color: palette.colors.textSecondary }}>
                      {dish.composition}
                    </div>
                  )}
                  <DishNutrition value={dish} />
                </button>
              );
              })}
            </div>

            {/* Garnish - only show when hot dish is selected and noGarnish is not set */}
            {selectedHotDish && !selectedHotDish.noGarnish && (
              <div className="mt-4">
                <h3 className="text-lg font-semibold mb-2" style={{ color: palette.colors.text }}>
                  Гарнир (бесплатно)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {garnishes.map(garnish => {
                    const wouldExceed = totalPrice > MAX_ORDER_PRICE;
                    const isSelected = selectedGarnish === garnish.id;
                    return (
                    <button
                      key={garnish.id}
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (!wouldExceed || isSelected) {
                          setSelectedGarnish(isSelected ? '' : garnish.id);
                        }
                      }}
                      disabled={wouldExceed && !isSelected}
                      className={`p-3 text-left transition-colors ${wouldExceed && !isSelected ? 'opacity-40 cursor-not-allowed' : ''}`}
                      style={{
                        color: wouldExceed && !isSelected ? palette.colors.textSecondary : palette.colors.text
                      }}
                    >
                      <div className="font-medium">
                        {garnish.name}
                        {(garnish.isVegan || garnish.isVegetarian) ? (
                          <span className="ml-2">
                            {garnish.isVegan ? <span className="text-green-600">🌱</span> : null}
                            {!garnish.isVegan && garnish.isVegetarian ? <span className="text-green-500">🥬</span> : null}
                          </span>
                        ) : null}
                      </div>
                      {garnish.composition && (
                        <div className="text-xs mt-1" style={{ color: palette.colors.textSecondary }}>
                          {garnish.composition}
                        </div>
                      )}
                      <DishNutrition value={garnish} />
                    </button>
                  );
                  })}
                </div>

                {renderSauceSelector('Соусы к горячему (бесплатно)', selectedHotSauce, setSelectedHotSauce)}
              </div>
            )}
            {selectedHotDish && selectedHotDish.noGarnish && (
              <div className="mt-4 p-3 rounded-lg bg-neutral-100 border border-neutral-300">
                <div className="text-sm text-neutral-600" style={{ color: palette.colors.textSecondary }}>
                  К этому блюду гарнир не предусмотрен
                </div>
              </div>
            )}
            {selectedHotDish && selectedHotDish.noGarnish && renderSauceSelector('Соусы к горячему (бесплатно)', selectedHotSauce, setSelectedHotSauce)}
          </div>
        )}

        {/* Salad */}
        {saladDishes.length > 0 && (
          <div>
            <h3 className="text-lg font-semibold mb-2" style={{ color: palette.colors.text }}>
              Салат
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {saladDishes.map(dish => {
                const wouldExceed = exceedsLimit(dish, 'salad', selectedSalad);
                const isSelected = selectedSalad?.id === dish.id;
                return (
                <button
                  key={dish.id}
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (!wouldExceed || isSelected) {
                      setSelectedSalad(isSelected ? null : dish);
                    }
                  }}
                  disabled={wouldExceed && !isSelected}
                  className={`p-3 text-left transition-colors ${wouldExceed && !isSelected ? 'opacity-40 cursor-not-allowed' : ''}`}
                  style={{
                    color: wouldExceed && !isSelected ? palette.colors.textSecondary : palette.colors.text
                  }}
                >
                  <div className="font-medium">
                    {dish.name}
                    {(dish.isVegan || dish.isVegetarian) ? (
                      <span className="ml-2">
                        {dish.isVegan ? <span className="text-green-600">🌱</span> : null}
                        {!dish.isVegan && dish.isVegetarian ? <span className="text-green-500">🥬</span> : null}
                      </span>
                    ) : null}
                  </div>
                  {dish.composition && (
                    <div className="text-xs mt-1" style={{ color: palette.colors.textSecondary }}>
                      {dish.composition}
                    </div>
                  )}
                  <DishNutrition value={dish} />
                </button>
              );
              })}
            </div>
          </div>
        )}

        {/* Vegan Dishes */}
        {veganItems.length > 0 && (
          <div>
            <h3 className="text-lg font-semibold mb-2" style={{ color: palette.colors.text }}>
              Дополнительные блюда
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {veganItems.map(dish => {
                const wouldExceed = exceedsLimit(dish, 'vegan', selectedVegan);
                const isSelected = selectedVegan?.id === dish.id;
                return (
                <button
                  key={dish.id}
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (!wouldExceed || isSelected) {
                      setSelectedVegan(isSelected ? null : dish);
                      setSelectedVeganSauce('');
                    }
                  }}
                  disabled={wouldExceed && !isSelected}
                  className={`p-3 text-left transition-colors ${wouldExceed && !isSelected ? 'opacity-40 cursor-not-allowed' : ''}`}
                  style={{
                    color: wouldExceed && !isSelected ? palette.colors.textSecondary : palette.colors.text
                  }}
                >
                  <div className="font-medium">
                    {dish.name}
                    {(dish.isVegan || dish.isVegetarian) ? (
                      <span className="ml-2">
                        {dish.isVegan ? <span className="text-green-600">🌱</span> : null}
                        {!dish.isVegan && dish.isVegetarian ? <span className="text-green-500">🥬</span> : null}
                      </span>
                    ) : null}
                  </div>
                  {dish.composition && (
                    <div className="text-xs mt-1" style={{ color: palette.colors.textSecondary }}>
                      {dish.composition}
                    </div>
                  )}
                  <DishNutrition value={dish} />
                </button>
              );
              })}
            </div>
            {selectedVegan && renderSauceSelector('Соусы к дополнительному блюду (бесплатно)', selectedVeganSauce, setSelectedVeganSauce)}
          </div>
        )}

        {/* Other Dishes */}
        {otherItems.length > 0 && (
          <div>
            <h3 className="text-lg font-semibold mb-2" style={{ color: palette.colors.text }}>
              Дополнительно
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {otherItems.map(dish => {
                const wouldExceed = exceedsLimit(dish, 'other', selectedOther);
                const isSelected = selectedOther?.id === dish.id;
                return (
                <button
                  key={dish.id}
                  aria-pressed={isSelected}
                  onClick={() => {
                    if (!wouldExceed || isSelected) {
                      setSelectedOther(isSelected ? null : dish);
                      setSelectedOtherSauce('');
                    }
                  }}
                  disabled={wouldExceed && !isSelected}
                  className={`p-3 text-left transition-colors ${wouldExceed && !isSelected ? 'opacity-40 cursor-not-allowed' : ''}`}
                  style={{
                    color: wouldExceed && !isSelected ? palette.colors.textSecondary : palette.colors.text
                  }}
                >
                  <div className="font-medium">
                    {dish.name}
                    {(dish.isVegan || dish.isVegetarian) ? (
                      <span className="ml-2">
                        {dish.isVegan ? <span className="text-green-600">🌱</span> : null}
                        {!dish.isVegan && dish.isVegetarian ? <span className="text-green-500">🥬</span> : null}
                      </span>
                    ) : null}
                  </div>
                  {dish.composition && (
                    <div className="text-xs mt-1" style={{ color: palette.colors.textSecondary }}>
                      {dish.composition}
                    </div>
                  )}
                  <DishNutrition value={dish} />
                </button>
              );
              })}
            </div>
            {selectedOther && renderSauceSelector('Соусы к блюду "Дополнительно" (бесплатно)', selectedOtherSauce, setSelectedOtherSauce)}
          </div>
        )}

      {/* Order Summary */}
      {hasAnySelection && (
        <div
          className="p-4 rounded-lg"
          style={{
            backgroundColor: palette.colors.cardBg
          }}
        >
          <div className="font-semibold mb-2" style={{ color: palette.colors.text }}>Ваш заказ:</div>
          <div className="space-y-1 text-sm" style={{ color: palette.colors.textSecondary }}>
            {selectedSoup && <div>• {selectedSoup.category === 'broth' ? 'Бульон' : 'Суп'}: {selectedSoup.name}</div>}
            {selectedPastry && <div>• Выпечка: {pastries.find(p => p.id === selectedPastry)?.name}</div>}
            {selectedHotDish && (
              <div>
                • Горячее: {selectedHotDish.name}
                {selectedGarnish && <span> + {garnishes.find(g => g.id === selectedGarnish)?.name}</span>}
                {selectedHotSauce && <span> + {sauces.find(s => s.id === selectedHotSauce)?.name}</span>}
              </div>
            )}
            {selectedSalad && <div>• Салат: {selectedSalad.name}</div>}
            {selectedVegan && <div>• Дополнительное блюдо: {selectedVegan.name}{selectedVeganSauce ? ` + ${sauces.find(s => s.id === selectedVeganSauce)?.name}` : ''}</div>}
            {selectedOther && <div>• Другое: {selectedOther.name}{selectedOtherSauce ? ` + ${sauces.find(s => s.id === selectedOtherSauce)?.name}` : ''}</div>}
          </div>
        </div>
      )}

      {(validationError || totalPrice > MAX_ORDER_PRICE || isOrderingDisabled || hasOrderedToday) && (
        <div role="alert" className="space-y-2 text-red-500 text-sm">
          {validationError && <div>{validationError}</div>}
          {totalPrice > MAX_ORDER_PRICE && <div>Превышен лимит заказа. Измените набор блюд.</div>}
          {isOrderingDisabled && (
            <div className="font-semibold">{orderDateBlock.message || 'Прием заказов временно недоступен'}</div>
          )}
          {hasOrderedToday && <div className="font-semibold">Вы уже сделали заказ на этот день</div>}
        </div>
      )}

      {/* Quick Reorder Button */}
      {savedOrder && savedOrder.items && savedOrder.items.length > 0 && (
        <button
          type="button"
          onClick={handleQuickReorder}
          className="order-repeat w-full py-3 rounded-lg font-semibold border-2 transition-all hover:opacity-90"
          style={{
            borderColor: palette.colors.primary,
            color: palette.colors.primary,
            backgroundColor: 'transparent'
          }}
        >
          Повторить заказ ({savedOrder.items.length} {savedOrder.items.length === 1 ? 'блюдо' : savedOrder.items.length <= 4 ? 'блюда' : 'блюд'})
        </button>
      )}

      {/* Submit Button */}
      <button
        onClick={handleSubmit}
        disabled={!canSubmit || busy || !!validationError || isOrderingDisabled || hasOrderedToday}
        className="w-full py-3 rounded-lg font-semibold text-white transition-all disabled:opacity-50"
        style={{
          backgroundColor: canSubmit && !validationError && !isOrderingDisabled && !hasOrderedToday ? palette.colors.primary : palette.colors.border
        }}
      >
        {hasOrderedToday ? 'Уже заказано' : isOrderingDisabled ? 'Заказы заблокированы' : busy ? 'Отправка...' : 'Оформить заказ'}
      </button>
    </div>
  </div>
);
};

export default OmskOrderForm;
