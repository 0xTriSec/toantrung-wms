
import type {
  CreateRedeliveryInput,
  CreateSupplierReturnInput,
  SupplierReturn,
  SupplierReturnStatus,
} from './supplierReturn.types';

const STORAGE_KEY = 'wms_supplier_returns';

// ==========================================
// 1. ĐỌC DANH SÁCH TRẢ HÀNG
// ==========================================

export function getSupplierReturns(): SupplierReturn[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed)
      ? (parsed as SupplierReturn[])
      : [];
  } catch {
    return [];
  }
}

// ==========================================
// 2. LƯU DANH SÁCH
// ==========================================

function saveSupplierReturns(
  returns: SupplierReturn[],
): void {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(returns),
  );
}

// ==========================================
// 3. LẤY YÊU CẦU TRẢ HÀNG THEO ID
// ==========================================

export function getSupplierReturnById(
  id: string,
): SupplierReturn | null {
  return (
    getSupplierReturns().find(
      (item) => item.id === id,
    ) ?? null
  );
}

// ==========================================
// 4. LẤY TRẢ HÀNG THEO PHIẾU NHẬP
// ==========================================

export function getSupplierReturnsByReceipt(
  receiptId: string,
): SupplierReturn[] {
  return getSupplierReturns().filter(
    (item) => item.receiptId === receiptId,
  );
}

// ==========================================
// 5. TÍNH SỐ LƯỢNG ĐÃ GIAO ĐẠT
// ==========================================

export function getAcceptedRedeliveryQuantity(
  item: SupplierReturn,
): number {
  return item.redeliveries
    .filter(
      (delivery) =>
        delivery.qualityResult === 'passed',
    )
    .reduce(
      (total, delivery) =>
        total + delivery.quantity,
      0,
    );
}

// ==========================================
// 6. TÍNH SỐ LƯỢNG CÒN THIẾU
// ==========================================

export function getRemainingRedeliveryQuantity(
  item: SupplierReturn,
): number {
  return Math.max(
    0,
    item.material.returnQuantity -
      getAcceptedRedeliveryQuantity(item),
  );
}

// ==========================================
// 7. XÁC ĐỊNH TRẠNG THÁI
// ==========================================

export function calculateSupplierReturnStatus(
  item: SupplierReturn,
): SupplierReturnStatus {
  const acceptedQuantity =
    getAcceptedRedeliveryQuantity(item);

  if (
    acceptedQuantity >=
    item.material.returnQuantity
  ) {
    return 'completed';
  }

  if (acceptedQuantity > 0) {
    return 'partially_redelivered';
  }

  return 'waiting_redelivery';
}

// ==========================================
// 8. TẠO MÃ TRẢ HÀNG
// ==========================================

function generateReturnCode(): string {
  const date = new Date();

  const datePart = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('');

  const randomPart = Math.random()
    .toString(36)
    .slice(2, 8)
    .toUpperCase();

  return `TH-${datePart}-${randomPart}`;
}

// ==========================================
// 9. TẠO YÊU CẦU TRẢ HÀNG
// ==========================================

export function createSupplierReturn(
  input: CreateSupplierReturnInput,
): SupplierReturn {
  const currentReturns = getSupplierReturns();

  if (
    !input.receiptId ||
    !input.material.materialCode ||
    !Number.isInteger(
      input.material.returnQuantity,
    ) ||
    input.material.returnQuantity <= 0
  ) {
    throw new Error(
      'Thông tin yêu cầu trả hàng không hợp lệ',
    );
  }

  // Một vật tư không được có hai yêu cầu
  // giao bù đang mở trên cùng phiếu.
  const duplicatedActiveReturn =
    currentReturns.some(
      (item) =>
        item.receiptId === input.receiptId &&
        item.material.materialCode ===
          input.material.materialCode &&
        item.status !== 'completed',
    );

  if (duplicatedActiveReturn) {
    throw new Error(
      'Vật tư này đã có yêu cầu trả hàng đang xử lý',
    );
  }

  const now = new Date().toISOString();

  const newReturn: SupplierReturn = {
    id: crypto.randomUUID(),
    returnCode: generateReturnCode(),

    receiptId: input.receiptId,
    documentNumber: input.documentNumber,
    supplierName: input.supplierName,

    material: { ...input.material },

    reason: input.reason,
    reasonNote: input.reasonNote.trim(),

    status: 'waiting_redelivery',
    redeliveries: [],

    createdAt: now,
    updatedAt: now,
  };

  saveSupplierReturns([
    newReturn,
    ...currentReturns,
  ]);

  return newReturn;
}

// ==========================================
// 10. GHI NHẬN NCC GIAO LẠI
// ==========================================

export function addSupplierRedelivery(
  returnId: string,
  input: CreateRedeliveryInput,
): SupplierReturn {
  const currentReturns = getSupplierReturns();

  const target = currentReturns.find(
    (item) => item.id === returnId,
  );

  if (!target) {
    throw new Error(
      'Không tìm thấy yêu cầu trả hàng',
    );
  }

  if (target.status === 'completed') {
    throw new Error(
      'Yêu cầu này đã giao đủ hàng',
    );
  }

  const remaining =
    getRemainingRedeliveryQuantity(target);

  if (
    !Number.isInteger(input.quantity) ||
    input.quantity <= 0 ||
    (
      input.qualityResult === 'passed' &&
      input.quantity > remaining
    )
  ) {
    throw new Error(
      'Số lượng giao lại không hợp lệ',
    );
  }

  const now = new Date().toISOString();

  const newDelivery = {
    id: crypto.randomUUID(),
    deliveredAt: now,
    quantity: input.quantity,
    qualityResult: input.qualityResult,
    note: input.note.trim(),
  };

  const updatedReturn: SupplierReturn = {
    ...target,
    redeliveries: [
      ...target.redeliveries,
      newDelivery,
    ],
    updatedAt: now,
  };

  updatedReturn.status =
    calculateSupplierReturnStatus(
      updatedReturn,
    );

  const updatedReturns = currentReturns.map(
    (item) =>
      item.id === returnId
        ? updatedReturn
        : item,
  );

  saveSupplierReturns(updatedReturns);

  return updatedReturn;
}
