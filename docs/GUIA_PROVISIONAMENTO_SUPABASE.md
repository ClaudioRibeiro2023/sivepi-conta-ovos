# Guia Completo: Provisionamento Supabase para Pipeline Conta Ovos

## Passo 1: Criar Conta no Supabase (se ainda não tiver)

1. Acesse: https://supabase.com
2. Clique em **"Start your project"** ou **"Sign In"** (canto superior direito)
3. Faça login com:
   - GitHub (recomendado)
   - Google
   - Email/senha
4. Confirme o email se solicitado

---

## Passo 2: Criar Novo Projeto

1. No Dashboard do Supabase, clique em **"New Project"**
2. Preencha os campos:
   - **Name**: `sivepi-contaovos-pipeline` (ou nome de sua preferência)
   - **Database Password**: Crie uma senha forte (ANOTE ESTA SENHA!)
     - Exemplo: `Sv!p1C0nt@0v0s2024#MG`
     - ⚠️ **IMPORTANTE**: Você precisará desta senha para montar o DATABASE_URL
   - **Region**: Escolha a região mais próxima do Brasil
     - Recomendado: `South America (São Paulo)` se disponível
     - Alternativa: `US East (N. Virginia)`
   - **Pricing Plan**: Selecione **Free** (suficiente para começar)
     - Limite: 500 MB de banco de dados
     - 2 GB de transferência/mês
     - Podemos migrar para Paid se necessário depois

3. Clique em **"Create new project"**
4. Aguarde 1-2 minutos (o Supabase está provisionando seu banco Postgres)

---

## Passo 3: Habilitar PostGIS (Extensão Geoespacial)

1. No painel do projeto criado, vá para o menu lateral esquerdo
2. Clique em **"SQL Editor"**
3. Clique em **"New query"** (ou "+ New query")
4. Cole o seguinte SQL:

```sql
-- Habilitar extensão PostGIS para dados geoespaciais
create extension if not exists postgis;

-- Verificar se foi instalada com sucesso
select postgis_version();
```

5. Clique em **"Run"** (ou pressione Ctrl+Enter)
6. Você deve ver uma resposta com a versão do PostGIS (ex.: `3.4.0`)

---

## Passo 4: Obter o DATABASE_URL (Connection String)

1. No painel do projeto, vá para o menu lateral esquerdo
2. Clique em **"Project Settings"** (ícone de engrenagem no canto inferior)
3. No submenu, clique em **"Database"**
4. Role a página até encontrar a seção **"Connection string"**
5. Selecione a aba **"URI"**
6. Você verá algo assim:

```
postgresql://postgres.[PROJECT_REF]:[YOUR_PASSWORD]@aws-0-sa-east-1.pooler.supabase.com:6543/postgres?sslmode=require
```

7. **COPIE** essa string completa
8. **Substitua** `[YOUR_PASSWORD]` pela senha que você criou no Passo 2

Exemplo final:

```
postgresql://postgres.abcdefghijk:Sv!p1C0nt@0v0s2024#MG@aws-0-sa-east-1.pooler.supabase.com:6543/postgres?sslmode=require
```

⚠️ **CUIDADO**:

- Se a senha tem caracteres especiais (`@`, `#`, `!`, etc.), talvez precise "escapar" na URL
- Caracteres problemáticos devem ser convertidos para formato URL-encoded:
  - `@` → `%40`
  - `#` → `%23`
  - `!` → `%21`
  - Espaço → `%20`

Exemplo com encoding:

```
postgresql://postgres.abcdefghijk:Sv%21p1C0nt%400v0s2024%23MG@aws-0-sa-east-1.pooler.supabase.com:6543/postgres?sslmode=require
```

---

## Passo 5: Testar Conexão (Opcional mas Recomendado)

Se você tiver `psql` instalado localmente:

```bash
# Teste rápido de conexão
psql "postgresql://postgres.abcdefghijk:SENHA@...supabase.com:6543/postgres?sslmode=require" -c "SELECT version();"
```

Resposta esperada:

```
PostgreSQL 15.x on x86_64-pc-linux-gnu...
```

Se não tiver `psql`, pode testar na próxima etapa (ingestão).

---

## Passo 6: Guardar DATABASE_URL com Segurança

**NÃO COMMITE** o DATABASE_URL no Git!

### Para uso local (desenvolvimento/teste):

Crie um arquivo `.env` na pasta `ingest/`:

```bash
# sivepi-contaovos-pipeline/ingest/.env
DATABASE_URL="postgresql://postgres.abcdefghijk:SENHA@...supabase.com:6543/postgres?sslmode=require"
```

E adicione ao `.gitignore`:

```
# .gitignore
.env
*.env
.env.*
```

### Para GitHub Actions (produção/cron):

1. Vá para o repositório GitHub (depois de criado)
2. **Settings** → **Secrets and variables** → **Actions**
3. Clique em **"New repository secret"**
4. Nome: `DATABASE_URL`
5. Valor: cole a connection string completa
6. Clique em **"Add secret"**

### Para Netlify Functions (API):

1. Vá para o site Netlify (depois de criado)
2. **Site settings** → **Environment variables**
3. Clique em **"Add a variable"**
4. Key: `DATABASE_URL`
5. Value: cole a connection string completa
6. Scope: **All deploys** (ou Production)
7. Clique em **"Create variable"**

---

## Passo 7: Aplicar Schema Inicial

Com o DATABASE_URL em mãos, aplique as tabelas e views:

### Opção A: Via psql (CLI)

```bash
cd sivepi-contaovos-pipeline

# Aplicar schema (tabelas)
psql "$DATABASE_URL" -f db/schema.sql

# Aplicar views
psql "$DATABASE_URL" -f db/views.sql
```

### Opção B: Via Supabase SQL Editor (Web)

1. Supabase → **SQL Editor** → **New query**
2. Copie o conteúdo de `db/schema.sql` e cole
3. Clique em **Run**
4. Repita para `db/views.sql`

---

## Passo 8: Verificar Tabelas Criadas

No SQL Editor do Supabase, execute:

```sql
-- Listar todas as tabelas
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public';

-- Resultado esperado:
-- raw_lastcounting
-- municipios
-- municipio_counts
```

```sql
-- Listar todas as views
SELECT table_name
FROM information_schema.views
WHERE table_schema = 'public';

-- Resultado esperado:
-- v_indices_mensais
-- v_indices_semanas
```

---

## Resumo Checklist

- [ ] Conta Supabase criada
- [ ] Projeto criado com senha anotada
- [ ] PostGIS habilitado (`create extension postgis`)
- [ ] DATABASE_URL copiado e testado
- [ ] Schema aplicado (tabelas existem)
- [ ] Views aplicadas
- [ ] DATABASE_URL guardado em local seguro (.env, Secrets, etc.)

---

## Próximos Passos Depois do Provisionamento

1. Rodar a primeira ingestão manual (ETL) para MG
2. Validar registros no banco
3. Deploy da API (Netlify Functions)
4. Integrar no SIVEPI frontend

---

## Troubleshooting

### Erro: "password authentication failed"

- Verifique se a senha no DATABASE_URL está correta
- Confirme se caracteres especiais estão URL-encoded

### Erro: "extension postgis does not exist"

- Execute `create extension if not exists postgis;` no SQL Editor

### Erro: "could not connect to server"

- Verifique se o projeto Supabase está ativo (não pausado)
- Plano Free pausa após 1 semana de inatividade

### Tabelas não aparecem

- Confirme que executou `db/schema.sql` sem erros
- Verifique no SQL Editor: `SELECT * FROM pg_tables WHERE schemaname = 'public';`

---

## Suporte

Se encontrar problemas, me envie:

- Screenshot do erro (se houver)
- Logs do comando que falhou
- Confirmação de que seguiu todos os passos acima
