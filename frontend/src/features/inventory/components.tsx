import type { ReactNode } from 'react';
import { AppIcon } from '../../components/layout/AppIcon';

export type BadgeTone = 'green' | 'orange' | 'red' | 'blue' | 'gray';

export function PageHeader({
  title,
  description,
  breadcrumb,
  action,
}: {
  title: string;
  description?: ReactNode;
  breadcrumb?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div className="page-head-main">
        {breadcrumb && <div className="breadcrumb">{breadcrumb}</div>}
        <h1 className="page-title">{title}</h1>
        {description && <div className="page-subtitle">{description}</div>}
      </div>
      {action && <div className="head-actions">{action}</div>}
    </div>
  );
}

export function Badge({ children, tone = 'gray' }: { children: ReactNode; tone?: BadgeTone }) {
  return <span className={`badge badge-${tone}`}><i />{children}</span>;
}

export function SearchBox({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label?: string;
}) {
  return (
    <label className={label ? 'inventory-search inventory-search--labelled' : 'inventory-search'}>
      {label && <span className="inventory-search__label">{label}</span>}
      <span className="inventory-search__control">
        <AppIcon name="search" size={16} />
        <input
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          aria-label={label ?? placeholder}
        />
      </span>
    </label>
  );
}

export function FilterSelect({
  value,
  onChange,
  label,
  options,
  showLabel = false,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  options: Array<{ value: string; label: string; disabled?: boolean; count?: number }>;
  showLabel?: boolean;
}) {
  return (
    <label className={showLabel ? 'filter-select filter-select--labelled' : 'filter-select'}>
      {showLabel ? <span className="filter-select__label">{label}</span> : <span className="sr-only">{label}</span>}
      <select value={value} onChange={(event) => onChange(event.target.value)} aria-label={label}>
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled}>
            {option.label}{typeof option.count === 'number' ? ` (${option.count})` : ''}
          </option>
        ))}
      </select>
    </label>
  );
}

export function DataTable({
  headers,
  rows,
  emptyMessage = 'Không có dữ liệu phù hợp.',
}: {
  headers: string[];
  rows: ReactNode[][];
  emptyMessage?: string;
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead>
        <tbody>
          {rows.length > 0 ? rows.map((row, rowIndex) => (
            <tr key={rowIndex}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>
          )) : (
            <tr><td className="empty-cell" colSpan={headers.length}>{emptyMessage}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function getVisibleJournalPages(page: number, totalPages: number): number[] {
  const total = Math.max(1, totalPages);
  const current = Math.min(Math.max(1, page), total);
  if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
  // Cửa sổ 3 số liền kề quanh trang hiện tại, luôn đủ 3 số.
  let start = current - 1;
  if (start < 1) start = 1;
  if (start + 2 > total) start = total - 2;
  return [start, start + 1, start + 2];
}

export function Pagination({ count, page, totalPages, onPageChange }: { count: number; page?: number; totalPages?: number; onPageChange?: (page: number) => void }) {
  if (page !== undefined && totalPages !== undefined && onPageChange) {
    const total = Math.max(1, totalPages);
    const current = Math.min(Math.max(1, page), total);
    const windowPages = getVisibleJournalPages(current, total);
    // Luôn giữ trang đầu/cuối để định hướng, chèn "…" khi bị nhảy cóc.
    const numbered = Array.from(new Set([1, ...windowPages, total])).sort((a, b) => a - b);
    const items: Array<number | 'gap-start' | 'gap-end'> = [];
    numbered.forEach((p, idx) => {
      if (idx > 0 && p - (numbered[idx - 1] as number) > 1) {
        items.push(idx < numbered.length - 1 ? 'gap-start' : 'gap-end');
      }
      items.push(p);
    });
    return (
      <div className="pagination">
        <span>Hiển thị trang {current} / {total} trong {count} kết quả</span>
        <div role="navigation" aria-label="Phân trang nhật ký">
          <button type="button" aria-label="Trang trước" disabled={current <= 1} onClick={() => onPageChange(current - 1)}>‹</button>
          {items.map((item) =>
            typeof item === 'number' ? (
              <button
                key={item}
                type="button"
                aria-label={`Trang ${item}`}
                aria-current={item === current ? 'page' : undefined}
                className={item === current ? 'active' : undefined}
                onClick={() => onPageChange(item)}
              >
                {item}
              </button>
            ) : (
              <span key={item} aria-hidden="true" className="pagination-gap">…</span>
            ),
          )}
          <button type="button" aria-label="Trang sau" disabled={current >= total} onClick={() => onPageChange(current + 1)}>›</button>
        </div>
      </div>
    );
  }
  return (
    <div className="pagination">
      <span>Hiển thị {count === 0 ? 0 : 1}–{count} trong {count} kết quả</span>
      <div><button type="button" disabled>‹</button><button type="button" className="active">1</button><button type="button" disabled>›</button></div>
    </div>
  );
}

export function SourceBanner({ code, name, description }: { code: string; name: string; description: string }) {
  return (
    <div className="source-banner">
      <span className="source-badge">{code}</span>
      <div><b>{name}</b><small>{description}</small></div>
    </div>
  );
}

