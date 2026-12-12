-- =============================================================================
-- StudyHub: Curriculum-first resource library query indexes
-- Migration: 019_resource_library_catalog_indexes.sql
--
-- The catalogue metadata is stored in the existing curricula and knowledge_nodes
-- tables. External links remain in learning_resources and are attached to a lesson
-- node by lesson_id. This migration adds lookup indexes only; it does not fabricate
-- or seed curriculum titles, lessons, or external URLs.
-- =============================================================================

-- Align the original Phase 1 table with the URL-verification pipeline fields
-- consumed by the current server. Legacy rows are deliberately NOT promoted to
-- verified pipeline status; they must pass URL verification before display.
alter table public.learning_resources
  add column if not exists content_mode text not null default 'EXTERNAL_REFERENCE',
  add column if not exists pipeline_status text not null default 'LINK_NOT_VERIFIED',
  add column if not exists canonical_url text,
  add column if not exists fetched_page_title text,
  add column if not exists verified_domain text,
  add column if not exists http_status integer,
  add column if not exists redirect_chain jsonb not null default '[]'::jsonb,
  add column if not exists verification_error_code text,
  add column if not exists verification_details jsonb not null default '{}'::jsonb,
  add column if not exists last_verified_at timestamptz;

alter table public.learning_resources
  drop constraint if exists learning_resources_pipeline_status_check;

alter table public.learning_resources
  add constraint learning_resources_pipeline_status_check
  check (pipeline_status in ('LINK_VERIFIED', 'LINK_NOT_VERIFIED'));

create index if not exists idx_curricula_resource_library_scope
  on public.curricula (grade, subject, textbook_series)
  where is_active = true;

create index if not exists idx_knowledge_nodes_resource_library_outline
  on public.knowledge_nodes (curriculum_id, parent_id, node_type, sort_order)
  where is_active = true;

create index if not exists idx_learning_resources_verified_catalogue
  on public.learning_resources (lesson_id, pipeline_status, verification_status)
  where verification_status = 'verified'
    and pipeline_status = 'LINK_VERIFIED';

comment on index public.idx_curricula_resource_library_scope is
  'Fast curriculum lookup for the StudyHub learning-resource library.';
comment on index public.idx_knowledge_nodes_resource_library_outline is
  'Fast chapter and lesson outline lookup for the StudyHub learning-resource library.';
comment on index public.idx_learning_resources_verified_catalogue is
  'Fast lookup of verified external references attached to a lesson.';
