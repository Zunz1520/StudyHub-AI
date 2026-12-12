import type { AiIntentType } from "../../src/data/demoTypes";
import { normalizeSearchText } from "../../src/data/knowledgeIndex";

export type TutorIntent2 =
  | "theory"
  | "exercise_solve"
  | "explain"
  | "prove"
  | "compare_analyze"
  | "summarize"
  | "follow_up"
  | "clarification_needed";

export interface ConversationTurn {
  role: "user" | "assistant";
  content: string;
}

export interface IntentUnderstandingInput {
  prompt: string;
  history?: ConversationTurn[];
  subject?: string;
  grade?: number;
  mode?: string;
  lessonId?: string | null;
  topicTitle?: string | null;
  documentText?: string;
  intentOverride?: AiIntentType;
}

export interface IntentUnderstandingResult {
  intent: TutorIntent2;
  legacyIntent: AiIntentType;
  confidence: number;
  isFollowUp: boolean;
  needsClarification: boolean;
  clarificationPrompt: string | null;
  resolvedQuery: string;
  inferredSubject?: string;
  signals: string[];
}

const SUBJECT_KEYWORDS: Array<{ subject: string; patterns: string[] }> = [
  {
    subject: "Toán học",
    patterns: ["toan", "menh de", "tap hop", "ham so", "parabol", "vecto", "phuong trinh", "bat phuong trinh", "hang dang thuc"],
  },
  {
    subject: "Vật lý",
    patterns: ["vat ly", "vat li", "do dich chuyen", "quang duong", "van toc", "gia toc", "newton", "hop luc", "ap suat", "archimedes", "dong nang", "the nang"],
  },
  {
    subject: "Hóa học",
    patterns: ["hoa hoc", "nguyen tu", "proton", "neutron", "electron", "dong vi", "so khoi", "lien ket ion", "cong hoa tri", "do am dien", "oxi hoa"],
  },
  {
    subject: "Sinh học",
    patterns: ["sinh hoc", "te bao", "nhan so", "nhan thuc", "ti the", "ribosome", "dna", "rna", "nuoc", "vi luong", "dai luong", "mendel"],
  },
  {
    subject: "Tin học",
    patterns: ["tin hoc", "nhi phan", "thap phan", "bit", "byte", "python", "range(", "vong lap", "re nhanh", "dia chi tuyet doi"],
  },
  {
    subject: "Tiếng Anh",
    patterns: ["tieng anh", "english", "present simple", "present continuous", "passive", "going to", "will", "phrasal", "chores", "tense"],
  },
];

const FOLLOW_UP_ANAPHORA = [
  "cai nay",
  "cai do",
  "phan nay",
  "phan do",
  "buoc nay",
  "buoc tiep",
  "tiep theo",
  "noi ro hon",
  "vi du nua",
  "vi du khac",
  "giai thich them",
  "con no",
  "vay con",
  "tai sao lai vay",
  "chi tiet hon",
  "cau tren",
  "bai tren",
  "phuong trinh tren",
];

const VAGUE_ONLY_PROMPTS = new Set([
  "giai giup",
  "giup minh",
  "giup em",
  "giai bai",
  "cau nay",
  "bai nay",
  "lam sao",
  "the nao",
  "la sao",
  "khong hieu",
  "chua hieu",
  "?",
  "ok",
  "alo",
  "hi",
  "hello",
  "xin chao",
]);

function inferSubjectFromText(normText: string): string | undefined {
  for (const item of SUBJECT_KEYWORDS) {
    if (item.patterns.some((p) => normText.includes(p))) {
      return item.subject;
    }
  }
  return undefined;
}

export function mapTutorIntent2ToLegacy(
  intent: TutorIntent2,
  mode?: string,
  intentOverride?: AiIntentType
): AiIntentType {
  if (intentOverride) return intentOverride;
  if (mode === "practice") return "generate_quiz";
  switch (intent) {
    case "summarize":
      return "summarize";
    case "exercise_solve":
    case "prove":
      return "solve_exercise";
    case "theory":
    case "explain":
    case "compare_analyze":
      return "explain_concept";
    case "follow_up":
    case "clarification_needed":
    default:
      return "general_question";
  }
}

export function understandTutorQuery(
  input: IntentUnderstandingInput
): IntentUnderstandingResult {
  const rawPrompt = (input.prompt || "").trim();
  const norm = normalizeSearchText(rawPrompt);
  const history = input.history ?? [];
  const docText = (input.documentText || "").trim();
  const signals: string[] = [];

  const lastUserTurn = [...history].reverse().find((h) => h.role === "user");
  const lastAssistantTurn = [...history].reverse().find((h) => h.role === "assistant");
  const hasConversationContext = Boolean(lastUserTurn || lastAssistantTurn);

  const inferredSubject =
    input.subject ||
    inferSubjectFromText(norm) ||
    (lastUserTurn ? inferSubjectFromText(normalizeSearchText(lastUserTurn.content)) : undefined);

  const words = norm.split(/\s+/).filter(Boolean);
  const hasSubstantiveTopicKeyword = Boolean(
    inferSubjectFromText(norm) ||
      input.lessonId ||
      input.topicTitle ||
      docText.length >= 25 ||
      words.length >= 6
  );

  // 1. Check clarification_needed first when prompt is genuinely underspecified with no usable context
  const looksLikeBareGreetingOrVague =
    VAGUE_ONLY_PROMPTS.has(norm) ||
    (!hasConversationContext && !docText && !input.lessonId && words.length <= 2 && !inferSubjectFromText(norm));

  const asksAboutMissingReference =
    !hasConversationContext &&
    !docText &&
    !input.lessonId &&
    /\b(cau nay|bai nay|doan nay|cai nay|anh nay|hinh nay|de nay|bai 1|bai 2|cau 1|cau 2)\b/.test(norm) &&
    words.length <= 6;

  if ((looksLikeBareGreetingOrVague || asksAboutMissingReference) && !input.intentOverride) {
    const subjectLabel = inferredSubject ? ` môn ${inferredSubject}` : "";
    return {
      intent: "clarification_needed",
      legacyIntent: "general_question",
      confidence: 0.9,
      isFollowUp: false,
      needsClarification: true,
      clarificationPrompt: `Mình sẵn sàng hỗ trợ${subjectLabel}, nhưng câu hỏi hiện tại hơi ngắn hoặc chưa có đề bài cụ thể. Bạn vui lòng nêu rõ tên bài học/khái niệm muốn hỏi hoặc dán đề bài vào đây nhé!`,
      resolvedQuery: rawPrompt,
      inferredSubject,
      signals: ["ambiguous_or_missing_context"],
    };
  }

  // 2. Follow-up & pronoun resolution from multi-turn history
  const hasFollowUpCue =
    hasConversationContext &&
    (FOLLOW_UP_ANAPHORA.some((cue) => norm.includes(cue)) ||
      (words.length <= 5 && /\b(no|do|nay|vay|tiep|them|nua)\b/.test(norm)));

  const resolvedQuery = hasFollowUpCue && lastUserTurn
    ? `${lastUserTurn.content} — ${rawPrompt}`
    : [rawPrompt, input.topicTitle || "", docText.slice(0, 300)].filter(Boolean).join(" ");

  if (hasFollowUpCue) {
    signals.push("follow_up_pronoun_resolved");
  }

  // 3. Explicit summarize or document synthesis
  if (
    input.intentOverride === "summarize" ||
    norm.includes("tom tat") ||
    norm.includes("rut gon") ||
    norm.includes("tong hop kien thuc") ||
    norm.includes("he thong hoa") ||
    norm.includes("trong tam") ||
    norm.includes("summarize") ||
    (docText.length > 50 && !norm.includes("giai") && !norm.includes("so sanh"))
  ) {
    signals.push("summarize_intent");
    return {
      intent: "summarize",
      legacyIntent: mapTutorIntent2ToLegacy("summarize", input.mode, input.intentOverride),
      confidence: 0.92,
      isFollowUp: hasFollowUpCue,
      needsClarification: false,
      clarificationPrompt: null,
      resolvedQuery,
      inferredSubject,
      signals,
    };
  }

  // 4. Prove / derive / verify logically
  if (
    norm.includes("chung minh") ||
    norm.includes("suy ra cong thuc") ||
    norm.includes("chung to") ||
    norm.includes("bien luan") ||
    /\bprove\b/.test(norm)
  ) {
    signals.push("prove_intent");
    return {
      intent: "prove",
      legacyIntent: mapTutorIntent2ToLegacy("prove", input.mode, input.intentOverride),
      confidence: 0.9,
      isFollowUp: hasFollowUpCue,
      needsClarification: false,
      clarificationPrompt: null,
      resolvedQuery,
      inferredSubject,
      signals,
    };
  }

  // 5. Compare & analyze
  if (
    norm.includes("so sanh") ||
    norm.includes("phan biet") ||
    norm.includes("khac nhau") ||
    norm.includes("giong nhau") ||
    norm.includes("uu nhuoc diem") ||
    norm.includes("phan tich su khac") ||
    /\bcompare\b|\bdistinguish\b/.test(norm)
  ) {
    signals.push("compare_analyze_intent");
    return {
      intent: "compare_analyze",
      legacyIntent: mapTutorIntent2ToLegacy("compare_analyze", input.mode, input.intentOverride),
      confidence: 0.91,
      isFollowUp: hasFollowUpCue,
      needsClarification: false,
      clarificationPrompt: null,
      resolvedQuery,
      inferredSubject,
      signals,
    };
  }

  // 6. Exercise solving (numbers, equations, action verbs like tính/tìm/giải/rút gọn/chuyển đổi)
  if (
    input.mode === "socratic" ||
    input.mode === "hint" ||
    norm.includes("giai bai") ||
    norm.includes("giai phuong trinh") ||
    norm.includes("giai he") ||
    norm.includes("tim x") ||
    norm.includes("tim gia tri") ||
    norm.includes("tinh ") ||
    norm.includes("rut gon") ||
    norm.includes("chuyen sang") ||
    norm.includes("doi don vi") ||
    norm.includes("viet cau bi dong") ||
    /\d+\s*(m\/s|km\/h|kg|mol|nm|v|a|hz|pa|n|\+|−|-|\*|\/|=)/.test(norm)
  ) {
    signals.push("exercise_solve_intent");
    return {
      intent: hasFollowUpCue && words.length <= 6 ? "follow_up" : "exercise_solve",
      legacyIntent: mapTutorIntent2ToLegacy("exercise_solve", input.mode, input.intentOverride),
      confidence: 0.89,
      isFollowUp: hasFollowUpCue,
      needsClarification: false,
      clarificationPrompt: null,
      resolvedQuery,
      inferredSubject,
      signals,
    };
  }

  // 7. Follow-up when conversational cue dominates without new problem statement
  if (hasFollowUpCue) {
    return {
      intent: "follow_up",
      legacyIntent: mapTutorIntent2ToLegacy("follow_up", input.mode, input.intentOverride),
      confidence: 0.86,
      isFollowUp: true,
      needsClarification: false,
      clarificationPrompt: null,
      resolvedQuery,
      inferredSubject,
      signals,
    };
  }

  // 8. Explain why/how/mechanism vs Theory definition/formula
  if (
    norm.includes("tai sao") ||
    norm.includes("vi sao") ||
    norm.includes("giai thich") ||
    norm.includes("ban chat") ||
    norm.includes("co che") ||
    norm.includes("y nghia") ||
    norm.includes("lam the nao") ||
    input.mode === "explain"
  ) {
    signals.push("explain_intent");
    return {
      intent: "explain",
      legacyIntent: mapTutorIntent2ToLegacy("explain", input.mode, input.intentOverride),
      confidence: 0.88,
      isFollowUp: false,
      needsClarification: false,
      clarificationPrompt: null,
      resolvedQuery,
      inferredSubject,
      signals,
    };
  }

  if (
    hasSubstantiveTopicKeyword ||
    norm.includes("la gi") ||
    norm.includes("dinh nghia") ||
    norm.includes("khai niem") ||
    norm.includes("cong thuc") ||
    norm.includes("dinh luat") ||
    norm.includes("quy tac") ||
    norm.includes("ly thuyet")
  ) {
    signals.push("theory_intent");
    return {
      intent: "theory",
      legacyIntent: mapTutorIntent2ToLegacy("theory", input.mode, input.intentOverride),
      confidence: 0.84,
      isFollowUp: false,
      needsClarification: false,
      clarificationPrompt: null,
      resolvedQuery,
      inferredSubject,
      signals,
    };
  }

  return {
    intent: "clarification_needed",
    legacyIntent: "general_question",
    confidence: 0.65,
    isFollowUp: false,
    needsClarification: true,
    clarificationPrompt:
      "Câu hỏi của bạn chưa nêu rõ khái niệm hoặc dữ kiện bài tập cần giải. Bạn muốn hỏi lý thuyết, giải thích hiện tượng hay giải một bài tập cụ thể thuộc môn nào?",
    resolvedQuery,
    inferredSubject,
    signals: ["low_specificity"],
  };
}
