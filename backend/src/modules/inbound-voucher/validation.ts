import type { CreateInboundVoucherDto, InboundLineDto, UpdateInboundVoucherDto } from './inbound-voucher.dto';

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

const fail = (message: string): never => { throw new ApiError(400, message); };

function object(value: unknown, allowed: readonly string[]): asserts value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail('Body must be an object');
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) if (!allowed.includes(key)) fail(`Unknown field: ${key}`);
}

function id(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 128) {
    fail(`${field} must be a non-empty ID`);
  }
  return (value as string).trim();
}

export function version(value: unknown): number {
  object(value, ['version']);
  if (!Number.isSafeInteger(value.version) || Number(value.version) < 1) {
    fail('version must be a positive integer');
  }
  return Number(value.version);
}

export function voucher(value: unknown): CreateInboundVoucherDto;
export function voucher(value: unknown, update: true): UpdateInboundVoucherDto;
export function voucher(value: unknown, update = false): CreateInboundVoucherDto | UpdateInboundVoucherDto {
  object(value, ['warehouseId', 'receivedDate', 'supplierId', 'projectId', 'note', 'lines', ...(update ? ['version'] : [])]);
  const date = value.receivedDate;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) {
    fail('receivedDate must be a valid YYYY-MM-DD date');
  }
  if (!Array.isArray(value.lines) || !value.lines.length || value.lines.length > 200) {
    fail('lines must contain 1 to 200 items');
  }

  const lines: InboundLineDto[] = (value.lines as unknown[]).map((line: unknown) => {
    object(line, ['materialId', 'lotId', 'quantity']);
    if (typeof line.quantity !== 'string'
      || !/^(?=.*[1-9])(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/.test(line.quantity)) {
      fail('quantity must be a positive decimal string (12 integer, 6 fractional digits)');
    }
    return {
      materialId: id(line.materialId, 'materialId'),
      ...(line.lotId !== undefined ? { lotId: id(line.lotId, 'lotId') } : {}),
      quantity: line.quantity as string,
    };
  });

  const result: CreateInboundVoucherDto = {
    warehouseId: id(value.warehouseId, 'warehouseId'),
    receivedDate: date as string,
    supplierId: id(value.supplierId, 'supplierId'),
    lines,
  };
  if (value.projectId !== undefined) result.projectId = id(value.projectId, 'projectId');
  if (value.note !== undefined) {
    if (typeof value.note !== 'string' || value.note.length > 2000) {
      fail('note must be a string of at most 2000 characters');
    }
    result.note = value.note as string;
  }
  if (update) return { ...result, version: version({ version: value.version }) };
  return result;
}
