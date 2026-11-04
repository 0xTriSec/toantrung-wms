import { ApiError, voucher, version } from './validation.js';
export class InboundService {
  constructor({ repository, catalog, inventory, access }) {
    if (!repository || !catalog || !inventory || !access) throw new Error('All inbound adapters are required');
    Object.assign(this, { repository, catalog, inventory, access });
  }
  async authorize(actor, permission) {
    if (!actor?.userId) throw new ApiError(401, 'Authentication required');
    if (!await this.access.can(actor, permission)) throw new ApiError(403, 'Permission denied');
  }
  async list(actor, {page = 1, pageSize = 20} = {}) {
    await this.authorize(actor, 'inbound:read');
    if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100 || !Number.isSafeInteger((page - 1) * pageSize)) throw new ApiError(400, 'Invalid pagination');
    return this.repository.list({page, pageSize});
  }
  async get(actor, id) {
    await this.authorize(actor, 'inbound:read');
    const found = await this.repository.get(id);
    if (!found) throw new ApiError(404, 'Inbound voucher not found');
    return found;
  }
  async create(actor, input) {
    await this.authorize(actor, 'inbound:create');
    const data = voucher(input);
    return this.repository.transaction(async tx => {
      await this.catalog.validate(tx, data);
      const after = await this.repository.create(tx, data, actor);
      await this.repository.audit(tx, {action:'CREATE', actor, before:null, after});
      return after;
    });
  }
  async update(actor, id, input) {
    await this.authorize(actor, 'inbound:update');
    const {version: expectedVersion, ...data} = voucher(input, true);
    return this.repository.transaction(async tx => {
      const before = await this.lockDraft(tx, id, expectedVersion);
      await this.catalog.validate(tx, data);
      const after = await this.repository.replace(tx, id, expectedVersion, data);
      await this.repository.audit(tx, {action:'UPDATE', actor, before, after});
      return after;
    });
  }
  async confirm(actor, id, input) {
    await this.authorize(actor, 'inbound:confirm');
    const expectedVersion = version(input);
    return this.repository.transaction(async tx => {
      const before = await this.lockDraft(tx, id, expectedVersion);
      await this.catalog.validate(tx, before);
      await this.inventory.postInbound(tx, {
        sourceType:'INBOUND_VOUCHER',
        sourceId:id,
        warehouseId:before.warehouseId,
        transactionDate:before.receivedDate,
        performedById:actor.userId,
        projectId:before.projectId,
        lines:before.lines.map((line, index) => ({
          lineKey: String(index + 1),
          materialId:line.materialId,
          lotId:line.lotId,
          quantity:line.quantity,
        })),
      });
      const after = await this.repository.markConfirmed(tx, id, expectedVersion, actor);
      await this.repository.audit(tx, {action:'CONFIRM', actor, before, after});
      return after;
    });
  }
  async lockDraft(tx, id, expectedVersion) {
    const before = await this.repository.lock(tx, id);
    if (!before) throw new ApiError(404, 'Inbound voucher not found');
    if (before.status !== 'DRAFT' || before.version !== expectedVersion) throw new ApiError(409, 'Voucher already confirmed or changed; reload it');
    return before;
  }
}
