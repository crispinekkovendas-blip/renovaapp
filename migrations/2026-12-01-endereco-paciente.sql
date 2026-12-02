-- Renova — 2026-12-01 — endereço completo do paciente
-- Run via Supabase SQL editor. The app role has no DDL privilege.
-- Every statement is idempotent; running it twice is harmless.
--
-- A Receita de Controle Especial (modelo da RDC 1.000/2025) e a receita de
-- anabolizante (Lei 9.965/2000) pedem o endereço completo do paciente. Até
-- aqui o cadastro só tinha a cidade, e a linha saía em branco para escrever à
-- mão. Antes desta migração o app continua funcionando: o campo não aparece
-- gravado e a folha sai com a linha em branco, como antes.

ALTER TABLE patients ADD COLUMN IF NOT EXISTS address text;
