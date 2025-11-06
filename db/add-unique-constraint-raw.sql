-- Migração: Adicionar constraint UNIQUE em raw_lastcounting para evitar duplicatas
-- Data: 2025-11-03
-- Descrição: Protege contra re-ingestão das mesmas páginas

-- 1. Remover duplicatas existentes (mantém o registro mais recente de cada página)
DELETE FROM raw_lastcounting a
USING raw_lastcounting b
WHERE a.id < b.id
  AND a.page = b.page
  AND a.scope->>'state' = b.scope->>'state';

-- 2. Criar índice UNIQUE com expressão para evitar duplicatas futuras
-- PostgreSQL permite índices únicos com expressões, mas não constraints diretos
CREATE UNIQUE INDEX IF NOT EXISTS unique_page_state 
ON raw_lastcounting (page, (scope->>'state'));

-- 3. Criar índice adicional para performance em queries de checkpoint (ordem DESC)
CREATE INDEX IF NOT EXISTS idx_raw_lastcounting_page_state_desc
ON raw_lastcounting (page DESC) WHERE scope->>'state' = 'MG';

-- 4. Verificar resultado
SELECT 
  'raw_lastcounting' as tabela,
  COUNT(*) as total_registros,
  MAX(page) as ultima_pagina,
  COUNT(DISTINCT page) as paginas_unicas
FROM raw_lastcounting
WHERE scope->>'state' = 'MG';
