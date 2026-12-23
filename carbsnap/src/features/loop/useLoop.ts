import type { LoopContext } from '../../domain/mealLoop';
import { useStore } from '../../store/store';

export function useLoopContext(now: Date): LoopContext {
  const { state } = useStore();
  return { now, readings: state.readings, followGlucose: state.profile?.showGlucose !== false };
}
