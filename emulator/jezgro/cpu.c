// Cortex-M33: Thumb-2, DSP и FPU једноструке тачности.
// Свака наредба се једном разложи у Op, а онда се извршава из те таблице.
#include "jezgro.h"

typedef struct { u16 kod; u8 duz, takt, d, n, m, a; u32 imm, x; } Op;

#define FOPS (FLASHV / 2)
#define ROPS (RAMV / 2)
#define USLOVNIH 32768
static Op ops[FOPS + ROPS + USLOVNIH + 4];
static u32 uslovne_adrese[USLOVNIH + 4];
static u32 uslovnih;
static u32 ram_od = ~0u, ram_do = 0;  // разложене наредбе у RAM-у

#define LOG(X) X(AND) X(BIC) X(ORR) X(ORN) X(EOR)
#define ARI(X) X(ADD) X(ADC) X(SBC) X(SUB) X(RSB)
#define POR(X) X(TST) X(TEQ) X(CMP) X(CMN)
#define UCIT(X) X(LDR) X(LDRB) X(LDRH) X(LDRSB) X(LDRSH)
#define UPIS(X) X(STR) X(STRB) X(STRH)
#define USLOVI(X) X(EQ) X(NE) X(CS) X(CC) X(MI) X(PL) X(VS) X(VC) X(HI) X(LS) X(GE) X(LT) X(GT) X(LE)

enum {
    K_NOVO, K_NEPOZNATO, K_NOP, K_USLOV, K_NASTAVI,
#define X(i) K_##i##_I, K_##i##_R, K_##i##_L, K_##i##_P, K_##i##S_I, K_##i##S_R, K_##i##S_P,
    LOG(X) ARI(X)
#undef X
#define X(i) K_##i##_I, K_##i##_R, K_##i##_P,
    POR(X)
#undef X
    K_MOV_I, K_MOVS_I, K_MOV_R, K_MOVS_R, K_MOV_L, K_MOV_P, K_MOVS_P, K_MVN_R, K_MVNS_R, K_MVN_P, K_MVNS_P,
    K_LSLS_I, K_LSRS_I, K_ASRS_I, K_POM_R, K_POMS_R, K_MOVT, K_MOV_PC, K_ADD_PC,
    K_MUL, K_MULS, K_MLA, K_MLS, K_SDIV, K_UDIV, K_UMULL, K_SMULL, K_UMLAL, K_SMLAL, K_UMAAL,
    K_SMLAXY, K_SMULXY, K_SMLAW, K_SMULW, K_SMLAD, K_SMUAD, K_SMLSD, K_SMUSD, K_SMMLA, K_SMMUL, K_SMMLS, K_USAD, K_SMLALXY, K_SMLALD, K_SMLSLD,
    K_SXTH, K_SXTB, K_UXTH, K_UXTB, K_SXTAH, K_UXTAH, K_SXTAB, K_UXTAB, K_SXTAB16, K_UXTAB16, K_REV, K_REV16, K_REVSH, K_RBIT, K_CLZ, K_SEL,
    K_QADD, K_QDADD, K_QSUB, K_QDSUB, K_PAR, K_PKHBT, K_PKHTB, K_BFI, K_BFC, K_SBFX, K_UBFX, K_SSAT, K_USAT, K_SSAT16, K_USAT16,
#define X(i) K_##i##_AI, K_##i##_AR, K_##i##_PRE, K_##i##_POSLE,
    UCIT(X) UPIS(X)
#undef X
    K_LDRPC_AI, K_LDRPC_AR, K_LDRPC_PRE, K_LDRPC_POSLE,
    K_LDRD, K_STRD, K_LDM, K_STM, K_PUSH, K_POP, K_POPPC, K_LDREX, K_STREX, K_STREXD, K_LDREXD, K_CLREX,
    K_TBB, K_TBH, K_B, K_B_NAZAD, K_BL, K_BX, K_BLX, K_CBZ, K_CBNZ,
#define X(i) K_B##i, K_B##i##_NAZAD,
    USLOVI(X)
#undef X
    K_CPS, K_MRS, K_MSR, K_WFI, K_ISB, K_SVC, K_BKPT, K_TT,
    K_VLDR, K_VSTR, K_VLDM, K_VSTM, K_VMOV_SR, K_VMOV_RS, K_VMOV_2SR, K_VMOV_2RS, K_VMRS, K_VMRS_F, K_VMSR, K_VMOV_I, K_VMOV_S, K_VABS, K_VNEG, K_VSQRT,
    K_VADD, K_VSUB, K_VMUL, K_VNMUL, K_VDIV, K_VMLA, K_VMLS, K_VNMLA, K_VNMLS, K_VFMA, K_VFMS, K_VFNMA, K_VFNMS, K_VCMP, K_VCMP0, K_VCMP_F, K_VCMP0_F,
    K_VCVT_FS, K_VCVT_FU, K_VCVT_SF, K_VCVT_UF, K_VCVT_ZAOKR, K_VRINT, K_VCVT_FX, K_VCVT_XF, K_VCVTB, K_VCVTBH, K_VSEL, K_VMAXNM, K_VMINNM,
    K_BROJ
};

static inline u32 adr_od(const Op* o) {
    const u32 i = (u32)(o - ops);
    return i < FOPS ? FLASH0 + i * 2 : i < FOPS + ROPS ? RAM0 + (i - FOPS) * 2 : uslovne_adrese[i - FOPS - ROPS];
}
static inline u32 mesto_od(u32 a) {
    a &= ~1u;
    if (a - FLASH0 < FLASHV) return (a - FLASH0) >> 1;
    if (a - RAM0 < RAMV) return FOPS + ((a - RAM0) >> 1);
    return ~0u;
}
static u16 h16(u32 a) {
    if (a - FLASH0 < FLASHV) return *(u16*)(flash + (a - FLASH0));
    if (a - RAM0 < RAMV) return *(u16*)(ram + (a - RAM0));
    return 0xDE00;
}

#define ROR(x, n) (((x) >> ((n) & 31)) | ((x) << ((32 - (n)) & 31)))

/** Помак с подацима из наредбе: врста 0 LSL, 1 LSR, 2 ASR, 3 ROR, 4 RRX; к је пренос. */
static u32 pomeri(u32 x, u32 vrsta, u32 n, u32* c) {
    switch (vrsta) {
        case 0: if (!n) return x; if (n > 32) { *c = 0; return 0; } *c = n == 32 ? x & 1 : (x >> (32 - n)) & 1; return n == 32 ? 0 : x << n;
        case 1: if (!n) return x; if (n > 32) { *c = 0; return 0; } *c = (x >> (n - 1)) & 1; return n == 32 ? 0 : x >> n;
        case 2: if (!n) return x; if (n >= 32) { *c = x >> 31; return (u32)((i32)x >> 31); } *c = (x >> (n - 1)) & 1; return (u32)((i32)x >> n);
        case 3: if (!n) return x; { const u32 r = ROR(x, n); *c = r >> 31; return r; }
        default: { const u32 r = (*c << 31) | (x >> 1); *c = x & 1; return r; }
    }
}

// ---- разлагање ----

static u32 prosiri(u32 i12, u8* prenos) {  // константе Thumb-2
    const u32 b = i12 & 0xFF;
    *prenos = 0;
    if (!(i12 & 0xC00)) {
        switch (i12 >> 8 & 3) {
            case 0: return b;
            case 1: return b << 16 | b;
            case 2: return b << 24 | b << 8;
            default: return b * 0x01010101u;
        }
    }
    const u32 n = i12 >> 7, r = ROR((0x80 | (i12 & 0x7F)), n);
    *prenos = 1 + (r >> 31);
    return r;
}

static void granaj(Op* o, u32 pc, u32 cilj, int uslov) {
    const u32 mesto = mesto_od(cilj);
    const int nazad = cilj <= pc;
    o->imm = mesto == ~0u ? FOPS + ROPS + USLOVNIH : mesto;
    o->x = cilj;
    o->kod = uslov < 0 ? (nazad ? K_B_NAZAD : K_B) : (u16)(K_BEQ + uslov * 2 + nazad);
}

static void razlozi16(Op* o, u32 pc, u32 h, int uIT) {
    const u32 a3 = h & 7, b3 = h >> 3 & 7, c3 = h >> 6 & 7, i5 = h >> 6 & 31, i8_ = h & 0xFF, r8 = h >> 8 & 7;
#define SS(ime) (uIT ? K_##ime : K_##ime##S)
#define SV(ime, v) (uIT ? K_##ime##_##v : K_##ime##S_##v)
    o->d = (u8)a3; o->n = (u8)b3; o->m = (u8)c3; o->a = 0;
    switch (h >> 11) {
        case 0: o->m = (u8)b3; if (!i5) { o->kod = SV(MOV, R); return; } o->a = (u8)i5; o->kod = uIT ? K_MOV_L : K_LSLS_I; return;
        case 1: o->m = (u8)b3; o->imm = i5 ? i5 : 32; o->a = 1; o->kod = uIT ? K_MOV_P : (i5 ? K_LSRS_I : K_MOVS_P); return;
        case 2: o->m = (u8)b3; o->imm = i5 ? i5 : 32; o->a = 2; o->kod = uIT ? K_MOV_P : (i5 ? K_ASRS_I : K_MOVS_P); return;
        case 3: o->imm = c3; o->kod = (h & 0x400) ? ((h & 0x200) ? SV(SUB, I) : SV(ADD, I)) : ((h & 0x200) ? SV(SUB, R) : SV(ADD, R)); return;
        case 4: o->d = (u8)r8; o->imm = i8_; o->kod = SV(MOV, I); return;
        case 5: o->n = (u8)r8; o->imm = i8_; o->kod = K_CMP_I; return;
        case 6: o->d = o->n = (u8)r8; o->imm = i8_; o->kod = SV(ADD, I); return;
        case 7: o->d = o->n = (u8)r8; o->imm = i8_; o->kod = SV(SUB, I); return;
        case 8:
            if (!(h & 0x400)) {
                o->n = (u8)a3; o->m = (u8)b3;
                switch (h >> 6 & 15) {
                    case 0: o->kod = SV(AND, R); return;
                    case 1: o->kod = SV(EOR, R); return;
                    case 2: case 3: case 4: case 7: { const u32 v = h >> 6 & 15; o->a = v == 7 ? 3 : (u8)(v - 2); o->kod = uIT ? K_POM_R : K_POMS_R; return; }
                    case 5: o->kod = SV(ADC, R); return;
                    case 6: o->kod = SV(SBC, R); return;
                    case 8: o->kod = K_TST_R; return;
                    case 9: o->n = (u8)b3; o->imm = 0; o->kod = SV(RSB, I); return;
                    case 10: o->kod = K_CMP_R; return;
                    case 11: o->kod = K_CMN_R; return;
                    case 12: o->kod = SV(ORR, R); return;
                    case 13: o->kod = uIT ? K_MUL : K_MULS; return;
                    case 14: o->kod = SV(BIC, R); return;
                    default: o->kod = SV(MVN, R); return;
                }
            } else {
                const u32 rm = h >> 3 & 15, rd = (h & 7) | (h >> 4 & 8);
                o->d = o->n = (u8)rd; o->m = (u8)rm;
                switch (h >> 8 & 3) {
                    case 0:
                        if (rm == 15) { o->kod = K_ADD_I; o->imm = pc + 4; if (rd == 15) o->kod = K_NEPOZNATO; return; }
                        o->kod = rd == 15 ? K_ADD_PC : K_ADD_R; o->imm = pc + 4; o->takt = rd == 15 ? 3 : 1; return;
                    case 1: o->kod = K_CMP_R; return;
                    case 2:
                        if (rm == 15) { o->kod = K_MOV_I; o->imm = pc + 4; return; }
                        o->kod = rd == 15 ? K_MOV_PC : K_MOV_R; o->takt = rd == 15 ? 3 : 1; return;
                    default: o->kod = (h & 0x80) ? K_BLX : K_BX; o->x = (pc + 2) | 1; o->takt = 3; return;
                }
            }
        case 9: {  // LDR из табеле константи
            const u32 ad = ((pc + 4) & ~3u) + i8_ * 4;
            o->d = (u8)r8; o->takt = 2;
            if (ad - FLASH0 < FLASHV) { o->kod = K_MOV_I; o->imm = *(u32*)(flash + (ad - FLASH0)); }
            else { o->kod = K_NEPOZNATO; if (ad - RAM0 < RAMV) { o->kod = K_MOV_I; o->imm = *(u32*)(ram + (ad - RAM0)); } }
            return;
        }
        case 10: case 11: {
            static const u16 k[8] = {K_STR_AR, K_STRH_AR, K_STRB_AR, K_LDRSB_AR, K_LDR_AR, K_LDRH_AR, K_LDRB_AR, K_LDRSH_AR};
            const u32 v = h >> 9 & 7;
            o->kod = k[v]; o->takt = v < 3 ? 1 : 2; return;
        }
        case 12: o->imm = i5 * 4; o->kod = K_STR_AI; return;
        case 13: o->imm = i5 * 4; o->kod = K_LDR_AI; o->takt = 2; return;
        case 14: o->imm = i5; o->kod = K_STRB_AI; return;
        case 15: o->imm = i5; o->kod = K_LDRB_AI; o->takt = 2; return;
        case 16: o->imm = i5 * 2; o->kod = K_STRH_AI; return;
        case 17: o->imm = i5 * 2; o->kod = K_LDRH_AI; o->takt = 2; return;
        case 18: o->d = (u8)r8; o->n = 13; o->imm = i8_ * 4; o->kod = K_STR_AI; return;
        case 19: o->d = (u8)r8; o->n = 13; o->imm = i8_ * 4; o->kod = K_LDR_AI; o->takt = 2; return;
        case 20: o->d = (u8)r8; o->kod = K_MOV_I; o->imm = ((pc + 4) & ~3u) + i8_ * 4; return;
        case 21: o->d = (u8)r8; o->n = 13; o->imm = i8_ * 4; o->kod = K_ADD_I; return;
        case 22: case 23:
            switch (h >> 8 & 15) {
                case 0: o->d = o->n = 13; o->imm = (h & 0x7F) * 4; o->kod = (h & 0x80) ? K_SUB_I : K_ADD_I; return;
                case 1: case 3: case 9: case 11: {
                    const u32 cilj = pc + 4 + ((h >> 3 & 31) << 1 | (h >> 9 & 1) << 6);
                    o->n = (u8)a3; o->imm = mesto_od(cilj); o->kod = (h & 0x800) ? K_CBNZ : K_CBZ; return;
                }
                case 2: { static const u16 k[4] = {K_SXTH, K_SXTB, K_UXTH, K_UXTB}; o->m = (u8)b3; o->a = 0; o->kod = k[h >> 6 & 3]; return; }
                case 4: case 5: o->imm = i8_ | (h & 0x100) << 6; o->kod = K_PUSH; o->takt = (u8)(1 + __builtin_popcount(o->imm)); return;
                case 12: case 13: o->imm = i8_; o->kod = (h & 0x100) ? K_POPPC : K_POP; o->takt = (u8)(((h & 0x100) ? 4 : 1) + __builtin_popcount(i8_)); return;
                case 6: if ((h & 0xE8) == 0x60) { o->kod = K_CPS; o->a = (u8)(h & 0x13); return; } break;
                case 10: { static const u16 k[4] = {K_REV, K_REV16, K_NEPOZNATO, K_REVSH}; o->m = (u8)b3; o->kod = k[h >> 6 & 3]; return; }
                case 14: o->kod = K_BKPT; o->imm = i8_; return;
                case 15: o->kod = (h & 0xFF) == 0x30 ? K_WFI : K_NOP; return;  // WFE: чекање у петљи
            }
            o->kod = K_NEPOZNATO; return;
        case 24: o->n = (u8)r8; o->imm = i8_; o->a = 1; o->kod = K_STM; o->takt = (u8)(1 + __builtin_popcount(i8_)); return;
        case 25: o->n = (u8)r8; o->imm = i8_; o->a = !(i8_ >> r8 & 1); o->kod = K_LDM; o->takt = (u8)(1 + __builtin_popcount(i8_)); return;
        case 26: case 27: {
            const u32 u = h >> 8 & 15;
            if (u == 14) { o->kod = K_NEPOZNATO; return; }
            if (u == 15) { o->kod = K_SVC; o->imm = i8_; return; }
            granaj(o, pc, pc + 4 + (u32)((i32)(i8)i8_ * 2), (int)u); return;
        }
        case 28: granaj(o, pc, pc + 4 + (u32)((i32)(h << 21) >> 20), -1); o->takt = 2; return;
    }
    o->kod = K_NEPOZNATO;
}

/** Рачунске наредбе: op из битова 8 до 5, облик 0 константа, 1 регистар. */
static void racunska(Op* o, u32 op, int s, u32 rn, u32 rd, int oblik, u32 vrsta, u32 n) {
    // oblik: 0 константа, 1 регистар, 2 LSL, 3 остали помаци
    int v = 0;
    if (oblik) {
        if (vrsta == 0) v = n ? 2 : 1;
        else { v = 3; if (!n) { if (vrsta == 3) vrsta = 4; else n = 32; } }
        o->a = v == 2 ? (u8)n : (u8)vrsta;
        o->imm = n;
    }
    const int vs = v == 0 ? 0 : v == 1 ? 1 : 2;
    if (v == 2 && s) o->a = 0;
#define GRUPA(i) o->kod = (u16)(s ? K_##i##S_I + vs : K_##i##_I + v)
#define POREDI(i) o->kod = (u16)(K_##i##_I + vs), o->a = v == 2 ? 0 : o->a
    switch (op) {
        case 0: if (rd == 15 && s) POREDI(TST); else GRUPA(AND); return;
        case 1: GRUPA(BIC); return;
        case 2:
            if (rn == 15) {
                if (v == 0) o->kod = s ? K_MOVS_I : K_MOV_I;
                else if (v == 1) o->kod = s ? K_MOVS_R : K_MOV_R;
                else if (v == 2) o->kod = s ? K_LSLS_I : K_MOV_L, o->a = (u8)n;
                else o->kod = s ? K_MOVS_P : K_MOV_P;
                return;
            }
            GRUPA(ORR); return;
        case 3:
            if (rn == 15) {
                if (v == 0) { o->imm = ~o->imm; o->kod = s ? K_MOVS_I : K_MOV_I; }
                else if (v == 1) o->kod = s ? K_MVNS_R : K_MVN_R;
                else { if (v == 2) o->a = 0; o->kod = s ? K_MVNS_P : K_MVN_P; }
                return;
            }
            GRUPA(ORN); return;
        case 4: if (rd == 15 && s) POREDI(TEQ); else GRUPA(EOR); return;
        case 8: if (rd == 15 && s) POREDI(CMN); else GRUPA(ADD); return;
        case 10: GRUPA(ADC); return;
        case 11: GRUPA(SBC); return;
        case 13: if (rd == 15 && s) POREDI(CMP); else GRUPA(SUB); return;
        case 14: GRUPA(RSB); return;
    }
    o->kod = K_NEPOZNATO;
}

static void razlozi_fpu(Op* o, u32 h, u32 k) {
    const u32 Vd = (k >> 12 & 15) << 1 | (h >> 6 & 1), Vn = (h & 15) << 1 | (k >> 7 & 1), Vm = (k & 15) << 1 | (k >> 5 & 1);
    const u32 rt = k >> 12 & 15;
    const int dupla = k >> 8 & 1;
    o->kod = K_NEPOZNATO;
    o->d = (u8)Vd; o->n = (u8)Vn; o->m = (u8)Vm;
    if ((h & 0xFFE0) == 0xEC40) {  // два обична регистра и пар S (или један D)
        o->n = (u8)rt; o->a = (u8)(h & 15);
        o->m = dupla ? (u8)((k & 15) << 1) : (u8)Vm;
        o->kod = (h & 0x10) ? K_VMOV_2RS : K_VMOV_2SR;
        return;
    }
    if ((h & 0xFE00) == 0xEC00) {
        const u32 imm = (k & 0xFF) * 4;
        const int P = h >> 8 & 1, U = h >> 7 & 1, W = h >> 5 & 1, L = h >> 4 & 1;
        o->n = h & 15;
        o->d = dupla ? (u8)((k >> 12 & 15) << 1) : (u8)Vd;
        if (P && !W) {
            o->imm = U ? imm : 0u - imm; o->m = (u8)(1 + dupla); o->takt = 2;
            if (o->n == 15) o->x = 1;  // релативно на PC, решава се у razlozi32
            o->kod = L ? K_VLDR : K_VSTR;
            return;
        }
        if (!P && !U) { o->kod = K_NOP; return; }  // VLSTM, VLLDM
        o->m = dupla ? (u8)(k & 0xFE) : (u8)(k & 0xFF); o->imm = imm; o->a = (u8)(W | (U ? 0 : 2));
        o->takt = (u8)(1 + o->m);
        o->kod = L ? K_VLDM : K_VSTM;
        return;
    }
    if ((h & 0xFF00) == 0xFE00) {
        if (dupla) return;
        if ((h & 0x80) == 0) { o->a = (u8)(h >> 4 & 3); o->kod = K_VSEL; return; }
        if ((h & 0xB0) == 0x80) { o->kod = (k & 0x40) ? K_VMINNM : K_VMAXNM; return; }
        if ((h & 0xBC) == 0xB8) { o->a = (u8)(h & 3); o->kod = K_VRINT; return; }
        if ((h & 0xBC) == 0xBC) { o->a = (u8)((h & 3) | (k >> 5 & 4)); o->kod = K_VCVT_ZAOKR; return; }
        return;
    }
    if (k & 0x10) {
        o->d = (u8)rt;
        if (dupla) { o->n = (u8)(((h & 15) << 1) | (h >> 5 & 1)); o->kod = (h & 0x10) ? K_VMOV_RS : K_VMOV_SR; return; }
        if ((h & 0xFFE0) == 0xEE00) { o->kod = (h & 0x10) ? K_VMOV_RS : K_VMOV_SR; return; }
        if (h == 0xEEF1) { o->kod = rt == 15 ? K_VMRS_F : K_VMRS; return; }
        if (h == 0xEEE1) { o->kod = K_VMSR; return; }
        if ((h & 0xFFF0) == 0xEEF0) { o->kod = K_MOV_I; o->imm = (h & 15) == 7 ? 0x10110021 : (h & 15) == 6 ? 0x11000011 : 0; return; }  // MVFR0, MVFR1
        return;
    }
    if (dupla) return;
    const int op = k >> 6 & 1;
    switch ((h >> 5 & 4) | (h >> 4 & 3)) {
        case 0: o->kod = op ? K_VMLS : K_VMLA; o->takt = 3; return;
        case 1: o->kod = op ? K_VNMLA : K_VNMLS; o->takt = 3; return;
        case 2: o->kod = op ? K_VNMUL : K_VMUL; return;
        case 3: o->kod = op ? K_VSUB : K_VADD; return;
        case 4: o->kod = K_VDIV; o->takt = 14; return;
        case 5: o->kod = op ? K_VFNMA : K_VFNMS; o->takt = 3; return;
        case 6: o->kod = op ? K_VFMS : K_VFMA; o->takt = 3; return;
    }
    if (!op) {
        const u32 i = (h & 15) << 4 | (k & 15), b = i >> 6 & 1;
        o->imm = (i & 0x80) << 24 | (b ? 0x3E000000u : 0x40000000u) | (i & 0x3F) << 19;
        o->kod = K_VMOV_I; return;
    }
    const int t = k >> 7 & 1;
    switch (h & 15) {
        case 0: o->kod = t ? K_VABS : K_VMOV_S; return;
        case 1: o->kod = t ? K_VSQRT : K_VNEG; o->takt = t ? 14 : 1; return;
        case 2: o->kod = K_VCVTB; o->a = (u8)t; return;
        case 3: o->kod = K_VCVTBH; o->a = (u8)t; return;
        case 4: o->kod = K_VCMP; return;
        case 5: o->kod = K_VCMP0; return;
        case 6: o->kod = K_VRINT; o->a = t ? 4 : 1; return;
        case 7: if (!t) { o->kod = K_VRINT; o->a = 1; } return;
        case 8: o->kod = t ? K_VCVT_SF : K_VCVT_UF; return;
        case 10: case 11: case 14: case 15: {
            const u32 vel = t ? 32 : 16, i = (k & 15) << 1 | (k >> 5 & 1);
            o->imm = vel - i; o->a = (u8)((h & 1) | (t ? 2 : 0)); o->kod = (h & 4) ? K_VCVT_FX : K_VCVT_XF; return;
        }
        case 12: if (t) o->kod = K_VCVT_FU; else { o->kod = K_VCVT_ZAOKR; o->a = 1; } return;
        case 13: if (t) o->kod = K_VCVT_FS; else { o->kod = K_VCVT_ZAOKR; o->a = 1 | 4; } return;
    }
}

static void razlozi32(Op* o, u32 pc, u32 h, u32 k) {
    const u32 rn = h & 15, rd = k >> 8 & 15, rt = k >> 12 & 15, rm = k & 15, op2 = h >> 4 & 0x7F;
    const u32 i12 = (h >> 10 & 1) << 11 | (k >> 12 & 7) << 8 | (k & 0xFF);
    o->d = (u8)rd; o->n = (u8)rn; o->m = (u8)rm; o->a = 0; o->imm = 0;
    o->kod = K_NEPOZNATO;
    switch (h >> 11 & 3) {
        case 1:
            if (op2 & 0x40) { if ((k & 0xE00) == 0xA00) goto fpu; return; }
            if ((op2 & 0x64) == 0) {
                if (h == 0xE97F) { o->kod = K_NOP; return; }
                const int W = h >> 5 & 1, L = h >> 4 & 1;
                o->imm = k; o->takt = (u8)(1 + __builtin_popcount(k));
                if ((h >> 7 & 3) == 1) o->a = 0; else if ((h >> 7 & 3) == 2) o->a = 2; else return;
                o->a |= (u8)W;
                if (L && (k >> rn & 1)) o->a &= 2;
                o->kod = L ? K_LDM : K_STM;
                return;
            }
            if ((op2 & 0x64) == 4) {
                if (h & 0x120) {  // LDRD, STRD
                    o->d = (u8)rt; o->m = (u8)rd; o->imm = (k & 0xFF) * 4; o->takt = 3;
                    if (!(h & 0x80)) o->imm = 0u - o->imm;
                    o->a = (u8)((h >> 5 & 1) | ((h & 0x100) ? 0 : 2));
                    if (rn == 15) { o->x = 1; o->imm += (pc + 4) & ~3u; }
                    o->kod = (h & 0x10) ? K_LDRD : K_STRD;
                    return;
                }
                const u32 v = k >> 4 & 15;
                switch (h & 0xFFF0) {
                    case 0xE840: if (rt == 15) { o->kod = K_TT; return; } o->m = (u8)rt; o->imm = (k & 0xFF) * 4; o->a = 4; o->kod = K_STREX; return;
                    case 0xE850: o->d = (u8)rt; o->imm = (k & 0xFF) * 4; o->a = 4; o->kod = K_LDREX; o->takt = 2; return;
                    case 0xE8C0:
                        o->d = (u8)rm; o->m = (u8)rt;
                        if (v == 7) { o->a = (u8)rd; o->kod = K_STREXD; return; }
                        if (v >= 8 && v <= 10) { o->d = (u8)rt; o->kod = v == 8 ? K_STRB_AI : v == 9 ? K_STRH_AI : K_STR_AI; return; }
                        if ((v & 3) < 3) { o->a = (u8)(1 << (v & 3)); o->kod = K_STREX; }
                        return;
                    case 0xE8D0:
                        if (v < 2) { o->kod = v ? K_TBH : K_TBB; o->x = pc + 4; o->takt = 4; return; }
                        o->d = (u8)rt; o->takt = 2;
                        if (v == 7) { o->m = (u8)rd; o->kod = K_LDREXD; return; }
                        if (v >= 8 && v <= 10) { o->kod = v == 8 ? K_LDRB_AI : v == 9 ? K_LDRH_AI : K_LDR_AI; return; }
                        if ((v & 3) < 3) { o->a = (u8)(1 << (v & 3)); o->kod = K_LDREX; }
                        return;
                }
                return;
            }
            {
                const u32 op = h >> 5 & 15, n = (k >> 12 & 7) << 2 | (k >> 6 & 3), vrsta = k >> 4 & 3;
                if (op == 6) { o->kod = (k & 0x20) ? K_PKHTB : K_PKHBT; o->imm = n ? n : (k & 0x20) ? 32 : 0; return; }
                racunska(o, op, h >> 4 & 1, rn, rd, 1, vrsta, n);
                return;
            }
        case 2:
            if (k & 0x8000) {
                const u32 s = h >> 10 & 1, j1 = k >> 13 & 1, j2 = k >> 11 & 1;
                if (k & 0x1000) {
                    const u32 i1 = !(j1 ^ s), i2 = !(j2 ^ s);
                    const u32 pom = (0u - s) << 24 | i1 << 23 | i2 << 22 | (h & 0x3FF) << 12 | (k & 0x7FF) << 1, cilj = pc + 4 + pom;
                    if (k & 0x4000) { o->kod = K_BL; o->imm = mesto_od(cilj); if (o->imm == ~0u) o->imm = FOPS + ROPS + USLOVNIH; o->x = (pc + 4) | 1; o->takt = 3; return; }
                    granaj(o, pc, cilj, -1); o->takt = 2; return;
                }
                if (k & 0x4000) return;
                if ((h & 0x380) != 0x380) {
                    const u32 pom = (0u - s) << 20 | j2 << 19 | j1 << 18 | (h & 0x3F) << 12 | (k & 0x7FF) << 1;
                    granaj(o, pc, pc + 4 + pom, h >> 6 & 15); return;
                }
                if ((h & 0xFFE0) == 0xF380) { o->kod = K_MSR; o->imm = k & 0xFF; o->a = (u8)(k >> 10 & 3); return; }
                if ((h & 0xFFE0) == 0xF3E0) { o->kod = K_MRS; o->imm = k & 0xFF; return; }
                if (h == 0xF3AF) { o->kod = (k & 0xFF) == 3 ? K_WFI : K_NOP; return; }
                if (h == 0xF3BF) { o->kod = (k >> 4 & 15) == 6 ? K_ISB : (k >> 4 & 15) == 2 ? K_CLREX : K_NOP; o->takt = 3; return; }
                return;
            }
            if (!(h & 0x200)) { o->imm = prosiri(i12, &o->a); racunska(o, h >> 5 & 15, h >> 4 & 1, rn, rd, 0, 0, 0); return; }
            {
                const u32 lsb = (k >> 12 & 7) << 2 | (k >> 6 & 3), sir = k & 31;
                switch (h >> 4 & 31) {
                    case 0: if (rn == 15) { o->kod = K_MOV_I; o->imm = ((pc + 4) & ~3u) + i12; } else { o->kod = K_ADD_I; o->imm = i12; } return;
                    case 10: if (rn == 15) { o->kod = K_MOV_I; o->imm = ((pc + 4) & ~3u) - i12; } else { o->kod = K_SUB_I; o->imm = i12; } return;
                    case 4: o->kod = K_MOV_I; o->imm = rn << 12 | i12; return;
                    case 12: o->kod = K_MOVT; o->imm = rn << 28 | i12 << 16; return;
                    case 16: case 18: o->m = (u8)(sir + 1); o->a = (u8)lsb; o->x = h >> 5 & 1; o->kod = (h & 0x20) && !lsb ? K_SSAT16 : K_SSAT; return;
                    case 24: case 26: o->m = (u8)sir; o->a = (u8)lsb; o->x = h >> 5 & 1; o->kod = (h & 0x20) && !lsb ? K_USAT16 : K_USAT; return;
                    case 20: o->a = (u8)lsb; o->m = (u8)(sir + 1); o->kod = K_SBFX; return;
                    case 28: o->a = (u8)lsb; o->imm = sir == 31 ? ~0u : (2u << sir) - 1; o->kod = K_UBFX; return;
                    case 22: o->a = (u8)lsb; o->imm = (sir - lsb == 31 ? ~0u : (2u << (sir - lsb)) - 1) << lsb; o->kod = rn == 15 ? K_BFC : K_BFI; return;
                }
                return;
            }
        case 3:
            if (op2 & 0x40) { if ((k & 0xE00) == 0xA00) goto fpu; return; }
            if (!(op2 & 0x20)) {  // један податак из меморије
                const u32 vel = h >> 5 & 3;
                const int L = h >> 4 & 1, znak = h >> 8 & 1;
                static const u16 ucit[8] = {K_LDRB_AI, K_LDRH_AI, K_LDR_AI, 0, K_LDRSB_AI, K_LDRSH_AI, 0, 0}, upis[4] = {K_STRB_AI, K_STRH_AI, K_STR_AI, 0};
                u32 kod = L ? ucit[vel + (u32)znak * 4] : znak ? 0 : upis[vel];
                if (!kod) return;
                o->d = (u8)rt; o->takt = L ? 2 : 1;
                if (L && rt == 15) { if (vel != 2) { o->kod = K_NOP; return; } kod = K_LDRPC_AI; o->takt = 5; }
                if (L && rn == 15) {
                    const u32 ad = ((pc + 4) & ~3u) + ((h & 0x80) ? k & 0xFFF : 0u - (k & 0xFFF));
                    if (kod == K_LDRPC_AI) { o->n = 16; o->imm = ad; o->kod = K_LDRPC_AI; o->x = 1; return; }
                    const u8* p = ad - FLASH0 < FLASHV ? flash + (ad - FLASH0) : ad - RAM0 < RAMV ? ram + (ad - RAM0) : 0;
                    if (!p) return;
                    o->kod = K_MOV_I;
                    o->imm = kod == K_LDR_AI ? *(u32*)p : kod == K_LDRH_AI ? *(u16*)p : kod == K_LDRB_AI ? *p : kod == K_LDRSH_AI ? (u32)(i32)*(i16*)p : (u32)(i32)*(i8*)p;
                    return;
                }
                if (rn == 15) return;
                if (h & 0x80) { o->imm = k & 0xFFF; o->kod = (u16)kod; return; }
                if (k & 0x800) {
                    const int P = k >> 10 & 1, U = k >> 9 & 1, W = k >> 8 & 1;
                    o->imm = U ? k & 0xFF : 0u - (k & 0xFF);
                    o->kod = (u16)(!W || (P && U && W && 0) ? kod : P ? kod + 2 : kod + 3);
                    if (P && !W) o->kod = (u16)kod;
                    return;
                }
                if (k & 0x7C0) return;
                o->a = k >> 4 & 3; o->kod = (u16)(kod + 1);
                return;
            }
            if ((op2 & 0x70) == 0x20) {
                const u32 op1 = h >> 4 & 15, o2 = k >> 4 & 15;
                if (rt != 15) return;
                if (!(op1 & 8)) {
                    if (o2 == 0) { o->a = op1 >> 1; o->kod = (op1 & 1) ? K_POMS_R : K_POM_R; return; }
                    if (o2 & 8) {
                        static const u16 sam[6] = {K_SXTH, K_UXTH, K_SXTAB16, K_UXTAB16, K_SXTB, K_UXTB}, sab[6] = {K_SXTAH, K_UXTAH, K_SXTAB16, K_UXTAB16, K_SXTAB, K_UXTAB};
                        if (op1 > 5) return;
                        o->a = (u8)((o2 & 3) * 8); o->x = rn == 15; o->kod = rn == 15 ? sam[op1] : sab[op1];
                        return;
                    }
                    return;
                }
                if (!(o2 & 8)) { if ((o2 & 3) == 3) return; o->a = (u8)(op1 & 7); o->imm = o2; o->kod = K_PAR; return; }
                switch ((op1 & 3) << 2 | (o2 & 3)) {
                    case 0: o->kod = K_QADD; return;
                    case 1: o->kod = K_QDADD; return;
                    case 2: o->kod = K_QSUB; return;
                    case 3: o->kod = K_QDSUB; return;
                    case 4: o->kod = K_REV; return;
                    case 5: o->kod = K_REV16; return;
                    case 6: o->kod = K_RBIT; return;
                    case 7: o->kod = K_REVSH; return;
                    case 8: o->kod = K_SEL; return;
                    case 12: o->kod = K_CLZ; return;
                }
                return;
            }
            if ((op2 & 0x78) == 0x30) {
                const u32 v = k >> 4 & 3;
                o->a = (u8)rt; o->imm = v;
                switch (h >> 4 & 7) {
                    case 0: o->kod = v == 1 ? K_MLS : rt == 15 ? K_MUL : K_MLA; return;
                    case 1: o->kod = rt == 15 ? K_SMULXY : K_SMLAXY; return;
                    case 2: o->kod = rt == 15 ? K_SMUAD : K_SMLAD; return;
                    case 3: o->kod = rt == 15 ? K_SMULW : K_SMLAW; return;
                    case 4: o->kod = rt == 15 ? K_SMUSD : K_SMLSD; return;
                    case 5: o->kod = rt == 15 ? K_SMMUL : K_SMMLA; return;
                    case 6: o->kod = K_SMMLS; return;
                    case 7: o->kod = K_USAD; return;
                }
                return;
            }
            {
                const u32 v = k >> 4 & 15;
                o->a = (u8)rt; o->imm = v;  // a = RdLo, d = RdHi
                switch (h >> 4 & 7) {
                    case 0: o->kod = K_SMULL; return;
                    case 1: o->kod = K_SDIV; o->takt = 6; return;
                    case 2: o->kod = K_UMULL; return;
                    case 3: o->kod = K_UDIV; o->takt = 6; return;
                    case 4: o->kod = v == 0 ? K_SMLAL : (v & 12) == 8 ? K_SMLALXY : K_SMLALD; return;
                    case 5: o->kod = K_SMLSLD; return;
                    case 6: o->kod = v == 6 ? K_UMAAL : K_UMLAL; return;
                }
                return;
            }
    }
    return;
fpu:
    razlozi_fpu(o, h, k);
    if ((o->kod == K_VLDR || o->kod == K_VSTR) && o->x == 1) o->imm += (pc + 4) & ~3u;
}

static int dugacka(u32 h) { return (h & 0xE000) == 0xE000 && (h & 0x1800); }

static void razlozi(Op* o, u32 pc, int uIT) {
    const u32 h = h16(pc);
    o->takt = 1; o->a = o->d = o->n = o->m = 0; o->imm = o->x = 0;
    if (dugacka(h)) { o->duz = 2; razlozi32(o, pc, h, h16(pc + 2)); } else { o->duz = 1; razlozi16(o, pc, h, uIT); }
}

static void isprazni(u32 od, u32 do_) { for (u32 i = od; i < do_; i++) ops[i].kod = K_NOVO; }
static void isprazni_sve(void) {
    isprazni(0, FOPS + ROPS + USLOVNIH + 4);
    ops[FOPS + ROPS + USLOVNIH].kod = K_NEPOZNATO;
    ops[FOPS + ROPS + USLOVNIH].duz = 1;
    uslovnih = 0; ram_od = ~0u; ram_do = 0;
}

/** Разлаже наредбу на датом месту, а за IT и све наредбе које од ње зависе. */
static void razlozi_mesto(Op* o) {
    const u32 pc = adr_od(o), h = h16(pc);
    if (pc >= RAM0) { const u32 i = (u32)(o - ops); if (i < ram_od) ram_od = i; if (i + 12 > ram_do) ram_do = i + 12; }
    if ((h & 0xFF00) != 0xBF00 || !(h & 15)) {
        razlozi(o, pc, 0);
        // VCMP и VMRS APSR_nzcv, FPSCR скоро увек иду заједно
        if ((o->kod == K_VCMP || o->kod == K_VCMP0) && h16(pc + 4) == 0xEEF1 && h16(pc + 6) == 0xFA10) { o->kod = (u16)(o->kod + 2); o->duz = 4; }
        return;
    }
    if (uslovnih + 16 > USLOVNIH) isprazni_sve();
    o->kod = K_NOP; o->duz = 1; o->takt = 1;
    const u32 uslov = h >> 4 & 15, maska = h & 15;
    const int broj = 4 - __builtin_ctz(maska);
    u32 a = pc + 2;
    for (int i = 0; i < broj; i++) {
        const u32 u = i == 0 ? uslov : (uslov & 14) | (maska >> (4 - i) & 1);
        Op* t = ops + mesto_od(a);
        const int duz = dugacka(h16(a)) ? 2 : 1;
        if (u >= 14) razlozi(t, a, 1);
        else {
            const u32 mesto = uslovnih;
            uslovnih += (u32)duz + 1;
            Op* unutra = ops + FOPS + ROPS + mesto;
            uslovne_adrese[mesto] = a;
            razlozi(unutra, a, 1);
            Op* posle = unutra + duz;
            posle->kod = K_NASTAVI; posle->imm = (u32)(t - ops) + (u32)duz; posle->takt = 0; uslovne_adrese[mesto + (u32)duz] = a + (u32)duz * 2;
            t->kod = K_USLOV; t->a = (u8)u; t->duz = (u8)duz; t->takt = 1; t->imm = FOPS + ROPS + mesto;
        }
        a += (u32)duz * 2;
    }
}

// ---- рачунање ----

static float fma32(float a, float b, float c) {
    // Производ је тачан у double. Збир се заокружује „на непаран“, па коначно заокруживање испадне као код праве FMA.
    const double p = (double)a * b, s = p + c;
    const double bb = s - p, e = (p - (s - bb)) + ((double)c - bb);
    if (e != 0 && s == s) {
        union { double d; u64 u; } x = {s};
        if (!(x.u & 1) && (x.u & 0x7FF0000000000000ull) != 0x7FF0000000000000ull) x.u += (e > 0) == (s > 0) ? 1 : -1;
        return (float)x.d;
    }
    return (float)s;
}
static u32 zaokruzi_u_int(float f, u32 a) {  // a: 0 A, 1 N, 2 P, 3 M; +4 са знаком
    float r;
    switch (a & 3) {
        case 0: r = __builtin_truncf(f); if (__builtin_fabsf(f - r) >= 0.5f) r += f < 0 ? -1 : 1; break;
        case 1: r = __builtin_rintf(f); break;
        case 2: r = __builtin_ceilf(f); break;
        default: r = __builtin_floorf(f);
    }
    return (a & 4) ? (u32)__builtin_wasm_trunc_saturate_s_i32_f32(r) : __builtin_wasm_trunc_saturate_u_i32_f32(r);
}
static float zaokruzi(float f, u32 a) {
    float r;
    switch (a) {
        case 0: r = __builtin_truncf(f); if (__builtin_fabsf(f - r) >= 0.5f) r += f < 0 ? -1 : 1; return __builtin_copysignf(r, f);
        case 1: return __builtin_rintf(f);
        case 2: return __builtin_ceilf(f);
        case 3: return __builtin_floorf(f);
        default: return __builtin_truncf(f);
    }
}
static u32 uporedi(float a, float b) { return a == b ? 0x60000000u : a < b ? 0x80000000u : a > b ? 0x20000000u : 0x30000000u; }
static float iz_polovine(u32 h) {
    const u32 z = (h & 0x8000) << 16, e = h >> 10 & 31, m = h & 0x3FF;
    union { u32 u; float f; } x;
    if (e == 31) x.u = z | 0x7F800000 | m << 13;
    else if (e) x.u = z | (e + 112) << 23 | m << 13;
    else { x.f = (float)m * 5.9604644775390625e-8f; x.u |= z; }
    return x.f;
}
static u32 u_polovinu(float f) {
    union { float f; u32 u; } x = {f};
    const u32 z = x.u >> 16 & 0x8000, a = x.u & 0x7FFFFFFF;
    if (a > 0x7F800000) return z | 0x7E00 | (a >> 13 & 0x3FF);
    if (a >= 0x47800000) return z | 0x7C00;
    if (a < 0x38800000) { x.u = a; return z | (u32)__builtin_rintf(x.f * 16777216.0f); }
    const u32 r = a - 0x38000000, m = r >> 13, ost = r & 0x1FFF;
    return z | (m + (ost > 0x1000 || (ost == 0x1000 && (m & 1))));
}
static i32 zasiti(i64 x, int b) {
    const i64 g = (1ll << (b - 1)) - 1;
    if (x > g) { f_q = 1; return (i32)g; }
    if (x < -g - 1) { f_q = 1; return (i32)(-g - 1); }
    return (i32)x;
}
static u32 zasiti_u(i64 x, int b) {
    const i64 g = (1ll << b) - 1;
    if (x > g) { f_q = 1; return (u32)g; }
    if (x < 0) { f_q = 1; return 0; }
    return (u32)x;
}
/** Паралелно сабирање и одузимање: op 1 ADD16, 2 ASX, 6 SAX, 5 SUB16, 0 ADD8, 4 SUB8; v 0 S, 1 Q, 2 SH, 4 U, 5 UQ, 6 UH. */
static u32 paralelno(u32 a, u32 b, u32 op, u32 v) {
    const int bez = v >> 2 & 1, nacin = v & 3;
    u32 r = 0, ge = 0;
    if (op == 0 || op == 4) {
        for (int i = 0; i < 4; i++) {
            const i32 x = bez ? (i32)(a >> i * 8 & 255) : (i8)(a >> i * 8), y = bez ? (i32)(b >> i * 8 & 255) : (i8)(b >> i * 8);
            i32 z = op ? x - y : x + y;
            if (nacin == 0) { if (bez ? (op ? z >= 0 : z >= 256) : z >= 0) ge |= 1u << i; }
            else if (nacin == 1) z = bez ? (z < 0 ? 0 : z > 255 ? 255 : z) : (z < -128 ? -128 : z > 127 ? 127 : z);
            else z >>= 1;
            r |= (u32)(z & 255) << i * 8;
        }
    } else {
        for (int i = 0; i < 2; i++) {
            const int ukrsteno = op == 2 || op == 6, j = ukrsteno ? 1 - i : i;
            const int oduzmi = op == 5 || (op == 2 ? i == 0 : op == 6 ? i == 1 : 0);
            const i32 x = bez ? (i32)(a >> i * 16 & 65535) : (i16)(a >> i * 16), y = bez ? (i32)(b >> j * 16 & 65535) : (i16)(b >> j * 16);
            i32 z = oduzmi ? x - y : x + y;
            if (nacin == 0) { if (bez ? (oduzmi ? z >= 0 : z >= 65536) : z >= 0) ge |= 3u << i * 2; }
            else if (nacin == 1) z = bez ? (z < 0 ? 0 : z > 65535 ? 65535 : z) : (z < -32768 ? -32768 : z > 32767 ? 32767 : z);
            else z >>= 1;
            r |= (u32)(z & 65535) << i * 16;
        }
    }
    if (nacin == 0) f_ge = ge;
    return r;
}

// ---- посебни регистри ----

#define PSP_U_UPOTREBI ((control & 2) && !ipsr)
static u32 xpsr(void) {
    return (f_n & 0x80000000u) | (f_z ? 0 : 1u << 30) | f_c << 29 | (f_v >> 31) << 28 | f_q << 27 | f_ge << 16;
}
static void postavi_apsr(u32 x) {
    f_n = x & 0x80000000u; f_z = !(x >> 30 & 1); f_c = x >> 29 & 1; f_v = x << 3 & 0x80000000u; f_q = x >> 27 & 1; f_ge = x >> 16 & 15;
}
static u32 mrs(u32 k) {
    switch (k) {
        case 0: case 2: return xpsr();
        case 1: case 3: return xpsr() | ipsr;
        case 5: case 7: return ipsr;
        case 8: return PSP_U_UPOTREBI ? sp_drugi : R[13];
        case 9: return PSP_U_UPOTREBI ? R[13] : sp_drugi;
        case 10: return msplim;
        case 11: return psplim;
        case 16: return primask;
        case 17: case 18: return basepri;
        case 19: return faultmask;
        case 20: return control;
    }
    return 0;
}
static void msr(u32 k, u32 x, u32 maska) {
    switch (k) {
        case 0: case 1: case 2: case 3: {
            const u32 s = xpsr(), m = ((maska & 2) ? 0xF8000000u : 0) | ((maska & 1) ? 0xF0000u : 0);
            postavi_apsr((s & ~m) | (x & m)); return;
        }
        case 8: if (PSP_U_UPOTREBI) sp_drugi = x & ~3u; else R[13] = x & ~3u; return;
        case 9: if (PSP_U_UPOTREBI) R[13] = x & ~3u; else sp_drugi = x & ~3u; return;
        case 10: msplim = x & ~7u; return;
        case 11: psplim = x & ~7u; return;
        case 16: primask = x & 1; return;
        case 17: basepri = x & 0xF0; return;
        case 18: if ((x & 0xF0) && (!basepri || (x & 0xF0) < basepri)) basepri = x & 0xF0; return;
        case 19: faultmask = x & 1; return;
        case 20: {
            const u32 pre = control;
            control = ipsr ? (control & 2) | (x & 5) : x & 7;
            if (!ipsr && ((pre ^ control) & 2)) { const u32 t = R[13]; R[13] = sp_drugi; sp_drugi = t; }
            return;
        }
    }
}

// ---- изузеци ----

static int prekinuto;       // био је прекид од последњег снимка петље
#define STEK_PROZOR 2048u
static u32 m_citaj32(u32 a) { return a - RAM0 <= RAMV - 4 ? *(u32*)(ram + (a - RAM0)) : a - FLASH0 <= FLASHV - 4 ? *(u32*)(flash + (a - FLASH0)) : (greska = 1, greska_adresa = a, 0); }
static void m_pisi32(u32 a, u32 x) { if (a - RAM0 <= RAMV - 4) *(u32*)(ram + (a - RAM0)) = x; else { greska = 1; greska_adresa = a; } }

static u32 izuzetak(int broj, u32 povratak) {
    const int fp = control >> 2 & 1;
    u32 sp = R[13];
    const u32 pomak = sp & 4;
    sp = (sp & ~7u) - (fp ? 104 : 32);
    m_pisi32(sp, R[0]); m_pisi32(sp + 4, R[1]); m_pisi32(sp + 8, R[2]); m_pisi32(sp + 12, R[3]);
    m_pisi32(sp + 16, R[12]); m_pisi32(sp + 20, R[14]); m_pisi32(sp + 24, povratak); m_pisi32(sp + 28, xpsr() | 1u << 24 | (pomak ? 1u << 9 : 0) | ipsr);
    if (fp) { for (u32 i = 0; i < 16; i++) m_pisi32(sp + 32 + i * 4, S.u[i]); m_pisi32(sp + 96, fpscr); }
    const int psp = PSP_U_UPOTREBI;
    R[13] = sp;
    R[14] = 0xFFFFFFA0u | (fp ? 0 : 0x10) | (ipsr ? 0 : 8) | (psp ? 4 : 0);
    if (psp) { const u32 t = R[13]; R[13] = sp_drugi; sp_drugi = t; }
    ipsr = (u32)broj;
    control &= ~4u;
    udji_u_prekid(broj);
    cik += 12;
    prekinuto = 1;
    return m_citaj32(vtor() + (u32)broj * 4);
}
static u32 povratak_iz_izuzetka(u32 er) {
    izadji_iz_prekida((int)ipsr);
    if (ipsr != 2) faultmask = 0;
    const int psp = er >> 2 & 1, nit = er >> 3 & 1, fp = !(er >> 4 & 1);
    if (psp) { const u32 t = R[13]; R[13] = sp_drugi; sp_drugi = t; }
    u32 sp = R[13];
    R[0] = m_citaj32(sp); R[1] = m_citaj32(sp + 4); R[2] = m_citaj32(sp + 8); R[3] = m_citaj32(sp + 12);
    R[12] = m_citaj32(sp + 16); R[14] = m_citaj32(sp + 20);
    const u32 pc = m_citaj32(sp + 24), x = m_citaj32(sp + 28);
    if (fp) { for (u32 i = 0; i < 16; i++) S.u[i] = m_citaj32(sp + 32 + i * 4); fpscr = m_citaj32(sp + 96); }
    postavi_apsr(x);
    ipsr = nit ? 0 : x & 0x1FF;
    if (nit) control = (control & ~2u) | (psp ? 2 : 0);
    control = (control & ~4u) | (fp ? 4 : 0);
    R[13] = sp + (fp ? 104 : 32) + ((x >> 9 & 1) ? 4 : 0);
    cik += 12;
    prekinuto = 1;
    return pc;
}

// ---- извршавање ----

enum { ST_VREME, ST_KVAR, ST_BKPT, ST_RESET };
static u32 pc_sada;          // адреса следеће наредбе док процесор не ради
static u32 kvar_pc;
static struct { u32 R[15], S[32], n, z, c, v; } snimak;

#define CITAJ(cilj, adresa, V, TIP) \
    { const u32 a_ = (adresa); \
      if (CESTO(a_ - RAM0 <= RAMV - V)) cilj = (u32)(*(TIP*)(ram + (a_ - RAM0))); \
      else if (a_ - FLASH0 <= FLASHV - V) cilj = (u32)(*(TIP*)(flash + (a_ - FLASH0))); \
      else { SINH(); prljavo |= pr; const u32 x_ = spor_citaj(a_, V); PONOVO(); if (RETKO(greska)) goto kvar; cilj = (u32)(TIP)x_; } }
#define PISI(adresa, vrednost, V, TIP) \
    { const u32 a_ = (adresa); const TIP x_ = (TIP)(vrednost); \
      if (CESTO(a_ - RAM0 <= RAMV - V)) { TIP* p_ = (TIP*)(ram + (a_ - RAM0)); pr |= (u32)(*p_ ^ x_) & (0u - (u32)(a_ - sp_prag >= STEK_PROZOR)); *p_ = x_; } \
      else { SINH(); prljavo = 1; spor_pisi(a_, x_, V); PONOVO(); if (RETKO(greska)) goto kvar; } }
#define SINH() (cik = granica - (u64)(i64)ost)
#define PONOVO() (odredi_granicu(), ost = granica - cik > 0x3FFFFFFF ? 0x3FFFFFFF : (i32)(granica - cik), granica = cik + (u64)(i64)ost)
#define DALJE goto dalje
#define SLED { o += o->duz; goto dalje; }

VAN(radi) int radi(double us) {
    postavi_kraj(us);
    u32 nf = f_n, zf = f_z, cf = f_c, vf = f_v, pr = 0;
    i32 ost;
    // Препознавање петље која само чека: видети mozda_ceka.
    const Op* petlja = 0;
    u32 sp_prag = 0, ceka_niz = 0, promasaja = 0;
    i32 odbroj = 32;
    int stanje = ST_VREME;
    Op* o = ops + mesto_od(pc_sada);
    greska = 0;
    PONOVO();
    goto dogadjaji;

#define SACUVAJ() (f_n = nf, f_z = zf, f_c = cf, f_v = vf)
#define VRATI() (nf = f_n, zf = f_z, cf = f_c, vf = f_v)
#define SKOCI(adresa) { const u32 c_ = (adresa); if (RETKO(c_ >= 0xFFFFFFA0u && ipsr)) { SINH(); SACUVAJ(); const u32 n_ = povratak_iz_izuzetka(c_); VRATI(); skok_na = n_; goto skok_posle; } skok_na = c_; goto skok; }
#define NAZAD(mesto) { o = ops + (mesto); if (RETKO(ost <= 0)) goto dogadjaji; if (RETKO(o == petlja || --odbroj < 0)) goto mozda_ceka; goto dalje; }
#define C_EQ (zf == 0)
#define C_NE (zf != 0)
#define C_CS (cf != 0)
#define C_CC (cf == 0)
#define C_MI ((i32)nf < 0)
#define C_PL ((i32)nf >= 0)
#define C_VS ((i32)vf < 0)
#define C_VC ((i32)vf >= 0)
#define C_HI (cf && zf)
#define C_LS (!cf || !zf)
#define C_GE ((i32)(nf ^ vf) >= 0)
#define C_LT ((i32)(nf ^ vf) < 0)
#define C_GT (zf && (i32)(nf ^ vf) >= 0)
#define C_LE (!zf || (i32)(nf ^ vf) < 0)
#define RD R[o->d]
#define RN R[o->n]
#define RM R[o->m]
#define NZ(r) (nf = zf = (r))

    u32 skok_na;
skok:
    if (RETKO(!(skok_na & 1))) { greska = 4; greska_adresa = skok_na; goto kvar; }
skok_posle:
    {
        const u32 m = mesto_od(skok_na);
        if (RETKO(m == ~0u)) { greska = 1; greska_adresa = skok_na; goto kvar; }
        if (RETKO(m >= FOPS) && (u32)(o - ops) < FOPS && ram_od < ram_do) { isprazni(ram_od, ram_do > FOPS + ROPS ? FOPS + ROPS : ram_do); ram_od = ~0u; ram_do = 0; }
        o = ops + m;
        if (RETKO(ost <= 0)) goto dogadjaji;
    }

dalje:
    ost -= o->takt;
    switch (o->kod) {
        case K_NOVO: razlozi_mesto(o); goto dalje;
        case K_NEPOZNATO: greska = 3; greska_adresa = adr_od(o); goto kvar;
        case K_NOP: SLED
        case K_USLOV: {
            int da = 0;
            switch (o->a) {
                case 0: da = C_EQ; break;  case 1: da = C_NE; break;
                case 2: da = C_CS; break;  case 3: da = C_CC; break;
                case 4: da = C_MI; break;  case 5: da = C_PL; break;
                case 6: da = C_VS; break;  case 7: da = C_VC; break;
                case 8: da = C_HI; break;  case 9: da = C_LS; break;
                case 10: da = C_GE; break; case 11: da = C_LT; break;
                case 12: da = C_GT; break; default: da = C_LE;
            }
            if (da) { o = ops + o->imm; DALJE; }
            SLED
        }
        case K_NASTAVI: o = ops + o->imm; DALJE;

#define PM (o->a)
#define L_AND(a, b) ((a) & (b))
#define L_BIC(a, b) ((a) & ~(b))
#define L_ORR(a, b) ((a) | (b))
#define L_ORN(a, b) ((a) | ~(b))
#define L_EOR(a, b) ((a) ^ (b))
#define X(i) \
        case K_##i##_I: RD = L_##i(RN, o->imm); SLED \
        case K_##i##_R: RD = L_##i(RN, RM); SLED \
        case K_##i##_L: RD = L_##i(RN, RM << o->a); SLED \
        case K_##i##_P: { u32 c = cf; const u32 b = pomeri(RM, o->a, o->imm, &c); RD = L_##i(RN, b); SLED } \
        case K_##i##S_I: { const u32 r = L_##i(RN, o->imm); RD = r; NZ(r); if (o->a) cf = o->a - 1u; SLED } \
        case K_##i##S_R: { const u32 r = L_##i(RN, RM); RD = r; NZ(r); SLED } \
        case K_##i##S_P: { u32 c = cf; const u32 b = pomeri(RM, o->a, o->imm, &c), r = L_##i(RN, b); cf = c; RD = r; NZ(r); SLED }
        LOG(X)
#undef X
#define SABERI(a, b) { const u32 x_ = (a), y_ = (b), r_ = x_ + y_; cf = r_ < x_; vf = (x_ ^ r_) & (y_ ^ r_); NZ(r_); rez = r_; }
#define SABERI_C(a, b) { const u32 x_ = (a), y_ = (b); const u64 z_ = (u64)x_ + y_ + cf; const u32 r_ = (u32)z_; cf = (u32)(z_ >> 32); vf = (x_ ^ r_) & (y_ ^ r_); NZ(r_); rez = r_; }
#define ODUZMI(a, b) { const u32 x_ = (a), y_ = (b), r_ = x_ - y_; cf = x_ >= y_; vf = (x_ ^ y_) & (x_ ^ r_); NZ(r_); rez = r_; }
#define A_ADD(a, b) ((a) + (b))
#define A_ADC(a, b) ((a) + (b) + cf)
#define A_SBC(a, b) ((a) + ~(b) + cf)
#define A_SUB(a, b) ((a) - (b))
#define A_RSB(a, b) ((b) - (a))
#define S_ADD(a, b) SABERI(a, b)
#define S_ADC(a, b) SABERI_C(a, b)
#define S_SBC(a, b) SABERI_C(a, ~(b))
#define S_SUB(a, b) ODUZMI(a, b)
#define S_RSB(a, b) ODUZMI(b, a)
#define X(i) \
        case K_##i##_I: RD = A_##i(RN, o->imm); SLED \
        case K_##i##_R: RD = A_##i(RN, RM); SLED \
        case K_##i##_L: RD = A_##i(RN, RM << o->a); SLED \
        case K_##i##_P: { u32 c = cf; const u32 b = pomeri(RM, o->a, o->imm, &c); RD = A_##i(RN, b); SLED } \
        case K_##i##S_I: { u32 rez; S_##i(RN, o->imm) RD = rez; SLED } \
        case K_##i##S_R: { u32 rez; S_##i(RN, RM) RD = rez; SLED } \
        case K_##i##S_P: { u32 c = cf, rez; const u32 b = pomeri(RM, o->a, o->imm, &c); S_##i(RN, b) RD = rez; SLED }
        ARI(X)
#undef X
        case K_TST_I: NZ(RN & o->imm); if (o->a) cf = o->a - 1u; SLED
        case K_TST_R: NZ(RN & RM); SLED
        case K_TST_P: { u32 c = cf; const u32 b = pomeri(RM, o->a, o->imm, &c); cf = c; NZ(RN & b); SLED }
        case K_TEQ_I: NZ(RN ^ o->imm); if (o->a) cf = o->a - 1u; SLED
        case K_TEQ_R: NZ(RN ^ RM); SLED
        case K_TEQ_P: { u32 c = cf; const u32 b = pomeri(RM, o->a, o->imm, &c); cf = c; NZ(RN ^ b); SLED }
        case K_CMP_I: { u32 rez; ODUZMI(RN, o->imm) (void)rez; SLED }
        case K_CMP_R: { u32 rez; ODUZMI(RN, RM) (void)rez; SLED }
        case K_CMP_P: { u32 c = cf, rez; const u32 b = pomeri(RM, o->a, o->imm, &c); ODUZMI(RN, b) (void)rez; SLED }
        case K_CMN_I: { u32 rez; SABERI(RN, o->imm) (void)rez; SLED }
        case K_CMN_R: { u32 rez; SABERI(RN, RM) (void)rez; SLED }
        case K_CMN_P: { u32 c = cf, rez; const u32 b = pomeri(RM, o->a, o->imm, &c); SABERI(RN, b) (void)rez; SLED }

        case K_MOV_I: RD = o->imm; SLED
        case K_MOVS_I: RD = o->imm; NZ(o->imm); if (o->a) cf = o->a - 1u; SLED
        case K_MOV_R: RD = RM; SLED
        case K_MOVS_R: { const u32 r = RM; RD = r; NZ(r); SLED }
        case K_MOV_L: RD = RM << o->a; SLED
        case K_MOV_P: { u32 c = cf; RD = pomeri(RM, o->a, o->imm, &c); SLED }
        case K_MOVS_P: { u32 c = cf; const u32 r = pomeri(RM, o->a, o->imm, &c); cf = c; RD = r; NZ(r); SLED }
        case K_MVN_R: RD = ~RM; SLED
        case K_MVNS_R: { const u32 r = ~RM; RD = r; NZ(r); SLED }
        case K_MVN_P: { u32 c = cf; RD = ~pomeri(RM, o->a, o->imm, &c); SLED }
        case K_MVNS_P: { u32 c = cf; const u32 r = ~pomeri(RM, o->a, o->imm, &c); cf = c; RD = r; NZ(r); SLED }
        case K_LSLS_I: { const u32 x = RM, r = x << o->a; cf = x >> (32 - o->a) & 1; RD = r; NZ(r); SLED }
        case K_LSRS_I: { const u32 x = RM, r = x >> o->imm; cf = x >> (o->imm - 1) & 1; RD = r; NZ(r); SLED }
        case K_ASRS_I: { const u32 x = RM, r = (u32)((i32)x >> o->imm); cf = x >> (o->imm - 1) & 1; RD = r; NZ(r); SLED }
        case K_POM_R: { u32 c = cf; RD = pomeri(RN, o->a, RM & 255, &c); SLED }
        case K_POMS_R: { u32 c = cf; const u32 r = pomeri(RN, o->a, RM & 255, &c); cf = c; RD = r; NZ(r); SLED }
        case K_MOVT: RD = (RD & 0xFFFF) | o->imm; SLED
        case K_MOV_PC: { skok_na = RM | 1; goto skok_posle; }
        case K_ADD_PC: { skok_na = (o->imm + RM) | 1; goto skok_posle; }

        case K_MUL: RD = RN * RM; SLED
        case K_MULS: { const u32 r = RN * RM; RD = r; NZ(r); SLED }
        case K_MLA: RD = R[o->a] + RN * RM; SLED
        case K_MLS: RD = R[o->a] - RN * RM; SLED
        case K_SDIV: { const i32 a = (i32)RN, b = (i32)RM; RD = b == 0 ? 0 : b == -1 ? 0u - (u32)a : (u32)(a / b); SLED }
        case K_UDIV: { const u32 a = RN, b = RM; RD = b ? a / b : 0; SLED }
        case K_UMULL: { const u64 r = (u64)RN * RM; R[o->a] = (u32)r; RD = (u32)(r >> 32); SLED }
        case K_SMULL: { const u64 r = (u64)((i64)(i32)RN * (i32)RM); R[o->a] = (u32)r; RD = (u32)(r >> 32); SLED }
        case K_UMLAL: { const u64 r = (u64)RN * RM + ((u64)RD << 32 | R[o->a]); R[o->a] = (u32)r; RD = (u32)(r >> 32); SLED }
        case K_SMLAL: { const u64 r = (u64)((i64)(i32)RN * (i32)RM) + ((u64)RD << 32 | R[o->a]); R[o->a] = (u32)r; RD = (u32)(r >> 32); SLED }
        case K_UMAAL: { const u64 r = (u64)RN * RM + RD + R[o->a]; R[o->a] = (u32)r; RD = (u32)(r >> 32); SLED }
#define POLA(x, gornja) ((i32)(i16)((gornja) ? (x) >> 16 : (x)))
#define DODAJ_Q(z) { const i64 s_ = (z); if (s_ != (i32)s_) f_q = 1; RD = (u32)s_; }
        case K_SMULXY: RD = (u32)(POLA(RN, o->imm & 2) * POLA(RM, o->imm & 1)); SLED
        case K_SMLAXY: DODAJ_Q((i64)(POLA(RN, o->imm & 2) * POLA(RM, o->imm & 1)) + (i32)R[o->a]) SLED
        case K_SMULW: RD = (u32)(((i64)(i32)RN * POLA(RM, o->imm & 1)) >> 16); SLED
        case K_SMLAW: DODAJ_Q((((i64)(i32)RN * POLA(RM, o->imm & 1)) >> 16) + (i32)R[o->a]) SLED
#define DVA(znak) const u32 m_ = (o->imm & 1) ? ROR(RM, 16) : RM; const i64 zb = (i64)POLA(RN, 0) * POLA(m_, 0) znak (i64)POLA(RN, 1) * POLA(m_, 1);
        case K_SMUAD: { DVA(+) DODAJ_Q(zb) SLED }
        case K_SMLAD: { DVA(+) DODAJ_Q(zb + (i32)R[o->a]) SLED }
        case K_SMUSD: { DVA(-) RD = (u32)zb; SLED }
        case K_SMLSD: { DVA(-) DODAJ_Q(zb + (i32)R[o->a]) SLED }
        case K_SMMUL: RD = (u32)((u64)((i64)(i32)RN * (i32)RM + ((o->imm & 1) ? 0x80000000ll : 0)) >> 32); SLED
        case K_SMMLA: RD = (u32)((((u64)R[o->a] << 32) + (u64)((i64)(i32)RN * (i32)RM) + ((o->imm & 1) ? 0x80000000ull : 0)) >> 32); SLED
        case K_SMMLS: RD = (u32)((((u64)R[o->a] << 32) - (u64)((i64)(i32)RN * (i32)RM) + ((o->imm & 1) ? 0x80000000ull : 0)) >> 32); SLED
        case K_USAD: {
            u32 z = o->a == 15 ? 0 : R[o->a];
            for (int i = 0; i < 32; i += 8) { const i32 x = (i32)(RN >> i & 255) - (i32)(RM >> i & 255); z += (u32)(x < 0 ? -x : x); }
            RD = z; SLED
        }
#define U_PAR(r) { const u64 r_ = (r) + ((u64)RD << 32 | R[o->a]); R[o->a] = (u32)r_; RD = (u32)(r_ >> 32); }
        case K_SMLALXY: U_PAR((u64)(i64)(POLA(RN, o->imm & 2) * POLA(RM, o->imm & 1))) SLED
        case K_SMLALD: { DVA(+) U_PAR((u64)zb) SLED }
        case K_SMLSLD: { DVA(-) U_PAR((u64)zb) SLED }

        case K_SXTH: RD = (u32)(i32)(i16)ROR(RM, o->a); SLED
        case K_SXTB: RD = (u32)(i32)(i8)ROR(RM, o->a); SLED
        case K_UXTH: RD = (u16)ROR(RM, o->a); SLED
        case K_UXTB: RD = (u8)ROR(RM, o->a); SLED
        case K_SXTAH: RD = RN + (u32)(i32)(i16)ROR(RM, o->a); SLED
        case K_SXTAB: RD = RN + (u32)(i32)(i8)ROR(RM, o->a); SLED
        case K_UXTAH: RD = RN + (u16)ROR(RM, o->a); SLED
        case K_UXTAB: RD = RN + (u8)ROR(RM, o->a); SLED
        case K_SXTAB16: { const u32 x = ROR(RM, o->a), n = o->x ? 0 : RN; RD = ((n + (u32)(i32)(i8)x) & 0xFFFF) | (((n >> 16) + (u32)(i32)(i8)(x >> 16)) << 16); SLED }
        case K_UXTAB16: { const u32 x = ROR(RM, o->a), n = o->x ? 0 : RN; RD = ((n + (x & 255)) & 0xFFFF) | (((n >> 16) + (x >> 16 & 255)) << 16); SLED }
        case K_REV: RD = __builtin_bswap32(RM); SLED
        case K_REV16: { const u32 x = RM; RD = (x >> 8 & 0x00FF00FF) | (x << 8 & 0xFF00FF00); SLED }
        case K_REVSH: RD = (u32)(i32)(i16)__builtin_bswap16((u16)RM); SLED
        case K_RBIT: { u32 x = RM; x = (x >> 1 & 0x55555555) | (x & 0x55555555) << 1; x = (x >> 2 & 0x33333333) | (x & 0x33333333) << 2; x = (x >> 4 & 0x0F0F0F0F) | (x & 0x0F0F0F0F) << 4; RD = __builtin_bswap32(x); SLED }
        case K_CLZ: { const u32 x = RM; RD = x ? (u32)__builtin_clz(x) : 32; SLED }
        case K_SEL: { u32 m = 0; for (int i = 0; i < 4; i++) if (f_ge >> i & 1) m |= 255u << i * 8; RD = (RN & m) | (RM & ~m); SLED }
        case K_QADD: RD = (u32)zasiti((i64)(i32)RM + (i32)RN, 32); SLED
        case K_QSUB: RD = (u32)zasiti((i64)(i32)RM - (i32)RN, 32); SLED
        case K_QDADD: RD = (u32)zasiti((i64)(i32)RM + zasiti(2 * (i64)(i32)RN, 32), 32); SLED
        case K_QDSUB: RD = (u32)zasiti((i64)(i32)RM - zasiti(2 * (i64)(i32)RN, 32), 32); SLED
        case K_PAR: RD = paralelno(RN, RM, o->a, o->imm); SLED
        case K_PKHBT: RD = (RN & 0xFFFF) | (RM << o->imm & 0xFFFF0000); SLED
        case K_PKHTB: RD = (RN & 0xFFFF0000) | ((u32)((i32)RM >> (o->imm > 31 ? 31 : o->imm)) & 0xFFFF); SLED
        case K_BFI: RD = (RD & ~o->imm) | (RN << o->a & o->imm); SLED
        case K_BFC: RD &= ~o->imm; SLED
        case K_SBFX: RD = (u32)((i32)(RN << (32 - o->m - o->a)) >> (32 - o->m)); SLED
        case K_UBFX: RD = RN >> o->a & o->imm; SLED
        case K_SSAT: { const i32 x = o->x ? (i32)RN >> o->a : (i32)(RN << o->a); RD = (u32)zasiti(x, o->m); SLED }
        case K_USAT: { const i32 x = o->x ? (i32)RN >> o->a : (i32)(RN << o->a); RD = zasiti_u(x, o->m); SLED }
        case K_SSAT16: { const u32 x = RN; RD = ((u32)zasiti((i16)x, o->m) & 0xFFFF) | (u32)zasiti((i16)(x >> 16), o->m) << 16; SLED }
        case K_USAT16: { const u32 x = RN; RD = zasiti_u((i16)x, o->m) | zasiti_u((i16)(x >> 16), o->m) << 16; SLED }

#define T_LDR 4, u32
#define T_LDRB 1, u8
#define T_LDRH 2, u16
#define T_LDRSB 1, i8
#define T_LDRSH 2, i16
#define T_STR 4, u32
#define T_STRB 1, u8
#define T_STRH 2, u16
#define CITAJ_(c, a, ...) CITAJ(c, a, __VA_ARGS__)
#define PISI_(a, x, ...) PISI(a, x, __VA_ARGS__)
#define X(i) \
        case K_##i##_AI: { u32 v; CITAJ_(v, RN + o->imm, T_##i) RD = v; SLED } \
        case K_##i##_AR: { u32 v; CITAJ_(v, RN + (RM << o->a), T_##i) RD = v; SLED } \
        case K_##i##_PRE: { u32 v; const u32 a = RN + o->imm; CITAJ_(v, a, T_##i) RN = a; RD = v; SLED } \
        case K_##i##_POSLE: { u32 v; const u32 a = RN; CITAJ_(v, a, T_##i) RN = a + o->imm; RD = v; SLED }
        UCIT(X)
#undef X
#define X(i) \
        case K_##i##_AI: PISI_(RN + o->imm, RD, T_##i) SLED \
        case K_##i##_AR: PISI_(RN + (RM << o->a), RD, T_##i) SLED \
        case K_##i##_PRE: { const u32 a = RN + o->imm; PISI_(a, RD, T_##i) RN = a; SLED } \
        case K_##i##_POSLE: { const u32 a = RN; PISI_(a, RD, T_##i) RN = a + o->imm; SLED }
        UPIS(X)
#undef X
        case K_LDRPC_AI: { u32 v; CITAJ(v, (o->x ? 0 : RN) + o->imm, 4, u32) SKOCI(v) }
        case K_LDRPC_AR: { u32 v; CITAJ(v, RN + (RM << o->a), 4, u32) SKOCI(v) }
        case K_LDRPC_PRE: { u32 v; const u32 a = RN + o->imm; CITAJ(v, a, 4, u32) RN = a; SKOCI(v) }
        case K_LDRPC_POSLE: { u32 v; const u32 a = RN; CITAJ(v, a, 4, u32) RN = a + o->imm; SKOCI(v) }
#define PORAVNAJ(a) if (RETKO((a) & 3)) { greska = 2; greska_adresa = (a); goto kvar; }
        case K_LDRD: {
            const u32 baza = o->x ? 0 : RN, a = (o->a & 2) ? baza : baza + o->imm; u32 v, w;
            PORAVNAJ(a) CITAJ(v, a, 4, u32) CITAJ(w, a + 4, 4, u32)
            if (o->a & 1) RN = baza + o->imm;
            RD = v; RM = w; SLED
        }
        case K_STRD: {
            const u32 baza = RN, a = (o->a & 2) ? baza : baza + o->imm;
            PORAVNAJ(a) PISI(a, RD, 4, u32) PISI(a + 4, RM, 4, u32)
            if (o->a & 1) RN = baza + o->imm;
            SLED
        }
        case K_LDM: {
            const u32 lista = o->imm, n = (u32)__builtin_popcount(lista) * 4, baza = RN;
            u32 a = (o->a & 2) ? baza - n : baza, l = lista & 0x7FFF, v = 0;
            PORAVNAJ(a)
            const int r_n = o->n; const u32 novo = (o->a & 2) ? a : baza + n;
            for (; l; l &= l - 1) { const int i = __builtin_ctz(l); CITAJ(R[i], a, 4, u32) a += 4; }
            if (lista & 0x8000) CITAJ(v, a, 4, u32)
            if (o->a & 1) R[r_n] = novo;
            if (lista & 0x8000) SKOCI(v)
            SLED
        }
        case K_STM: {
            const u32 lista = o->imm, n = (u32)__builtin_popcount(lista) * 4, baza = RN;
            u32 a = (o->a & 2) ? baza - n : baza, l = lista;
            const u32 novo = (o->a & 2) ? a : baza + n;
            PORAVNAJ(a)
            for (; l; l &= l - 1) { const int i = __builtin_ctz(l); PISI(a, R[i], 4, u32) a += 4; }
            if (o->a & 1) RN = novo;
            SLED
        }
        case K_PUSH: {
            u32 l = o->imm, a = R[13] - (u32)__builtin_popcount(l) * 4;
            const u32 sp = a;
            if (CESTO(a - RAM0 <= RAMV - 40)) { u32 raz = 0; for (; l; l &= l - 1) { u32* p = (u32*)(ram + (a - RAM0)); const u32 v = R[__builtin_ctz(l)]; raz |= *p ^ v; *p = v; a += 4; } if (sp - sp_prag >= STEK_PROZOR) pr |= raz; }
            else for (; l; l &= l - 1) { PISI(a, R[__builtin_ctz(l)], 4, u32) a += 4; }
            R[13] = sp; SLED
        }
        case K_POP: {
            u32 a = R[13];
            for (u32 l = o->imm; l; l &= l - 1) { CITAJ(R[__builtin_ctz(l)], a, 4, u32) a += 4; }
            R[13] = a; SLED
        }
        case K_POPPC: {
            u32 a = R[13], v;
            for (u32 l = o->imm; l; l &= l - 1) { CITAJ(R[__builtin_ctz(l)], a, 4, u32) a += 4; }
            CITAJ(v, a, 4, u32) R[13] = a + 4;
            SKOCI(v)
        }
        case K_LDREX: { u32 v; if (o->a == 4) CITAJ(v, RN + o->imm, 4, u32) else if (o->a == 2) CITAJ(v, RN, 2, u16) else CITAJ(v, RN, 1, u8) RD = v; SLED }
        case K_STREX: { if (o->a == 4) PISI(RN + o->imm, RM, 4, u32) else if (o->a == 2) PISI(RN, RM, 2, u16) else PISI(RN, RM, 1, u8) RD = 0; SLED }
        case K_LDREXD: { u32 v, w; const u32 a = RN; CITAJ(v, a, 4, u32) CITAJ(w, a + 4, 4, u32) RD = v; RM = w; SLED }
        case K_STREXD: { const u32 a = RN; PISI(a, RM, 4, u32) PISI(a + 4, R[o->a], 4, u32) RD = 0; SLED }
        case K_CLREX: SLED
        case K_TT: RD = 0; SLED

        case K_TBB: { u32 v; CITAJ(v, (o->n == 15 ? o->x : RN) + RM, 1, u8) o = ops + mesto_od(o->x + v * 2); DALJE; }
        case K_TBH: { u32 v; CITAJ(v, (o->n == 15 ? o->x : RN) + RM * 2, 2, u16) o = ops + mesto_od(o->x + v * 2); DALJE; }
        case K_B: o = ops + o->imm; DALJE;
        case K_B_NAZAD: NAZAD(o->imm)
        case K_BL: R[14] = o->x; o = ops + o->imm; DALJE;
        case K_BX: SKOCI(RM)
        case K_BLX: { const u32 c = RM; R[14] = o->x; skok_na = c; goto skok; }
        case K_CBZ: if (RN == 0) { ost -= 1; o = ops + o->imm; DALJE; } SLED
        case K_CBNZ: if (RN != 0) { ost -= 1; o = ops + o->imm; DALJE; } SLED
#define X(i) case K_B##i: if (C_##i) { ost -= 1; o = ops + o->imm; DALJE; } SLED \
             case K_B##i##_NAZAD: if (C_##i) { ost -= 1; NAZAD(o->imm) } SLED
        USLOVI(X)
#undef X

        case K_CPS: {
            const u32 v = o->a >> 4 & 1;
            if (o->a & 2) primask = v;
            if (o->a & 1) faultmask = v;
            o += o->duz;
            if (!v) goto dogadjaji;
            DALJE;
        }
        case K_MRS: SACUVAJ(); RD = mrs(o->imm); SLED
        case K_MSR: { SACUVAJ(); msr(o->imm, RN, o->a); VRATI(); o += o->duz; goto dogadjaji; }
        case K_WFI: o += o->duz; pr = 1; SINH(); spava = 1; goto dogadjaji;
        case K_ISB: o += o->duz; if (RETKO(ost <= 0)) goto dogadjaji; DALJE;
        case K_SVC: { o += o->duz; SINH(); SACUVAJ(); skok_na = izuzetak(11, adr_od(o)); PONOVO(); goto skok_posle; }
        case K_BKPT: stanje = ST_BKPT; greska_adresa = o->imm; goto izlaz;

#define SD S.f[o->d]
#define SN S.f[o->n]
#define SM S.f[o->m]
#define FP_RADI (control |= 4)
        case K_VLDR: {
            const u32 a = (o->x ? 0 : RN) + o->imm; u32 v;
            CITAJ(v, a, 4, u32) S.u[o->d] = v; FP_RADI;
            if (o->m == 2) { CITAJ(v, a + 4, 4, u32) S.u[o->d + 1] = v; }
            SLED
        }
        case K_VSTR: {
            const u32 a = (o->x ? 0 : RN) + o->imm;
            PISI(a, S.u[o->d], 4, u32)
            if (o->m == 2) PISI(a + 4, S.u[o->d + 1], 4, u32)
            SLED
        }
        case K_VLDM: {
            const u32 baza = RN; u32 a = (o->a & 2) ? baza - o->imm : baza; const u32 novo = (o->a & 2) ? a : baza + o->imm;
            for (u32 i = 0; i < o->m; i++) { CITAJ(S.u[(o->d + i) & 31], a, 4, u32) a += 4; }
            FP_RADI;
            if (o->a & 1) RN = novo;
            SLED
        }
        case K_VSTM: {
            const u32 baza = RN; u32 a = (o->a & 2) ? baza - o->imm : baza; const u32 novo = (o->a & 2) ? a : baza + o->imm;
            for (u32 i = 0; i < o->m; i++) { PISI(a, S.u[(o->d + i) & 31], 4, u32) a += 4; }
            if (o->a & 1) RN = novo;
            SLED
        }
        case K_VMOV_SR: S.u[o->n] = RD; FP_RADI; SLED
        case K_VMOV_RS: RD = S.u[o->n]; SLED
        case K_VMOV_2SR: S.u[o->m] = RN; S.u[(o->m + 1) & 31] = R[o->a]; FP_RADI; SLED
        case K_VMOV_2RS: { const u32 a = S.u[o->m], b = S.u[(o->m + 1) & 31]; RN = a; R[o->a] = b; SLED }
        case K_VMRS: RD = fpscr; SLED
        case K_VMRS_F:
        vmrs_f: nf = fpscr & 0x80000000u; zf = !(fpscr >> 30 & 1); cf = fpscr >> 29 & 1; vf = fpscr << 3 & 0x80000000u; SLED
        case K_VMSR: fpscr = RD; FP_RADI; SLED
        case K_VMOV_I: S.u[o->d] = o->imm; FP_RADI; SLED
        case K_VMOV_S: S.u[o->d] = S.u[o->m]; SLED
        case K_VABS: S.u[o->d] = S.u[o->m] & 0x7FFFFFFF; SLED
        case K_VNEG: S.u[o->d] = S.u[o->m] ^ 0x80000000u; SLED
        case K_VSQRT: SD = __builtin_sqrtf(SM); SLED
        case K_VADD: SD = SN + SM; SLED
        case K_VSUB: SD = SN - SM; SLED
        case K_VMUL: SD = SN * SM; SLED
        case K_VNMUL: SD = -(SN * SM); SLED
        case K_VDIV: SD = SN / SM; SLED
        case K_VMLA: { const float p = SN * SM; SD = SD + p; SLED }
        case K_VMLS: { const float p = SN * SM; SD = SD - p; SLED }
        case K_VNMLA: { const float p = SN * SM; SD = -SD - p; SLED }
        case K_VNMLS: { const float p = SN * SM; SD = -SD + p; SLED }
        case K_VFMA: SD = fma32(SN, SM, SD); SLED
        case K_VFMS: SD = fma32(-SN, SM, SD); SLED
        case K_VFNMA: SD = fma32(-SN, SM, -SD); SLED
        case K_VFNMS: SD = fma32(SN, SM, -SD); SLED
        case K_VCMP: fpscr = (fpscr & 0x0FFFFFFF) | uporedi(SD, SM); SLED
        case K_VCMP0: fpscr = (fpscr & 0x0FFFFFFF) | uporedi(SD, 0); SLED
        case K_VCMP_F: fpscr = (fpscr & 0x0FFFFFFF) | uporedi(SD, SM); ost -= 1; goto vmrs_f;
        case K_VCMP0_F: fpscr = (fpscr & 0x0FFFFFFF) | uporedi(SD, 0); ost -= 1; goto vmrs_f;
        case K_VCVT_FS: S.u[o->d] = (u32)__builtin_wasm_trunc_saturate_s_i32_f32(SM); SLED
        case K_VCVT_FU: S.u[o->d] = __builtin_wasm_trunc_saturate_u_i32_f32(SM); SLED
        case K_VCVT_SF: SD = (float)(i32)S.u[o->m]; FP_RADI; SLED
        case K_VCVT_UF: SD = (float)S.u[o->m]; FP_RADI; SLED
        case K_VCVT_ZAOKR: S.u[o->d] = zaokruzi_u_int(SM, o->a); SLED
        case K_VRINT: SD = zaokruzi(SM, o->a); SLED
        case K_VCVT_FX: {  // у бројеве са непокретном тачком, на месту
            const double x = (double)SD * (double)(1ull << o->imm);
            if (o->a & 2) S.u[o->d] = (o->a & 1) ? __builtin_wasm_trunc_saturate_u_i32_f64(x) : (u32)__builtin_wasm_trunc_saturate_s_i32_f64(x);
            else if (o->a & 1) S.u[o->d] = x != x || x < 0 ? 0 : x > 65535 ? 65535 : (u32)x;
            else S.u[o->d] = x != x ? 0 : x < -32768 ? 0xFFFF8000u : x > 32767 ? 32767 : (u32)(i32)x;
            SLED
        }
        case K_VCVT_XF: {
            const u32 x = S.u[o->d];
            const double y = (o->a & 2) ? ((o->a & 1) ? (double)x : (double)(i32)x) : ((o->a & 1) ? (double)(u16)x : (double)(i16)x);
            SD = (float)(y / (double)(1ull << o->imm)); SLED
        }
        case K_VCVTB: SD = iz_polovine(o->a ? S.u[o->m] >> 16 : S.u[o->m] & 0xFFFF); SLED
        case K_VCVTBH: { const u32 h = u_polovinu(SM); S.u[o->d] = o->a ? (S.u[o->d] & 0xFFFF) | h << 16 : (S.u[o->d] & 0xFFFF0000) | h; SLED }
        case K_VSEL: { const int da = o->a == 0 ? C_EQ : o->a == 1 ? C_VS : o->a == 2 ? C_GE : C_GT; S.u[o->d] = da ? S.u[o->n] : S.u[o->m]; SLED }
        case K_VMAXNM: { const float a = SN, b = SM; SD = a != a ? b : b != b ? a : a > b || (a == b && !(S.u[o->n] >> 31)) ? a : b; SLED }
        case K_VMINNM: { const float a = SN, b = SM; SD = a != a ? b : b != b ? a : a < b || (a == b && (S.u[o->n] >> 31)) ? a : b; SLED }
    }
    __builtin_unreachable();

mozda_ceka: {
        // Петља без икакве промене само чека догађај, па се време премотава до њега. Кандидат је почетак
        // петље на који се наиђе кад истекне odbroj. Кад се следећи пут стигне до њега, гледа се да ли је
        // у међувремену ишта уписано (осим у део стека испод петље, који је већ напуштен) и да ли су регистри исти.
        const u32 prlj = prljavo | pr;
        prljavo = 0; pr = 0;
        if (o == petlja && !prekinuto) {
            if (!prlj && R[13] == snimak.R[13]) {
                if (citano_vreme) {  // чека да прође време: корак расте са дужином чекања, највише до 6 микросекунди
                    i32 k = (i32)(ceka_niz < 250 ? ceka_niz * 6 : 1500);
                    if (citano_vreme == 2) { const u64 sad = granica - (u64)(i64)ost; k = citano_do <= sad ? 0 : citano_do - sad > 0x3FFFFFFF ? 0x3FFFFFFF : (i32)(citano_do - sad); }
                    citano_vreme = 0; citano_do = ~0ull;
                    ceka_niz++;
                    if (ost > k) ost -= k; else ost = 0;
                    promasaja = 0; odbroj = 256;
                    goto dalje;
                }
                int isto = snimak.n == nf && snimak.z == zf && snimak.c == cf && snimak.v == vf;
                for (int i = 0; i < 15; i++) isto &= snimak.R[i] == R[i];
                if (isto) for (int i = 0; i < 32; i++) isto &= snimak.S[i] == S.u[i];
                if (isto) { promasaja = 0; odbroj = 256; ost = 0; goto dogadjaji; }
            }
            if (ceka_niz) {  // исто чекање је управо почело изнова (нпр. delayMicroseconds за следећу тачку)
                ceka_niz = 0;
                goto snimi;
            }
            petlja = 0; sp_prag = 0;
            odbroj = 23 + (i32)(promasaja * 37 & 31) + (16 << (promasaja < 6 ? promasaja : 6)); promasaja++;
            goto dalje;
        }
        if (o != petlja) ceka_niz = 0;
    snimi:
        petlja = o; prekinuto = 0; citano_vreme = 0; citano_do = ~0ull; odbroj = 256;
        sp_prag = R[13] - STEK_PROZOR;
        for (int i = 0; i < 15; i++) snimak.R[i] = R[i];
        for (int i = 0; i < 32; i++) snimak.S[i] = S.u[i];
        snimak.n = nf; snimak.z = zf; snimak.c = cf; snimak.v = vf;
        goto dalje;
    }

dogadjaji:
    SINH();
    prljavo |= pr; pr = 0;
    for (;;) {
        obradi_dogadjaje();
        if (RETKO(trazi_reset)) { stanje = ST_RESET; goto izlaz_bez_vremena; }
        if (spava) {
            if (ima_za_budjenje()) spava = 0;
            else {
                if (cik >= kraj_rada) goto izlaz_bez_vremena;
                odredi_granicu();
                cik = granica;
                continue;
            }
        }
        const int broj = najbolji_prekid();
        if (broj) {
            SACUVAJ();
            skok_na = izuzetak(broj, adr_od(o));
            if (greska) goto kvar_vreme;
            const u32 m = mesto_od(skok_na);
            if (m == ~0u) { greska = 1; greska_adresa = skok_na; goto kvar_vreme; }
            if (m >= FOPS && ram_od < ram_do) { isprazni(ram_od, ram_do); ram_od = ~0u; ram_do = 0; }
            o = ops + m;
        }
        if (cik >= kraj_rada) goto izlaz_bez_vremena;
        PONOVO();
        if (ost > 0) goto dalje;
    }

kvar:
    SINH();
kvar_vreme:
    stanje = ST_KVAR;
    kvar_pc = adr_od(o);
izlaz:
    if (stanje == ST_BKPT) SINH();
izlaz_bez_vremena:
    SACUVAJ();
    pc_sada = adr_od(o);
    return stanje;
}

static void cpu_reset(void) {
    for (int i = 0; i < 16; i++) R[i] = 0;
    for (int i = 0; i < 32; i++) S.u[i] = 0;
    fpscr = 0; sp_drugi = control = primask = basepri = faultmask = msplim = psplim = ipsr = 0;
    f_n = f_c = f_v = f_q = f_ge = 0; f_z = 1;
    R[14] = ~0u;
    spava = 0; trazi_reset = 0;
    R[13] = *(u32*)flash & ~3u;
    pc_sada = *(u32*)(flash + 4) & ~1u;
}
