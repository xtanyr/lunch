export const MAX_ORDER_PRICE = 450;

// Older menu records may only have a category and no individual price.
export const OMSK_CATEGORY_PRICES: Record<string, number> = {
  soup: 250, broth: 200, hot: 250, salad: 200, vegan: 200, other: 200,
  pastry: 0, garnish: 0, sauce: 0,
};

export function toKopecks(price: number) {
  return Math.round(price * 100);
}

export function omskDishPrice(dish: { price?: number } | null, category: string) {
  if (!dish || OMSK_CATEGORY_PRICES[category] === 0) return 0;
  const price = dish.price && dish.price > 0 ? dish.price : OMSK_CATEGORY_PRICES[category] ?? 0;
  return toKopecks(price) / 100;
}

export function sumPrices(...prices: number[]) {
  return prices.reduce((sum, price) => sum + toKopecks(price), 0) / 100;
}
