import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Cánh hoa anh đào rơi: vị trí ngang (%), độ trễ (s), thời lượng (s), kích thước (px), biên độ đung đưa (px). */
interface Petal {
  left: number;
  delay: number;
  duration: number;
  size: number;
  sway: number;
}

/**
 * Nền dùng chung cho trang Đăng nhập / Đăng ký theo nhận diện logo "Nihongo no Tane":
 * gradient xanh mầm – kem – hồng anh đào, vòng nét cọ, lá mầm, cỏ, chữ 日本語の種 chìm và hoa anh đào rơi.
 * Trên màn hình lớn (lg) chia 2 cột: cột trái giới thiệu thương hiệu, cột phải là nội dung (form) chiếu qua <ng-content>.
 */
@Component({
  selector: 'app-auth-background',
  standalone: true,
  templateUrl: './auth-background.component.html',
  styleUrls: ['./auth-background.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AuthBackgroundComponent {
  /** Góc xoay 5 cánh của bông hoa anh đào tĩnh. */
  readonly petalAngles = [0, 72, 144, 216, 288];

  readonly petals: Petal[] = [
    { left: 4, delay: 0, duration: 14, size: 14, sway: 40 },
    { left: 12, delay: 6, duration: 17, size: 10, sway: -30 },
    { left: 21, delay: 2.5, duration: 15, size: 16, sway: 50 },
    { left: 30, delay: 9, duration: 19, size: 11, sway: -45 },
    { left: 39, delay: 4, duration: 16, size: 13, sway: 35 },
    { left: 48, delay: 11, duration: 18, size: 9, sway: -25 },
    { left: 57, delay: 1, duration: 15, size: 15, sway: 45 },
    { left: 66, delay: 7.5, duration: 20, size: 12, sway: -40 },
    { left: 74, delay: 3, duration: 14, size: 10, sway: 30 },
    { left: 82, delay: 10, duration: 17, size: 14, sway: -50 },
    { left: 90, delay: 5, duration: 16, size: 11, sway: 35 },
    { left: 97, delay: 8, duration: 19, size: 13, sway: -30 }
  ];
}
