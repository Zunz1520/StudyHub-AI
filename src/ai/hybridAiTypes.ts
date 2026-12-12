import type { AiIntentType } from "../data/demoTypes";

export type TutorPipelineIntent =
  | "theory"
  | "exercise_solve"
  | "explain"
  | "prove"
  | "compare_analyze"
  | "summarize"
  | "follow_up"
  | "clarification_needed";

export interface HybridAiHistoryTurn {
  role: "user" | "assistant";
  content: string;
}

export interface HybridAiMasteryContext {
  weakestTopics?: string[];
  masteredTopics?: string[];
  currentLevel?: number;
}

export interface HybridAiRequestInput {
  prompt: string;
  subject?: string;
  grade?: number;
  mode?: string;
  sourceMode?: string;
  lessonId?: string | null;
  topicTitle?: string | null;
  documentText?: string;
  imageBase64?: string;
  imageMimeType?: string;
  difficulty?: "easy" | "medium" | "hard";
  history?: HybridAiHistoryTurn[];
  masteryContext?: HybridAiMasteryContext;
  intentOverride?: AiIntentType;
}

export interface HybridAiCitation {
  chunkId: string;
  title: string;
  curriculumTitle: string;
  sourceReference: string | null;
  reason: string;
}

export interface HybridAiQuizItem {
  questionType: "multiple_choice" | "true_false" | "short_answer";
  prompt: string;
  options: Array<{ id: string; label: string; text: string }>;
  correctAnswer: string;
  explanation: string;
  hint?: string;
}

export interface HybridAiResponsePayload {
  intent: AiIntentType;
  tutorIntent?: TutorPipelineIntent;
  aiEngineMode: "live_gemini";
  sourceAttribution: string;
  sourceDistinctionNote?: string;
  answer: string;
  evidenceStatus: "supported" | "partially_supported" | "no_sources";
  citations: HybridAiCitation[];
  suggestedQuestion: string | null;
  relatedTopics: string[];
  generatedQuiz?: HybridAiQuizItem[];
}

export const HYBRID_AI_LIVE_ATTRIBUTION =
  "Gemini AI trực tiếp · Kết hợp Knowledge Hub StudyHub";
