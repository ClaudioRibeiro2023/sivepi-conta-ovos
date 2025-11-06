# Test API Production Endpoint

$apiUrl = "https://sivepi-contaovos-api.netlify.app/.netlify/functions/raw-ovitrampas"
$params = @{
    uf = "MG"
    pageSize = 5
}

Write-Host ""
Write-Host "Testing API: $apiUrl" -ForegroundColor Cyan
Write-Host "Parameters: uf=MG, pageSize=5" -ForegroundColor Gray
Write-Host ""

try {
    $response = Invoke-RestMethod -Uri $apiUrl -Body $params -Method Get
    
    Write-Host "OK: API is working!" -ForegroundColor Green
    Write-Host ""
    Write-Host "Response summary:" -ForegroundColor Cyan
    Write-Host "  Total records: $($response.totalRecords)" -ForegroundColor White
    Write-Host "  Page: $($response.page)" -ForegroundColor White
    Write-Host "  Page size: $($response.pageSize)" -ForegroundColor White
    Write-Host "  Total pages: $($response.totalPages)" -ForegroundColor White
    Write-Host "  Records in page: $($response.recordsInPage)" -ForegroundColor White
    Write-Host ""
    Write-Host "Sample record (first):" -ForegroundColor Cyan
    $response.data[0] | Format-List
    
} catch {
    Write-Host "ERROR: API test failed" -ForegroundColor Red
    Write-Host "  Message: $($_.Exception.Message)" -ForegroundColor Yellow
    exit 1
}
