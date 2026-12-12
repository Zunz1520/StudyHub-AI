import type {
  DemoAdminCurriculumRecord,
  DemoAdminNodeRecord,
  DemoAdminResourceRecord,
  DemoKnowledgeUnitRecord,
  DemoStoredLesson,
} from "./demoTypes";
import { buildSeedCatalogFromBlueprints } from "./seeds/curriculumBuilder";
import { SUBJECTS_PART_1_BLUEPRINTS } from "./seeds/subjectsPart1";
import { SUBJECTS_PART_2_BLUEPRINTS } from "./seeds/subjectsPart2";

export interface KnowledgeUnitSearchQuery {
  query: string;
  subject?: string;
  grade?: number;
  curriculumId?: string | null;
  lessonId?: string | null;
  topK?: number;
}

export interface KnowledgeUnitMatch extends DemoKnowledgeUnitRecord {
  score: number;
  matchedTerms: string[];
  curriculumTitle: string;
}

const VIETNAMESE_STOPWORDS = new Set([
  "la",
  "gi",
  "cua",
  "va",
  "cho",
  "nhu",
  "the",
  "nao",
  "ve",
  "trong",
  "khi",
  "voi",
  "tai",
  "sao",
  "hay",
  "giai",
  "thich",
  "giup",
  "minh",
  "em",
  "toi",
  "ban",
  "bai",
  "hoc",
  "mon",
  "lop",
  "mot",
  "nhung",
  "cac",
  "duoc",
  "co",
  "khong",
  "de",
  "tu",
]);

export function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
}

export function tokenizeQuery(input: string): string[] {
  const normalized = normalizeSearchText(input);
  const tokens = normalized
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !VIETNAMESE_STOPWORDS.has(t));
  return Array.from(new Set(tokens));
}

function extractTextFromSection(sec: DemoStoredLesson["sections"][number]): {
  summaryParts: string[];
  concepts: string[];
  formulas: string[];
} {
  const c = (sec.contentJson ?? {}) as Record<string, any>;
  const summaryParts: string[] = [];
  const concepts: string[] = [];
  const formulas: string[] = [];

  if (typeof c.heading === "string") summaryParts.push(c.heading);
  if (typeof c.text === "string") summaryParts.push(c.text);
  if (typeof c.body === "string") summaryParts.push(c.body);
  if (typeof c.description === "string") summaryParts.push(c.description);
  if (Array.isArray(c.paragraphs)) {
    for (const p of c.paragraphs) {
      if (typeof p === "string") summaryParts.push(p);
    }
  }
  if (Array.isArray(c.bullets)) {
    for (const b of c.bullets) {
      if (typeof b === "string") concepts.push(b);
    }
  }
  if (Array.isArray(c.keyTakeaways)) {
    for (const k of c.keyTakeaways) {
      if (typeof k === "string") concepts.push(k);
    }
  }
  if (Array.isArray(c.conceptCards)) {
    for (const card of c.conceptCards) {
      if (card?.term) {
        concepts.push(`${card.term}: ${card.definition ?? ""}`.trim());
      }
    }
  }
  if (typeof c.latex === "string" && c.latex.trim()) {
    formulas.push(`${c.title ? `${c.title}: ` : ""}${c.latex}`);
  }
  if (Array.isArray(c.importantFormulas)) {
    for (const f of c.importantFormulas) {
      if (f?.latex) formulas.push(`${f.label ? `${f.label}: ` : ""}${f.latex}`);
    }
  }
  if (typeof c.problemStatement === "string") {
    summaryParts.push(c.problemStatement);
  }
  if (typeof c.finalAnswer === "string") {
    summaryParts.push(`Kết quả: ${c.finalAnswer}`);
  }

  return { summaryParts, concepts, formulas };
}

export function buildKnowledgeUnitsFromCatalog(input: {
  curricula: DemoAdminCurriculumRecord[];
  nodes: DemoAdminNodeRecord[];
  lessons: DemoStoredLesson[];
  resources?: DemoAdminResourceRecord[];
}): DemoKnowledgeUnitRecord[] {
  const currById = new Map(input.curricula.map((c) => [c.id, c]));
  const nodeById = new Map(input.nodes.map((n) => [n.id, n]));
  const resourceByLessonNodeId = new Map<string, DemoAdminResourceRecord>();

  for (const res of input.resources ?? []) {
    if (res.verification_status === "verified") {
      resourceByLessonNodeId.set(res.lesson_id, res);
    }
  }

  const units: DemoKnowledgeUnitRecord[] = [];

  for (const lesson of input.lessons) {
    if (lesson.status !== "published" && lesson.status !== "approved") continue;
    const curr = currById.get(lesson.curriculumId);
    if (!curr) continue;
    const chapter = nodeById.get(lesson.chapterNodeId);
    const topicNodes = input.nodes.filter(
      (n) => n.parent_id === lesson.knowledgeNodeId && n.node_type === "topic"
    );
    const primaryTopic = topicNodes[0];
    const extRes = resourceByLessonNodeId.get(lesson.knowledgeNodeId);

    const allSummaries: string[] = [lesson.summary];
    const allConcepts: string[] = [...lesson.learningObjectives];
    const allFormulas: string[] = lesson.keyFormulas.map(
      (f) => `${f.name}${f.formulaLatex ? `: ${f.formulaLatex}` : ""}${f.units ? ` (${f.units})` : ""}`
    );

    for (const sec of lesson.sections) {
      const extracted = extractTextFromSection(sec);
      allSummaries.push(...extracted.summaryParts);
      allConcepts.push(...extracted.concepts);
      allFormulas.push(...extracted.formulas);
    }

    const keywords = Array.from(
      new Set([
        curr.subject,
        `Lớp ${curr.grade}`,
        lesson.code,
        lesson.title,
        chapter?.title ?? "",
        ...lesson.keyFormulas.map((f) => f.name),
        ...tokenizeQuery(`${lesson.title} ${lesson.summary} ${allConcepts.slice(0, 4).join(" ")}`),
      ])
    ).filter(Boolean);

    units.push({
      id: `ku:${lesson.id}`,
      curriculumId: curr.id,
      subject: curr.subject,
      grade: curr.grade,
      chapterNodeId: lesson.chapterNodeId,
      chapterTitle: chapter?.title ?? curr.title,
      lessonId: lesson.id,
      lessonCode: lesson.code,
      lessonTitle: lesson.title,
      topicId: primaryTopic?.id ?? lesson.knowledgeNodeId,
      topicTitle: primaryTopic?.title ?? lesson.title,
      title: lesson.title,
      summary: allSummaries.filter(Boolean).slice(0, 6).join(" ").slice(0, 1200),
      keyConcepts: Array.from(new Set(allConcepts)).slice(0, 10),
      formulas: Array.from(new Set(allFormulas)).slice(0, 6),
      keywords: keywords.slice(0, 24),
      sourceUrl: extRes?.source_url ?? null,
      sourceName: extRes?.source_name ?? lesson.contentAttribution,
    });
  }

  return units;
}

let cachedDefaultCatalog: ReturnType<typeof buildSeedCatalogFromBlueprints> | null = null;
let cachedDefaultUnits: DemoKnowledgeUnitRecord[] | null = null;

function getCachedDefaultCatalog() {
  if (!cachedDefaultCatalog) {
    cachedDefaultCatalog = buildSeedCatalogFromBlueprints([
      ...SUBJECTS_PART_1_BLUEPRINTS,
      ...SUBJECTS_PART_2_BLUEPRINTS,
    ]);
  }
  return cachedDefaultCatalog;
}

export function getDefaultKnowledgeUnits(): DemoKnowledgeUnitRecord[] {
  if (!cachedDefaultUnits) {
    const cat = getCachedDefaultCatalog();
    cachedDefaultUnits = buildKnowledgeUnitsFromCatalog({
      curricula: cat.curricula,
      nodes: cat.nodes,
      lessons: cat.lessons,
    });
  }
  return cachedDefaultUnits;
}

export function resetKnowledgeIndexCache(): void {
  cachedDefaultCatalog = null;
  cachedDefaultUnits = null;
}

export function searchKnowledgeUnits(
  querySpec: KnowledgeUnitSearchQuery,
  units: DemoKnowledgeUnitRecord[] = getDefaultKnowledgeUnits()
): KnowledgeUnitMatch[] {
  const topK = Math.min(5, Math.max(1, querySpec.topK ?? 5));
  const queryTokens = tokenizeQuery(querySpec.query || "");
  const normQuery = normalizeSearchText(querySpec.query || "");
  const normSubject = querySpec.subject ? normalizeSearchText(querySpec.subject) : null;
  const catCurricula = getCachedDefaultCatalog().curricula;
  const currTitleMap = new Map(catCurricula.map((c) => [c.id, c.title]));

  let candidateUnits = units;
  if (normSubject) {
    const subjectMatched = candidateUnits.filter(
      (u) => normalizeSearchText(u.subject) === normSubject
    );
    if (subjectMatched.length > 0) {
      candidateUnits = subjectMatched;
    }
  }
  if (querySpec.grade) {
    const gradeMatched = candidateUnits.filter((u) => u.grade === querySpec.grade);
    if (gradeMatched.length > 0) {
      candidateUnits = gradeMatched;
    }
  }

  const scored: KnowledgeUnitMatch[] = candidateUnits.map((unit) => {
    let score = 0;
    const matchedTerms: string[] = [];

    if (
      querySpec.lessonId &&
      (unit.lessonId === querySpec.lessonId ||
        unit.topicId === querySpec.lessonId ||
        unit.id === querySpec.lessonId)
    ) {
      score += 65;
      matchedTerms.push("lesson_exact");
    }

    if (querySpec.curriculumId && unit.curriculumId === querySpec.curriculumId) {
      score += 18;
    }

    if (normSubject && normalizeSearchText(unit.subject) === normSubject) {
      score += 22;
    } else if (normSubject && normalizeSearchText(unit.subject) !== normSubject) {
      score -= 8;
    }

    if (querySpec.grade && unit.grade === querySpec.grade) {
      score += 12;
    }

    const titleNorm = normalizeSearchText(unit.title);
    const topicNorm = normalizeSearchText(unit.topicTitle);
    const summaryNorm = normalizeSearchText(unit.summary);
    const conceptsNorm = normalizeSearchText(unit.keyConcepts.join(" "));
    const formulasNorm = normalizeSearchText(unit.formulas.join(" "));
    const keywordsNorm = normalizeSearchText(unit.keywords.join(" "));

    if (normQuery && normQuery.length >= 4 && titleNorm.includes(normQuery)) {
      score += 28;
      matchedTerms.push(normQuery);
    }

    for (const token of queryTokens) {
      let tokenHit = false;
      if (titleNorm.includes(token) || topicNorm.includes(token)) {
        score += 9;
        tokenHit = true;
      } else if (keywordsNorm.includes(token) || formulasNorm.includes(token)) {
        score += 6;
        tokenHit = true;
      } else if (conceptsNorm.includes(token) || summaryNorm.includes(token)) {
        score += 4;
        tokenHit = true;
      }
      if (tokenHit) matchedTerms.push(token);
    }

    return {
      ...unit,
      score,
      matchedTerms: Array.from(new Set(matchedTerms)),
      curriculumTitle: currTitleMap.get(unit.curriculumId) ?? `${unit.subject} Lớp ${unit.grade}`,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  const positive = scored.filter((item) => item.score > 0);
  if (positive.length > 0) {
    return positive.slice(0, topK);
  }
  return scored.slice(0, Math.min(2, topK));
}
