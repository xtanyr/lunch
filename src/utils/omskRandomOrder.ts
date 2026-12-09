import { MAX_ORDER_PRICE, omskDishPrice, sumPrices } from './omskPricing';

/** Pick a random dish from the list, preferring dishes not in avoidIds (for day-to-day variety). */
export function pickRandomDish(dishes: any[], avoidIds: string[] = []): any | null {
  if (!dishes || dishes.length === 0) return null;
  const filtered = avoidIds.length > 0 ? dishes.filter((d) => !avoidIds.includes(d.id)) : [];
  const pool = filtered.length > 0 ? filtered : dishes;
  return pool[Math.floor(Math.random() * pool.length)];
}

export function buildRandomOrderItems(menuData: {
  weekMenu: any[];
  veganItems: any[];
  otherItems: any[];
  garnishes: any[];
  sauces: any[];
  pastries: any[];
}, avoidDishIds: string[] = [], avoidCategories: string[] = []): any[] | null {
  const { weekMenu, veganItems, otherItems, garnishes, sauces, pastries } = menuData;

  const soups = weekMenu.filter((d) => d.category === 'soup');
  const broths = weekMenu.filter((d) => d.category === 'broth');
  const hotDishes = weekMenu.filter((d) => d.category === 'hot');
  const saladDishes = weekMenu.filter((d) => d.category === 'salad');

  const pools: Record<string, any[]> = { soup: soups, hot: hotDishes, salad: saladDishes, broth: broths,
    vegan: veganItems, other: otherItems };
  const combinations = [
    ['soup', 'salad'], ['hot', 'salad'], ['broth', 'hot'], ['hot', 'vegan'],
    ['hot', 'other'], ['broth', 'salad'], ['soup'], ['hot'], ['salad'], ['broth'],
  ];
  // Choose only combinations that fit the limit at the current menu prices.
  let allCombos: { items: string[]; dishes: any[]; price: number }[] = [];
  for (const categories of combinations) {
    const [first, second] = categories;
    if (second && !pools[second].length) continue;
    const minSidePrice = second ? pools[second].reduce((min, d) => Math.min(min, omskDishPrice(d, second)), Infinity) : 0;
    const affordable = pools[first].filter(d => sumPrices(omskDishPrice(d, first), minSidePrice) <= MAX_ORDER_PRICE);
    const left = pickRandomDish(affordable, avoidDishIds);
    if (!left) continue;
    const firstPrice = omskDishPrice(left, first);
    const right = second && pickRandomDish(pools[second].filter(d => sumPrices(firstPrice, omskDishPrice(d, second)) <= MAX_ORDER_PRICE), avoidDishIds);
    allCombos.push({ items: categories, dishes: right ? [left, right] : [left], price: sumPrices(firstPrice, omskDishPrice(right, second)) });
  }

  if (avoidCategories.length > 0) {
    const filteredCombos = allCombos.filter((combo) => !combo.items.some((i) => avoidCategories.includes(i)));
    if (filteredCombos.length > 0) allCombos = filteredCombos;
  }

  if (allCombos.length === 0) return null;

  allCombos.sort((a, b) => b.price - a.price);
  const selectedCombo = allCombos[0];

  const items: any[] = [];
  for (const [index, itemType] of selectedCombo.items.entries()) {
    const dish = selectedCombo.dishes[index];
    switch (itemType) {
      case 'soup': {
        items.push({
          dishId: dish.id,
          dishName: dish.name,
          category: dish.category,
          price: omskDishPrice(dish, itemType),
          protein: dish.protein,
          carbs: dish.carbs,
          fats: dish.fats,
          grams: dish.grams,
          calories: dish.calories,
          isVegan: dish.isVegan,
          isVegetarian: dish.isVegetarian,
        });
        break;
      }
      case 'broth': {
        items.push({
          dishId: dish.id,
          dishName: dish.name,
          category: dish.category,
          price: omskDishPrice(dish, itemType),
          protein: dish.protein,
          carbs: dish.carbs,
          fats: dish.fats,
          grams: dish.grams,
          calories: dish.calories,
          isVegan: dish.isVegan,
          isVegetarian: dish.isVegetarian,
        });
        break;
      }
      case 'hot': {
        const hasGarnishOption = !dish.noGarnish && garnishes.length > 0;
        const selectedGarnish = hasGarnishOption ? garnishes[Math.floor(Math.random() * garnishes.length)] : null;
        const selectedSauce = sauces.length > 0 ? sauces[Math.floor(Math.random() * sauces.length)] : null;

        const item: any = {
          dishId: dish.id,
          dishName: dish.name,
          category: 'hot',
          price: omskDishPrice(dish, itemType),
          protein: dish.protein,
          carbs: dish.carbs,
          fats: dish.fats,
          grams: dish.grams,
          calories: dish.calories,
          garnishInSameBox: true,
        };

        if (selectedGarnish) {
          item.garnish = selectedGarnish.id;
          item.garnishName = selectedGarnish.name;
          item.garnishComposition = selectedGarnish.composition;
          item.garnishGrams = selectedGarnish.grams;
          item.garnishCalories = selectedGarnish.calories;
        }

        if (selectedSauce) {
          item.sauce = selectedSauce.id;
          item.sauceName = selectedSauce.name;
          item.sauceComposition = selectedSauce.composition;
          item.sauceGrams = selectedSauce.grams;
          item.sauceCalories = selectedSauce.calories;
        }

        items.push(item);
        break;
      }
      case 'salad': {
        items.push({
          dishId: dish.id,
          dishName: dish.name,
          category: 'salad',
          price: omskDishPrice(dish, itemType),
          protein: dish.protein,
          carbs: dish.carbs,
          fats: dish.fats,
          grams: dish.grams,
          calories: dish.calories,
          isVegan: dish.isVegan,
          isVegetarian: dish.isVegetarian,
        });
        break;
      }
      case 'vegan': {
        items.push({
          dishId: dish.id,
          dishName: dish.name,
          category: 'vegan',
          price: omskDishPrice(dish, itemType),
          protein: dish.protein,
          carbs: dish.carbs,
          fats: dish.fats,
          grams: dish.grams,
          calories: dish.calories,
          isVegan: dish.isVegan,
          isVegetarian: dish.isVegetarian,
        });
        break;
      }
      case 'other': {
        items.push({
          dishId: dish.id,
          dishName: dish.name,
          category: 'other',
          price: omskDishPrice(dish, itemType),
          protein: dish.protein,
          carbs: dish.carbs,
          fats: dish.fats,
          grams: dish.grams,
          calories: dish.calories,
          isVegan: dish.isVegan,
          isVegetarian: dish.isVegetarian,
        });
        break;
      }
    }
  }

  const hasSoupOrBroth = items.some((i) => i.category === 'soup' || i.category === 'broth');
  if (hasSoupOrBroth && pastries.length > 0) {
    const pastry = pastries[Math.floor(Math.random() * pastries.length)];
    items.push({ dishId: pastry.id, dishName: pastry.name, category: 'pastry', price: 0 });
  }

  return items;
}

export { OMSK_CATEGORY_PRICES, MAX_ORDER_PRICE, omskDishPrice } from './omskPricing';
