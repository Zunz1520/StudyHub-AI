# StudyHub Resource Library — metadata contract

## Initial scope

- Grade: 10
- Curriculum framework: GDPT 2018
- Textbook series: Kết nối tri thức với cuộc sống
- Subjects: Toán học, Vật lý, Hóa học, Sinh học, Tin học, Tiếng Anh
- Stored data: curriculum metadata, chapter/lesson metadata, and external reference metadata only.

## Existing database model (reuse; do not create a parallel catalogue)

| Purpose | Table | Important fields |
|---|---|---|
| Curriculum identity | `curricula` | `id`, `code`, `title`, `grade`, `subject`, `curriculum_framework`, `textbook_series`, `verification_status`, `source_reference`, `is_active` |
| Chapter and lesson outline | `knowledge_nodes` | `id`, `curriculum_id`, `parent_id`, `code`, `title`, `node_type`, `depth`, `sort_order`, `source_reference`, `verification_status`, `is_active` |
| External references | `learning_resources` | `id`, `lesson_id`, `source_name`, `source_url`, `canonical_url`, `fetched_page_title`, `verified_domain`, `http_status`, `pipeline_status`, `verification_status`, `last_verified_at` |

A chapter is a `knowledge_nodes` row with `node_type = 'chapter'`.
A lesson is a `knowledge_nodes` row with `node_type = 'lesson'` and `parent_id` set to its chapter ID.
A source URL is displayed only when the resource is marked `verification_status = 'verified'`, `pipeline_status = 'LINK_VERIFIED'`, uses HTTPS, and its host is exactly `loigiaihay.com` or `vietjack.com`.

## Import contract

Use the existing curriculum import workflow (JSON or CSV) to import the outline. Do not create URLs by slug templates or infer a link from a lesson title.

Recommended CSV columns:

```csv
code,title,node_type,parent_code,sort_order,summary,source_reference
TOAN10-CH01,Chương 1...,chapter,,1,,SGK Toán 10 KNTT - mục lục
TOAN10-B01,Bài 1...,lesson,TOAN10-CH01,1,,SGK Toán 10 KNTT - mục lục
```

Before promoting curriculum nodes to `verified`, a reviewer must compare the titles and chapter ordering with the applicable textbook edition. Use `needs_review` for imported, not-yet-reviewed metadata.

## URL ingestion contract

1. A staff member selects the exact lesson node.
2. They enter the canonical article URL from Loigiaihay or VietJack.
3. The server URL verifier checks redirects, destination host, page title, HTTP response, and article specificity.
4. Only a successful `LINK_VERIFIED` result can be made visible to students.
5. A failed, generic, or unreachable URL remains hidden. Never synthesize a fallback URL.

## UI behavior

The student library is curriculum-first: subject → chapter → lesson → verified external references. The search box filters the already-loaded metadata locally. It does not call Gemini or web search. Empty catalogues display an explicit message instead of sample or guessed textbook contents.

## Source note

The six-subject scope and Kết nối tri thức selection are product configuration. Chapter and lesson metadata must be imported from, and checked against, the exact current textbook contents pages before being marked verified. The initial implementation intentionally does not seed guessed tables of contents.
