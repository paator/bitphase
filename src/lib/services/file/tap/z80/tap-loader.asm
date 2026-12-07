; Tape loader for a 128K AY player. Machine code starts at PROG+5 (23760).

 device none

Prog equ 23755
RomCls equ #0D6B
RomLoadBytes equ #0556

 org Prog+5

Loader:
 xor a
 ld (23693), a
 call RomCls
 ld hl, BlockTable
NextBlock:
 ld a, (hl)
 inc hl
 cp #FF
 jr z, StartPlayer
 ld e, (hl)
 inc hl
 ld d, (hl)
 inc hl
 ld c, (hl)
 inc hl
 ld b, (hl)
 inc hl
 push hl
 cp #FE
 jr z, LoadRaw
 di
 or #10
 push bc
 ld bc, #7FFD
 out (c), a
 pop bc
 ei
LoadRaw:
 push de
 pop ix
 push bc
 pop de
 ld a, #FF
 scf
 call RomLoadBytes
 pop hl
 jr c, NextBlock
LoadFailed:
 di
 halt
 jr LoadFailed
StartPlayer:
 ld sp, #8000
 jp #8003

BlockTable:
 defs 40, #FF
 db #FF
