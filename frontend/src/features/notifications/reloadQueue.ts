/**
 * Co so "reload queue" cho viec tai lai du lieu.
 *
 * VAN DE GOC: khi mot request tai du lieu dang chay, moi yeu cau moi bi BO QUA
 * (return som). Sau khi request cuoi cung xong, du lieu tren man hinh van la
 * BAN CU -> nut "Duyet"/"Xac nhan" van con -> nguoi dung bam tiep -> BE tra
 * 409 (phiieu da doi trang thai) -> nguoi dung nghi thao tac that bai va
 * phai "bam 2 lan moi duoc".
 *
 * GIAI PHAP: giu yeu cau choi lai. Khi request dang chay ma co yeu cau moi,
 * danh dau "pending"; khi request hien tai xong, chay lai ngay mot lan voi
 * task moi nhat de ban co du lieu moi nhat.
 *
 * `run()` tra ve Promise resolve khi vong cap nhat cuoi cung da xong, nen
 * caller `await` duoc va biet chinh xac khi nao danh sach da cap nhat.
 *
 * KHONG dung state React -> khong gay re-render -> khong gay rung giao dien.
 */
export interface ReloadQueue {
  /**
   * Chay task neu dang im lang. Neu dang chay, yeu cau moi duoc giu lai va
   * chay lai ngay khi task hien tai xong.
   */
  run(task: () => Promise<void>): Promise<void>;
  /** Dang chay hay khong. */
  readonly busy: boolean;
}

export function createReloadQueue(): ReloadQueue {
  let running = false;
  let pendingTask: (() => Promise<void>) | null = null;
  let waiters: Array<() => void> = [];

  const flush = () => {
    const list = waiters;
    waiters = [];
    list.forEach((done) => done());
  };

  const run = (task: () => Promise<void>): Promise<void> =>
    new Promise<void>((resolve) => {
      waiters.push(resolve);
      if (running) {
        // Task moi thay the task cho lai: luon chay task moi nhat.
        pendingTask = task;
        return;
      }
      running = true;
      const loop = async (current: () => Promise<void>): Promise<void> => {
        try {
          await current();
        } finally {
          if (pendingTask) {
            const next = pendingTask;
            pendingTask = null;
            await loop(next);
            return;
          }
          running = false;
          flush();
        }
      };
      void loop(task);
    });

  return {
    run,
    get busy() {
      return running;
    },
  };
}
