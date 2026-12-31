import type { Config } from '../types';

export const MAX_MONTHLY_SALARY = 1e9;
export const MAX_WEEKLY_HOURS = 168;
export const MAX_HOURLY_RATE = 1e7;

const WEEKS_PER_MONTH = 4.33;

type SalaryFields = Pick<Config, 'monthlySalary' | 'weeklyHours' | 'hourlyRate'>;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

/** Valor hora derivado del sueldo mensual y las horas semanales. */
export function hourlyFromSalary(monthlySalary: number, weeklyHours: number): number {
  const salary = clamp(monthlySalary, 0, MAX_MONTHLY_SALARY);
  const hours = clamp(weeklyHours, 0, MAX_WEEKLY_HOURS);
  if (hours <= 0) return 0;
  return Math.min(MAX_HOURLY_RATE, Math.round(salary / (hours * WEEKS_PER_MONTH)));
}

/** Sueldo mensual derivado del valor hora y las horas semanales. */
export function salaryFromHourly(hourlyRate: number, weeklyHours: number): number {
  const rate = clamp(hourlyRate, 0, MAX_HOURLY_RATE);
  const hours = clamp(weeklyHours, 0, MAX_WEEKLY_HOURS);
  if (hours <= 0) return 0;
  return Math.min(MAX_MONTHLY_SALARY, Math.round(rate * hours * WEEKS_PER_MONTH));
}

/**
 * Mantiene sincronizados los tres inputs de la UI de sueldo.
 * Cambiar sueldo u horas recalcula el valor hora; cambiar el valor hora recalcula el sueldo.
 */
export function syncSalaryField<T extends SalaryFields>(
  config: T,
  field: 'monthlySalary' | 'weeklyHours' | 'hourlyRate',
): T {
  if (field === 'hourlyRate') {
    if (config.weeklyHours <= 0) return config;
    return { ...config, monthlySalary: salaryFromHourly(config.hourlyRate, config.weeklyHours) };
  }
  return { ...config, hourlyRate: hourlyFromSalary(config.monthlySalary, config.weeklyHours) };
}