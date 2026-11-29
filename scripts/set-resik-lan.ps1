$ErrorActionPreference = 'Stop'

$adapter = Get-NetAdapter -Physical |
    Where-Object { $_.Status -eq 'Up' -and $_.HardwareInterface } |
    Where-Object { $_.Name -eq 'Wi-Fi 2' -or $_.InterfaceDescription -match 'Wi-Fi|Wireless|WLAN' } |
    Select-Object -First 1

if (-not $adapter) {
    throw 'Adapter Wi-Fi aktif tidak ditemukan.'
}

$route = Get-NetRoute -InterfaceIndex $adapter.ifIndex -AddressFamily IPv4 |
    Where-Object { $_.DestinationPrefix -eq '0.0.0.0/0' } |
    Sort-Object RouteMetric |
    Select-Object -First 1

if (-not $route) {
    throw 'Gateway Wi-Fi tidak ditemukan.'
}

$gateway = $route.NextHop
$ipAddress = '192.168.222.140'

netsh interface ipv4 set address name="$($adapter.Name)" static $ipAddress 255.255.255.0 $gateway
netsh interface ipv4 set dnsservers name="$($adapter.Name)" static $gateway register=primary validate=no

netsh advfirewall firewall delete rule name="RESIK Backend TCP 5000" | Out-Null
netsh advfirewall firewall add rule name="RESIK Backend TCP 5000" dir=in action=allow protocol=TCP localport=5000 profile=private,public

Write-Host "Alamat tetap: http://$ipAddress:5000/api"
Write-Host "Adapter: $($adapter.Name)"
