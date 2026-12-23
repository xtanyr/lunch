interface Nutrition {
  protein?: number;
  carbs?: number;
  fats?: number;
  grams?: number;
  calories?: number;
}

export default function DishNutrition({ value }: { value: Nutrition }) {
  const { protein, carbs, fats, grams, calories } = value;
  const macros = [
    protein && `Б: ${protein}г`, carbs && `У: ${carbs}г`, fats && `Ж: ${fats}г`,
  ].filter(Boolean).join(' ');
  const details = [macros, grams && `${grams}г`, calories && `${calories}ккал`].filter(Boolean).join(' | ');
  return details ? <div className="text-xs mt-1 text-gray-500">{details}</div> : null;
}
