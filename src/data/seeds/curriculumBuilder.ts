import type {
  AssessmentType,
  CognitiveLevel,
  EducationLevel,
  ErrorPatternDetail,
} from "../../types/diagnosis";
import type { LessonSectionItem } from "../../types/learning";
import type {
  DemoAdminCurriculumRecord,
  DemoAdminNodeRecord,
  DemoAssessmentDefinition,
  DemoQuestionItem,
  DemoStoredLesson,
} from "../demoTypes";

export interface LessonTopicBlueprint {
  code?: string;
  title: string;
  summary: string;
}

export interface ConceptDefinitionBlueprint {
  term: string;
  definition: string;
  example: string;
  takeaway: string;
}

export interface LessonBlueprint {
  slug: string;
  code: string;
  title: string;
  summary: string;
  objectives: string[];
  estimatedMinutes: number;
  difficultyLevel: number;
  topics?: LessonTopicBlueprint[];
  foundationKnowledge?: {
    summary: string;
    checklist: string[];
  };
  conceptsAndDefinitions?: ConceptDefinitionBlueprint[];
  solvingMethodSteps?: {
    steps: string[];
    commonTraps: string[];
  };
  references?: string[];
  formula?: {
    code: string;
    name: string;
    latex: string;
    units: string;
    description: string;
    variables: Array<{ symbol: string; name: string; unit: string }>;
    usageExample: {
      problem: string;
      solutionSteps: string[];
      result: string;
    };
  };
  theoryHeading: string;
  theoryParagraphs: string[];
  theoryBullets: string[];
  comparisonTable?: {
    title: string;
    headers: string[];
    rows: string[][];
  };
  workedExample: {
    problemTitle: string;
    problemStatement: string;
    givenData: string[];
    steps: Array<{
      stepNumber: number;
      title: string;
      expression?: string;
      explanation: string;
    }>;
    finalAnswer: string;
    commonMistake: string;
  };
  flashcards: Array<{ front: string; back: string; hint?: string }>;
  quickCheck: {
    prompt: string;
    options: Array<{ id: string; label: string; text: string }>;
    correctAnswer: string;
    explanation: string;
  };
  summaryTakeaways: string[];
  questions: Array<{
    questionType: "multiple_choice" | "true_false" | "short_answer";
    cognitiveLevel: CognitiveLevel;
    difficulty: number;
    prompt: string;
    options?: Array<{ id: string; label: string; text: string }>;
    correctAnswer: string;
    acceptedAliases?: string[];
    explanation: string;
    hint?: string;
    errorTag: ErrorPatternDetail["category"];
  }>;
}

export interface ChapterBlueprint {
  code: string;
  title: string;
  summary: string;
  lessons: LessonBlueprint[];
}

export interface SubjectCurriculumBlueprint {
  curriculumId: string;
  code: string;
  title: string;
  subject: string;
  grade: number;
  educationLevel: EducationLevel;
  textbookSeries: string;
  description: string;
  chapters: ChapterBlueprint[];
  diagnosticTitle: string;
  diagnosticDescription: string;
  assessmentType?: AssessmentType;
}

export interface BuiltSeedCatalog {
  curricula: DemoAdminCurriculumRecord[];
  nodes: DemoAdminNodeRecord[];
  lessons: DemoStoredLesson[];
  questions: DemoQuestionItem[];
  assessments: DemoAssessmentDefinition[];
}

function deriveLessonTopics(l: LessonBlueprint): LessonTopicBlueprint[] {
  if (l.topics && l.topics.length > 0) {
    return l.topics;
  }
  const derived: LessonTopicBlueprint[] = [
    {
      code: `${l.code}-T1`,
      title: l.theoryHeading,
      summary: l.theoryParagraphs[0] ?? l.summary,
    },
  ];
  if (l.formula) {
    derived.push({
      code: `${l.code}-T2`,
      title: l.formula.name,
      summary: l.formula.description,
    });
  } else {
    derived.push({
      code: `${l.code}-T2`,
      title: l.workedExample.problemTitle.replace(/^Ví dụ:\s*/i, "").replace(/^Example:\s*/i, ""),
      summary: l.workedExample.problemStatement,
    });
  }
  return derived;
}

function deriveConceptsAndDefinitions(l: LessonBlueprint): ConceptDefinitionBlueprint[] {
  if (l.conceptsAndDefinitions && l.conceptsAndDefinitions.length > 0) {
    return l.conceptsAndDefinitions;
  }
  const cards: ConceptDefinitionBlueprint[] = [];
  l.flashcards.forEach((fc, idx) => {
    cards.push({
      term: fc.front.replace(/\?$/, ""),
      definition: fc.back,
      example:
        idx === 0 && l.formula
          ? `${l.formula.usageExample.problem} → ${l.formula.usageExample.result}`
          : l.workedExample.finalAnswer,
      takeaway: fc.hint ?? l.summaryTakeaways[idx % Math.max(1, l.summaryTakeaways.length)] ?? l.summary,
    });
  });
  if (cards.length < 2) {
    l.theoryBullets.slice(0, 2).forEach((bullet, idx) => {
      const colonIdx = bullet.indexOf(":");
      const term =
        colonIdx > 2 && colonIdx < 50
          ? bullet.slice(0, colonIdx).trim()
          : `Khái niệm cốt lõi ${cards.length + 1}`;
      const def =
        colonIdx > 2 && colonIdx < 50 ? bullet.slice(colonIdx + 1).trim() : bullet;
      cards.push({
        term,
        definition: def,
        example:
          idx === 0
            ? l.workedExample.problemStatement
            : l.summaryTakeaways[0] ?? l.summary,
        takeaway: l.workedExample.commonMistake,
      });
    });
  }
  return cards.slice(0, 4);
}

export function buildSeedCatalogFromBlueprints(
  blueprints: SubjectCurriculumBlueprint[]
): BuiltSeedCatalog {
  const now = "2026-10-01T08:00:00.000Z";
  const curricula: DemoAdminCurriculumRecord[] = [];
  const nodes: DemoAdminNodeRecord[] = [];
  const lessons: DemoStoredLesson[] = [];
  const questions: DemoQuestionItem[] = [];
  const assessments: DemoAssessmentDefinition[] = [];

  for (const bp of blueprints) {
    curricula.push({
      id: bp.curriculumId,
      code: bp.code,
      title: bp.title,
      education_level: bp.educationLevel,
      grade: bp.grade,
      subject: bp.subject,
      curriculum_framework: "GDPT 2018",
      textbook_series: bp.textbookSeries,
      academic_year: "2025-2026",
      description: bp.description,
      version: 1,
      verification_status: "verified",
      source_reference: `${bp.textbookSeries} · Nội dung chuẩn hóa GDPT 2018`,
      is_active: true,
      created_at: now,
      updated_at: now,
      origin: "seed",
    });

    const assessmentQuestionIds: string[] = [];
    let prevLessonNodeId: string | null = null;
    let prevLessonTitle: string | null = null;

    bp.chapters.forEach((ch, chIndex) => {
      const chapterNodeId = `node-${bp.curriculumId}-ch-${chIndex + 1}`;
      nodes.push({
        id: chapterNodeId,
        curriculum_id: bp.curriculumId,
        parent_id: null,
        code: ch.code,
        name: ch.title,
        title: ch.title,
        slug: ch.code.toLowerCase(),
        node_type: "chapter",
        depth: 0,
        sort_order: chIndex + 1,
        summary: ch.summary,
        description: ch.summary,
        learning_objectives: [ch.summary],
        difficulty_level: 2,
        prerequisite_node_ids: [],
        verification_status: "verified",
        source_reference: `${bp.textbookSeries} · GDPT 2018`,
        is_active: true,
        created_at: now,
        updated_at: now,
        origin: "seed",
      });

      ch.lessons.forEach((l, lIndex) => {
        const lessonNodeId = `node-${l.slug}`;
        const lessonId = `lesson-${l.slug}`;
        const prerequisites = prevLessonNodeId ? [prevLessonNodeId] : [];
        const previousTitleSnapshot = prevLessonTitle;
        prevLessonNodeId = lessonNodeId;
        prevLessonTitle = l.title;

        nodes.push({
          id: lessonNodeId,
          curriculum_id: bp.curriculumId,
          parent_id: chapterNodeId,
          code: l.code,
          name: l.title,
          title: l.title,
          slug: l.slug,
          node_type: "lesson",
          depth: 1,
          sort_order: lIndex + 1,
          summary: l.summary,
          description: l.summary,
          learning_objectives: l.objectives,
          difficulty_level: l.difficultyLevel,
          prerequisite_node_ids: prerequisites,
          verification_status: "verified",
          source_reference: `${bp.textbookSeries} · Biên soạn học liệu nội bộ GDPT 2018`,
          is_active: true,
          created_at: now,
          updated_at: now,
          origin: "seed",
        });

        // Emit Topic nodes (depth: 2) under each Lesson
        const topicList = deriveLessonTopics(l);
        topicList.forEach((topic, tIdx) => {
          const topicCode = topic.code ?? `${l.code}-T${tIdx + 1}`;
          nodes.push({
            id: `topic-${l.slug}-${tIdx + 1}`,
            curriculum_id: bp.curriculumId,
            parent_id: lessonNodeId,
            code: topicCode,
            name: topic.title,
            title: topic.title,
            slug: `${l.slug}-topic-${tIdx + 1}`,
            node_type: "topic",
            depth: 2,
            sort_order: tIdx + 1,
            summary: topic.summary,
            description: topic.summary,
            learning_objectives: l.objectives.slice(0, 2),
            difficulty_level: l.difficultyLevel,
            prerequisite_node_ids: [],
            verification_status: "verified",
            source_reference: `${bp.textbookSeries} · Chủ đề con bài học`,
            is_active: true,
            created_at: now,
            updated_at: now,
            origin: "seed",
          });
        });

        // Build complete 10-part structured on-site lesson sections
        const sections: LessonSectionItem[] = [];
        let sortOrder = 1;

        // 1. Mục tiêu bài học
        sections.push({
          id: `${lessonId}-sec-objectives`,
          lessonId,
          sectionKey: "objectives",
          title: "1. Mục tiêu bài học",
          sectionType: "CALLOUT",
          sortOrder: sortOrder++,
          contentJson: {
            variant: "key_point",
            title: `Mục tiêu cần đạt · ${l.title}`,
            body: l.summary,
            bullets: l.objectives,
          },
          metadata: { partNumber: 1 },
          isPublished: true,
          status: "published",
          estimatedSeconds: 90,
        });

        // 2. Kiến thức nền tảng
        const foundationParagraphs = [
          l.foundationKnowledge?.summary ??
            (previousTitleSnapshot
              ? `Trước khi học "${l.title}", học sinh cần nắm vững nội dung nền từ bài "${previousTitleSnapshot}" và chủ đề "${ch.title}".`
              : `Bài học thuộc ${ch.title} (${bp.subject} Lớp ${bp.grade} · ${bp.textbookSeries}). Hãy rà soát nhanh các kiến thức mở đầu dưới đây trước khi vào lý thuyết trọng tâm.`),
        ];
        const foundationChecklist =
          l.foundationKnowledge?.checklist ??
          [
            `Chương trình: ${bp.subject} Lớp ${bp.grade} (${bp.textbookSeries})`,
            `Phạm vi chuyên đề: ${ch.title} — ${ch.summary}`,
            ...l.workedExample.givenData.slice(0, 2).map((d) => `Dữ kiện/quy ước quen thuộc: ${d}`),
          ];

        sections.push({
          id: `${lessonId}-sec-foundation`,
          lessonId,
          sectionKey: "foundation",
          title: "2. Kiến thức nền tảng",
          sectionType: "TEXT",
          sortOrder: sortOrder++,
          contentJson: {
            heading: "Kiến thức nền tảng cần nhớ trước khi học",
            paragraphs: foundationParagraphs,
            bullets: foundationChecklist,
            note: previousTitleSnapshot
              ? `Liên kết mạch kiến thức: ${previousTitleSnapshot} -> ${l.title}`
              : `Bài mở đầu của ${ch.title}`,
          },
          metadata: { partNumber: 2 },
          isPublished: true,
          status: "published",
          estimatedSeconds: 120,
        });

        // 3. Nội dung lý thuyết chi tiết (preserve -sec-theory id)
        sections.push({
          id: `${lessonId}-sec-theory`,
          lessonId,
          sectionKey: "theory",
          title: `3. Nội dung lý thuyết chi tiết: ${l.theoryHeading}`,
          sectionType: "TEXT",
          sortOrder: sortOrder++,
          contentJson: {
            heading: l.theoryHeading,
            paragraphs: l.theoryParagraphs,
            bullets: l.theoryBullets,
            note: `Hệ thống hóa theo chuẩn GDPT 2018 (${bp.textbookSeries}).`,
          },
          metadata: { partNumber: 3, attribution: "nội dung tham khảo" },
          isPublished: true,
          status: "published",
          estimatedSeconds: 240,
        });

        // 4. Khái niệm và định nghĩa
        sections.push({
          id: `${lessonId}-sec-concepts`,
          lessonId,
          sectionKey: "concepts",
          title: "4. Khái niệm và định nghĩa",
          sectionType: "INTERACTIVE",
          sortOrder: sortOrder++,
          contentJson: {
            widgetType: "concept_cards",
            instructions: "Mở từng thẻ khái niệm để xem định nghĩa, ví dụ minh họa và điểm cần ghi nhớ.",
            conceptCards: deriveConceptsAndDefinitions(l).map((card, idx) => ({
              id: `${lessonId}-concept-${idx + 1}`,
              term: card.term,
              definition: card.definition,
              example: card.example,
              takeaway: card.takeaway,
            })),
          },
          metadata: { partNumber: 4 },
          isPublished: true,
          status: "published",
          estimatedSeconds: 180,
        });

        // 5. Công thức, ký hiệu và đơn vị (preserve -sec-formula id)
        if (l.formula) {
          sections.push({
            id: `${lessonId}-sec-formula`,
            lessonId,
            sectionKey: "formula",
            title: `5. Công thức, ký hiệu và đơn vị: ${l.formula.name}`,
            sectionType: "FORMULA",
            sortOrder: sortOrder++,
            contentJson: {
              title: l.formula.name,
              latex: l.formula.latex,
              description: l.formula.description,
              variables: l.formula.variables,
              siUnit: l.formula.units,
              usageExample: l.formula.usageExample,
            },
            metadata: { partNumber: 5 },
            isPublished: true,
            status: "published",
            estimatedSeconds: 180,
          });
        } else if (l.comparisonTable) {
          sections.push({
            id: `${lessonId}-sec-formula`,
            lessonId,
            sectionKey: "formula",
            title: `5. Công thức, ký hiệu & cấu trúc: ${l.comparisonTable.title}`,
            sectionType: "TABLE",
            sortOrder: sortOrder++,
            contentJson: {
              title: l.comparisonTable.title,
              headers: l.comparisonTable.headers,
              rows: l.comparisonTable.rows,
              caption: "Bảng đối chiếu ký hiệu, cấu trúc và quy ước trọng tâm trong bài học.",
            },
            metadata: { partNumber: 5 },
            isPublished: true,
            status: "published",
            estimatedSeconds: 150,
          });
        } else {
          sections.push({
            id: `${lessonId}-sec-formula`,
            lessonId,
            sectionKey: "formula",
            title: "5. Công thức, ký hiệu và đơn vị trọng tâm",
            sectionType: "TEXT",
            sortOrder: sortOrder++,
            contentJson: {
              heading: "Ký hiệu, thuật ngữ và quy ước chuẩn",
              paragraphs: [
                l.theoryParagraphs[0] ?? l.summary,
              ],
              bullets: [
                ...l.theoryBullets,
                ...l.flashcards.map((f) => `${f.front}: ${f.back}`),
              ].slice(0, 5),
            },
            metadata: { partNumber: 5 },
            isPublished: true,
            status: "published",
            estimatedSeconds: 150,
          });
        }

        // 6. Ví dụ minh họa (preserve -sec-example id)
        sections.push({
          id: `${lessonId}-sec-example`,
          lessonId,
          sectionKey: "example",
          title: `6. Ví dụ minh họa: ${l.workedExample.problemTitle.replace(/^Ví dụ:\s*/i, "").replace(/^Example:\s*/i, "")}`,
          sectionType: "EXAMPLE",
          sortOrder: sortOrder++,
          contentJson: {
            problemTitle: l.workedExample.problemTitle,
            problemStatement: l.workedExample.problemStatement,
            givenData: l.workedExample.givenData,
            steps: l.workedExample.steps,
            finalAnswer: l.workedExample.finalAnswer,
            commonMistake: l.workedExample.commonMistake,
          },
          metadata: { partNumber: 6 },
          isPublished: true,
          status: "published",
          estimatedSeconds: 240,
        });

        // 7. Phương pháp giải bài tập
        const methodSteps =
          l.solvingMethodSteps?.steps ??
          [
            `Bước 1 — Đọc kỹ đề và tóm tắt dữ kiện trọng tâm (ví dụ: ${l.workedExample.givenData.join("; ") || "xác định đại lượng đã cho và yêu cầu"}).`,
            l.formula
              ? `Bước 2 — Lựa chọn công thức "${l.formula.name}" (${l.formula.units}) và quy đổi đơn vị thống nhất trước khi thay số.`
              : `Bước 2 — Đối chiếu quy tắc/cấu trúc của "${l.theoryHeading}" để xác định hướng biến đổi phù hợp.`,
            `Bước 3 — Triển khai tính toán hoặc lập luận từng bước rõ ràng: ${l.workedExample.steps.map((s) => s.title).join(" -> ")}.`,
            `Bước 4 — Kiểm tra tính hợp lý của kết quả và đối chiếu sai lầm thường gặp trước khi kết luận.`,
          ];
        const commonTraps =
          l.solvingMethodSteps?.commonTraps ?? [l.workedExample.commonMistake];

        sections.push({
          id: `${lessonId}-sec-method`,
          lessonId,
          sectionKey: "method",
          title: "7. Phương pháp giải bài tập",
          sectionType: "TEXT",
          sortOrder: sortOrder++,
          contentJson: {
            heading: `Quy trình giải nhanh dạng bài "${l.title}"`,
            paragraphs: [
              "Áp dụng quy trình 4 bước dưới đây để xử lý chính xác cả câu hỏi lý thuyết lẫn bài tập vận dụng:",
            ],
            bullets: methodSteps,
            note: `Lỗi sai cần tránh: ${commonTraps.join(" | ")}`,
          },
          metadata: { partNumber: 7 },
          isPublished: true,
          status: "published",
          estimatedSeconds: 180,
        });

        // 8. Kiến thức trọng tâm (preserve -sec-summary id)
        sections.push({
          id: `${lessonId}-sec-summary`,
          lessonId,
          sectionKey: "summary",
          title: "8. Kiến thức trọng tâm",
          sectionType: "SUMMARY",
          sortOrder: sortOrder++,
          contentJson: {
            heading: `Tổng hợp kiến thức trọng tâm · ${l.title}`,
            keyTakeaways: [
              ...l.summaryTakeaways,
              ...l.theoryBullets.slice(0, 2),
            ].slice(0, 5),
            importantFormulas: l.formula
              ? [{ label: l.formula.name, latex: l.formula.latex }]
              : undefined,
            nextFocus:
              "Hoàn thành phần Bài tập vận dụng bên dưới, sau đó chuyển sang Chẩn đoán hoặc Luyện tập để AI Tutor cập nhật mức độ thành thạo.",
          },
          metadata: { partNumber: 8 },
          isPublished: true,
          status: "published",
          estimatedSeconds: 120,
        });

        // 9. Bài tập vận dụng (preserve -sec-quickcheck id)
        const practiceItems = [
          {
            id: `${lessonId}-qc-1`,
            questionType: "multiple_choice" as const,
            prompt: l.quickCheck.prompt,
            options: l.quickCheck.options,
            correctAnswer: l.quickCheck.correctAnswer,
            explanation: l.quickCheck.explanation,
          },
          ...l.questions.map((q, qIdx) => ({
            id: `${lessonId}-qc-${qIdx + 2}`,
            questionType: q.questionType,
            prompt: q.prompt,
            options:
              q.options ??
              (q.questionType === "true_false"
                ? [
                    { id: "true", label: "Đ", text: "Đúng" },
                    { id: "false", label: "S", text: "Sai" },
                  ]
                : undefined),
            correctAnswer: q.correctAnswer,
            explanation: q.explanation,
          })),
        ];

        sections.push({
          id: `${lessonId}-sec-quickcheck`,
          lessonId,
          sectionKey: "quickcheck",
          title: `9. Bài tập vận dụng (${practiceItems.length} câu)`,
          sectionType: "INTERACTIVE",
          sortOrder: sortOrder++,
          contentJson: {
            widgetType: "quick_check",
            instructions:
              "Trả lời đầy đủ các câu hỏi vận dụng và kiểm tra lời giải chi tiết ngay tại trang.",
            quickCheck: practiceItems,
          },
          metadata: { partNumber: 9 },
          isPublished: true,
          status: "published",
          estimatedSeconds: 240,
        });

        // 10. Tài liệu tham khảo
        const referenceItems =
          l.references && l.references.length > 0
            ? l.references
            : [
                `Sách giáo khoa ${bp.subject} Lớp ${bp.grade} — Bộ sách ${bp.textbookSeries} (Chương trình GDPT 2018).`,
                `Chuyên đề trực thuộc: ${ch.code} · ${ch.title}.`,
                `Học liệu hệ thống hóa và bài tập vận dụng được biên soạn trực tiếp trên StudyHub Knowledge Hub.`,
              ];

        sections.push({
          id: `${lessonId}-sec-references`,
          lessonId,
          sectionKey: "references",
          title: "10. Tài liệu tham khảo",
          sectionType: "TEXT",
          sortOrder: sortOrder++,
          contentJson: {
            heading: "Nguồn học liệu & Định hướng ôn tập mở rộng",
            paragraphs: [
              "Toàn bộ nội dung bài giảng, công thức và ví dụ đã được tổng hợp đầy đủ trực tiếp trên StudyHub để bạn học tập trọn vẹn mà không cần rời khỏi bài học.",
            ],
            bullets: referenceItems,
            note: `Mã đơn vị bài học chuẩn hóa: ${l.code} · Bộ sách ${bp.textbookSeries}.`,
          },
          metadata: { partNumber: 10 },
          isPublished: true,
          status: "published",
          estimatedSeconds: 60,
        });

        lessons.push({
          id: lessonId,
          curriculumId: bp.curriculumId,
          chapterNodeId,
          knowledgeNodeId: lessonNodeId,
          code: l.code,
          slug: l.slug,
          title: l.title,
          summary: l.summary,
          learningObjectives: l.objectives,
          estimatedMinutes: l.estimatedMinutes,
          difficultyLevel: l.difficultyLevel,
          status: "published",
          contentAttribution: "GDPT 2018 · Nội dung tham khảo biên soạn nội bộ",
          keyFormulas: l.formula
            ? [
                {
                  code: l.formula.code,
                  name: l.formula.name,
                  formulaLatex: l.formula.latex,
                  units: l.formula.units,
                  summary: l.formula.description,
                },
              ]
            : [],
          sections,
          updatedAt: now,
          origin: "seed",
        });

        l.questions.forEach((q, qIdx) => {
          const qId = `q-${l.slug}-${qIdx + 1}`;
          assessmentQuestionIds.push(qId);
          questions.push({
            id: qId,
            curriculumId: bp.curriculumId,
            knowledgeNodeId: lessonNodeId,
            subject: bp.subject,
            grade: bp.grade,
            questionType: q.questionType,
            cognitiveLevel: q.cognitiveLevel,
            difficulty: q.difficulty,
            prompt: q.prompt,
            options:
              q.options ??
              (q.questionType === "true_false"
                ? [
                    { id: "true", label: "Đ", text: "Đúng" },
                    { id: "false", label: "S", text: "Sai" },
                  ]
                : []),
            correctAnswer: q.correctAnswer,
            acceptedAliases: q.acceptedAliases,
            explanation: q.explanation,
            hint: q.hint,
            errorTag: q.errorTag,
            sourceAttribution: "GDPT 2018 · Tham khảo nội bộ",
            isPublished: true,
            origin: "seed",
          });
        });
      });
    });

    assessments.push({
      id: `assess-${bp.curriculumId}`,
      curriculumId: bp.curriculumId,
      subject: bp.subject,
      grade: bp.grade,
      code: `DIAG-${bp.code}`,
      title: bp.diagnosticTitle,
      description: bp.diagnosticDescription,
      assessmentType: bp.assessmentType ?? "diagnostic",
      timeLimitMinutes: 15,
      questionIds: assessmentQuestionIds,
      isPublished: true,
      origin: "seed",
    });
  }

  return { curricula, nodes, lessons, questions, assessments };
}
