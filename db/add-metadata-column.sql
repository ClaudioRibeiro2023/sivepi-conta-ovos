-- Adicionar coluna metadata na tabela raw_lastcounting
-- Esta migração é segura (não perde dados)

-- Adicionar coluna metadata se não existir
ALTER TABLE raw_lastcounting 
ADD COLUMN IF NOT EXISTS metadata jsonb;

-- Adicionar coluna created_at se não existir
ALTER TABLE raw_lastcounting 
ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();

-- Popular metadata com base no scope existente (se scope existir)
UPDATE raw_lastcounting 
SET metadata = jsonb_build_object(
  'state', COALESCE(scope->>'state', scope->>'uf', 'MG'),
  'page', page,
  'fetched_at', fetched_at
)
WHERE metadata IS NULL AND scope IS NOT NULL;

-- Criar índices para melhor performance
CREATE INDEX IF NOT EXISTS idx_raw_lastcounting_metadata_state 
ON raw_lastcounting ((metadata->>'state'));

CREATE INDEX IF NOT EXISTS idx_raw_lastcounting_created_at 
ON raw_lastcounting (created_at DESC);

-- Verificar resultado
SELECT 
  'raw_lastcounting' as tabela,
  COUNT(*) as total_registros,
  COUNT(metadata) as com_metadata,
  COUNT(created_at) as com_created_at
FROM raw_lastcounting;
