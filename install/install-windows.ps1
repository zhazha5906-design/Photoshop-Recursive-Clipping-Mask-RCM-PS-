#Requires -Version 5.1
<#
.SYNOPSIS
    把 RCM 的五个脚本安装到 Photoshop 的 Presets/Scripts/RCM 目录。

.DESCRIPTION
    默认扫描 C:\Program Files\Adobe\Adobe Photoshop*，找到几个版本就装几个。
    安装后重启 Photoshop，在「文件 > 脚本 > RCM」中使用。

.PARAMETER PhotoshopRoot
    Adobe 安装根目录，默认 C:\Program Files\Adobe。

.PARAMETER Uninstall
    删除已安装的 RCM 脚本目录。

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File install-windows.ps1

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File install-windows.ps1 -PhotoshopRoot "D:\Adobe"

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File install-windows.ps1 -Uninstall
#>
param(
    [string]$PhotoshopRoot = "C:\Program Files\Adobe",
    [switch]$Uninstall
)

$ErrorActionPreference = "Stop"

$scripts = Join-Path $PSScriptRoot "..\scripts"
$scripts = (Resolve-Path -LiteralPath $scripts).Path

$targets = @(Get-ChildItem -LiteralPath $PhotoshopRoot -Directory -Filter "Adobe Photoshop*" -ErrorAction SilentlyContinue)

if ($targets.Count -eq 0) {
    Write-Host "没有在 $PhotoshopRoot 下找到 Adobe Photoshop* 目录。" -ForegroundColor Yellow
    Write-Host "可以用 -PhotoshopRoot 指定安装根目录，或手动复制 scripts 下的 .jsx 文件。"
    exit 1
}

foreach ($ps in $targets) {
    $dst = Join-Path $ps.FullName "Presets\Scripts\RCM"

    if ($Uninstall) {
        if (Test-Path -LiteralPath $dst) {
            Remove-Item -LiteralPath $dst -Recurse -Force
            Write-Host "已删除 $dst"
        } else {
            Write-Host "未安装：$dst"
        }
        continue
    }

    New-Item -ItemType Directory -Force -Path $dst | Out-Null
    Copy-Item -Path (Join-Path $scripts "*.jsx") -Destination $dst -Force
    Write-Host "已安装到 $dst"
}

if (-not $Uninstall) {
    Write-Host ""
    Write-Host "重启 Photoshop，然后在「文件 > 脚本 > RCM」中找到这些命令。"
    Write-Host "快捷键：编辑 > 键盘快捷键 > 应用程序菜单 > 文件 > 脚本。"
}
