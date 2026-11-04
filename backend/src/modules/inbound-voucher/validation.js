export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = message => { throw new ApiError(400, message); };
function object(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('Body must be an object');
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail('Unknown field: ' + key);
}
function id(value, field) {
  if (typeof value !== 'string' || !value.trim() || value.length > 128) fail(field + ' must be a non-empty ID');
  return value.trim();
}
export function version(value) {
  object(value, ['version']);
  if (!Number.isSafeInteger(value.version) || value.version < 1) fail('version must be a positive integer');
  return value.version;
}
export function voucher(value, update = false) {
  object(value, ['warehouseId', 'receivedDate', 'supplierId', 'projectId', 'note', 'lines', ...(update ? ['version'] : [])]);
  const date = value.receivedDate;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) fail('receivedDate must be a valid YYYY-MM-DD date');
  if (!Array.isArray(value.lines) || !value.lines.length || value.lines.length > 200) fail('lines must contain 1 to 200 items');
  const result = { warehouseId: id(value.warehouseId, 'warehouseId'), receivedDate: date, supplierId: id(value.supplierId, 'supplierId'), lines: value.lines.map(line => {
    object(line, ['materialId', 'lotId', 'quantity']);
    if (typeof line.quantity !== 'string' || !/^(?=.*[1-9])(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/.test(line.quantity)) fail('quantity must be a positive decimal string (12 integer, 6 fractional digits)');
    return { materialId: id(line.materialId, 'materialId'), ...(line.lotId !== undefined ? {lotId: id(line.lotId, 'lotId')} : {}), quantity: line.quantity };
  }) };
  if (value.projectId !== undefined) result.projectId = id(value.projectId, 'projectId');
  if (value.note !== undefined) {
    if (typeof value.note !== 'string' || value.note.length > 2000) fail('note must be a string of at most 2000 characters');
    result.note = value.note;
  }
  if (update) result.version = version({version: value.version});
  return result;
}
