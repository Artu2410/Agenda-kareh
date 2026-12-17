import React from 'react';
import { AlertCircle } from 'lucide-react';

// Animaciones con CSS (ui-fade-in / ui-pop-in en index.css) en lugar de framer-motion:
// este modal vive en el Sidebar y entraba en el bundle inicial de toda la app.
export const ConfirmModal = ({
  isOpen,
  title,
  message,
  confirmText = 'Confirmar',
  cancelText = 'Cancelar',
  danger = false,
  icon = AlertCircle,
  onConfirm,
  onCancel,
  isLoading = false,
}) => {
  const IconComponent = icon;

  if (!isOpen) return null;

  return (
    <div className="ui-fade-in fixed inset-0 z-120 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-md"
        onClick={onCancel}
      />

      <div
        className={`ui-pop-in relative mx-auto max-h-[calc(100dvh-2rem)] w-full max-w-sm overflow-y-auto rounded-2xl shadow-2xl backdrop-blur-xl border border-white/20 ${
          danger
            ? 'bg-red-50/95'
            : 'bg-white/95'
        }`}
      >
        <div
          className={`px-6 py-4 flex items-center gap-3 border-b ${
            danger
              ? 'bg-linear-to-r from-red-100/80 to-red-50/50 border-red-200'
              : 'bg-linear-to-r from-slate-100/80 to-slate-50/50 border-slate-200'
          }`}
        >
          <div
            className={`p-2 rounded-lg ${
              danger
                ? 'bg-red-100/60 text-red-600'
                : 'bg-slate-200/60 text-slate-600'
            }`}
          >
            <IconComponent size={20} />
          </div>
          <h2
            className={`text-lg font-bold ${
              danger ? 'text-red-900' : 'text-slate-900'
            }`}
          >
            {title}
          </h2>
        </div>

        <div className="px-6 py-4">
          <p className="text-slate-600 text-sm leading-relaxed">{message}</p>
        </div>

        <div className="px-6 py-4 bg-slate-50/50 border-t border-slate-200 flex gap-3 justify-end">
          <button
            onClick={onCancel}
            disabled={isLoading}
            className={`px-6 py-2 rounded-lg font-semibold transition-all duration-200 ${
              isLoading
                ? 'opacity-50 cursor-not-allowed'
                : 'hover:bg-slate-200/50 active:scale-95'
            } text-slate-700 bg-slate-100`}
          >
            {cancelText}
          </button>
          <button
            onClick={onConfirm}
            disabled={isLoading}
            className={`px-6 py-2 rounded-lg font-semibold transition-all duration-200 flex items-center gap-2 text-white ${
              danger
                ? 'bg-linear-to-r from-red-500 to-red-600 hover:shadow-lg hover:shadow-red-500/30'
                : 'bg-linear-to-r from-teal-500 to-teal-600 hover:shadow-lg hover:shadow-teal-500/30'
            } ${isLoading ? 'opacity-75 cursor-not-allowed' : 'hover:scale-[1.02] active:scale-95'}`}
          >
            {isLoading && (
              <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
            )}
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmModal;
