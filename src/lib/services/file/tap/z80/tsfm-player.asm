; TSFMPlayer for Bitphase TAP export.
; Player core (c) 2023-2026 Atem Vasilev (wbcbz7), level meters by natt, from moe-bius.
; https://codigo.otomatalabs.net/otomatalabs/moe-bius

 device none

RegisterList equ #5B00
Attributes equ #5800
MeterCells equ #50E0
MemoryPort equ #7FFD
RegisterPort equ #FFFD
DataPortHigh equ #C0

StreamEndFrame equ #FF
StreamJump equ #FE
DelayWord equ #F8
DelayTwelveBits equ #D0
DelayShort equ #C0
BackReference equ #E0

ChannelCount equ 16
VoiceCount equ 3
StackDepth equ 4

 struct Channel
page db 0
pointer dw 0
framesLeft dw -1
delay dw 1
reload dw 1
stackOffset db 0
stack block StackDepth*4, 0
pitchHigh block 3, 0
volume db 0
keyLevel db 0
mixer db 0
 ends

 org #8000
VectorTable:
 block 257, #81

 defs #8181-$
StackTop:
Interrupt:
 ei
 ret

Entry:
 jp Start
BorderColor: db 0
ScreenPresent: db 0
MetersShown: db 0
StreamStarts: defs ChannelCount*3

Start:
 di
 ld sp, StackTop
 ld a, high VectorTable
 ld i, a
 im 2
 ld a, (BorderColor)
 out (#FE), a
 ld a, (ScreenPresent)
 or a
 call z, WhiteOnBlack
 call OpenStreams
 ei
PlayLoop:
 halt
 ld hl, RegisterList
 ld a, #F8
 call WriteChip
 ld a, #F9
 call WriteChip
 ld a, (MetersShown)
 or a
 call nz, DrawMeters
 call PlayFrame
 xor a
 ld bc, MemoryPort
 out (c), a
 jr PlayLoop

WhiteOnBlack:
 ld hl, Attributes
 ld de, Attributes+1
 ld bc, 32*24-1
 ld (hl), 7
 ldir
 ret

OpenStreams:
 ld hl, StreamStarts
 ld ix, Channels
 ld de, Channel
 ld b, ChannelCount
OpenStream:
 ld a, (hl)
 ld (ix+Channel.page), a
 inc hl
 ld a, (hl)
 ld (ix+Channel.pointer), a
 inc hl
 ld a, (hl)
 ld (ix+Channel.pointer+1), a
 inc hl
 add ix, de
 djnz OpenStream
 ld hl, Prescaler
 ld de, RegisterList
 ld bc, PrescalerEnd-Prescaler
 ldir
 ret

Prescaler:
 db #2F, #FF, #2D, #FF, #FF
 db #2F, #FF, #2D, #FF, #FF
PrescalerEnd:

WriteChip:
 ld bc, RegisterPort
 out (c), a
 ld de, DataPortHigh
WriteRegister:
 ld b, d
 ld a, (hl)
 inc a
 jr z, ChipWritten
 outi
 ld b, e
 outi
 dup 10
  nop
 edup
 jp WriteRegister
ChipWritten:
 inc hl
 ret

DrawMeters:
 ld ix, Channels+Channel
 ld hl, MeterCells
 call DrawChipMeters
 ld de, Channel*2
 add ix, de
DrawChipMeters:
 ld b, VoiceCount
DrawFmMeter:
 ld a, (ix+Channel.volume)
 or a
 jr z, FmMeterFaded
 dec (ix+Channel.volume)
FmMeterFaded:
 call DrawMeter
 djnz DrawFmMeter
 ld b, VoiceCount
DrawToneMeter:
 ld a, (ix+Channel.volume)
 call DrawMeter
 djnz DrawToneMeter
 ret

DrawMeter:
 bit 4, a
 jr z, MeterLevel
 ld a, #10
MeterLevel:
 and #1E
 add a, a
 add a, a
 ld e, a
 ld d, high MeterShapes
 ld c, h
 dup 7
  ld a, (de)
  ld (hl), a
  inc e
  inc h
 edup
 ld a, (de)
 ld (hl), a
 ld h, c
 inc hl
 ld de, Channel
 add ix, de
 ret

PlayFrame:
 ld iy, RegisterList
 ld ix, Channels
 call PlayChip
PlayChip:
 ld hl, ParseControl
 call PlayStream
 ld hl, ParseFm
 call PlayVoices
 ld hl, ParseTone
 call PlayVoices
 ld a, (ix+Channel.mixer-Channel)
 add a, a
 or (ix+Channel.mixer-Channel*2)
 add a, a
 or (ix+Channel.mixer-Channel*3)
 ld (iy+0), 7
 ld (iy+1), a
 inc iy
 inc iy
 ld hl, ParseEnvelope
 call PlayStream
 ld (iy+0), #FF
 inc iy
 ret

PlayVoices:
 xor a
NextVoice:
 ld (VoiceIndex), a
 push hl
 call PlayStream
 pop hl
 ld a, (VoiceIndex)
 inc a
 cp VoiceCount
 jr nz, NextVoice
 ret

PlayStream:
 ld e, (ix+Channel.delay)
 ld d, (ix+Channel.delay+1)
 dec de
 ld (ix+Channel.delay), e
 ld (ix+Channel.delay+1), d
 ld a, d
 or e
 jp nz, NextChannel
 ld (FrameDone), a
 ld (ParserCall+1), hl
 ld a, (ix+Channel.page)
 ld bc, MemoryPort
 out (c), a
 ld l, (ix+Channel.pointer)
 ld h, (ix+Channel.pointer+1)
NextToken:
 ld a, (FrameDone)
 or a
 jr nz, FrameEnd
 ld a, (hl)
 inc hl
 cp StreamEndFrame
 jr z, FrameEnd
 cp StreamJump
 jr z, JumpToSegment
 ld b, a
ParserCall:
 call 0
 jr c, NextToken
 ld a, b
 and #F0
 cp BackReference
 jr z, OpenReference
 call ReadDelay
 ld (ix+Channel.reload), e
 ld (ix+Channel.reload+1), d
 jr NextToken

JumpToSegment:
 ld c, (hl)
 inc hl
 ld e, (hl)
 inc hl
 ld d, (hl)
 ld a, d
 or e
 jr z, NextChannel
 ex de, hl
 ld a, c
 ld (ix+Channel.page), a
 ld bc, MemoryPort
 out (c), a
 ld (ix+Channel.framesLeft), #FF
 ld (ix+Channel.framesLeft+1), #FF
 jr NextToken

OpenReference:
 ld a, b
 and #0F
 ld d, a
 ld e, (hl)
 inc hl
 ld c, (hl)
 inc hl
 push hl
 dec hl
 dec hl
 dec hl
 or a
 sbc hl, de
 ex (sp), hl
 ex de, hl
 call StackTopAddress
 ld (hl), e
 inc hl
 ld (hl), d
 inc hl
 ld a, (ix+Channel.framesLeft)
 ld (hl), a
 inc hl
 ld a, (ix+Channel.framesLeft+1)
 ld (hl), a
 ld a, (ix+Channel.stackOffset)
 add a, 4
 ld (ix+Channel.stackOffset), a
 ld (ix+Channel.framesLeft), c
 ld (ix+Channel.framesLeft+1), 0
 pop hl
 jp NextToken

FrameEnd:
 ld a, (ix+Channel.reload)
 ld (ix+Channel.delay), a
 ld a, (ix+Channel.reload+1)
 ld (ix+Channel.delay+1), a
CountFrame:
 ld e, (ix+Channel.framesLeft)
 ld d, (ix+Channel.framesLeft+1)
 dec de
 ld (ix+Channel.framesLeft), e
 ld (ix+Channel.framesLeft+1), d
 ld a, d
 or e
 jr z, CloseReference
 ld (ix+Channel.pointer), l
 ld (ix+Channel.pointer+1), h
NextChannel:
 ld de, Channel
 add ix, de
 ret

CloseReference:
 ld a, (ix+Channel.stackOffset)
 sub 4
 ld (ix+Channel.stackOffset), a
 call StackTopAddress
 ld e, (hl)
 inc hl
 ld d, (hl)
 inc hl
 ld a, (hl)
 ld (ix+Channel.framesLeft), a
 inc hl
 ld a, (hl)
 ld (ix+Channel.framesLeft+1), a
 ex de, hl
 jr CountFrame

StackTopAddress:
 push de
 push ix
 pop hl
 ld a, (ix+Channel.stackOffset)
 add a, Channel.stack
 ld e, a
 ld d, 0
 add hl, de
 pop de
 ret

ReadDelay:
 ld a, b
 cp DelayWord
 jr z, ReadDelayWord
 and #0F
 ld d, a
 ld a, b
 and #F0
 cp DelayShort
 jr z, ReadDelayShort
 ld e, (hl)
 inc hl
 ret
ReadDelayShort:
 ld e, d
 inc e
 ld d, 0
 ret
ReadDelayWord:
 ld e, (hl)
 inc hl
 ld d, (hl)
 inc hl
 ret

 macro StoreOperand
  ld a, (hl)
  inc hl
  ld (iy+1), a
  inc iy
  inc iy
 endm

 macro WriteOperand flag, register
  bit flag, b
  jr z, .skip
  ld (iy+0), register
  StoreOperand
.skip:
 endm

 macro WriteVoiceOperand flag, register
  bit flag, b
  jr z, .skip
  ld a, register
  add a, c
  ld (iy+0), a
  StoreOperand
.skip:
 endm

 macro WriteExtendedPitch flag, operator, register
  bit flag, b
  jr z, .keepHigh
  ld a, (hl)
  inc hl
  ld (ix+Channel.pitchHigh+operator), a
.keepHigh:
  bit flag+1, b
  jr z, .skip
  ld (iy+0), register+4
  ld a, (ix+Channel.pitchHigh+operator)
  ld (iy+1), a
  ld (iy+2), register
  inc iy
  inc iy
  StoreOperand
.skip:
 endm

 macro EndFrameOn flag
  bit flag, b
  jr z, .skip
  ld a, b
  ld (FrameDone), a
.skip:
  scf
  ret
 endm

ParseControl:
 bit 7, b
 jp nz, ParseTimer
 WriteExtendedPitch 0, 0, #A9
 WriteExtendedPitch 2, 1, #A8
 WriteExtendedPitch 4, 2, #AA
 EndFrameOn 6

ParseTimer:
 ld a, b
 and #E0
 cp #80
 jp nz, UnknownToken
 WriteOperand 0, #25
 WriteOperand 1, #24
 WriteOperand 2, #27
 WriteOperand 3, #22
 EndFrameOn 4

UnknownToken:
 or a
 ret

ParseFm:
 ld a, b
 cp #C0
 jr nc, UnknownToken
 cp #A0
 jp nc, ParseKey
 cp #80
 jp nc, ParsePitch
 and #30
 rrca
 rrca
 ld c, a
 ld a, (VoiceIndex)
 or c
 ld c, a
 bit 6, b
 jr nz, ParseLevel
 WriteVoiceOperand 0, #50
 WriteVoiceOperand 1, #60
 WriteVoiceOperand 2, #70
 WriteVoiceOperand 3, #80
 scf
 ret

ParseLevel:
 WriteVoiceOperand 0, #30
 bit 1, b
 jr z, LevelKept
 ld a, c
 cp 12
 jr c, LevelWritten
 ld a, (hl)
 rrca
 and #3F
 xor #3F
 sub #30
 jr nc, KeyLevelReady
 xor a
KeyLevelReady:
 ld (ix+Channel.keyLevel), a
LevelWritten:
 WriteVoiceOperand 1, #40
LevelKept:
 WriteVoiceOperand 2, #90
 EndFrameOn 3

ParsePitch:
 ld a, (VoiceIndex)
 ld c, a
 bit 0, b
 jr z, PitchHighKept
 ld a, (hl)
 inc hl
 ld (ix+Channel.pitchHigh), a
PitchHighKept:
 bit 1, b
 jr z, PitchKept
 ld a, #A4
 add a, c
 ld (iy+0), a
 ld a, (ix+Channel.pitchHigh)
 ld (iy+1), a
 inc iy
 inc iy
 WriteVoiceOperand 1, #A0
PitchKept:
 WriteVoiceOperand 2, #B0
 WriteVoiceOperand 3, #B4
 EndFrameOn 4

ParseKey:
 ld a, (VoiceIndex)
 ld c, a
 ld a, b
 add a, a
 add a, a
 add a, a
 add a, a
 or c
 ld (iy+0), #28
 ld (iy+1), a
 inc iy
 inc iy
 and #F0
 jr z, KeyReleased
 ld a, (ix+Channel.keyLevel)
 ld (ix+Channel.volume), a
KeyReleased:
 EndFrameOn 4

ParseTone:
 ld a, (VoiceIndex)
 ld c, a
 bit 7, b
 jr nz, ParseTonePeriod
 add a, 8
 ld (iy+0), a
 ld a, b
 and #1F
 ld (iy+1), a
 ld (ix+Channel.volume), a
 inc iy
 inc iy
 sla c
 WriteVoiceOperand 5, 0
 EndFrameOn 6

ParseTonePeriod:
 bit 6, b
 jr nz, ParseMixer
 sla c
 ld a, c
 inc a
 ld (iy+0), a
 ld a, b
 and #0F
 ld (iy+1), a
 inc iy
 inc iy
 WriteVoiceOperand 4, 0
 EndFrameOn 5

ParseMixer:
 ld a, b
 and #F8
 cp #F0
 jp nz, UnknownToken
 ld a, b
 and 2
 add a, a
 add a, a
 ld c, a
 ld a, b
 and 1
 or c
 ld (ix+Channel.mixer), a
 EndFrameOn 2

ParseEnvelope:
 bit 7, b
 jr nz, ParseEnvelopeShape
 ld (iy+0), 6
 ld a, b
 and #1F
 ld (iy+1), a
 inc iy
 inc iy
 WriteOperand 5, 11
 EndFrameOn 6

ParseEnvelopeShape:
 bit 6, b
 jr nz, ParseEnvelopePeriod
 ld (iy+0), 13
 ld a, b
 and #0F
 ld (iy+1), a
 inc iy
 inc iy
 WriteOperand 4, 11
 EndFrameOn 5

ParseEnvelopePeriod:
 ld a, b
 and #F8
 cp #F0
 jp nz, UnknownToken
 WriteOperand 0, 11
 WriteOperand 1, 12
 EndFrameOn 2

VoiceIndex: db 0
FrameDone: db 0

 macro MeterBar level
  dup 7-level
   db 0
  edup
  db (level > 0) & #FE
  dup level
   db #FE
  edup
 endm

 align 256
MeterShapes:
 MeterBar 0
 MeterBar 1
 MeterBar 2
 MeterBar 3
 MeterBar 4
 MeterBar 5
 MeterBar 6
 MeterBar 7
 db #00, #FE, #C6, #DE, #CE, #DE, #C6, #FE

Channels:
 dup ChannelCount
  Channel
 edup
PlayerEnd:
