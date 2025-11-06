# Guia do Projeto: SIVEPI Conta Ovos — Faseamento e Status

Este documento orienta a continuidade do projeto, descrevendo objetivos, arquitetura, endpoints, estado atual, fases futuras e critérios de aceitação.

## 1) Objetivo principal
 
- Expor uma API pública, estável e documentada do SIVEPI Conta Ovos para consumo por dashboards e análises.
- Backend serverless (Netlify Functions) consumindo banco PostgreSQL no Supabase.
- Entregas principais:
  - Status da ingestão por UF.
  - Séries temporais agregadas por dia e UF.
  - Contagens por município com paginação.
  - Dados brutos de ovitrampas (paginados e mapeados).
  - Detecção de duplicatas por `counting_id`.
  - Ranking por município (ovos/itens/duplicatas).

## 2) Arquitetura (visão geral)
 
- Hospedagem: Netlify
  - Site estático com documentação (Swagger UI em `/docs`).
  - Functions Node.js (runtime 18/20) em `/api/*`.
  - Plugin Lighthouse para checagem básica.
- Banco de dados: Supabase (PostgreSQL)
  - Tabelas principais: `raw_lastcounting`, `municipios`, `municipio_counts`.
- SDK: `@supabase/supabase-js` em todas as funções.
- Rate limiting simples em memória por IP/janela (`api/_rateLimit.js`).
- Documentação: OpenAPI (servida em `/openapi.json`) + Swagger UI (`/docs`).

## 3) Banco de dados (Supabase)
 
- Tabelas (schema de referência):
  - `raw_lastcounting(id, fetched_at, page, scope jsonb, payload jsonb)`
  - `municipios(codigo_ibge, nome, uf, geom)`
  - `municipio_counts(id, nome_municipio, uf, data_ref, ovos_total, fonte)`
- Índices relevantes:
  - `municipio_counts`: por `data_ref` e por `(nome_municipio, uf)` (já no schema)
  - Recomendação: índice expression para `raw_lastcounting` em `(scope->>'state')` e eventualmente por `fetched_at` para otimizar leituras.

## 4) Endpoints da API (status atual)
 
- Base: `https://sivepi-contaovos-api.netlify.app`
- Cabeçalhos gerais: `Content-Type: application/json`, CORS aberto.
- Cache: cada endpoint define `Cache-Control` próprio (300–600s típicos) conforme arquivo.
- Rate limiting: 60–120 req/min por IP (ajustável por rota).

### 4.1) GET `/api/status`
 
- Parâmetros: `uf` (string, default `MG`), `ping` (1 para ping), `debug`.
- Função: usa Supabase para contar páginas e último fetch por UF em `raw_lastcounting`.
- Exemplo de resposta: `{ state, pages, last_page, last_fetch, minutes_since_last_fetch, active }`
- Status: Concluído.

### 4.2) GET `/api/timeseries`
 
- Parâmetros: `uf`, `from` (date), `to` (date).
- Função: lê `municipio_counts` no Supabase e agrega em memória por dia: `{ d, ovos, linhas }`.
- Status: Concluído.

### 4.3) GET `/api/municipio-counts`
 
- Parâmetros: `uf`, `municipio` (opcional), `from`, `to`, `page`, `pageSize`.
- Função: paginação real com `count: 'exact'` no Supabase.
- Resposta: `{ page, pageSize, totalCount, data: [{ nome_municipio, uf, data_ref, ovos_total }] }`
- Status: Concluído.

### 4.4) GET `/api/raw-ovitrampas`
 
- Parâmetros: `uf`, `from`, `to`, `page`, `pageSize`.
- Função: retorna dados brutos mapeados da carga `payload` (ovitrampas) com paginação.
- Status: Concluído.

### 4.5) GET `/api/duplicates`
 
- Parâmetros: `uf`, `from`, `to`, `limit`, `offset`.
- Função: lê lotes de `raw_lastcounting`, normaliza em memória e detecta `counting_id` com ocorrências > 1 dentro da janela.
- Resposta: `{ data: [{ counting_id, ocorrencias, primeira_data, ultima_data, municipios, ufs, ovos_total }], meta: { ... } }`
- Observação: janela testada retornou 0 duplicatas (pode variar com dados).
- Status: Concluído.

### 4.6) GET `/api/municipio-ranking`
 
- Parâmetros: `uf`, `metric` (`ovos|itens|duplicatas`), `from`, `to`, `limit`, `offset`.
- Função: agrega em memória por município (itens, ovos) e calcula duplicatas extras; ordena pela métrica.
- Status: Concluído.

### 4.7) Utilitários
 
- `GET /api/hello`: smoke.
- `GET /docs`: Swagger UI.
- `GET /openapi.json`: especificação OpenAPI.
- `GET /api/diag-mc`: diagnóstico (amostra/contagem `municipio_counts`) — temporário.

## 5) Documentação e DX
 
- OpenAPI disponível em produção e montada no Swagger UI.
- Próximo: adicionar exemplos reais por rota para facilitar integração.
- Parametrização `debug=1` em funções selecionadas para retorno de mensagens de erro detalhadas em produção (cautela).

## 6) Segurança e conformidade mínima
 
- Sem segredos no repositório; uso de `SUPABASE_URL` e `SUPABASE_ANON_KEY` por ambiente.
- CORS: aberto (avaliar endurecimento conforme consumidores).
 - Dependências atualizadas e auditáveis (Netlify build).
- Rate limiting simples por IP para mitigar abuso.

## 7) Desempenho e limites
 
- `municipio-counts` e `timeseries`: paginação e/ou agregação eficiente via Supabase + Node.
- `duplicates` e `municipio-ranking`: varrem lotes de `raw_lastcounting` (padrão 500 por iteração, cap de segurança em 20k). 
  - Otimizar com índice em `(scope->>'state')` e filtros por `fetched_at` quando apropriado.
- Cache curto via `Cache-Control` nas respostas (ajustável por rota).

## 8) Deploy, validação e rollback
 
- Deploy: `netlify deploy --prod --dir site --functions api`.
- Validação manual pós-deploy: `/`, `/docs`, `/openapi.json`, e principais `/api/*`.
- Rollback: reverter para deploy anterior via painel Netlify (ou redeploy fix).
- Logs de funções: painel Netlify Functions (sem PII/segredos).

## 9) Faseamento (Roadmap)
 
- Fase 1 — Base e infraestrutura: Concluído
  - Setup Netlify, site estático, Swagger UI, saúde (`/api/hello`).
- Fase 2 — Integração Supabase: Concluído
  - Migração de todas as funções para `@supabase/supabase-js`.
  - Implementação de rate limiting simples.
- Fase 3 — Documentação e UX de desenvolvedor: Em andamento
  - Adicionar exemplos reais no OpenAPI.
  - Melhorar mensagens de erro (sem vazar sensíveis) e campos `meta`.
- Fase 4 — Desempenho/Observabilidade: Planejado
  - Otimizações de scan (índices, filtros por `fetched_at`).
  - Ajustar/validar cabeçalhos de cache por rota.
  - Smoke tests automatizados (`/api/*`) e monitoramento básico.
- Fase 5 — Higiene e manutenção: Planejado
  - Limpeza de `_redirects` inválidos no deploy do site.
  - Remover `diag-mc` quando não for mais necessário.

## 10) Tarefas detalhadas (status)
 
- Documentação (média):
  - [Em andamento] Inserir exemplos reais em `openapi.json`.
- Performance (média):
  - [Pendente] Índice em `(scope->>'state')` em `raw_lastcounting` no Supabase.
  - [Pendente] Filtrar leitura por `fetched_at` quando possível.
- Deploy/Higiene (baixa):
  - [Pendente] Ajuste de `public/_redirects` inválidos (remove warnings no build).
- Caching (baixa):
  - [Pendente] Revisar tempos por rota (ex.: 300–600s) e considerar cache adicional.
- Qualidade/QA (média):
  - [Pendente] Script de smoke tests em CI cobrindo `/api/*`.
- Manutenção (baixa):
  - [Pendente] Remover `api/diag-mc.js` após estabilização.

## 11) Critérios de aceitação (Given/When/Then)
 
- Status `/api/status`:
  - Given: Supabase está acessível e há registros em `raw_lastcounting` para UF.
  - When: Chamado com `uf=MG`.
  - Then: Retorna 200 com `{ state, pages, last_page, last_fetch, minutes_since_last_fetch, active }`.
- Timeseries `/api/timeseries`:
  - Given: Há dados em `municipio_counts` para UF e janela.
  - When: Chamado com `uf, from, to`.
  - Then: Retorna 200 com `{ data: [{ d, ovos, linhas }], meta: { uf, from, to } }`.
- Municipio-counts `/api/municipio-counts`:
  - Given: Há dados para filtros.
  - When: Chamado com paginação.
  - Then: Retorna 200 com `totalCount` e `data` correspondente ao range.
- Raw ovitrampas `/api/raw-ovitrampas`:
  - Given: Há payloads para UF e janela.
  - When: Chamado com filtros/paginação.
  - Then: Retorna 200 com `data` mapeada e `metadata`.
- Duplicates `/api/duplicates`:
  - Given: Existem `counting_id` com mais de uma ocorrência na janela.
  - When: Chamado com `uf, from, to`.
  - Then: Retorna 200 com lista ordenada de duplicatas e `meta.total`.
- Ranking `/api/municipio-ranking`:
  - Given: Existem itens para município/UF na janela.
  - When: Chamado com `metric`.
  - Then: Retorna 200 com ranking ordenado pela métrica e `ultima_data` por município.

## 12) Riscos e mitigação
 
- Scans grandes em `raw_lastcounting` podem aumentar latência.
  - Mitigar com índices, filtros por `fetched_at`, paginação e caps.
- Rate limiting em memória é best-effort.
  - Mitigar com edge rate limit (se necessário) e caching agressivo.
- Campos heterogêneos em `payload` (normalização em Node).
  - Mitigar com parsers robustos e testes sobre amostras.

## 13) Exemplos rápidos (produção)
 
- Status: `/api/status?uf=MG`
- Timeseries: `/api/timeseries?uf=MG&from=2025-09-01&to=2025-11-03`
- Counts: `/api/municipio-counts?uf=MG&from=2025-09-01&to=2025-11-03&page=1&pageSize=5`
- Duplicates: `/api/duplicates?uf=MG&from=2025-09-01&to=2025-11-03&limit=5&offset=0`
- Ranking: `/api/municipio-ranking?uf=MG&from=2025-09-01&to=2025-11-03&metric=ovos&limit=5&offset=0`
- Raw ovitrampas: `/api/raw-ovitrampas?uf=MG&from=2025-09-01&to=2025-11-03&page=1&pageSize=1000`

---

Última atualização: gerada automaticamente a partir do estado atual do projeto em produção.
