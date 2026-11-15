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
  description?: string;
  breadcrumb?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-head">
      <div>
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

export function Pagination({ count, page, totalPages, onPageChange }: { count: number; page?: number; totalPages?: number; onPageChange?: (page: number) => void }) {
  if (page !== undefined && totalPages !== undefined && onPageChange) {
    return (
      <div className="pagination">
        <span>Hiển thị trang {page} / {Math.max(totalPages, 1)} trong {count} kết quả</span>
        <div>
          <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>‹</button>
          <button type="button" className="active">{page}</button>
          <button type="button" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>›</button>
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

