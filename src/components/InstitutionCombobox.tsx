import { Check, ChevronDown, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { INSTITUTIONS_2026 } from '../data/institutions.ts';

interface InstitutionComboboxProps {
  value: string;
  onChange: (value: string) => void;
  hasError?: boolean;
}

const OTHER_OPTION = 'Lainnya (Pemerintah Daerah / Perguruan Tinggi / Organisasi / Swasta)';

export function InstitutionCombobox({ value, onChange, hasError }: InstitutionComboboxProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [customInstitution, setCustomInstitution] = useState('');
  const [isOtherSelected, setIsOtherSelected] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (value && !INSTITUTIONS_2026.includes(value)) {
      setIsOtherSelected(true);
      setCustomInstitution(value);
    } else if (value === OTHER_OPTION) {
      setIsOtherSelected(true);
    }
  }, [value]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const filteredInstitutions = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return INSTITUTIONS_2026;
    return INSTITUTIONS_2026.filter((item) => item.toLowerCase().includes(query));
  }, [search]);

  const handleSelect = (item: string) => {
    if (item === OTHER_OPTION) {
      setIsOtherSelected(true);
      onChange(customInstitution.trim());
    } else {
      setIsOtherSelected(false);
      setCustomInstitution('');
      onChange(item);
    }
    setIsOpen(false);
    setSearch('');
  };

  const displayLabel = isOtherSelected
    ? OTHER_OPTION
    : value || 'Pilih Kementerian / Lembaga (A–Z, Terbaru 2026)';

  return (
    <div ref={containerRef} className="space-y-2.5">
      <div className="relative">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm bg-white rounded-lg border transition-colors cursor-pointer ${
            hasError
              ? 'border-red-500 ring-2 ring-red-100'
              : isOpen
              ? 'border-[#0B1F3A] ring-2 ring-[#0B1F3A]/10'
              : 'border-slate-300 hover:border-slate-400'
          }`}
        >
          <span className={`truncate ${value || isOtherSelected ? 'text-slate-900' : 'text-slate-400'}`}>
            {displayLabel}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>

        {isOpen && (
          <div className="absolute z-40 mt-1.5 w-full bg-white rounded-xl border border-slate-200 shadow-lg overflow-hidden">
            <div className="p-2.5 border-b border-slate-200 bg-slate-50">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama kementerian atau lembaga (A–Z)..."
                  className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
                />
              </div>
            </div>

            <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
              {filteredInstitutions.length === 0 ? (
                <div className="px-4 py-6 text-sm text-slate-500 text-center">
                  Instansi tidak ditemukan. Pilih opsi &ldquo;Lainnya&rdquo; untuk mengisi manual.
                </div>
              ) : (
                filteredInstitutions.map((item) => {
                  const isSelected = isOtherSelected ? item === OTHER_OPTION : value === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => handleSelect(item)}
                      className={`w-full px-3.5 py-2.5 text-left text-sm flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#0B1F3A]/5 text-[#0B1F3A] font-medium'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="leading-snug">{item}</span>
                      {isSelected && <Check className="w-4 h-4 text-[#0B1F3A] shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {isOtherSelected && (
        <input
          type="text"
          value={customInstitution}
          onChange={(e) => {
            setCustomInstitution(e.target.value);
            onChange(e.target.value.trim());
          }}
          placeholder="Tuliskan nama instansi / pemerintah daerah / lembaga / organisasi Anda..."
          className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3A]"
        />
      )}
    </div>
  );
}
