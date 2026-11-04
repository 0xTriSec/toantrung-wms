import { auditLogMockData } from "./auditLogdata";

import type {
  AuditLogData,
  MockMode,
} from "./auditLogtypes";

const delay = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function getAuditLogData(
  mode: MockMode = "success"
): Promise<AuditLogData> {
  await delay(550);

  if (mode === "error") {
    throw new Error(
      "Không thể tải dữ liệu nhật ký hoạt động. Vui lòng thử lại."
    );
  }

  if (mode === "empty") {
    return {
      logs: [],
      roles: [],
      permissions: [],
    };
  }

  return structuredClone(auditLogMockData);
}