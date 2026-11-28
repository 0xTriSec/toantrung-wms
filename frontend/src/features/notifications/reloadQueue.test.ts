import { describe, expect, it, vi } from 'vitest';
import { createReloadQueue } from '../notifications/reloadQueue';

/**
 * BA 2026-11-28: Reload queue — GIỮ yêu cầu tải lại thay vì bỏ qua.
 *
 * Bối cảnh: `loadVouchers()` trước đây có `if (loadingRef.current) return;`.
 * Khi một request đang chạy mà có yêu cầu mới (ví dụ sau khi bấm "Duyệt"),
 * yêu cầu mới bị BỎ QUA -> danh sách giữ trạng thái cũ -> nút "Duyệt" vẫn
 * còn -> người dùng bấm lần 2 -> BE trả 409 -> phải "bấm 2 lần mới được".
 *
 * Cơ chế mới: yêu cầu mới được GỮ LẠI và chạy lại ngay khi request đang
 * chạy kết thúc. Nhiều yêu cầu chen nhau chỉ chạy lại MỘT LẦN (lấy task mới
 * nhất) -> không spam request.
 */
describe('Reload queue — GIU yeu cau tai lai thay vi bo qua', () => {
  it('yeu cau tai lai phai chay lai ngay khi request dang chay xong', async () => {
    const queue = createReloadQueue();
    const resolvers: Array<() => void> = [];
    const task = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolvers.push(resolve);
        }),
    );

    // Vong 1: bat dau tai.
    const first = queue.run(task);
    // Vong 2: yeu cau moi DEN TRONG KHI dang chay -> KHONG duoc bo qua.
    const second = queue.run(task);
    expect(task).toHaveBeenCalledTimes(1);

    // Ket thuc vong 1 -> queue phai chay lai vong 2.
    resolvers[0]();
    await Promise.resolve();
    expect(task).toHaveBeenCalledTimes(2);

    // Ket thuc vong 2 -> ca hai promise await duoc resolve.
    resolvers[1]();
    await first;
    await second;
  });

  it('nhieu yeu cau chen nhau khi dang chay -> chi chay lai MOT LAN lan cuoi', async () => {
    const queue = createReloadQueue();
    const resolvers: Array<() => void> = [];
    const task = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolvers.push(resolve);
        }),
    );

    const first = queue.run(task);
    void queue.run(task);
    void queue.run(task);
    void queue.run(task);
    expect(task).toHaveBeenCalledTimes(1);

    resolvers[0]();
    await Promise.resolve();
    // 1 vong chay lai cho 3 yeu cau chen nhau (khong spam request).
    expect(task).toHaveBeenCalledTimes(2);

    resolvers[1]();
    await first;
  });

  it('khong chay gi khi khong co yeu cau nao', async () => {
    const queue = createReloadQueue();
    const task = vi.fn(async () => undefined);
    await queue.run(task);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it('request dang chay -> yeu cau moi duoc giu, khong chay song song', async () => {
    const queue = createReloadQueue();
    const resolvers: Array<() => void> = [];
    const task = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolvers.push(resolve);
        }),
    );

    void queue.run(task);
    void queue.run(task);
    void queue.run(task);
    // KHONG bao gio chay 2 request cung luc.
    expect(task).toHaveBeenCalledTimes(1);
    expect(queue.busy).toBe(true);

    resolvers[0]();
    await Promise.resolve();
    expect(task).toHaveBeenCalledTimes(2);
    resolvers[1]();
    await Promise.resolve();
    expect(queue.busy).toBe(false);
  });
});
