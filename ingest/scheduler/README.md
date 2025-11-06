# Scheduler Automático - Conta Ovos Ingestão

Sistema de agendamento automático para ingestão incremental + recompute de agregados.

## 📋 O que faz

- Detecta automaticamente a última página processada (checkpoint)
- Executa ingestão incremental (próximas N páginas)
- Recomputa agregados em `municipio_counts` (deduplicação por counting_id)
- Valida a ingestão e gera logs detalhados
- Suporta múltiplos estados (UF)

## 🚀 Início Rápido

### 1) Testar o job manualmente

```
ingest\scheduler\test-job.bat
```

Isso roda um job de teste (2 páginas, throttle 300ms) e gera log em `ingest\logs\`.

### 2) Registrar tarefa agendada

**Opção A: Diário às 03:00**

```
ingest\scheduler\register-daily-3am.bat
```

**Opção B: A cada 6 horas**

```
ingest\scheduler\register-every-6h.bat
```

**Opção C: Personalizado (PowerShell)**

```powershell
cd ingest\scheduler
.\register-task.ps1 -Schedule EveryXHours -IntervalHours 4 -State MG -MaxPages 40 -ThrottleMs 500
```

### 3) Verificar tarefa registrada

- Abra **Task Scheduler** (Agendador de Tarefas) do Windows
- Procure por: `ContaOvos-Ingest-Auto`
- Clique com botão direito → **Executar** para testar

## 📂 Estrutura de Arquivos

```
scheduler/
├── run-ingest-job.ps1          # Job principal (checkpoint + ingest + recompute + validação)
├── register-task.ps1           # Registra tarefa no Task Scheduler
├── test-job.bat                # Testa o job manualmente (2 páginas)
├── register-daily-3am.bat      # Atalho: diário às 03:00
├── register-every-6h.bat       # Atalho: a cada 6 horas
└── README.md                   # Este arquivo
```

## ⚙️ Parâmetros

### `run-ingest-job.ps1`

| Parâmetro     | Default       | Descrição                        |
| ------------- | ------------- | -------------------------------- |
| `-State`      | `MG`          | UF a processar                   |
| `-MaxPages`   | `50`          | Número máximo de páginas por job |
| `-ThrottleMs` | `600`         | Delay entre requisições (ms)     |
| `-LogDir`     | `ingest/logs` | Diretório de logs                |

### `register-task.ps1`

| Parâmetro        | Default                 | Descrição                        |
| ---------------- | ----------------------- | -------------------------------- |
| `-Schedule`      | `Daily`                 | `Daily`, `Hourly`, `EveryXHours` |
| `-Hour`          | `3`                     | Hora do dia (para Daily)         |
| `-IntervalHours` | `6`                     | Intervalo (para EveryXHours)     |
| `-State`         | `MG`                    | UF                               |
| `-MaxPages`      | `50`                    | Páginas por job                  |
| `-ThrottleMs`    | `600`                   | Throttle (ms)                    |
| `-TaskName`      | `ContaOvos-Ingest-Auto` | Nome da tarefa                   |

## 📊 Logs

- **Localização**: `ingest/logs/ingest_YYYYMMDD_HHMMSS.log`
- **Conteúdo**:
  - Checkpoint detectado
  - Páginas processadas
  - Resultado do recompute
  - Validação final
  - Erros (se houver)

## 🔍 Monitoramento

### Ver logs recentes

```powershell
dir ..\logs\ | Sort-Object LastWriteTime -Descending | Select-Object -First 5
```

### Ver último log

```powershell
Get-Content (Get-ChildItem ..\logs\ | Sort-Object LastWriteTime -Descending | Select-Object -First 1).FullName
```

### Executar tarefa manualmente

```powershell
Start-ScheduledTask -TaskName "ContaOvos-Ingest-Auto"
```

### Ver status da tarefa

```powershell
Get-ScheduledTask -TaskName "ContaOvos-Ingest-Auto" | Get-ScheduledTaskInfo
```

### Remover tarefa

```powershell
Unregister-ScheduledTask -TaskName "ContaOvos-Ingest-Auto" -Confirm:$false
```

## 🛠️ Troubleshooting

### Tarefa não executa

- Verifique permissões (executar como Administrador)
- Confirme que `DATABASE_URL` está em `ingest/.env`
- Veja o log mais recente em `ingest/logs/`

### Job falha

- Abra o último log
- Procure por `[ERROR]`
- Verifique conectividade com o banco
- Confirme que `node`, `npm` estão no PATH

### Logs não são criados

- Verifique se `ingest/logs/` existe (o script cria automaticamente)
- Confirme permissões de escrita na pasta

## 📈 Recomendações

### Produção

- **Frequência**: Diário às 03:00 (baixa carga) ou a cada 6h (dados mais atualizados)
- **MaxPages**: 50-100 (ajuste conforme volume diário)
- **ThrottleMs**: 600 (respeita limites da API)
- **Alertas**: Configure notificações por email se job falhar (via Task Scheduler)

### Desenvolvimento

- **Frequência**: Manual (`test-job.bat`) ou a cada 12h
- **MaxPages**: 2-10 (testes rápidos)
- **ThrottleMs**: 300-600

## 🔐 Segurança

- Logs **não** contêm credenciais
- `DATABASE_URL` vem do `.env` (não commitado)
- Task Scheduler roda com usuário configurado (verificar permissões mínimas)

## 🚨 Alertas Automáticos (futuro)

Para receber notificações quando o job falhar:

1. Abra Task Scheduler
2. Clique com botão direito na tarefa → **Propriedades**
3. Aba **Actions** → **New** → **Send an e-mail**
4. Configure SMTP e destinatários

## 📝 Exemplos

### Job pequeno (teste rápido)

```powershell
.\run-ingest-job.ps1 -State MG -MaxPages 2 -ThrottleMs 300
```

### Job grande (produção)

```powershell
.\run-ingest-job.ps1 -State MG -MaxPages 100 -ThrottleMs 600
```

### Múltiplos estados

```powershell
.\run-ingest-job.ps1 -State SP -MaxPages 50
.\run-ingest-job.ps1 -State RJ -MaxPages 50
```

## 📞 Suporte

- Logs em: `ingest/logs/`
- Dashboard em: http://localhost:7000
- Scripts de validação:
  - `node ingest/check-latest-page.mjs`
  - `node ingest/validate-ingestion.mjs`
