# GitHub Actions - Ingestão Automática

Este documento explica como configurar e usar a ingestão via GitHub Actions, que resolve o problema de bloqueio de portas na rede local.

## Vantagens

✅ **Sem bloqueios de rede**: roda na infraestrutura do GitHub  
✅ **Automático ou manual**: schedule diário ou disparo sob demanda  
✅ **Logs completos**: histórico de todas as execuções  
✅ **Notificações**: email/Slack quando falhar  
✅ **Seguro**: secrets criptografados

## Passo 1: Configurar Secrets no GitHub

1. Acesse o repositório no GitHub
2. Vá em **Settings** → **Secrets and variables** → **Actions**
3. Clique em **New repository secret** e adicione cada um:

### Secrets necessários

| Nome                | Valor                                                                                           | Onde encontrar                                                       |
| ------------------- | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `DATABASE_URL`      | `postgresql://postgres:SENHA@db.zhgwrblkwdrbyfblhdeb.supabase.co:5432/postgres?sslmode=require` | Supabase Dashboard → Settings → Database → Connection string (URI)   |
| `SUPABASE_URL`      | `https://zhgwrblkwdrbyfblhdeb.supabase.co`                                                      | Supabase Dashboard → Settings → API → Project URL                    |
| `SUPABASE_ANON_KEY` | `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...`                                                       | Supabase Dashboard → Settings → API → Project API keys → anon public |

**⚠️ IMPORTANTE**: No `DATABASE_URL`, substitua `SENHA` pela senha real do banco (definida ao criar o projeto Supabase).

## Passo 2: Fazer Push do Workflow

```bash
cd "C:\Users\claud\CascadeProjects\Conta Ovos\New_Ses\Base"
git add sivepi-contaovos-pipeline/.github/workflows/ingest-data.yml
git commit -m "Add GitHub Actions workflow for data ingestion"
git push origin main
```

## Passo 3: Executar Manualmente

1. No GitHub, vá em **Actions**
2. Selecione workflow **"Ingest Data to Supabase"**
3. Clique em **Run workflow**
4. (Opcional) Defina `max_pages` para teste rápido (ex.: 5)
5. Clique em **Run workflow** (botão verde)

## Passo 4: Acompanhar Execução

1. A execução aparecerá na lista
2. Clique nela para ver logs em tempo real
3. Ao final, baixe o artefato `ingest-log-XXX` para log completo

## Passo 5: (Opcional) Schedule Automático

Para rodar diariamente às 3h AM UTC (meia-noite em Brasília):

Edite `.github/workflows/ingest-data.yml` e descomente:

```yaml
schedule:
  - cron: "0 3 * * *"
```

Commit e push. A partir daí, roda automaticamente todo dia.

## Verificar API Funcionando

Após a ingestão, teste a API:

```bash
# PowerShell
Invoke-RestMethod -Uri "https://sivepi-contaovos-api.netlify.app/.netlify/functions/raw-ovitrampas?uf=MG&pageSize=10"
```

Ou no navegador:

```
https://sivepi-contaovos-api.netlify.app/.netlify/functions/raw-ovitrampas?uf=MG&pageSize=10
```

Deve retornar JSON com:

- `data`: array de registros
- `totalRecords`: contagem total
- `page`, `pageSize`, `totalPages`

## Troubleshooting

### "Error: DATABASE_URL is required"

- Verifique se o secret `DATABASE_URL` foi criado corretamente no GitHub
- Certifique-se de que incluiu `?sslmode=require` no final

### "getaddrinfo ENOTFOUND"

- Isso NÃO deve acontecer no GitHub Actions (só acontecia local)
- Se ocorrer, verifique o valor de `DATABASE_URL` no secret

### Workflow não aparece

- Certifique-se de que o arquivo está em `.github/workflows/` na raiz do repo
- Dê push e aguarde alguns segundos
- Recarregue a página Actions

### Testar conexão local (temporário)

Se quiser testar local novamente depois:

```powershell
cd "sivepi-contaovos-pipeline\ingest"
# Use outra rede (hotspot do celular) ou VPN
.\run-ingest.ps1 -Force6543
```

## Logs e Histórico

- **Actions tab**: todos os runs, status, duração
- **Artifacts**: logs baixáveis (retidos por 30 dias)
- **Notifications**: configure em Settings → Notifications

## Próximos Passos

1. Configure os 3 secrets
2. Faça push do workflow
3. Execute manualmente para validar
4. (Opcional) Ative schedule automático
5. Monitore a API funcionando: https://sivepi-contaovos-api.netlify.app/.netlify/functions/raw-ovitrampas

---

**Dúvidas?** Consulte os logs da Action ou veja a documentação do Supabase.
