# 🚀 Configuração Rápida - SIVEPI Conta Ovos Pipeline

## ⚡ Método 1: Script Interativo (Recomendado)

Execute o script que faz tudo automaticamente:

```powershell
cd sivepi-contaovos-pipeline
.\setup-env.ps1
```

O script vai:

1. ✅ Pedir as 3 variáveis necessárias
2. ✅ Validar o formato básico
3. ✅ Criar o arquivo `.env` automaticamente
4. ✅ Executar o teste de conexão

---

## 📝 Método 2: Manual (se preferir)

### Passo 1: Copiar o template

```powershell
cd sivepi-contaovos-pipeline
Copy-Item .env.manual .env
```

### Passo 2: Editar o arquivo `.env`

Abra o arquivo `.env` e preencha as 3 variáveis obrigatórias:

```bash
DATABASE_URL=postgresql://postgres.SEU_REF:SUA_SENHA@db.SEU_REF.supabase.co:6543/postgres
SUPABASE_URL=https://SEU_REF.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

### Passo 3: Testar

```powershell
cd api
node test-api.mjs
```

---

## 📍 Onde obter as credenciais

Acesse: https://supabase.com/dashboard

### 1. DATABASE_URL

- **Settings** (⚙️) → **Database** → **Connection string**
- Selecione a aba **"URI"**
- Copie a string completa (começa com `postgresql://`)
- ⚠️ **IMPORTANTE**: Substitua `[YOUR-PASSWORD]` pela senha real!

### 2. SUPABASE_URL

- **Settings** (⚙️) → **API** → **Project URL**
- Copie a URL (formato: `https://[ref].supabase.co`)

### 3. SUPABASE_ANON_KEY

- **Settings** (⚙️) → **API** → **Project API keys**
- Copie a chave **"anon"** ou **"public"** (JWT longo)
- ⚠️ NÃO use a `service_role` (é privada)

---

## ✅ Teste de Conexão

Após configurar, execute:

```powershell
cd api
node test-api.mjs
```

**Resultado esperado:**

```
🧪 Testando conexão com Supabase...

✅ Cliente Supabase criado
✅ Tabela existe com XXXXX registros
✅ 5 registros encontrados
✅ Encontrados XXX registros para MG
✅ TODOS OS TESTES PASSARAM COM SUCESSO!

🎯 Conclusão: API está pronta para puxar dados do Supabase
```

---

## 🚨 Troubleshooting

### Erro: "DATABASE_URL not configured"

- ✅ Verifique se o arquivo se chama exatamente `.env` (sem extensão .manual)
- ✅ Verifique se removeu o `#` da frente da linha
- ✅ Verifique se não há espaços antes ou depois do `=`

### Erro: "supabaseKey is required"

- ✅ Verifique se `SUPABASE_ANON_KEY` está preenchida
- ✅ Verifique se copiou a chave completa (JWT é longo, ~300 caracteres)
- ✅ Verifique se é a chave **anon** (não service_role)

### Erro: "Connection refused" ou "password authentication failed"

- ✅ Verifique se a senha no DATABASE_URL está correta
- ✅ No Supabase, a senha foi definida na criação do projeto
- ✅ Se esqueceu, pode resetar em: Database → Database Settings → Reset Database Password

### Erro: "relation does not exist"

- ✅ Execute o schema primeiro: `cd db && node setup.js`
- ✅ Verifique se as tabelas foram criadas no Supabase

---

## 🔐 Segurança

- ✅ O arquivo `.env` já está no `.gitignore` (não será commitado)
- ✅ NUNCA commite credenciais no Git
- ✅ A `SUPABASE_ANON_KEY` é pública (seguro usar no frontend com RLS)
- ✅ A `DATABASE_URL` é privada (apenas backend/ETL)

---

## 📦 Próximos Passos

Após o teste passar:

1. **Deploy no Netlify**
   - Adicione as mesmas variáveis no painel do Netlify
   - Functions → Environment variables

2. **Executar ETL**

   ```powershell
   cd ingest
   npm run start
   ```

3. **Testar API em produção**
   ```
   https://sivepi-contaovos-api.netlify.app/.netlify/functions/raw-ovitrampas?uf=MG
   ```

---

**Criado**: Novembro 2, 2025  
**Versão**: 1.0  
**Status**: ✅ Pronto para uso
