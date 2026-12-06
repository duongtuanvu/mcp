/**
 * Strategy hints: they point the child at HOW to think, never at the answer itself.
 * The worked explanation is only revealed after a second miss (see explainAfterMisses).
 */
const HINTS = {
  // Maths (Vietnamese)
  'word-problem': 'Đọc kỹ đề: "thêm, tất cả" thì cộng · "cho đi, bớt" thì trừ · "mỗi … có" thì nhân.',
  reasoning: 'Tìm quy luật: mỗi bước tăng hay giảm bao nhiêu? Làm từng bước một nhé.',
  geometry: 'Nhớ công thức: chu vi = (dài + rộng) × 2 · diện tích = dài × rộng.',
  arithmetic: 'Tính từng bước, con có thể đếm bằng ngón tay hoặc viết ra giấy.',
  measurement: 'Xem đơn vị đo, rồi cộng hoặc chia các độ dài cho đúng.',
  logic: 'Cần tất cả bao nhiêu? Đã có bao nhiêu? Lấy số cần trừ đi số đã có.',
  road_safety: 'An toàn là trên hết: chậm lại, quan sát và nhường đường.',
  // English
  vocabulary: 'Think about the meaning of the word. Số nhiều thường thêm -s hoặc -es.',
  grammar: 'He / She / tên một người → động từ thêm -s; I / You / We / They → không thêm.',
  'contextual-vocabulary': 'Có nhiều hơn một → dùng danh từ số nhiều.',
  'subject-verb-agreement': 'Hai người trở lên (… and …) → động từ không thêm -s.',
  'reading-inference': 'Đọc lại câu thật chậm: ai có đồ vật nào?',
  'event-order': '"first" là trước, "afterwards" là sau.',
  questions: 'Where = ở đâu · When = khi nào · Who = ai · How old = bao nhiêu tuổi.',
  'reading-reasoning': 'So sánh các con số: số lớn nhất là "the most".',
  'timeline-inference': 'Sắp xếp theo thời gian: before lunch → lunch → evening.',
  'grammar-in-context': 'Chủ ngữ số nhiều (… and …) đi với "have".',
  'multi-sentence-reading': 'Tìm đúng ngày được hỏi trong câu.',
  'cause-effect-reading': '"so" nối nguyên nhân với kết quả. Vì sao bạn ấy làm vậy?',
  english_actions: 'Nhớ lại động tác con vừa làm theo: left = trái, right = phải, up = lên.',
  // Vietnamese
  punctuation: 'Câu kể kết thúc bằng dấu chấm, câu hỏi kết thúc bằng dấu chấm hỏi.',
  'nguyên-nhân-kết-quả': 'Sau chữ "Vì" là nguyên nhân, sau chữ "nên" là kết quả.',
  'trình-tự': 'Chú ý cụm từ "trước khi": việc đứng trước cụm từ này xảy ra trước.',
  'đồng-nghĩa': 'Từ đồng nghĩa là từ có nghĩa giống hoặc gần giống nhau.',
  'đọc-hiểu-so-sánh': 'So sánh hai con số: số nào lớn hơn?',
  'điều-kiện-kết-quả': 'Sau "Nếu" là điều kiện, sau "thì" là việc sẽ xảy ra.',
  'quan-hệ-tương-phản': 'Hai vế trái ngược nhau thường dùng "Tuy … nhưng …".',
  'sắp-xếp-sự-việc': 'Tìm các từ "trước", "tiếp theo", "cuối cùng".',
  'đọc-hiểu-thông-tin': 'Đọc lại xem ai làm việc gì nhé.',
  'suy-luận-phẩm-chất': 'Luyện tập đều đặn mỗi ngày cho thấy đức tính gì?',
  'dấu-câu-trong-hội-thoại': 'Lời hỏi thì dùng dấu gì ở cuối câu?',
};

const SUBJECT_FALLBACK = [
  'Đọc lại đề thật chậm và tính từng bước nhé.',
  'Read the sentence again slowly — đọc lại câu thật chậm nhé.',
  'Read the numbers again and work step by step.',
  'Đọc lại câu thật chậm, chú ý từng từ nhé.',
];

export function hintFor(question) {
  const category = question?.category || question?.topic || '';
  if (category === 'grammar' && question?.subject === 3)
    return 'Từ chỉ hoạt động trả lời "làm gì?" · từ chỉ đặc điểm trả lời "thế nào?" · từ chỉ sự vật trả lời "cái gì?".';
  return HINTS[category] || SUBJECT_FALLBACK[question?.subject] || SUBJECT_FALLBACK[0];
}

/** First miss → strategy hint only. From the second miss on → show the worked explanation. */
export function explainAfterMisses(missesOnThisQuestion) {
  return missesOnThisQuestion >= 2;
}

export function wrongFeedback(question, missesOnThisQuestion) {
  return explainAfterMisses(missesOnThisQuestion)
    ? 'Chưa đúng. Cùng xem cách làm nhé: ' + question.explanation + ' Con chọn lại đáp án đúng nào!'
    : 'Chưa đúng rồi, con thử lại nhé! 💡 ' + hintFor(question);
}
