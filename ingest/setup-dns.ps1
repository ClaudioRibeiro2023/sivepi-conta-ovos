param(
  [string]$HostName = "db.zhgwrblkwdrbyfblhdeb.supabase.co"
)

Write-Host ""
Write-Host "DNS Config + Connectivity Test" -ForegroundColor Cyan
Write-Host "==============================" -ForegroundColor Cyan

# Get connected IPv4 interface
$iface = Get-NetIPInterface -AddressFamily IPv4 | Where-Object { $_.ConnectionState -eq 'Connected' } | Sort-Object -Property InterfaceMetric | Select-Object -First 1
$alias = $iface.InterfaceAlias

if (-not $alias) {
  Write-Host "ERROR: No connected IPv4 adapter found." -ForegroundColor Red
  exit 1
}

Write-Host "Interface: $alias" -ForegroundColor Gray

try {
  Write-Host "Setting DNS to 8.8.8.8 and 1.1.1.1..." -ForegroundColor Yellow
  Set-DnsClientServerAddress -InterfaceAlias $alias -ServerAddresses 8.8.8.8,1.1.1.1 -ErrorAction Stop
  Clear-DnsClientCache | Out-Null
  Write-Host "OK: DNS updated and cache cleared." -ForegroundColor Green
} catch {
  Write-Host "ERROR: Failed to set DNS: $($_.Exception.Message)" -ForegroundColor Red
  Write-Host "TIP: Run PowerShell as Administrator and try again." -ForegroundColor Yellow
  exit 1
}

Write-Host "Testing DNS resolution for $HostName ..." -ForegroundColor Gray
try {
  $dns = Resolve-DnsName $HostName -ErrorAction Stop
  $dns | Format-Table Name,Type,IPAddress -AutoSize
  Write-Host "OK: DNS resolution succeeded." -ForegroundColor Green
} catch {
  Write-Host "ERROR: DNS resolution failed: $($_.Exception.Message)" -ForegroundColor Red
}

Write-Host "Testing port 5432 ..." -ForegroundColor Gray
$tcp = Test-NetConnection $HostName -Port 5432 -InformationLevel Detailed
$tcp | Format-List ComputerName,RemoteAddress,NameResolutionResults,PingSucceeded,TcpTestSucceeded

Write-Host ""
Write-Host "To revert DNS to automatic:" -ForegroundColor Gray
Write-Host "  Set-DnsClientServerAddress -InterfaceAlias $alias -ResetServerAddresses" -ForegroundColor Gray
