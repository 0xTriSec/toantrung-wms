export declare class InboundService {
  constructor(adapters: any);
  list(actor: any, query?: any): Promise<any>;
  get(actor: any, id: string): Promise<any>;
  create(actor: any, input: any): Promise<any>;
  update(actor: any, id: string, input: any): Promise<any>;
  confirm(actor: any, id: string, input: any): Promise<any>;
  lockDraft(tx: any, id: string, expectedVersion: number): Promise<any>;
}
