import {
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ValidationError } from 'class-validator';
import { GlobalHttpExceptionFilter } from '../http-exception.filter';

function createHost() {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const response = { status };
  const request = {
    method: 'GET',
    path: '/api/v1/materials',
    url: '/api/v1/materials?token=do-not-log',
  };
  const host = {
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => request,
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('GlobalHttpExceptionFilter', () => {
  it('returns stable status/code/message for HTTP exceptions', () => {
    const { host, status, json } = createHost();
    new GlobalHttpExceptionFilter().catch(
      new HttpException('No access', HttpStatus.FORBIDDEN),
      host,
    );
    expect(status).toHaveBeenCalledWith(HttpStatus.FORBIDDEN);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: HttpStatus.FORBIDDEN,
        code: 'FORBIDDEN',
        message: 'No access',
        path: '/api/v1/materials',
      }),
    );
    expect(JSON.stringify(json.mock.calls[0][0])).not.toContain('do-not-log');
  });

  it('uses safe generic fields for unusual HTTP exception payloads', () => {
    const { host, status, json } = createHost();
    new GlobalHttpExceptionFilter().catch(
      new HttpException({ message: 42 }, 418),
      host,
    );
    expect(status).toHaveBeenCalledWith(418);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'HTTP_ERROR',
        message: 'Request failed',
      }),
    );
  });

  it('removes a request query string echoed in a framework error message', () => {
    const { host, json } = createHost();
    new GlobalHttpExceptionFilter().catch(
      new HttpException(
        'Cannot GET /api/v1/materials?token=do-not-log',
        HttpStatus.NOT_FOUND,
      ),
      host,
    );
    const response = JSON.stringify(json.mock.calls[0][0]);
    expect(response).toContain('Cannot GET /api/v1/materials');
    expect(response).not.toContain('do-not-log');
  });

  it('hides internal exception details from clients', () => {
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const { host, status, json } = createHost();
    new GlobalHttpExceptionFilter().catch(
      new Error('database password leaked'),
      host,
    );
    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'INTERNAL_ERROR',
        message: 'Đã có lỗi xảy ra, vui lòng thử lại sau',
      }),
    );
    expect(JSON.stringify(json.mock.calls[0][0])).not.toContain(
      'database password leaked',
    );
    expect(loggerSpy).toHaveBeenCalledWith(
      'Unhandled Error for GET /api/v1/materials',
    );
    expect(loggerSpy.mock.calls.flat().join(' ')).not.toContain('do-not-log');
    loggerSpy.mockRestore();
  });

  it('flattens nested validation errors into field paths', () => {
    const parent = new ValidationError();
    parent.property = 'lines';
    const child = new ValidationError();
    child.property = 'quantity';
    child.constraints = { isPositive: 'quantity must be positive' };
    parent.children = [child];
    const exception = GlobalHttpExceptionFilter.validationException([parent]);
    expect(exception.getResponse()).toEqual(
      expect.objectContaining({
        details: [
          { field: 'lines.quantity', messages: ['quantity must be positive'] },
        ],
      }),
    );
  });

  it('preserves safe validation details in the common error response', () => {
    const { host, status, json } = createHost();
    const validationError = new ValidationError();
    validationError.property = 'quantity';
    validationError.constraints = { isPositive: 'must be positive' };
    new GlobalHttpExceptionFilter().catch(
      GlobalHttpExceptionFilter.validationException([validationError]),
      host,
    );
    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'VALIDATION_ERROR',
        details: [{ field: 'quantity', messages: ['must be positive'] }],
      }),
    );
  });

  it('drops malformed error detail objects instead of reflecting arbitrary payloads', () => {
    const { host, json } = createHost();
    const error = new HttpException(
      {
        code: 'BAD_REQUEST',
        message: 'Bad input',
        details: [{ secret: 'never echo' }],
      },
      400,
    );
    new GlobalHttpExceptionFilter().catch(error, host);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'BAD_REQUEST', message: 'Bad input' }),
    );
    expect(JSON.stringify(json.mock.calls[0][0])).not.toContain('never echo');
  });
});
