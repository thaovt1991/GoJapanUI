/** Một từ hiển thị ở mục "Từ của ngày" (今日の言葉) trên thanh trên cùng. */
export interface DailyWord {
  word: string;
  reading: string;
  meaning: string;
}

/** Danh sách từ xoay vòng theo ngày — thêm / bớt thoải mái, mỗi ngày lấy 1 từ. */
export const DAILY_WORDS: DailyWord[] = [
  { word: '頑張る', reading: 'がんばる', meaning: 'cố gắng' },
  { word: '勉強', reading: 'べんきょう', meaning: 'học tập' },
  { word: '友達', reading: 'ともだち', meaning: 'bạn bè' },
  { word: '大丈夫', reading: 'だいじょうぶ', meaning: 'không sao' },
  { word: '約束', reading: 'やくそく', meaning: 'lời hứa' },
  { word: '夢', reading: 'ゆめ', meaning: 'giấc mơ, ước mơ' },
  { word: '希望', reading: 'きぼう', meaning: 'hy vọng' },
  { word: '練習', reading: 'れんしゅう', meaning: 'luyện tập' },
  { word: '毎日', reading: 'まいにち', meaning: 'mỗi ngày' },
  { word: '少しずつ', reading: 'すこしずつ', meaning: 'từng chút một' },
  { word: '挑戦', reading: 'ちょうせん', meaning: 'thử thách' },
  { word: '努力', reading: 'どりょく', meaning: 'nỗ lực' },
  { word: '笑顔', reading: 'えがお', meaning: 'nụ cười' },
  { word: '感謝', reading: 'かんしゃ', meaning: 'biết ơn' },
  { word: '元気', reading: 'げんき', meaning: 'khỏe mạnh, hăng hái' },
  { word: '季節', reading: 'きせつ', meaning: 'mùa' },
  { word: '桜', reading: 'さくら', meaning: 'hoa anh đào' },
  { word: '旅行', reading: 'りょこう', meaning: 'du lịch' },
  { word: '経験', reading: 'けいけん', meaning: 'kinh nghiệm' },
  { word: '成長', reading: 'せいちょう', meaning: 'trưởng thành' },
  { word: '自信', reading: 'じしん', meaning: 'tự tin' },
  { word: '目標', reading: 'もくひょう', meaning: 'mục tiêu' },
  { word: '集中', reading: 'しゅうちゅう', meaning: 'tập trung' },
  { word: '楽しい', reading: 'たのしい', meaning: 'vui vẻ' },
  { word: '優しい', reading: 'やさしい', meaning: 'hiền lành, tử tế' },
  { word: '一緒に', reading: 'いっしょに', meaning: 'cùng nhau' },
  { word: '始める', reading: 'はじめる', meaning: 'bắt đầu' },
  { word: '続ける', reading: 'つづける', meaning: 'tiếp tục' },
  { word: '覚える', reading: 'おぼえる', meaning: 'ghi nhớ' },
  { word: '未来', reading: 'みらい', meaning: 'tương lai' },
  { word: '一期一会', reading: 'いちごいちえ', meaning: 'mỗi cuộc gặp chỉ có một lần' }
];
