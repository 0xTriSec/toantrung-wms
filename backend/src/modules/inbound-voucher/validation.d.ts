export declare class ApiError extends Error {
  status: number;
  constructor(status: number, message: string);
}
export declare function version(value: any): number;
export declare function voucher(value: any, update?: boolean): any;
