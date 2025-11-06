# SIVEPI - Conta Ovos Pipeline (API Pública)

Sistema completo de ingestão, monitoramento e análise de dados da API pública do Conta Ovos.

## 📋 Componentes

- **Ingestão automática** - ETL incremental com checkpoint e deduplicação
- **Dashboard web** - Monitoramento em tempo real (porta 7000)
- **Scheduler** - Agendamento automático via Task Scheduler
- **Validação** - Scripts de diagnóstico e integridade
- **API própria** - Netlify Functions para o SIVEPI consumir

## 🚀 Início Rápido

### 1. Pré-requisitos

- Node.js 20+
- PostgreSQL/Supabase com PostGIS
- Windows (Task Scheduler) ou Linux (cron)

### 2. Configuração

```bash
# Clone o repositório
git clone <repo-url>
cd sivepi-contaovos-pipeline

# Instalar dependências
cd ingest
npm install

# Configurar variáveis de ambiente
cp .env.example .env
# Edite .env e adicione DATABASE_URL + STATE
```

#### Obter DATABASE_URL (Supabase)

1. Crie um projeto em [supabase.com](https://supabase.com)
2. **Project Settings** → **Database** → **Connection string (URI)**
   ```
   postgres://postgres:<SENHA>@db.<hash>.supabase.co:5432/postgres?sslmode=require
   ```
3. **SQL Editor**: rode `CREATE EXTENSION IF NOT EXISTS postgis;`
4. Guarde esse valor no `.env` como `DATABASE_URL`

### 3. Iniciar Sistema

```powershell
# Dashboard de monitoramento (http://localhost:7000)
ingest\dashboard-run.bat

# Ingestão manual (5 páginas de teste)
ingest\ingest-run.bat -StartFromPage 1 -MaxPages 5 -State MG -ThrottleMs 600

# Scheduler (testar job completo)
ingest\scheduler\test-job.bat

# Scheduler (registrar agendamento automático - diário às 03:00)
ingest\scheduler\register-daily-3am.bat
```

## 📂 Estrutura do Projeto

```
sivepi-contaovos-pipeline/
├── db/                         # Schema e views do banco
├── api/                        # Netlify Functions (API pública)
└── ingest/                     # Pipeline de ingestão
    ├── src/
    │   ├── main.js            # ETL principal
    │   └── etl/
    │       └── normalizeLastcounting.js  # Deduplicação por counting_id
    ├── dashboard/
    │   ├── server.mjs         # Backend (porta 7000)
    │   └── static/index.html  # Frontend (Tailwind + Chart.js)
    ├── scheduler/
    │   ├── run-ingest-job.ps1         # Job: checkpoint + ingest + recompute + validate
    │   ├── test-job.bat               # Teste rápido (2 páginas)
    │   ├── register-daily-3am.bat     # Agendamento diário
    │   ├── register-every-6h.bat      # Agendamento a cada 6h
    │   └── README.md                  # Doc completa do scheduler
    ├── logs/                  # Logs dos jobs (auto-criado)
    ├── check-latest-page.mjs          # Ver checkpoint atual
    ├── validate-ingestion.mjs         # Relatório de integridade
    ├── calc-unit-stats.mjs            # Estatísticas detalhadas
    ├── recompute-municipio-counts.mjs # Recomputar agregados
    ├── dashboard-run.bat              # Launcher do dashboard
    ├── ingest-run.bat                 # Launcher da ingestão
    └── .env.example                   # Template de configuração
```

## 🎯 Fluxo de Trabalho

### Automático (Scheduler)

1. Task Scheduler dispara job (ex.: diário às 03:00)
2. Job detecta checkpoint (última página processada)
3. Executa ingestão incremental (próximas N páginas)
4. Recomputa agregados (`municipio_counts`) com deduplicação
5. Valida integridade dos dados
6. Gera log detalhado em `ingest/logs/`
7. Dashboard atualiza automaticamente (auto-refresh 15s)

### Manual

```powershell
# Ver status atual
cd ingest
node check-latest-page.mjs
node validate-ingestion.mjs

# Ingestão manual (da página 1000 em diante, 10 páginas)
.\ingest-run.bat -StartFromPage 1000 -MaxPages 10 -State MG -ThrottleMs 600

# Recomputar agregados
node recompute-municipio-counts.mjs

# Iniciar dashboard
.\dashboard-run.bat
```

## 📊 Dashboard (Porta 7000)

### Métricas em Tempo Real

- **Status de ingestão**: páginas, última coleta, checkpoint, atividade (ATIVO/PARADO)
- **Qualidade de dados**: itens flatten, duplicatas por `counting_id`, campos faltantes, outliers
- **Série temporal**: Ovos por dia (últimos 30/90/180/365 dias)
- **Páginas recentes**: últimas 5 páginas processadas

### Endpoints da API

- `GET /api/health` - Conectividade com banco
- `GET /api/status` - Status da ingestão (páginas, atividade, checkpoint)
- `GET /api/quality` - Qualidade dos dados (duplicatas, faltantes, outliers)
- `GET /api/timeseries?windowDays=90` - Série temporal (ovos por dia)

## 🔧 Parâmetros Configuráveis

### Variáveis de Ambiente (.env)

| Variável          | Default | Descrição                                     |
| ----------------- | ------- | --------------------------------------------- |
| `DATABASE_URL`    | -       | Connection string do PostgreSQL (obrigatório) |
| `STATE` / `UF`    | `MG`    | Estado a processar                            |
| `START_FROM_PAGE` | `1`     | Página inicial                                |
| `MAX_PAGES`       | `50`    | Páginas por execução                          |
| `THROTTLE_MS`     | `600`   | Delay entre requisições (ms)                  |
| `DASHBOARD_PORT`  | `7000`  | Porta do dashboard                            |

### Linha de Comando

```powershell
# Ingestão
.\ingest-run.bat -State MG -StartFromPage 100 -MaxPages 20 -ThrottleMs 500

# Scheduler
.\scheduler\run-ingest-job.ps1 -State MG -MaxPages 30 -ThrottleMs 600
```

## 📝 Scripts de Validação

```powershell
cd ingest

# Ver checkpoint (última página)
node check-latest-page.mjs

# Relatório completo de integridade
node validate-ingestion.mjs

# Estatísticas detalhadas (flatten, duplicatas, ovos)
node calc-unit-stats.mjs

# Recomputar agregados (deduplicação por counting_id)
node recompute-municipio-counts.mjs
```

## 🔒 Segurança

- ⚠️ **NUNCA** commite o arquivo `.env`
- ⚠️ Se `.env` foi commitado, **rotacione credenciais imediatamente**
- Consulte `SECURITY.md` para procedimentos detalhados
- Use `.env.example` como template (sem valores reais)
- Mantenha dependências atualizadas (`npm audit`)

## 📈 Dados Atuais (MG, Nov 3 2025)

- **Páginas**: 1.442 (30 itens/página)
- **Itens (flatten)**: 42.660
- **counting_id únicos**: 42.456
- **Duplicatas**: 204 extras (~0,48%)
- **Municípios**: 88
- **Ovos totais**: 992.426
- **Faltantes**: 0 (município, UF, data, ovos)
- **Outliers**: 0 (negativos ou > 3000)

## 🛠️ Troubleshooting

### Erro: "self-signed certificate in certificate chain"

```powershell
# Temporário (apenas dev)
$env:NODE_TLS_REJECT_UNAUTHORIZED='0'
```

Dashboard e scheduler já incluem bypass automático.

### Scheduler não executa

1. Verifique Task Scheduler: `ContaOvos-Ingest-Auto`
2. Teste manualmente: `ingest\scheduler\test-job.bat`
3. Veja logs: `ingest\logs\` (último arquivo)
4. Confirme `DATABASE_URL` em `.env`

### Dashboard 500 (Internal Server Error)

1. Reinicie: feche janela "ContaOvos Dashboard", rode `dashboard-run.bat` novamente
2. Teste `/api/health`: deve retornar `{"ok":true,"state":"MG"}`
3. Verifique `.env` com `DATABASE_URL` válida

### Job falha com erro de ingestão

1. Veja último log: `dir ingest\logs\ | sort LastWriteTime -Descending | select -First 1`
2. Teste conectividade: `node check-latest-page.mjs`
3. Verifique throttle (API pode ter rate limit): aumente `THROTTLE_MS`

## 📚 Documentação Adicional

- `ingest/scheduler/README.md` - Guia completo do scheduler
- `SECURITY.md` - Procedimentos de segurança
- `.env.example` - Template de configuração

## 🤝 Contribuindo

1. Crie `.env` baseado em `.env.example`
2. Teste localmente antes de PR
3. Rode validações: `npm run etl` (teste pequeno)
4. **Nunca** commite `.env` ou credenciais

## 📞 Suporte

- Logs do scheduler: `ingest/logs/`
- Dashboard: http://localhost:7000
- Validação: `node ingest/validate-ingestion.mjs`
