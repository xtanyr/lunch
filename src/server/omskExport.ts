import { omskDishPrice, sumPrices } from '../utils/omskPricing';
export { OMSK_CATEGORY_PRICES } from '../utils/omskPricing';

type PriceMaps = Record<'week' | 'vegan' | 'other', Record<string, number>>;
type OrderItem = { category: string; dishId: string; price?: number };

export function computeCurrentItemPrice(item: OrderItem, priceMaps: PriceMaps): number {
  const { category, dishId } = item;
  const prices = category === 'vegan' || category === 'other' ? priceMaps[category] : priceMaps.week;
  // Imports keep distinct IDs for different prices. Legacy dishes can lack a priced menu row.
  const price = prices[dishId] > 0 ? prices[dishId] : item.price;
  return omskDishPrice({ price }, category);
}

export function computeCurrentOrderTotal(order: { items?: unknown; totalPrice?: number }, priceMaps: PriceMaps): number {
  if (!Array.isArray(order.items) || !order.items.length) return order.totalPrice ?? 0;
  return sumPrices(...order.items.map(item => computeCurrentItemPrice(item, priceMaps)));
}
