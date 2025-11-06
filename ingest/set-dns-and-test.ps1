param(
  [string]$HostName = "db.zhgwrblkwdrbyfblhdeb.supabase.co"
)

Write-Host ""
Write-Host "🌐 Configuração de DNS + Teste de Conectividade" -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan

# Selecionar o adaptador IPv4 conectado com menor métrica (prioridade)
$iface = Get-NetIPInterface -AddressFamily IPv4 | Where-Object { $_.ConnectionState -eq 'Connected' } | Sort-Object -Property InterfaceMetric | Select-Object -First 1
$alias = $iface.InterfaceAlias

if (-not $alias) {
  Write-Host "❌ Nenhum adaptador IPv4 conectado encontrado." -ForegroundColor Red
  exit 1
}

Write-Host "🔧 Interface selecionada: $alias" -ForegroundColor Gray

try {
  Write-Host "🛠️ Ajustando DNS para 8.8.8.8 e 1.1.1.1..." -ForegroundColor Yellow
  Set-DnsClientServerAddress -InterfaceAlias $alias -ServerAddresses 8.8.8.8,1.1.1.1 -ErrorAction Stop
  Clear-DnsClientCache | Out-Null
  Write-Host "✅ DNS atualizado e cache limpo." -ForegroundColor Green
} catch {
  Write-Host "❌ Falha ao ajustar DNS: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "🔎 Tente executar este PowerShell como Administrador e rode novamente." -ForegroundColor Yellow
  exit 1
}

Write-Host "🔎 Testando resolução DNS para $HostName ..." -ForegroundColor Gray
try {
  $dns = Resolve-DnsName $HostName -ErrorAction Stop
  $dns | Format-Table Name,Type,IPAddress -AutoSize
  Write-Host "✅ Resolução DNS OK." -ForegroundColor Green
} catch {
  Write-Host "❌ Falha na resolução DNS: $($_.Exception.Message)" -ForegroundColor Red
}

Write-Host "🔌 Testando porta 5432 ..." -ForegroundColor Gray
$tcp = Test-NetConnection $HostName -Port 5432 -InformationLevel Detailed
$tcp | Format-List ComputerName,RemoteAddress,NameResolutionResults,PingSucceeded,TcpTestSucceeded

Write-Host ""
Write-Host "ℹ️ Para reverter DNS automático:" -ForegroundColor Gray
$revertCmd = "   Set-DnsClientServerAddress -InterfaceAlias '$alias' -ResetServerAddresses"
Write-Host $revertCmd -ForegroundColor Gray
