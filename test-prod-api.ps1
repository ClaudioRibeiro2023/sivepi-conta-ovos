# Teste da API em produção

Write-Host ""
Write-Host "🧪 TESTANDO API EM PRODUÇÃO" -ForegroundColor Cyan
Write-Host "===========================" -ForegroundColor Cyan
Write-Host ""

$url = "https://sivepi-contaovos-api.netlify.app/.netlify/functions/raw-ovitrampas?uf=MG&pageSize=5"

Write-Host "📍 URL: $url" -ForegroundColor Yellow
Write-Host ""

try {
    Write-Host "⏳ Fazendo requisição..." -ForegroundColor Gray
    $response = Invoke-RestMethod -Uri $url -Method Get
    
    Write-Host "✅ SUCESSO! API respondeu corretamente" -ForegroundColor Green
    Write-Host ""
    
    if ($response.data) {
        Write-Host "📊 Resultados:" -ForegroundColor Cyan
        Write-Host "  - Total de registros: $($response.totalRecords)" -ForegroundColor White
        Write-Host "  - Página: $($response.page)" -ForegroundColor White
        Write-Host "  - Tamanho da página: $($response.pageSize)" -ForegroundColor White
        Write-Host "  - Total de páginas: $($response.totalPages)" -ForegroundColor White
        Write-Host "  - Registros nesta página: $($response.recordsInPage)" -ForegroundColor White
        Write-Host ""
        
        if ($response.data.Count -gt 0) {
            Write-Host "📋 Primeira ovitrampa:" -ForegroundColor Cyan
            $first = $response.data[0]
            Write-Host "  - Código: $($first.codigo_ovitrampa)" -ForegroundColor White
            Write-Host "  - Município: $($first.municipio) ($($first.uf))" -ForegroundColor White
            Write-Host "  - Latitude: $($first.latitude)" -ForegroundColor White
            Write-Host "  - Longitude: $($first.longitude)" -ForegroundColor White
            Write-Host "  - Ovos: $($first.ovos)" -ForegroundColor White
            Write-Host "  - Positivo: $($first.positivo)" -ForegroundColor White
            Write-Host "  - Data: $($first.data_coleta)" -ForegroundColor White
        }
        
        Write-Host ""
        Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Green
        Write-Host "✅ API ESTÁ FUNCIONANDO PERFEITAMENTE!" -ForegroundColor Green
        Write-Host "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━" -ForegroundColor Green
        Write-Host ""
    }
    
} catch {
    Write-Host "❌ ERRO ao chamar API!" -ForegroundColor Red
    Write-Host "Mensagem: $($_.Exception.Message)" -ForegroundColor Red
    Write-Host ""
    
    if ($_.Exception.Response) {
        $statusCode = $_.Exception.Response.StatusCode.value__
        Write-Host "Status HTTP: $statusCode" -ForegroundColor Yellow
    }
}

Write-Host ""
