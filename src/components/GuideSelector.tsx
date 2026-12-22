import React, { useState } from 'react';
import { GuideProfile } from '../types';
import { formatKsh, calculatePerGuideShare } from '../utils/experiencesLogic';
import { UserPlus, Check } from 'lucide-react';

interface GuideSelectorProps {
  guides: GuideProfile[];
  selectedGuides: string[];
  onChangeSelected: (names: string[]) => void;
  totalAmountKsh: number;
  onAddGuide?: (name: string) => Promise<void> | void;
  label?: string;
}

export const GuideSelector: React.FC<GuideSelectorProps> = ({
  guides,
  selectedGuides,
  onChangeSelected,
  totalAmountKsh,
  onAddGuide,
  label = 'Assign Tour Guide(s)',
}) => {
  const [newGuideName, setNewGuideName] = useState('');
  const [isAdding, setIsAdding] = useState(false);

  const activeGuides = guides.filter((g) => g.isActive);

  const toggleGuide = (name: string) => {
    if (selectedGuides.includes(name)) {
      onChangeSelected(selectedGuides.filter((g) => g !== name));
    } else {
      onChangeSelected([...selectedGuides, name]);
    }
  };

  const handleAdd = async () => {
    const clean = newGuideName.trim();
    if (!clean || !onAddGuide) return;
    setIsAdding(true);
    try {
      await onAddGuide(clean);
      if (!selectedGuides.includes(clean)) {
        onChangeSelected([...selectedGuides, clean]);
      }
      setNewGuideName('');
    } finally {
      setIsAdding(false);
    }
  };

  const perGuideShare = calculatePerGuideShare(totalAmountKsh, selectedGuides);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
          {label}
        </label>
        {selectedGuides.length > 0 && (
          <span className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
            {selectedGuides.length === 1
              ? `100% to ${selectedGuides[0]} (${formatKsh(perGuideShare)})`
              : `Split ${selectedGuides.length} ways · ${formatKsh(perGuideShare)} each`}
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {activeGuides.map((g) => {
          const isSelected = selectedGuides.includes(g.name);
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => toggleGuide(g.name)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                isSelected
                  ? 'bg-emerald-700 text-white border-emerald-700 dark:bg-emerald-600 dark:border-emerald-600'
                  : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
              }`}
            >
              {isSelected && <Check className="w-3 h-3 shrink-0" />}
              <span>{g.name}</span>
            </button>
          );
        })}
      </div>

      {onAddGuide && (
        <div className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={newGuideName}
            onChange={(e) => setNewGuideName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              }
            }}
            placeholder="Add new guide to roster..."
            className="flex-1 px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-600/30"
          />
          <button
            type="button"
            onClick={handleAdd}
            disabled={!newGuideName.trim() || isAdding}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Guide</span>
          </button>
        </div>
      )}
    </div>
  );
};
