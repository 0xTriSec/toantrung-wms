/**
 * Gom + seed danh muc doi tac va cong trinh tu bang ke (P1.4).
 *
 * Nguon: cot "Ma KH" (doi tac), "Ma SPCT" (cong trinh), "Ma HD" (hop dong).
 * Do tren du lieu that: moi Ma SPCT chi di voi toi da 1 Ma HD nen lay
 * Ma SPCT lam code cong trinh, Ma HD lam contractNumber. Dong chi co
 * Ma HD thi lay Ma HD lam code cong trinh.
 *
 * planPartnersProjects la thuan tuy (khong truy cap DB) de dry-run;
 * seedPartnersProjects la idempotent (upsert theo code) de apply.
 */
import type { PrismaClient } from '@prisma/client';
import type { NormalizedVoucher } from './excel-reader';

export interface PlannedSupplier {
  /** Ma doi tac (cot Ma KH), da chuan hoa upper-case. */
  code: string;
  /** Ten tam de seed: BA bo sung sau. */
  name: string;
}

export interface PlannedProjectSite {
  /** Ma cong trinh (uu tien Ma SPCT, neu trong thi lay Ma HD). */
  code: string;
  /** So hop dong/bao gia (uu tien Ma HD, neu trong thi lay Ma SPCT). */
  contractNumber: string;
}

export interface PartnersProjectsPlan {
  suppliers: PlannedSupplier[];
  projectSites: PlannedProjectSite[];
  stats: {
    supplierCodes: number;
    projectSiteCodes: number;
    vouchersWithPartner: number;
    vouchersWithProject: number;
  };
}

/** Chuan hoa ma cong trinh/hop dong: giu nguyen hoa/thuong de khong vo HD. */
function cleanContract(value: string | undefined): string {
  return (value ?? '').trim();
}

/**
 * Gom NCC va cong trinh tu 2 bang ke nhap/xuat.
 *
 * - Bo qua dong khong co Ma KH / Ma SPCT / Ma HD.
 * - Ma KH giu upper-case nhu excel-reader da chuan hoa.
 * - Ma SPCT/HD giu nguyen chuoi goc (trim), code cong trinh lay theo
 *   quy tac SPCT || HD de khong mat dong chi co HD.
 */
export function planPartnersProjects(
  inbound: NormalizedVoucher[],
  outbound: NormalizedVoucher[],
): PartnersProjectsPlan {
  const supplierByCode = new Map<string, PlannedSupplier>();
  const projectByCode = new Map<string, PlannedProjectSite>();
  let vouchersWithPartner = 0;
  let vouchersWithProject = 0;

  const all = [...inbound, ...outbound];
  for (const voucher of all) {
    let hasPartner = false;
    let hasProject = false;
    for (const line of voucher.lines) {
      const partner = (line.partnerCode ?? '').trim().toUpperCase();
      if (partner) {
        hasPartner = true;
        if (!supplierByCode.has(partner)) {
          supplierByCode.set(partner, {
            code: partner,
            name: `Doi tac ${partner}`,
          });
        }
      }

      const spct = cleanContract(line.projectCode);
      const hd = cleanContract(line.contractCode);
      const projectCode = spct || hd;
      const contractNumber = hd || spct;
      if (projectCode) {
        hasProject = true;
        const existing = projectByCode.get(projectCode);
        if (!existing) {
          projectByCode.set(projectCode, {
            code: projectCode,
            contractNumber,
          });
        } else if (!existing.contractNumber && contractNumber) {
          existing.contractNumber = contractNumber;
        }
      }
    }
    if (hasPartner) vouchersWithPartner += 1;
    if (hasProject) vouchersWithProject += 1;
  }

  return {
    suppliers: [...supplierByCode.values()].sort((a, b) =>
      a.code < b.code ? -1 : a.code > b.code ? 1 : 0,
    ),
    projectSites: [...projectByCode.values()].sort((a, b) =>
      a.code < b.code ? -1 : a.code > b.code ? 1 : 0,
    ),
    stats: {
      supplierCodes: supplierByCode.size,
      projectSiteCodes: projectByCode.size,
      vouchersWithPartner,
      vouchersWithProject,
    },
  };
}

export interface SeedPartnersProjectsResult {
  suppliersCreated: number;
  suppliersReused: number;
  projectSitesCreated: number;
  projectSitesReused: number;
  projectSitesContractFilled: number;
}

/**
 * Ghi danh muc doi tac/cong trinh vao database.
 *
 * Dung upsert theo code nen chay lai an toan. Khong ghi de name da co
 * (giua ten BA da sua thu cong). Chi fill contractNumber khi dang trong.
 */
export async function seedPartnersProjects(
  prisma: PrismaClient,
  planned: PartnersProjectsPlan,
): Promise<SeedPartnersProjectsResult> {
  let suppliersCreated = 0;
  let suppliersReused = 0;
  for (const supplier of planned.suppliers) {
    const existing = await prisma.supplier.findUnique({
      where: { code: supplier.code },
      select: { id: true },
    });
    if (existing) {
      suppliersReused += 1;
      continue;
    }
    await prisma.supplier.create({
      data: { code: supplier.code, name: supplier.name },
    });
    suppliersCreated += 1;
  }

  let projectSitesCreated = 0;
  let projectSitesReused = 0;
  let projectSitesContractFilled = 0;
  for (const site of planned.projectSites) {
    const existing = await prisma.projectSite.findUnique({
      where: { code: site.code },
      select: { id: true, contractNumber: true },
    });
    if (existing) {
      projectSitesReused += 1;
      if (!existing.contractNumber && site.contractNumber) {
        await prisma.projectSite.update({
          where: { id: existing.id },
          data: { contractNumber: site.contractNumber },
        });
        projectSitesContractFilled += 1;
      }
      continue;
    }
    await prisma.projectSite.create({
      data: {
        code: site.code,
        name: `Cong trinh ${site.code}`,
        contractNumber: site.contractNumber || null,
        status: 'IN_PROGRESS',
      },
    });
    projectSitesCreated += 1;
  }

  return {
    suppliersCreated,
    suppliersReused,
    projectSitesCreated,
    projectSitesReused,
    projectSitesContractFilled,
  };
}
