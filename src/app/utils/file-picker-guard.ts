/**
 * Chặn popup bị đóng nhầm khi người dùng đóng cửa sổ chọn file của hệ điều hành.
 *
 * Bấm Esc để đóng cửa sổ chọn file, một số trình duyệt (Firefox, đôi khi Chrome trên Windows) vẫn gửi phím Esc
 * xuống trang → popup tưởng người dùng muốn đóng. Bấm đúp chọn file cũng có thể "rơi" một cú bấm xuống nền tối.
 *
 * Cách dùng trong popup (skill large-form-dialog):
 *   private readonly filePicker = new FilePickerGuard();      // tạo khi popup mở
 *   onEscape(): if (this.filePicker.blocking) { event.preventDefault(); return; }
 *   onBackdropClick(): if (this.filePicker.blocking) return;
 *   ngOnDestroy(): this.filePicker.destroy();
 *
 * Nhận biết mọi <input type="file"> trên trang (kể cả mở bằng input.click() trong component con).
 */
export class FilePickerGuard {
  private open = false;
  private openedAt = 0;
  private closedAt = 0;

  private readonly onClick = (event: Event): void => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.type === 'file' && !target.disabled) {
      this.open = true;
      this.openedAt = Date.now();
    }
  };

  private readonly onPickerClosed = (): void => {
    if (!this.open) return;
    this.open = false;
    this.closedAt = Date.now();
  };

  /** @param graceMs thời gian vẫn chặn sau khi cửa sổ chọn file đóng */
  constructor(private readonly graceMs = 500) {
    document.addEventListener('click', this.onClick, true);
    document.addEventListener('change', this.onPickerClosed, true);
    // Trình duyệt mới bắn "cancel" khi đóng cửa sổ chọn file mà không chọn
    document.addEventListener('cancel', this.onPickerClosed, true);
    window.addEventListener('focus', this.onPickerClosed);
  }

  /** true khi cửa sổ chọn file đang mở hoặc vừa đóng — bỏ qua Esc / bấm nền tối. */
  get blocking(): boolean {
    // Phòng trường hợp không nhận được sự kiện đóng: trang đã có focus lại quá 1 giây → coi như đã đóng
    if (this.open && document.hasFocus() && Date.now() - this.openedAt > 1000) this.onPickerClosed();
    return this.open || Date.now() - this.closedAt < this.graceMs;
  }

  destroy(): void {
    document.removeEventListener('click', this.onClick, true);
    document.removeEventListener('change', this.onPickerClosed, true);
    document.removeEventListener('cancel', this.onPickerClosed, true);
    window.removeEventListener('focus', this.onPickerClosed);
  }
}
