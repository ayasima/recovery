@echo off
setlocal enabledelayedexpansion
set "SCRIPT_DIR=%~dp0"
set "OUT_DIR=%SCRIPT_DIR%..\restored"

if not exist "%OUT_DIR%" mkdir "%OUT_DIR%"

copy /b "%SCRIPT_DIR%vendor_boot_twrp_s6205.tar.gz.part00"+"%SCRIPT_DIR%vendor_boot_twrp_s6205.tar.gz.part01"+"%SCRIPT_DIR%vendor_boot_twrp_s6205.tar.gz.part02"+"%SCRIPT_DIR%vendor_boot_twrp_s6205.tar.gz.part03"+"%SCRIPT_DIR%vendor_boot_twrp_s6205.tar.gz.part04"+"%SCRIPT_DIR%vendor_boot_twrp_s6205.tar.gz.part05"+"%SCRIPT_DIR%vendor_boot_twrp_s6205.tar.gz.part06" "%OUT_DIR%\vendor_boot_twrp_s6205.tar.gz" >nul
copy /b "%SCRIPT_DIR%vendor_boot_fox_s6205.tar.gz.part00"+"%SCRIPT_DIR%vendor_boot_fox_s6205.tar.gz.part01"+"%SCRIPT_DIR%vendor_boot_fox_s6205.tar.gz.part02"+"%SCRIPT_DIR%vendor_boot_fox_s6205.tar.gz.part03"+"%SCRIPT_DIR%vendor_boot_fox_s6205.tar.gz.part04"+"%SCRIPT_DIR%vendor_boot_fox_s6205.tar.gz.part05"+"%SCRIPT_DIR%vendor_boot_fox_s6205.tar.gz.part06"+"%SCRIPT_DIR%vendor_boot_fox_s6205.tar.gz.part07" "%OUT_DIR%\vendor_boot_fox_s6205.tar.gz" >nul
copy /b "%SCRIPT_DIR%vendor_boot_stockmod_s6205.tar.gz.part00"+"%SCRIPT_DIR%vendor_boot_stockmod_s6205.tar.gz.part01"+"%SCRIPT_DIR%vendor_boot_stockmod_s6205.tar.gz.part02" "%OUT_DIR%\vendor_boot_stockmod_s6205.tar.gz" >nul

tar -xzf "%OUT_DIR%\vendor_boot_twrp_s6205.tar.gz" -C "%OUT_DIR%"
tar -xzf "%OUT_DIR%\vendor_boot_fox_s6205.tar.gz" -C "%OUT_DIR%"
tar -xzf "%OUT_DIR%\vendor_boot_stockmod_s6205.tar.gz" -C "%OUT_DIR%"
tar -xzf "%SCRIPT_DIR%uboot_a_volup_rec.tar.gz" -C "%OUT_DIR%"

del /q "%OUT_DIR%\vendor_boot_twrp_s6205.tar.gz" "%OUT_DIR%\vendor_boot_fox_s6205.tar.gz" "%OUT_DIR%\vendor_boot_stockmod_s6205.tar.gz"

echo Restored images in %OUT_DIR%:
dir "%OUT_DIR%\*.img" "%OUT_DIR%\*.bin"
echo Expected SHA-256:
type "%SCRIPT_DIR%SHA256SUMS.txt"
certutil -hashfile "%OUT_DIR%\vendor_boot_twrp_s6205.img" SHA256
certutil -hashfile "%OUT_DIR%\vendor_boot_fox_s6205.img" SHA256
certutil -hashfile "%OUT_DIR%\vendor_boot_stockmod_s6205.img" SHA256
certutil -hashfile "%OUT_DIR%\uboot_a_volup_rec.bin" SHA256
pause
