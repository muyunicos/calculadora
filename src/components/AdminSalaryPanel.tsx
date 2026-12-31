import React from 'react';
import { Clock } from 'lucide-react';
import type { Config } from '../types';

interface AdminSalaryPanelProps {
  config: Config;
  handleConfigChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export const AdminSalaryPanel: React.FC<AdminSalaryPanelProps> = ({
  config,
  handleConfigChange,
}) => {
  return (
    <div className="cl-card bg-white p-6">
      <div className="mb-6">
        <h2 className="text-xl font-bold text-slate-800 flex items-center gap-2">
          <Clock className="w-6 h-6 text-blue-600" /> ¿Cuánto vale tu tiempo?
        </h2>
        <p className="text-xs text-slate-500 mt-1">
          Estos tres valores se mantienen sincronizados: cambiar el sueldo, las horas o el valor hora recalcula los otros.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 bg-slate-50 p-6 rounded-xl border border-slate-200">
        <div>
          <label className="block text-sm font-bold text-slate-700 mb-2">Sueldo pretendido ($/mes)</label>
          <input type="number" name="monthlySalary" value={config.monthlySalary} onChange={handleConfigChange} min="0" className="w-full p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-bold bg-white text-lg transition-all" />
        </div>
        <div>
          <label className="block text-sm font-bold text-slate-700 mb-2">Horas de trabajo a la semana</label>
          <input type="number" name="weeklyHours" value={config.weeklyHours} onChange={handleConfigChange} min="0" max="168" className="w-full p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-bold bg-white text-lg transition-all" />
        </div>
        <div>
          <label className="block text-sm font-bold text-slate-700 mb-2">Tu Valor Hora ($)</label>
          <input type="number" name="hourlyRate" value={config.hourlyRate} onChange={handleConfigChange} min="0" className="w-full p-3 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-blue-500 font-bold bg-white text-lg transition-all" />
        </div>
      </div>
    </div>
  );
};