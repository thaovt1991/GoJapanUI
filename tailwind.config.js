/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,ts}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#fef2f2',
          100: '#fee2e2',
          500: '#ef4444',
          600: '#dc2626',
          700: '#b91c1c',
          800: '#991b1b'
        },
        accent: {
          500: '#f97316',
          600: '#ea580c'
        }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        /* Chữ Kanji / kana lớn (Luyện Kanji, Luyện nghe) — font hệ thống, không tải thêm */
        jp: ['"Noto Sans JP"', '"Hiragino Sans"', '"Yu Gothic UI"', '"Yu Gothic"', 'Meiryo', 'sans-serif']
      }
    }
  },
  plugins: []
};
