; PSGPlayer for Bitphase TAP export.
; Player core (c) 2018-2025 Jouni Korhonen, from psgpacker.
; https://github.com/jounikor/psgpacker

 device none

 org #8000

BorderColor: db 0
ScreenPresent: db 0
LoopFlag: db 1
ChipCount: db 1
Chip1First: db 0
 jp Main

Main:
 di
 ld sp, #8000
 ld a, (BorderColor)
 and 7
 out (#FE), a
 ld a, (ScreenPresent)
 or a
 jr nz, ScreenReady
 xor a
 ld hl, #4000
 ld de, #4001
 ld bc, #1AFF
 ld (hl), a
 ldir
ScreenReady:
 ei
 ld hl, Callback
 call Player+6
 xor a
 ld (FirstBank), a
 call Player+2
 call Player+4
 xor a
 call SelectAy
 ld a, (ChipCount)
 cp 2
 jr nz, PlayLoop
 call Exchange
 ld a, 1
 ld (ActiveChip), a
 ld a, (Chip1First)
 ld (FirstBank), a
 call Player+2
 call Player+4
 call Exchange
 call PageCurrent
PlayLoop:
 halt
 xor a
 ld (ActiveChip), a
 call SelectAy
 call Player
 call Player+4
 ld a, (ChipCount)
 cp 2
 jr nz, PlayLoop
 call Exchange
 call PageCurrent
 ld a, 1
 ld (ActiveChip), a
 call SelectAy
 call Player
 call Player+4
 call Exchange
 call PageCurrent
 jr PlayLoop

Player:
 jr PlayRegs
 jr StopMusic
 jr NextFrame
 ld (CallbackSmc+1), hl

StopMusic:
 ld a, #FF
StopRestart:
 ld hl, RegBuf+13
 ld (hl), #FF
ClearRegs:
 dec l
 ld (hl), 0
 jr nz, ClearRegs
 ld hl, StorePos
 push hl
 ld hl, (CallbackSmc+1)
 jp (hl)

PlayRegs:
 ld de, #BFFF
 ld bc, #FFFD
 ld hl, RegBuf
 rept 13
  out (c), l
  ld b, d
  outi
  ld b, e
 endr
 out (c), l
 ld b, d
 ld a, (hl)
 ld (hl), e
 cp e
 jr z, EnvelopeSkip
 out (c), a
 ret
EnvelopeSkip:
 cp 0
 ret

NextFrame:
WaitCount:
 ld a, 0
 dec a
PosPtr:
 ld hl, 0
 call m, ReadTag
StorePos:
 ld (WaitCount+1), a
 ld (PosPtr+1), hl
 ret

ReadTag:
RepeatCount:
 ld a, 0
 sub 1
 jr c, ReadByte
 ld (RepeatCount+1), a
 jr nz, ReadByte
ResumePtr:
 ld hl, 0
ReadByte:
 ld a, (hl)
 and a
 jp z, EndOfSong
 ld d, RegBuf>>8
 inc hl
 jp m, TagHigh
 cp #40
 jr nc, TagMid
 dec a
 ret

TagMid:
 and #3F
 cp 32
 jr nc, TagMulti
 cp 16
 jr nc, TagCached
 cp 15
 jr z, TagCallback
 ld e, a
 ldi
 xor a
 ret

TagCallback:
 ld a, (hl)
 ld hl, ReadByte
 push hl
CallbackSmc:
 jp 0

TagMulti:
 add a, -31
 ld (RepeatCount+1), a
 ld b, (hl)
 inc hl
 ld c, (hl)
 inc hl
 ld (ResumePtr+1), hl
 sbc hl, bc
 jr ReadByte

TagCached:
 push hl
 ld h, d
 add a, a
 add a, a
 add a, a
 add a, a
 ld l, a
 call ReadByte
 pop hl
 ret

TagHigh:
 cp #C0
 jr nc, TagRegs
 and #3F
 ld b, a
 ld c, (hl)
 inc hl
 push hl
 sbc hl, bc
 ld a, (hl)
 inc hl
 call TagRegs
 pop hl
 ret

TagRegs:
 ld c, a
 ld b, (hl)
 inc hl
 ld e, 0
 rept 6
  rrca
  jr nc, $+5
  ldi
  db #FE
  inc e
 endr
 ld a, b
 rept 8
  rrca
  jr nc, $+5
  ldi
  db #FE
  inc e
 endr
 xor a
 ret

EndOfSong:
 ld a, (LoopFlag)
 or a
 jr z, HoldLast
 pop hl
 call RestoreLoop
 jp NextFrame
HoldLast:
 xor a
 ret

RestoreLoop:
 ld a, (ActiveChip)
 and 1
 jr z, RestoreRead
 ld hl, LoopChip1
 jr RestoreWait
RestoreRead:
 ld hl, LoopChip0
RestoreWait:
 ld a, (hl)
 ld (WaitCount+1), a
 inc hl
 ld e, (hl)
 inc hl
 ld d, (hl)
 inc hl
 ld (PosPtr+1), de
 ld a, (hl)
 inc hl
 push hl
 call PageBank
 pop hl
 ld a, (hl)
 ld (RepeatCount+1), a
 inc hl
 ld e, (hl)
 inc hl
 ld d, (hl)
 inc hl
 ld (ResumePtr+1), de
 ld de, RegBuf
 ld bc, 13
 ldir
 ld a, #FF
 ld (de), a
 ret

SelectAy:
 ld bc, #FFFD
 push af
 ld a, #FF
 out (c), a
 pop af
 push af
 out (c), a
 or #10
 out (c), a
 pop af
 ret

PageCurrent:
 ld a, (CurrentBank)
 jp PageBank

Exchange:
 ld hl, WaitCount+1
 ld de, ShadowWait
 ld b, 1
 call ExMem
 ld hl, PosPtr+1
 ld de, ShadowPos
 ld b, 2
 call ExMem
 ld hl, RepeatCount+1
 ld de, ShadowRep
 ld b, 1
 call ExMem
 ld hl, ResumePtr+1
 ld de, ShadowResume
 ld b, 2
 call ExMem
 ld hl, SongOrigin+1
 ld de, ShadowOrigin
 ld b, 2
 call ExMem
 ld hl, FirstBank
 ld de, ShadowFirst
 ld b, 1
 call ExMem
 ld hl, CurrentBank
 ld de, ShadowBank
 ld b, 1
 call ExMem
 ld hl, RegBuf
 ld de, ShadowRegs
 ld b, 16
ExMem:
 ld a, (de)
 ld c, a
 ld a, (hl)
 ld (de), a
 ld (hl), c
 inc hl
 inc de
 djnz ExMem
 ret

Callback:
 ld hl, #C000
 cp #FF
 jr nz, CallbackRun
 ld a, (FirstBank)
 call PageBank
 ld (SongOrigin+1), hl
 xor a
CallbackRun:
 and a
 jr nz, CallbackPage
SongOrigin:
 ld hl, 0
 ld a, (FirstBank)
CallbackPage:
 call PageBank
 xor a
 ret

PageBank:
 ld (CurrentBank), a
 push af
 push hl
 push bc
 and 7
 ld c, a
 ld b, 0
 ld hl, BankMap
 add hl, bc
 ld a, (hl)
 or #10
 ld bc, #7FFD
 di
 out (c), a
 ei
 pop bc
 pop hl
 pop af
 ret

BankMap:
 db 0, 1, 3, 4, 6, 7
FirstBank: db 0
CurrentBank: db 0
ActiveChip: db 0
LoopChip0:
 defs 20
LoopChip1:
 defs 20

 defs #8400-$
RegBuf:
 defs 16
ShadowWait: db 0
ShadowPos: dw 0
ShadowRep: db 0
ShadowResume: dw 0
ShadowOrigin: dw 0
ShadowFirst: db 0
ShadowBank: db 0
ShadowRegs: defs 16
