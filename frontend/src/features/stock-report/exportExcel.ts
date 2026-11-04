
import ExcelJS from "exceljs";

export interface ExcelReportRow {
  code: string;
  name: string;
  warehouse: string;
  unit: string;
  opening: number;
  inbound: number;
  outbound: number;
  closing: number;
}

export interface ExcelReportOptions {
  rows: ExcelReportRow[];
  fromDate: string;
  toDate: string;
  warehouseLabel: string;
  reportTypeLabel: string;
  groupOriginal: boolean;
}

function formatDate(value: string): string {
  const parts = value.split("-");

  if (parts.length !== 3) return value;

  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

// Ngăn ký tự điều khiển và giữ nội dung ở dạng text.
function safeText(value: string): string {
  return String(value)
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .slice(0, 500);
}

export async function exportStockReportExcel({
  rows,
  fromDate,
  toDate,
  warehouseLabel,
  reportTypeLabel,
  groupOriginal,
}: ExcelReportOptions): Promise<void> {
  if (!fromDate || !toDate || fromDate > toDate) {
    throw new Error("Khoảng thời gian báo cáo không hợp lệ.");
  }

  const workbook = new ExcelJS.Workbook();

  workbook.creator = "Toan Trung WMS";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Nhap Xuat Ton", {
    views: [{ state: "frozen", ySplit: 7 }],
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  sheet.columns = [
    { key: "stt", width: 9 },
    { key: "warehouse", width: 18 },
    { key: "code", width: 23 },
    { key: "name", width: 38 },
    { key: "unit", width: 13 },
    { key: "opening", width: 17 },
    { key: "inbound", width: 17 },
    { key: "outbound", width: 17 },
    { key: "closing", width: 18 },
  ];

  // Tiêu đề báo cáo
  sheet.mergeCells("A1:I2");

  const title = sheet.getCell("A1");

  title.value = "BÁO CÁO NHẬP - XUẤT - TỒN";
  title.font = {
    name: "Arial",
    bold: true,
    size: 16,
    color: { argb: "FF0756A6" },
  };
  title.alignment = {
    horizontal: "center",
    vertical: "middle",
  };

  sheet.getCell("A3").value = "Kỳ báo cáo:";
  sheet.getCell("B3").value =
    `${formatDate(fromDate)} - ${formatDate(toDate)}`;

  sheet.getCell("A4").value = "Kho:";
  sheet.getCell("B4").value = safeText(warehouseLabel);

  sheet.getCell("D4").value = "Loại báo cáo:";
  sheet.getCell("E4").value = safeText(reportTypeLabel);

  sheet.getCell("A5").value = "Gộp mã gốc:";
  sheet.getCell("B5").value = groupOriginal
    ? "Có"
    : "Không";

  // Dòng tiêu đề bảng
  const headingRow = sheet.getRow(7);

  headingRow.values = [
    "STT",
    "Kho",
    "Mã vật tư",
    "Tên vật tư",
    "ĐVT",
    "Tồn đầu",
    "Nhập",
    "Xuất",
    "Tồn cuối",
  ];

  headingRow.height = 28;

  headingRow.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF0756A6" },
    };

    cell.font = {
      bold: true,
      color: { argb: "FFFFFFFF" },
      name: "Arial",
    };

    cell.alignment = {
      vertical: "middle",
      horizontal: "center",
      wrapText: true,
    };
  });

  const totals = {
    opening: 0,
    inbound: 0,
    outbound: 0,
    closing: 0,
  };

  rows.forEach((item, index) => {
    const row = sheet.addRow({
      stt: index + 1,
      warehouse: safeText(item.warehouse),
      code: safeText(item.code),
      name: safeText(item.name),
      unit: safeText(item.unit),
      opening: item.opening,
      inbound: item.inbound,
      outbound: item.outbound,
      closing: item.closing,
    });

    row.height = 23;

    if (index % 2 === 1) {
      row.eachCell((cell) => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF0F6FC" },
        };
      });
    }

    for (let column = 6; column <= 9; column++) {
      row.getCell(column).numFmt = "#,##0.##;[Red](#,##0.##)";
    }

    totals.opening += item.opening;
    totals.inbound += item.inbound;
    totals.outbound += item.outbound;
    totals.closing += item.closing;
  });

  const totalRow = sheet.addRow({
    name: "TỔNG CỘNG",
    opening: totals.opening,
    inbound: totals.inbound,
    outbound: totals.outbound,
    closing: totals.closing,
  });

  totalRow.font = {
    bold: true,
    color: { argb: "FF0756A6" },
  };

  totalRow.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFDCECF9" },
    };
  });

  for (let column = 6; column <= 9; column++) {
    totalRow.getCell(column).numFmt =
      "#,##0.##;[Red](#,##0.##)";
  }

  // Tổng cộng chỉ có ý nghĩa khi các dòng cùng ĐVT.
  const units = new Set(rows.map((item) => item.unit));

  if (units.size > 1) {
    for (let column = 6; column <= 9; column++) {
      totalRow.getCell(column).value = null;
    }

    sheet.addRow([
      "Lưu ý: Không cộng tổng số lượng giữa các đơn vị tính khác nhau.",
    ]);
  }

  // Định dạng viền bảng
  for (
    let rowIndex = 7;
    rowIndex <= totalRow.number;
    rowIndex++
  ) {
    const row = sheet.getRow(rowIndex);

    for (let column = 1; column <= 9; column++) {
      row.getCell(column).border = {
        top: {
          style: "thin",
          color: { argb: "FFE2E8F0" },
        },
        bottom: {
          style: "thin",
          color: { argb: "FFE2E8F0" },
        },
      };
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();

  const blob = new Blob([new Uint8Array(buffer)], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `Bao_cao_NXT_${fromDate}_${toDate}.xlsx`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
}
