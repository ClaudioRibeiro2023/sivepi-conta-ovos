# Segurança - Conta Ovos Pipeline

## ⚠️ AÇÃO IMEDIATA NECESSÁRIA

Se o arquivo `.env` foi commitado no repositório, siga estas etapas **imediatamente**:

### 1. Rotacionar Credenciais do Banco

**Supabase/PostgreSQL:**

1. Acesse o painel do Supabase
2. Vá em **Settings** → **Database**
3. Gere uma nova senha para o usuário
4. Atualize `DATABASE_URL` no arquivo `.env` local
5. **NÃO** commite o `.env`

**Alternativa (criar novo usuário):**

```sql
-- Conecte como admin
CREATE USER contaovos_new WITH PASSWORD 'nova_senha_forte';
GRANT SELECT, INSERT, UPDATE ON raw_lastcounting TO contaovos_new;
GRANT SELECT, INSERT, UPDATE, DELETE ON municipio_counts TO contaovos_new;
```

### 2. Remover .env do Histórico Git

**Opção A: Remover do último commit**

```bash
git rm --cached ingest/.env
git commit --amend -m "Remove .env from repository"
git push --force
```

**Opção B: Limpar histórico completo (use com cuidado)**

```bash
# Instalar BFG Repo-Cleaner
# https://rtyley.github.io/bfg-repo-cleaner/

# Remover .env de todo histórico
bfg --delete-files .env
git reflog expire --expire=now --all
git gc --prune=now --aggressive
git push --force
```

**Opção C: Git Filter-Branch (nativo)**

```bash
git filter-branch --force --index-filter \
  "git rm --cached --ignore-unmatch ingest/.env" \
  --prune-empty --tag-name-filter cat -- --all
git push --force --all
```

### 3. Verificar .gitignore

Confirme que `.gitignore` contém:

```
.env
.env.local
.env.*.local
```

### 4. Notificar a Equipe

- Informe todos os colaboradores sobre a rotação de credenciais
- Envie novas credenciais por canal seguro (ex.: 1Password, LastPass)
- **Nunca** envie credenciais por email, Slack ou chat não criptografado

## 🔒 Boas Práticas de Segurança

### Credenciais

- ✅ Use `.env` local (nunca commite)
- ✅ Use `.env.example` como template (sem valores reais)
- ✅ Rotacione senhas periodicamente (a cada 90 dias)
- ✅ Use senhas fortes (mínimo 32 caracteres, geradas aleatoriamente)
- ✅ Restrinja permissões do usuário do banco (apenas necessárias)

### Database

- ✅ SSL/TLS obrigatório em produção (`sslmode=require`)
- ✅ Firewall: bloqueie acesso público ao banco (apenas IPs conhecidos)
- ✅ Backups regulares e criptografados
- ✅ Auditoria: monitore queries suspeitas
- ✅ Usuários separados por ambiente (dev/staging/prod)

### API

- ✅ Throttle configurado (600ms entre requisições)
- ✅ Rate limiting no servidor (se possível)
- ✅ Logs sem credenciais ou dados sensíveis
- ✅ Timeouts adequados (evitar travamentos)

### Código

- ✅ Não hardcode credenciais
- ✅ Valide inputs (evitar SQL injection)
- ✅ Sanitize outputs (evitar XSS)
- ✅ Dependências atualizadas (`npm audit`, `npm update`)

### Scheduler

- ✅ Task Scheduler com usuário de privilégios mínimos
- ✅ Logs protegidos (permissões de leitura restritas)
- ✅ Alertas de falhas por canal seguro

## 🛡️ Checklist de Segurança

- [ ] `.env` removido do repositório
- [ ] `.gitignore` atualizado
- [ ] Credenciais rotacionadas
- [ ] `.env.example` criado (sem valores reais)
- [ ] Equipe notificada sobre rotação
- [ ] Permissões do banco revisadas
- [ ] SSL/TLS configurado
- [ ] Firewall do banco configurado
- [ ] Backups testados
- [ ] Dependências auditadas (`npm audit`)
- [ ] Logs revisados (sem credenciais expostas)
- [ ] Task Scheduler com privilégios mínimos

## 📞 Suporte

Em caso de incidente de segurança:

1. **Imediatamente**: Rotacione credenciais
2. **Imediatamente**: Revogue acessos comprometidos
3. **Imediatamente**: Notifique responsáveis
4. **24h**: Investigue logs de acesso
5. **48h**: Documente incidente e medidas tomadas

## 🔗 Referências

- [OWASP Top 10](https://owasp.org/www-project-top-ten/)
- [Supabase Security Best Practices](https://supabase.com/docs/guides/platform/security)
- [PostgreSQL Security](https://www.postgresql.org/docs/current/security.html)
- [Git Secrets](https://github.com/awslabs/git-secrets)
