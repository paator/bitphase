if ($env:EMSDK) {
    $envScript = Join-Path $env:EMSDK "emsdk_env.ps1"
    if (Test-Path $envScript) { & $envScript }
}

$emccArgs = "-O3", "-DNDEBUG",
    "-s", "WASM=1",
    "-s", "ALLOW_MEMORY_GROWTH=1", "-s", "INITIAL_MEMORY=16777216", "-s", "MAXIMUM_MEMORY=16777216",
    "-s", "ENVIRONMENT=web", "-s", "STANDALONE_WASM=1", "--no-entry",
    "-I", "external/chip_output_resampler"

$emppArgs = $emccArgs, "-fno-exceptions", "-fno-rtti"

$resamplerSrc = "external/chip_output_resampler/chip_output_resampler.c"
$ayumiArgs = "external/ayumi/ayumi.c", $resamplerSrc, "-o", "public/ay/ayumi.wasm",
    "-s", "EXPORTED_FUNCTIONS=`"[\`"_ayumi_configure\`", \`"_ayumi_set_pan\`", \`"_ayumi_set_tone\`", \`"_ayumi_set_noise\`", \`"_ayumi_set_mixer\`", \`"_ayumi_set_volume\`", \`"_ayumi_set_timer_effect\`", \`"_ayumi_set_timer_effect_slot\`", \`"_ayumi_set_timer_effect_waveform\`", \`"_ayumi_timer_effect_reset\`", \`"_ayumi_get_timer_effect_active_period\`", \`"_ayumi_get_registers\`", \`"_ayumi_struct_size\`", \`"_ayumi_set_envelope\`", \`"_ayumi_set_envelope_shape\`", \`"_ayumi_process\`", \`"_ayumi_remove_dc\`", \`"_malloc\`", \`"_free\`"]`""

$nesApuArgs = "external/nsfplug/nes_apu.c", "external/nsfplug/nes_dmc.c", $resamplerSrc, "-o", "public/nes/nes_apu.wasm",
    "-s", "EXPORTED_FUNCTIONS=`"[\`"_nes_apu_Init\`", \`"_nes_apu_Reset\`", \`"_nes_apu_Tick\`", \`"_nes_apu_Render\`", \`"_nes_apu_Write\`", \`"_nes_apu_SetMask\`", \`"_nes_apu_SetStereoMix\`", \`"_nes_apu_GetOut\`", \`"_nes_apu_GetMixOut\`", \`"_nes_dmc_Init\`", \`"_nes_dmc_Reset\`", \`"_nes_dmc_Tick\`", \`"_nes_dmc_Render\`", \`"_nes_dmc_Write\`", \`"_nes_dmc_SetMask\`", \`"_nes_dmc_SetOption\`", \`"_nes_dmc_SetStereoMix\`", \`"_nes_dmc_SetPal\`", \`"_nes_dmc_SetAPU\`", \`"_nes_dmc_SetMemory_Read\`", \`"_nes_dmc_SetSampleMemory\`", \`"_nes_dmc_StructSize\`", \`"_nes_dmc_TickFrameSequence\`", \`"_nes_dmc_GetOut\`", \`"_nes_dmc_GetMixOut\`", \`"_chip_output_resampler_create\`", \`"_chip_output_resampler_destroy\`", \`"_chip_output_resampler_configure\`", \`"_chip_output_resampler_reset\`", \`"_chip_output_resampler_samples_for_frame\`", \`"_chip_output_resampler_process_frame\`", \`"_chip_output_resampler_source\`", \`"_chip_output_resampler_output\`", \`"_chip_output_resampler_max_source\`", \`"_malloc\`", \`"_free\`"]`""

$nesMmc5Args = "external/nsfplug/nes_mmc5.c", "-o", "public/nes/nes_mmc5.wasm",
    "-s", "EXPORTED_FUNCTIONS=`"[\`"_nes_mmc5_Init\`", \`"_nes_mmc5_Reset\`", \`"_nes_mmc5_Tick\`", \`"_nes_mmc5_Render\`", \`"_nes_mmc5_Write\`", \`"_nes_mmc5_SetMask\`", \`"_nes_mmc5_SetStereoMix\`", \`"_nes_mmc5_TickFrameSequence\`"]`""

$emu2413Args = "external/emu2413/emu2413.c", "-o", "public/emu2413/emu2413.wasm",
    "-s", "EXPORTED_FUNCTIONS=`"[\`"_OPLL_new\`", \`"_OPLL_delete\`", \`"_OPLL_setChipType\`", \`"_OPLL_setRate\`", \`"_OPLL_writeIO\`", \`"_OPLL_calc\`", \`"_OPLL_reset\`", \`"_malloc\`", \`"_free\`"]`""

$saaSoundArgs = "external/saasound/SAAAmp.cpp",
	"external/saasound/SAADevice.cpp",
	"external/saasound/SAAEnv.cpp",
	"external/saasound/SAAFreq.cpp",
	"external/saasound/SAAImpl.cpp",
	"external/saasound/SAANoise.cpp",
	"external/saasound/SAASndC.cpp",
	"external/saasound/SAASound.cpp",
    "-o", "public/saa/saasound.wasm",
    "-s", "EXPORTED_FUNCTIONS=`"[\`"_newSAASND\`", \`"_deleteSAASND\`", \`"_SAASNDSetSoundParameters\`", \`"_SAASNDWriteAddress\`", \`"_SAASNDWriteData\`", \`"_SAASNDWriteAddressData\`", \`"_SAASNDClear\`", \`"_SAASNDGetCurrentSoundParameters\`", \`"_SAASNDGetCurrentBytesPerSample\`", \`"_SAASNDGetBytesPerSample\`", \`"_SAASNDGetCurrentSampleRate\`", \`"_SAASNDGetSampleRate\`", \`"_SAASNDGenerateMany\`", \`"_SAASNDSetClockRate\`", \`"_SAASNDSetSampleRate\`", \`"_SAASNDSetOversample\`", \`"_SAASNDSetHighpass\`", \`"_SAASNDGenerateManySeparate\`", \`"_SAASNDSetOutputMixerBitmask\`", \`"_malloc\`", \`"_free\`"]`""

$ymfmArgs = "-Iexternal/ymfm/src",
 	$resamplerSrc,
 	"external/ymfm/ymfm_bitphase.cpp",
 	"external/ymfm/ymfm_opll_voices.cpp",
	"external/ymfm/src/ymfm_adpcm.cpp",
	"external/ymfm/src/ymfm_opl.cpp",
	"external/ymfm/src/ymfm_opm.cpp",
	"external/ymfm/src/ymfm_opn.cpp",
	"external/ymfm/src/ymfm_pcm.cpp",
    "-o", "public/ymfm/ymfm.wasm",
    "-s", "EXPORTED_FUNCTIONS=`"[\`"_ymfm_create\`", \`"_ymfm_delete\`", \`"_ymfm_get_num_outputs\`", \`"_ymfm_get_sample_rate\`", \`"_ymfm_set_external_memory\`", \`"_ymfm_write\`", \`"_ymfm_read\`", \`"_ymfm_generate\`", \`"_ymfm_reset\`", \`"_chip_output_resampler_create\`", \`"_chip_output_resampler_destroy\`", \`"_chip_output_resampler_configure\`", \`"_chip_output_resampler_reset\`", \`"_chip_output_resampler_samples_for_frame\`", \`"_chip_output_resampler_process_frame\`", \`"_chip_output_resampler_source\`", \`"_chip_output_resampler_output\`", \`"_chip_output_resampler_max_source\`", \`"_malloc\`", \`"_free\`"]`""

$python = $null
foreach ($name in @('python', 'python3')) {
    $c = Get-Command $name -EA SilentlyContinue
    if ($c) { $python = $c.Source; break }
}
if (-not $python) {
    $paths = @(
        "$env:LOCALAPPDATA\Programs\Python\Python*\python.exe",
        "$env:ProgramFiles\Python*\python.exe",
        "${env:ProgramFiles(x86)}\Python*\python.exe"
    )
    foreach ($p in $paths) {
        $f = Get-ChildItem $p -EA SilentlyContinue | Select-Object -First 1
        if ($f) { $python = $f.FullName; break }
    }
}

if (-not $env:EMSDK) {
    $try = @("$env:USERPROFILE\emsdk", "${env:ProgramFiles}\emsdk", "C:\emsdk")
    foreach ($d in $try) {
        $py = Join-Path $d "upstream\emscripten\emcc.py"
        if (Test-Path $py) {
            $env:EMSDK = $d
            $envScript = Join-Path $d "emsdk_env.ps1"
            if (Test-Path $envScript) { & $envScript }
            break
        }
    }
}
if (-not $env:EMSDK) {
    Write-Host "Error: EMSDK not set. Set EMSDK to your Emscripten install path (e.g. $env:USERPROFILE\emsdk)." -ForegroundColor Red
    exit 1
}

$emccPy = Join-Path $env:EMSDK "upstream\emscripten\emcc.py"
if (-not (Test-Path $emccPy)) {
    Write-Host "Error: emcc.py not found at $emccPy" -ForegroundColor Red
    exit 1
}
$emppPy = Join-Path $env:EMSDK "upstream\emscripten\em++.py"
if (-not (Test-Path $emppPy)) {
    Write-Host "Error: em++.py not found at $emppPy" -ForegroundColor Red
    exit 1
}

if (-not $python) {
    Write-Host "Error: Python not found. Add Python to PATH or install from https://www.python.org/" -ForegroundColor Red
    exit 1
}

foreach ($dir in @('public/ay', 'public/nes', 'public/saa', 'public/ymfm', 'public/emu2413')) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
}

& $python $emccPy @emccArgs @ayumiArgs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $python $emccPy @emccArgs @nesApuArgs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $python $emccPy @emccArgs @nesMmc5Args
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $python $emccPy @emccArgs @emu2413Args
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $python $emppPy @emppArgs @saaSoundArgs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $python $emppPy @emppArgs @ymfmArgs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
