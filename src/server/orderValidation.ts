type Fields = Record<string, unknown>;

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function validItems(items: unknown): items is Fields[] {
  return Array.isArray(items) && items.every(item =>
    item && typeof item === 'object' && !Array.isArray(item) && text(item.dishId)
    && Object.values(item).every(v => v == null || ['string', 'boolean', 'number'].includes(typeof v))
    && ['garnish', 'sauce', 'selectedSideId', 'dishName', 'category', 'composition'].every(key =>
      item[key] == null || typeof item[key] === 'string')
    && (item.garnishInSameBox == null || typeof item.garnishInSameBox === 'boolean'));
}

export function validOrder(order: Fields | null | undefined) {
  if (!order || !text(order.employeeName) || !text(order.orderDate)
    || !/^\d{4}-\d{2}-\d{2}$/.test(order.orderDate)) return false;
  const date = new Date(order.orderDate);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === order.orderDate
    && ['department', 'floor', 'address', 'city', 'id', 'timestamp'].every(key =>
      order[key] == null || typeof order[key] === 'string')
    && validItems(order.items);
}

type Dish = {
  id: string; name: string; dishType?: string; category?: string; price?: number;
  isActive?: number | boolean; availableSideIds?: string[];
};

export function spbDishes(items: unknown, period?: { items?: Dish[] }, historical = false) {
  if (!validItems(items) || items.length !== 2 || items[0].dishId === items[1].dishId
    || !Array.isArray(period?.items)) return null;
  const selected: Dish[] = [];
  for (const item of items) {
    const dish = period.items.find(d => d.id === item.dishId);
    if (!dish || (!historical && (dish.isActive === false || dish.isActive === 0))) return null;
    if (!historical && item.selectedSideId && !dish.availableSideIds?.includes(String(item.selectedSideId))) return null;
    selected.push(dish);
  }
  const types = selected.map(d => d.dishType || ({
    'Горячее': 'hot', 'Супы': 'soup', 'Одно блюдо': 'soup', 'Салаты': 'salad',
  } as Record<string, string>)[d.category ?? '']);
  return types.includes('hot') && (types.includes('soup') || types.includes('salad')) ? selected : null;
}
