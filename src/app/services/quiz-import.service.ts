import { Injectable } from '@angular/core';
import { parseQuizRows, parseQuizText, QuizImportResult } from '../utils/quiz-import-parser';

export const QUIZ_IMPORT_ACCEPT = '.xlsx,.xls,.csv,.docx,.pdf,.txt';
const MAX_FILE_SIZE = 20 * 1024 * 1024;

/**
 * Đọc file Word / Excel / PDF ngay trên trình duyệt và chuyển thành danh sách câu hỏi.
 * Các thư viện đọc file được tải động (lazy) để không làm nặng bundle ban đầu.
 */
@Injectable({ providedIn: 'root' })
export class QuizImportService {
  async parseFile(file: File): Promise<QuizImportResult> {
    if (file.size > MAX_FILE_SIZE) {
      throw new Error('File quá lớn (tối đa 20 MB).');
    }
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    switch (ext) {
      case 'xlsx':
      case 'xls':
      case 'csv':
        return this.parseSpreadsheet(file);
      case 'docx':
        return parseQuizText(await this.readDocx(file));
      case 'pdf':
        return parseQuizText(await this.readPdf(file));
      case 'txt':
        return parseQuizText(await file.text());
      case 'doc':
        throw new Error('File .doc (Word cũ) chưa được hỗ trợ. Vui lòng mở bằng Word và "Lưu thành" .docx.');
      default:
        throw new Error('Định dạng không hỗ trợ. Hãy dùng file Word (.docx), Excel (.xlsx, .xls, .csv), PDF hoặc .txt.');
    }
  }

  /** Tải file Excel mẫu. */
  async downloadExcelTemplate(): Promise<void> {
    const rows = [
      ['Câu hỏi', 'A', 'B', 'C', 'D', 'Đáp án', 'Điểm', 'Đoạn văn', 'Audio'],
      ['「ありがとう」の意味は？', 'Xin chào', 'Cảm ơn', 'Xin lỗi', 'Tạm biệt', 'B', 1, '', ''],
      ['「水」の読み方は？', 'みず', 'みち', 'みせ', 'みみ', 'A', 1, '', ''],
      ['Viết hiragana của từ "nước"', '', '', '', '', 'みず', 2, '', ''],
      ['Nghe và chọn đáp án đúng', 'いぬ', 'ねこ', 'とり', 'さかな', 'C', 1, '', 'https://example.com/audio1.mp3']
    ];
    await this.writeTemplate(rows, [40, 16, 16, 16, 16, 10, 8, 30, 30], 'mau-cau-hoi-kiem-tra.xlsx');
  }

  /** Tải file Excel mẫu câu hỏi cho bài luyện nghe (trắc nghiệm + giải thích). */
  async downloadListeningTemplate(): Promise<void> {
    const rows = [
      ['Câu hỏi', 'A', 'B', 'C', 'D', 'Đáp án', 'Giải thích'],
      ['男の人はどこへ行きますか。', '駅', '病院', '学校', 'デパート', 'A', '男の人は「駅へ行きます」と言っています。'],
      ['Hai người hẹn gặp lúc mấy giờ?', '3 giờ', '3 giờ rưỡi', '4 giờ', '', 'B', 'Người nữ nói 「3時半に会いましょう」.']
    ];
    await this.writeTemplate(rows, [40, 16, 16, 16, 16, 10, 40], 'mau-cau-hoi-luyen-nghe.xlsx');
  }

  /** Tải file Excel mẫu câu hỏi tự luyện cho bài ngữ pháp / đọc hiểu (trắc nghiệm + giải thích). */
  async downloadPracticeTemplate(kind: 'grammar' | 'reading'): Promise<void> {
    const header = ['Câu hỏi', 'A', 'B', 'C', 'D', 'Đáp án', 'Giải thích'];
    const rows = kind === 'grammar'
      ? [
          header,
          ['毎朝コーヒーを（　）います。', '飲んで', '飲み', '飲む', '飲んだ', 'A', 'Vて + います: thói quen lặp lại hằng ngày.'],
          ['雨が（　）、出かけません。', '降ったら', '降るので', '降って', '', 'B', '〜ので: chỉ nguyên nhân, lý do.']
        ]
      : [
          header,
          ['田中さんは週末に何をしましたか。', '映画を見た', '買い物をした', '家で休んだ', '', 'A', 'Đoạn văn có câu 「週末に映画を見ました」.'],
          ['Tác giả cảm thấy thế nào?', 'Vui', 'Buồn', 'Mệt', 'Lo lắng', 'A', 'Câu cuối 「とても楽しかったです」.']
        ];
    await this.writeTemplate(rows, [40, 16, 16, 16, 16, 10, 40], kind === 'grammar' ? 'mau-cau-hoi-ngu-phap.xlsx' : 'mau-cau-hoi-doc-hieu.xlsx');
  }

  private async writeTemplate(rows: (string | number)[][], widths: number[], fileName: string): Promise<void> {
    const XLSX = await import('xlsx');
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = widths.map(wch => ({ wch }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'CauHoi');
    XLSX.writeFile(wb, fileName);
  }

  private async parseSpreadsheet(file: File): Promise<QuizImportResult> {
    const XLSX = await import('xlsx');
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    // Lấy sheet đầu tiên có câu hỏi
    let last: QuizImportResult | null = null;
    for (const name of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(wb.Sheets[name], {
        header: 1,
        raw: false,
        defval: ''
      });
      const result = parseQuizRows(rows);
      if (result.questions.length > 0) return result;
      last = result;
    }
    return last ?? { questions: [], meta: {}, warnings: ['File Excel không có dữ liệu.'] };
  }

  private async readDocx(file: File): Promise<string> {
    // Tự đọc XML của Word để giữ được in đậm / gạch chân / màu đỏ — dùng nhận diện đáp án đúng
    const { readDocxMarkedText } = await import('../utils/docx-text');
    return readDocxMarkedText(await file.arrayBuffer());
  }

  private async readPdf(file: File): Promise<string> {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('assets/pdfjs/pdf.worker.min.mjs', document.baseURI).href;

    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const lines: string[] = [];
    try {
      for (let p = 1; p <= doc.numPages; p++) {
        const page = await doc.getPage(p);
        const content = await page.getTextContent();
        let line = '';
        let lastY: number | null = null;
        for (const item of content.items) {
          if (!('str' in item)) continue;
          const y = item.transform[5];
          // sang dòng mới khi toạ độ y thay đổi đáng kể
          if (lastY !== null && Math.abs(y - lastY) > 2 && line.trim()) {
            lines.push(line);
            line = '';
          }
          line += item.str;
          lastY = y;
          if (item.hasEOL) {
            lines.push(line);
            line = '';
            lastY = null;
          }
        }
        if (line.trim()) lines.push(line);
        page.cleanup();
      }
    } finally {
      await doc.destroy();
    }

    const text = lines.join('\n');
    if (!text.trim()) {
      throw new Error('PDF không có lớp chữ (có thể là bản scan/ảnh). Hãy dùng file Word/Excel hoặc PDF xuất từ Word.');
    }
    return text;
  }
}
