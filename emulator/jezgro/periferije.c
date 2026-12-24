// Периферије STM32H533RE које програми за осцилоскоп користе: такт, ножице, прекиди, тајмери,
// DAC, DMA, ADC и серијска веза. Све друго памти уписано, а о томе што не ради јавља упозорење.
#include "jezgro.h"

// ---- простор регистара ----

static u32 reg_prostor[11][16384];
static u32 scs[1024];  // 0xE000E000
static u32 dwt_nula;
static u32 dwt_ctrl;

static u32* reg(u32 a) {
    u32 i;
    switch (a >> 16) {
        case 0x4000: i = 0; break;
        case 0x4001: i = 1; break;
        case 0x4002: i = 2; break;
        case 0x4003: i = 3; break;
        case 0x4202: i = 4; break;
        case 0x4203: i = 5; break;
        case 0x420C: i = 6; break;
        case 0x4400: i = 7; break;
        case 0x4402: i = 8; break;
        case 0x4600: i = 9; break;
        case 0x4700: i = 10; break;
        default: return 0;
    }
    return &reg_prostor[i][(a & 0xFFFF) >> 2];
}
#define REG(a) (*reg(a))

#define RCC 0x44020C00u
#define PWR 0x44020800u
#define EXTI 0x44022000u
#define GPIO(p) (0x42020000u + (u32)(p) * 0x400)
#define DAC 0x42028400u
#define ADC(i) (0x42028000u + (u32)(i) * 0x100)
#define FLASHR 0x40022000u

// ---- упозорења за корисника ----

static u32 upozorenja[64][2], upozorenja_n;
static u32 vec_upozoreno[64], vec_n;
static void upozori(u32 kod, u32 sta) {
    const u32 k = kod << 28 ^ sta;
    for (u32 i = 0; i < vec_n; i++) if (vec_upozoreno[i] == k) return;
    if (vec_n < 64) vec_upozoreno[vec_n++] = k;
    if (upozorenja_n < 64) { upozorenja[upozorenja_n][0] = kod; upozorenja[upozorenja_n++][1] = sta; }
}
enum { U_NEMA_TAKT = 1, U_NE_RADI = 2, U_I2C = 3, U_SPI = 4, U_BRZINA = 5 };

// ---- догађаји ----

enum { D_SYSTICK, D_TIM, D_ADC = D_TIM + 10, D_UART = D_ADC + 2, D_I2C = D_UART + 7, D_BROJ = D_I2C + 3 };
static u64 kad[D_BROJ], sledeci;
static int preracunaj, hitno;
static double kraj_us;

static void zakazi(int d, u64 t) {
    if (kad[d] == t) return;
    if (kad[d] == sledeci) preracunaj = 1;
    kad[d] = t;
    if (t < sledeci) sledeci = t;
}
static void odredi_granicu(void) {
    if (preracunaj) {
        preracunaj = 0;
        sledeci = NIKAD;
        for (int i = 0; i < D_BROJ; i++) if (kad[i] < sledeci) sledeci = kad[i];
    }
    granica = sledeci < kraj_rada ? sledeci : kraj_rada;
    if (hitno || granica < cik) granica = cik;
}

// ---- такт ----

static double mhz = 32, us0;          // такт процесора и време у тренутку cik0
static u64 cik0;
static u32 ppre[3] = {1, 1, 1};       // делиоци APB1, APB2, APB3

static double vreme_od(u64 t) { return us0 + (double)(i64)(t - cik0) / mhz; }
static void postavi_kraj(double us) {
    kraj_us = vreme_od(cik) + us;
    kraj_rada = cik + (u64)(us * mhz) + 1;
}
static double pll_ulaz(u32 izvor) {
    const u32 cr = REG(RCC);
    return izvor == 1 ? 64.0 / (1 << (cr >> 3 & 3)) : izvor == 2 ? 4 : izvor == 3 ? 24 : 0;
}
static void tim_uskladi_sve(void);
static void tim_novi_takt(void);
static void preracunaj_takt(void) {
    const u32 sw = REG(RCC + 0x1C) & 3, c2 = REG(RCC + 0x20);
    double f;
    if (sw == 3) {
        const u32 cfg = REG(RCC + 0x28), div = REG(RCC + 0x34), m = cfg >> 8 & 63;
        const double frak = (cfg & 16) ? (double)(REG(RCC + 0x38) >> 3 & 0x1FFF) / 8192.0 : 0;
        f = m ? pll_ulaz(cfg & 3) / m * ((div & 511) + 1 + frak) / ((div >> 9 & 127) + 1) : 0;
    } else f = pll_ulaz(sw == 0 ? 1 : sw == 1 ? 2 : 3);
    static const u16 h[16] = {1, 1, 1, 1, 1, 1, 1, 1, 2, 4, 8, 16, 64, 128, 256, 512};
    f /= h[c2 & 15];
    if (f < 0.01) f = 0.01;
    if (f > 250.5) upozori(U_BRZINA, (u32)(f + 0.5));
    tim_uskladi_sve();
    us0 = vreme_od(cik); cik0 = cik; mhz = f;
    for (int i = 0; i < 3; i++) { const u32 p = c2 >> (4 + i * 4) & 7; ppre[i] = p < 4 ? 1 : 2u << (p - 4); }
    kraj_rada = cik + (u64)((kraj_us - us0 > 0 ? kraj_us - us0 : 0) * mhz) + 1;
    tim_novi_takt();
}

// ---- прекиди ----

#define IRQOVA 133
static u32 ceka[5], ukljuceni[5], linija[5], aktivan[5];
static u8 prioritet[160];
static u32 systick_ceka, pendsv_ceka;
static u8 stek_izuz[32], stek_prio[32];
static int stek_n;
static u32 grupa_maska = 0xFF;       // део приоритета који одлучује о прекидању

static void irq(int n, int nivo) {
    const u32 b = 1u << (n & 31);
    if (nivo) { if (!(linija[n >> 5] & b)) { linija[n >> 5] |= b; if (!(aktivan[n >> 5] & b)) ceka[n >> 5] |= b; hitno = 1; } }
    else if (linija[n >> 5] & b) { linija[n >> 5] &= ~b; }
}
static u32 sistemski_prioritet(int broj) { return ((u8*)scs)[0xD18 + broj - 4]; }

static int kandidat(u32* prio) {
    u32 naj = 256; int br = 0;
    if (systick_ceka) { naj = sistemski_prioritet(15); br = 15; }
    if (pendsv_ceka) { const u32 p = sistemski_prioritet(14); if (p <= naj) { naj = p; br = 14; } }
    for (int w = 0; w < 5; w++) {
        u32 b = ceka[w] & ukljuceni[w];
        for (; b; b &= b - 1) { const int n = w * 32 + __builtin_ctz(b); if (prioritet[n] < naj) { naj = prioritet[n]; br = n + 16; } }
    }
    *prio = naj;
    return br;
}
static int najbolji_prekid(void) {
    hitno = 0;
    u32 p; const int br = kandidat(&p);
    if (!br || (primask | faultmask)) return 0;
    if (basepri && (p & grupa_maska) >= (basepri & grupa_maska)) return 0;
    for (int i = 0; i < stek_n; i++) if ((p & grupa_maska) >= (stek_prio[i] & grupa_maska)) return 0;
    return br;
}
static int ima_za_budjenje(void) { u32 p; return kandidat(&p) != 0; }
static void udji_u_prekid(int broj) {
    u32 p = 0;
    if (broj == 15) { systick_ceka = 0; p = sistemski_prioritet(15); }
    else if (broj == 14) { pendsv_ceka = 0; p = sistemski_prioritet(14); }
    else if (broj >= 16) { const int n = broj - 16; ceka[n >> 5] &= ~(1u << (n & 31)); aktivan[n >> 5] |= 1u << (n & 31); p = prioritet[n]; }
    else p = sistemski_prioritet(broj);
    if (stek_n < 32) { stek_izuz[stek_n] = (u8)broj; stek_prio[stek_n++] = (u8)p; }
}
static void izadji_iz_prekida(int broj) {
    if (stek_n) stek_n--;
    if (broj >= 16) {
        const int n = broj - 16; const u32 b = 1u << (n & 31);
        aktivan[n >> 5] &= ~b;
        if (linija[n >> 5] & b) ceka[n >> 5] |= b;
    }
    hitno = 1;
}
static u32 vtor(void) { return scs[0xD08 / 4]; }

// ---- SysTick ----

static u32 st_ctrl, st_load, st_pun;
static u64 st_kraj;                    // кад бројач следећи пут стиже до нуле
static u32 st_korak(void) { return (st_ctrl & 4) ? 1 : 8; }
static u32 st_vrednost(void) {
    if (!(st_ctrl & 1) || !st_load) return st_pun;
    return st_kraj > cik ? (u32)((st_kraj - cik) / st_korak()) : 0;
}
static void systick_dogadjaj(void) {
    st_ctrl |= 1u << 16;
    if (st_ctrl & 2) { systick_ceka = 1; hitno = 1; }
    st_kraj += (u64)(st_load + 1) * st_korak();
    zakazi(D_SYSTICK, st_kraj);
}

// ---- ножице ----

static u16 spolja_vezana[8], spolja_nivo[8], idr[8];
static u32 promena_izlaza[8][16];
static double led_upaljena, led_od;
static int led_stanje;
static u32 dor[2];                      // излаз DAC-а, 12 бита
static u32 dac_ukljucen(int k) { return REG(DAC) >> (k * 16) & 1; }

static u32 ulaz_porta(int p) {
    const u32 moder = REG(GPIO(p)), pupd = REG(GPIO(p) + 12), odr = REG(GPIO(p) + 20), od = REG(GPIO(p) + 4);
    u32 r = 0;
    for (int i = 0; i < 16; i++) {
        const u32 m = moder >> i * 2 & 3, pu = pupd >> i * 2 & 3;
        u32 v;
        if (m == 3) v = 0;
        else if (m == 1 && !((od >> i & 1) && (odr >> i & 1))) v = odr >> i & 1;
        else if (spolja_vezana[p] >> i & 1) v = spolja_nivo[p] >> i & 1;
        else v = pu == 1;
        r |= v << i;
    }
    return r;
}
static void exti_irq(void) {
    const u32 c = (REG(EXTI + 12) | REG(EXTI + 16)) & REG(EXTI + 0x80);
    for (int i = 0; i < 16; i++) irq(11 + i, c >> i & 1);
}
static void osvezi_ulaz(int p) {
    const u16 novo = (u16)ulaz_porta(p), staro = idr[p], raz = novo ^ staro;
    if (!raz) return;
    idr[p] = novo;
    for (int i = 0; i < 16; i++) {
        if (!(raz >> i & 1) || (REG(EXTI + 0x60 + (u32)(i & 12)) >> (i & 3) * 8 & 0xFF) != (u32)p) continue;
        if (novo >> i & 1) { if (REG(EXTI) >> i & 1) REG(EXTI + 12) |= 1u << i; }
        else if (REG(EXTI + 4) >> i & 1) REG(EXTI + 16) |= 1u << i;
    }
    exti_irq();
}
/** Диода LD2 је на PA5: светли сразмерно времену које је ножица провела на високом нивоу. */
static void osvezi_led(void) {
    const u32 m = REG(GPIO(0)) >> 10 & 3;
    const double sad = vreme_od(cik);
    if (led_stanje) led_upaljena += sad - led_od;
    led_od = sad;
    led_stanje = m == 1 && (REG(GPIO(0) + 20) >> 5 & 1);
}
static void gpio_pisi(int p, u32 r, u32 x) {
    u32* g = reg(GPIO(p));
    const u32 stari = g[5];
    if (p == 0) osvezi_led();
    switch (r) {
        case 0: case 4: case 8: case 12: case 0x20: case 0x24: case 0x2C: g[r / 4] = x; break;
        case 0x14: g[5] = x & 0xFFFF; break;
        case 0x18: g[5] = ((g[5] & ~(x >> 16)) | (x & 0xFFFF)) & 0xFFFF; break;
        case 0x28: g[5] &= ~(x & 0xFFFF); break;
        default: return;
    }
    for (u32 z = stari ^ g[5]; z; z &= z - 1) promena_izlaza[p][__builtin_ctz(z)]++;
    if (p == 0) osvezi_led();
    osvezi_ulaz(p);
}

// ---- DMA ----

static u16 kanali_zahteva[256];        // који канали чекају на дати захтев
static u16 dma_otvoren;                // захтеви DAC-а који још нису услужени

static u32 kanal_adresa(int k) { return 0x40020050u + (u32)(k >> 3) * 0x1000 + (u32)(k & 7) * 0x80; }
static void reg_pisi(u32 a, u32 x, int v);
static u32 reg_citaj(u32 a);

static void dma_irq(int k) {
    const u32* c = reg(kanal_adresa(k));
    irq((k < 8 ? 27 : 90) + (k & 7), (c[4] & c[5] & 0x7F00) != 0);
}
static u32 dma_uzmi(u32 a, u32 vel) {
    if (a - RAM0 <= RAMV - 4) { const u8* p = ram + (a - RAM0); return vel == 0 ? *p : vel == 1 ? *(u16*)p : *(u32*)p; }
    if (a - FLASH0 <= FLASHV - 4) { const u8* p = flash + (a - FLASH0); return vel == 0 ? *p : vel == 1 ? *(u16*)p : *(u32*)p; }
    if (!reg(a)) return 0;
    return reg_citaj(a & ~3u) >> (a & 3) * 8;
}
static void dma_stavi(u32 a, u32 x, u32 vel) {
    if (a - RAM0 <= RAMV - 4) {
        u8* p = ram + (a - RAM0);
        prljavo = 1;
        if (vel == 0) *p = (u8)x; else if (vel == 1) *(u16*)p = (u16)x; else *(u32*)p = x;
    } else if (reg(a)) reg_pisi(a, x, 1 << vel);
}
static void dma_mapa(void) {
    memset(kanali_zahteva, 0, sizeof kanali_zahteva);
    for (int k = 0; k < 16; k++) { const u32* c = reg(kanal_adresa(k)); if ((c[5] & 5) == 1 && !(c[17] & 1u << 9)) kanali_zahteva[c[17] & 0xFF] |= (u16)(1u << k); }
}
/** Преноси један податак; враћа 0 кад је канал завршио посао. */
static int dma_korak(int k) {
    u32* c = reg(kanal_adresa(k));
    const u32 t1 = c[16], t2 = c[17], sv = t1 & 3, dv = t1 >> 16 & 3;
    u32 ostalo = c[18] & 0xFFFF;
    if (ostalo) {
        u32 x = dma_uzmi(c[19], sv);
        if (sv == 0) x = (t1 >> 11 & 1) ? (u32)(i32)(i8)x : (u8)x;
        else if (sv == 1) x = (t1 >> 11 & 1) ? (u32)(i32)(i16)x : (u16)x;
        c[19] += (t1 & 8) ? 1u << sv : 0;
        dma_stavi(c[20], x, dv);
        c[20] += (t1 & 1u << 19) ? 1u << dv : 0;
        ostalo -= ostalo < 1u << sv ? ostalo : 1u << sv;
        c[18] = (c[18] & 0xFFFF0000u) | ostalo;
        // пола блока: блок се памти у помоћном регистру који програм не види
        if (ostalo && ostalo <= c[24] / 2 && !c[25]) { c[25] = 1; c[4] |= 1u << 9; if (c[5] & 1u << 9) dma_irq(k); }
        if (ostalo) return 1;
    }
    const u32 veza = c[31], tcem = t2 >> 30;
    if (tcem != 3 || !(veza & 0xFFFC)) { c[4] |= 1u << 8; }
    if (!(veza & 0xFFFC) && !(veza >> 25)) {
        c[5] &= ~1u; c[4] |= 1; dma_mapa(); dma_irq(k);
        return 0;
    }
    u32 a = (c[0] & 0xFFFF0000u) | (veza & 0xFFFC);
    if (veza & 1u << 31) { c[16] = dma_uzmi(a, 2); a += 4; }
    if (veza & 1u << 30) { c[17] = dma_uzmi(a, 2); a += 4; dma_mapa(); }
    if (veza & 1u << 29) { c[18] = dma_uzmi(a, 2); a += 4; }
    if (veza & 1u << 28) { c[19] = dma_uzmi(a, 2); a += 4; }
    if (veza & 1u << 27) { c[20] = dma_uzmi(a, 2); a += 4; }
    if ((k & 7) >= 6) { if (veza & 1u << 26) { c[21] = dma_uzmi(a, 2); a += 4; } if (veza & 1u << 25) { c[22] = dma_uzmi(a, 2); a += 4; } }
    if (veza & 1u << 16) c[31] = dma_uzmi(a, 2);
    c[24] = c[18] & 0xFFFF; c[25] = 0;
    dma_irq(k);
    return !(c[5] & 1u << 16);
}
/** Захтев периферије за једним преносом. Враћа 0 ако га нико не слуша. */
static int dma_zahtev(u32 z) {
    u32 m = kanali_zahteva[z];
    if (!m) return 0;
    for (; m; m &= m - 1) {
        const int k = __builtin_ctz(m);
        const u32 blok = REG(kanal_adresa(k) + 0x44) >> 11 & 1;
        if (blok) { while ((REG(kanal_adresa(k) + 0x48) & 0xFFFF) && dma_korak(k)) if (REG(kanal_adresa(k) + 100)) break; }
        else {
            const u32 t1 = REG(kanal_adresa(k) + 0x40);
            for (u32 n = (t1 >> 4 & 63) + 1; n; n--) if (!dma_korak(k)) break;
        }
    }
    return 1;
}
static void dac_dovrsi(void);
static void uart_dma_sve(void);
static void dma_pisi(int k, u32 r, u32 x) {
    u32* c = reg(kanal_adresa(k));
    if (r == 0x0C) { c[4] &= ~(x & 0x7F00); dma_irq(k); return; }
    if (r == 0x10) return;
    if (r == 0x14) {
        const u32 pre = c[5];
        if (x & 2) { c[5] = 0; c[4] = 1; dma_mapa(); dma_irq(k); return; }
        c[5] = (x & ~2u) | (pre & 1);
        if (x & 4) { if (c[5] & 1) c[4] |= 1u << 13; }
        if ((x & 1) && !(pre & 1)) {
            c[4] &= ~1u; c[24] = c[18] & 0xFFFF; c[25] = 0;
            if (!(c[18] & 0xFFFF) && (c[31] & 0xFFFC)) dma_korak(k);
        }
        dma_mapa(); dma_irq(k);
        if ((c[5] & 5) == 1) {
            if (c[17] & 1u << 9) { for (int n = 0; n < 1 << 20 && (c[5] & 5) == 1; n++) if (!dma_korak(k)) break; }
            else { dac_dovrsi(); uart_dma_sve(); }
        }
        return;
    }
    if (r == 0x44) { c[17] = x; dma_mapa(); return; }
    if (r == 0x60 || r == 0x64) return;
    c[r / 4] = x;
}

// ---- DAC ----

#define IZLAZA (1u << 17)
static double izlaz_t[IZLAZA];
static u32 izlaz_v[IZLAZA], izlaz_n;

static u64 izlaz_poslednji;
static void izlaz(u64 t) {
    // DAC не може да прати промене брже од пар стотина наносекунди, па се такве спајају у једну.
    if (izlaz_n && t - izlaz_poslednji < (u64)(mhz * 0.2)) { izlaz_v[(izlaz_n - 1) & (IZLAZA - 1)] = (dac_ukljucen(0) ? dor[0] : 0) | (dac_ukljucen(1) ? dor[1] << 12 : 0); return; }
    izlaz_poslednji = t;
    const u32 i = izlaz_n++ & (IZLAZA - 1);
    izlaz_t[i] = vreme_od(t);
    izlaz_v[i] = (dac_ukljucen(0) ? dor[0] : 0) | (dac_ukljucen(1) ? dor[1] << 12 : 0);
}
static u32 dac_dhr(int k) { return REG(DAC + 8 + (u32)k * 12) & 0xFFF; }
static u32 trougao[2];
static u32 dac_zahtev_ceka;

static void dac_prebaci(int k) {
    const u32 cr = REG(DAC) >> k * 16;
    u32 v = dac_dhr(k);
    if (cr >> 7 & 1) {  // троугао
        const u32 vrh = (2u << (cr >> 8 & 15)) - 1, p = trougao[k]++ % (2 * vrh);
        v += p < vrh ? p : 2 * vrh - p;
        if (v > 4095) v = 4095;
    } else if (cr >> 6 & 1) {  // шум
        u32 l = trougao[k] ? trougao[k] : 0xAAA;
        l = l >> 1 | ((l ^ l >> 1 ^ l >> 4 ^ l >> 6 ^ 1) & 1) << 11;
        trougao[k] = l; v += l & ((2u << (cr >> 8 & 15)) - 1);
        if (v > 4095) v = 4095;
    }
    dor[k] = v;
    REG(DAC + 0x2C + (u32)k * 4) = v;
}
static void dac_okini(u32 izvor, u64 t) {
    const u32 cr = REG(DAC);
    int bilo = 0;
    for (int k = 0; k < 2; k++) {
        const u32 c = cr >> k * 16;
        if ((c & 3) != 3 || (c >> 2 & 15) != izvor) continue;
        dac_prebaci(k); bilo = 1;
        if (c >> 12 & 1) {
            if (dac_zahtev_ceka >> k & 1) REG(DAC + 0x34) |= 1u << (13 + k * 16);
            else if (!dma_zahtev(2 + (u32)k)) dac_zahtev_ceka |= 1u << k;
        }
    }
    if (bilo) izlaz(t);
}
static void dac_dovrsi(void) {
    for (int k = 0; k < 2; k++) if ((dac_zahtev_ceka >> k & 1) && dma_zahtev(2 + (u32)k)) dac_zahtev_ceka &= ~(1u << k);
}
static void dac_irq(void) {
    const u32 cr = REG(DAC), sr = REG(DAC + 0x34);
    irq(38, ((sr >> 13 & 1) && (cr >> 13 & 1)) || ((sr >> 29 & 1) && (cr >> 29 & 1)));
}
/** Колико окидања од датог извора сме да се обради одједном, а да прекиди DMA не закасне. */
static u32 dac_paket(u32 izvor) {
    const u32 cr = REG(DAC);
    u32 n = 0;
    for (int k = 0; k < 2; k++) {
        const u32 c = cr >> k * 16;
        if ((c & 3) != 3 || (c >> 2 & 15) != izvor) continue;
        if (!n) n = 16;
        if (!(c >> 12 & 1)) continue;
        for (u32 m = kanali_zahteva[2 + k]; m; m &= m - 1) {
            const u32* d = reg(kanal_adresa(__builtin_ctz(m)));
            u32 b = d[18] & 0xFFFF;
            if (!d[25] && (d[5] & 1u << 9) && b > d[24] / 2) b -= d[24] / 2;
            b >>= d[16] & 3;
            if (b < n) n = b ? b : 1;
        }
    }
    return n;
}
static void tim_zakazi_sve(void);
static void dac_pisi(u32 r, u32 x) {
    u32* d = reg(DAC);
    const u32 pre = d[0];
    int k1 = 0, k2 = 0;
    switch (r) {
        case 0x00:
            d[0] = x;
            d[13] = (d[13] & ~(1u << 11 | 1u << 27)) | (x & 1) << 11 | (x >> 16 & 1) << 27;
            for (int k = 0; k < 2; k++) if (!(x >> (12 + k * 16) & 1)) dac_zahtev_ceka &= ~(1u << k);
            if ((pre ^ x) & 0x00010001) izlaz(cik);
            tim_zakazi_sve(); dac_irq(); return;
        case 0x04:
            for (int k = 0; k < 2; k++) if ((x >> k & 1) && (d[0] >> k * 16 & 3) == 3) { dac_prebaci(k); k1 = 1; }
            if (k1) izlaz(cik);
            return;
        case 0x08: d[2] = x & 0xFFF; k1 = 1; break;
        case 0x0C: d[2] = x >> 4 & 0xFFF; k1 = 1; break;
        case 0x10: d[2] = (x & 0xFF) << 4; k1 = 1; break;
        case 0x14: d[5] = x & 0xFFF; k2 = 1; break;
        case 0x18: d[5] = x >> 4 & 0xFFF; k2 = 1; break;
        case 0x1C: d[5] = (x & 0xFF) << 4; k2 = 1; break;
        case 0x20: d[2] = x & 0xFFF; d[5] = x >> 16 & 0xFFF; k1 = k2 = 1; break;
        case 0x24: d[2] = x >> 4 & 0xFFF; d[5] = x >> 20 & 0xFFF; k1 = k2 = 1; break;
        case 0x28: d[2] = (x & 0xFF) << 4; d[5] = (x >> 8 & 0xFF) << 4; k1 = k2 = 1; break;
        case 0x34: for (int k = 0; k < 2; k++) if (x >> (13 + k * 16) & 1) { d[13] &= ~(1u << (13 + k * 16)); dac_zahtev_ceka &= ~(1u << k); } dac_irq(); return;
        case 0x2C: case 0x30: return;
        default: d[r / 4] = x; return;
    }
    int bilo = 0;
    if (k1 && (d[0] & 3) == 1) { dac_prebaci(0); bilo = 1; }
    if (k2 && (d[0] >> 16 & 3) == 1) { dac_prebaci(1); bilo = 1; }
    if (bilo) izlaz(cik);
}

// ---- ADC ----

typedef struct { u64 t; u32 korak, rang, radi; } Adc;
static Adc adc[2];
static u16 analogno[20];
static u32 adc_citano[20], adc_redosled[20], adc_vidjeno;

static u32 adc_dl(void) {
    const u32 ccr = REG(ADC(3) + 8), ck = ccr >> 16 & 3;
    static const u16 p[16] = {1, 2, 4, 6, 8, 10, 12, 16, 32, 64, 128, 256, 256, 256, 256, 256};
    return ck ? 1u << (ck - 1) : p[ccr >> 18 & 15];
}
static u32 adc_kanal(int i, u32 rang) {
    const u32 a = ADC(i) + 0x30, m = rang + 1;
    return REG(a + m / 5 * 4) >> (m % 5) * 6 & 31;
}
static void adc_irq(int i) { const u32* d = reg(ADC(i)); irq(i ? 69 : 37, (d[0] & d[1] & 0x7FF) != 0); }
static u32 adc_trajanje(int i) {
    static const u16 uz[8] = {5, 13, 25, 49, 95, 185, 495, 1281};  // удвојени тактови узорковања
    const u32 k = adc_kanal(i, adc[i].rang), s = k < 10 ? REG(ADC(i) + 0x14) >> k * 3 : REG(ADC(i) + 0x18) >> (k - 10) * 3;
    static const u8 rez[4] = {25, 21, 17, 13};
    const u32 c2 = REG(ADC(i) + 0x10), puta = (c2 & 1) ? 2u << (c2 >> 2 & 7) : 1;
    return (uz[s & 7] + rez[REG(ADC(i) + 0xC) >> 3 & 3]) * adc_dl() * puta / 2;
}
static void adc_zakazi(int i) {
    const u32 cf = REG(ADC(i) + 0xC);
    // Брзо непрекидно мерење преко DMA обрађује се у пакетима.
    zakazi(D_ADC + i, adc[i].radi ? adc[i].t + ((cf >> 13 & 1) && (cf & 1) ? 1000 : 0) : NIKAD);
}
static void adc_kreni(int i, u64 t) {
    if (adc[i].radi) return;
    adc[i].radi = 1;
    adc[i].t = t + adc_trajanje(i);
    adc_zakazi(i);
}
static void adc_radi_do(int i) {
    u32* d = reg(ADC(i));
    int bilo = 0;
    while (adc[i].radi && adc[i].t <= cik) {
        const u32 k = adc_kanal(i, adc[i].rang) % 20, cf = d[3], duzina = d[12] & 15;
        u32 v = k == 17 ? 1502 : k == 16 ? 950 : analogno[k];
        adc_citano[k]++;
        if (!(adc_vidjeno >> k & 1)) { adc_redosled[__builtin_popcount(adc_vidjeno)] = k; adc_vidjeno |= 1u << k; }
        v >>= (cf >> 3 & 3) * 2;
        if (d[4] & 1) v = (v * (2u << (d[4] >> 2 & 7)) >> (d[4] >> 5 & 15)) & 0xFFFF;
        else if (cf >> 15 & 1) v <<= 4;
        if ((d[0] & 4) && !(cf & 1)) d[0] |= 16;
        if (!(d[0] & 16) || (cf >> 12 & 1)) d[16] = v;
        d[0] |= 4 | 2; bilo = 1;
        if ((cf & 1) && dma_zahtev((u32)i)) d[0] &= ~4u;
        if (adc[i].rang < duzina) { adc[i].rang++; if (cf >> 16 & 1) adc[i].radi = 0; }
        else {
            adc[i].rang = 0;
            d[0] |= 8;
            if (!(cf >> 13 & 1)) { adc[i].radi = 0; if (!(cf >> 10 & 3)) d[2] &= ~4u; }
        }
        if (adc[i].radi) adc[i].t += adc_trajanje(i);
    }
    if (bilo) adc_irq(i);
    adc_zakazi(i);
}
static void adc_okini(u32 izvor, u64 t) {
    for (int i = 0; i < 2; i++) { const u32 cf = REG(ADC(i) + 0xC); if ((cf >> 10 & 3) && (cf >> 5 & 31) == izvor && (REG(ADC(i) + 8) & 4)) adc_kreni(i, t); }
}
static void adc_pisi(int i, u32 r, u32 x) {
    u32* d = reg(ADC(i));
    if (i == 3) { d[r / 4] = x; return; }
    if (i > 1) return;
    adc_radi_do(i);
    switch (r) {
        case 0: d[0] &= ~x; break;
        case 4: d[1] = x; break;
        case 8:
            d[2] = (d[2] & 0x3Fu) | (x & 0x70000000u);
            if (x & 1u << 31) break;  // калибрација је одмах готова
            if (x & 2) { d[2] &= ~7u; d[0] &= ~1u; adc[i].radi = 0; break; }
            if ((x & 1) && !(d[2] & 1)) { d[2] |= 1; d[0] |= 1; }
            if (x & 16) { d[2] &= ~4u; adc[i].radi = 0; adc[i].rang = 0; }
            if ((x & 4) && (d[2] & 1) && !(d[2] & 4)) { d[2] |= 4; adc[i].rang = 0; if (!(d[3] >> 10 & 3)) adc_kreni(i, cik); tim_zakazi_sve(); }
            break;
        case 0x40: return;
        default: d[r / 4] = x; tim_zakazi_sve();
    }
    adc_irq(i); adc_zakazi(i);
}

// ---- тајмери ----

typedef struct { u64 t0; u32 c, psc, arr, po, rep, smer; } Tim;
static Tim tim[10];
static const u32 tim_baza[10] = {0x40012C00, 0x40000000, 0x40000400, 0x40000800, 0x40000C00, 0x40001000, 0x40001400, 0x40013400, 0x40001800, 0x40014000};  // 1 2 3 4 5 6 7 8 12 15
static const u8 tim_dac[10] = {1, 2, 98, 3, 4, 5, 6, 7, 99, 8};     // број извора окидања у DAC-у
static const u8 tim_adc[10] = {9, 11, 4, 12, 0, 13, 17, 7, 0, 14};
static const u8 tim_irq_up[10] = {42, 45, 46, 47, 48, 49, 50, 66, 120, 71}, tim_irq_cc[10] = {44, 45, 46, 47, 48, 49, 50, 68, 120, 71};
static const u8 tim_dma_up[10] = {62, 76, 81, 87, 92, 4, 5, 69, 255, 95}, tim_dma_cc[10] = {58, 72, 77, 83, 88, 255, 255, 65, 255, 94};
#define TIM_NAJVISE(i) ((i) == 1 || (i) == 4 ? ~0u : 0xFFFFu)

static u32 dac_izvor(int i) { return tim_dac[i]; }
static void tim_po(int i) {
    const u32 p = ppre[(i == 0 || i == 7 || i == 9) ? 1 : 0];
    tim[i].po = (tim[i].psc + 1) * (p > 2 ? p / 2 : 1);
}
static void tim_irq(int i) {
    const u32* d = reg(tim_baza[i]);
    const u32 z = d[4] & d[3];
    if (tim_irq_up[i] == tim_irq_cc[i]) irq(tim_irq_up[i], (z & 0x5F) != 0);
    else { irq(tim_irq_up[i], z & 1); irq(tim_irq_cc[i], (z & 0x1E) != 0); }
}
static u32 tim_periodu(int i) { const u32 a = tim[i].arr; return (REG(tim_baza[i]) >> 5 & 3) ? (a ? a : 1) : a + 1; }  // 0 значи 2^32
static u32 tim_poredi(int i, int k) {
    const u32 v = REG(tim_baza[i] + 0x34 + (u32)k * 4) & TIM_NAJVISE(i);
    return tim[i].smer ? (tim[i].arr >= v ? tim[i].arr - v : ~0u) : v;
}
static int tim_kanala(int i) { return i == 5 || i == 6 ? 0 : i >= 8 ? 2 : 4; }
/** Ко све слуша TRGO: бит 0 DAC, бит 1 ADC. */
static int tim_slusa(int i) {
    const u32 mms = REG(tim_baza[i] + 4) >> 4 & 7;
    if (mms != 2) return 0;
    int s = 0;
    const u32 cr = REG(DAC), iz = dac_izvor(i);
    for (int k = 0; k < 2; k++) if ((cr >> k * 16 & 3) == 3 && (cr >> (k * 16 + 2) & 15) == iz) s |= 1;
    for (int a = 0; a < 2; a++) { const u32 cf = REG(ADC(a) + 0xC); if ((cf >> 10 & 3) && (REG(ADC(a) + 8) & 4) && tim_adc[i] && (cf >> 5 & 31) == tim_adc[i]) s |= 2; }
    return s;
}
static void tim_dogodilo_se(int i, u64 t, int slusa) {  // догађај освежавања
    u32* d = reg(tim_baza[i]);
    if (d[0] & 2) return;  // UDIS
    if (tim[i].psc != d[10] || tim[i].arr != d[11]) { tim[i].psc = d[10] & 0xFFFF; tim[i].arr = d[11]; tim_po(i); }
    tim[i].rep = d[12] & 0xFFFF;
    d[4] |= 1;
    if (slusa & 1) dac_okini(dac_izvor(i), t);
    if (slusa & 2) adc_okini(tim_adc[i], t);
    if ((d[3] & 1u << 8) && tim_dma_up[i] != 255) dma_zahtev(tim_dma_up[i]);
    if (d[0] & 8) { d[0] &= ~1u; }
}
static void tim_uskladi(int i) {
    u32* d = reg(tim_baza[i]);
    Tim* T = &tim[i];
    if (!(d[0] & 1) || cik < T->t0 + T->po) return;
    const int kan = tim_kanala(i);
    if (!kan) {  // прост тајмер усред периоде: само бројач иде даље
        const u64 n = (cik - T->t0) / T->po;
        const u32 per = tim_periodu(i);
        if (per > T->c && n < per - T->c) { T->c += (u32)n; T->t0 += n * T->po; return; }
    }
    const int slusa = tim_slusa(i);
    const u32 sr = d[4];
    for (;;) {
        const u64 n = (cik - T->t0) / T->po;
        const u32 per = tim_periodu(i);
        const u64 P = per ? per : 1ull << 32;
        u64 do_kraja = T->c < P ? P - T->c : (u64)TIM_NAJVISE(i) + 1 - T->c;
        const u64 kraj = n < do_kraja ? T->c + n : T->c + do_kraja;
        for (int k = 0; k < kan; k++) {
            const u32 v = tim_poredi(i, k);
            if (v == ~0u || !((v > T->c && v <= kraj) || (v == 0 && kraj >= P))) continue;
            d[4] |= 2u << k;
            if ((d[3] >> (9 + k) & 1) && tim_dma_cc[i] != 255) dma_zahtev(tim_dma_cc[i] + (u32)k);
            if (i == 1 && k == 1) adc_okini(3, cik); else if (i == 2 && k == 3) adc_okini(13, cik); else if (i == 0 && k < 3) adc_okini((u32)k, cik);
        }
        if (n < do_kraja) { T->c += (u32)n; T->t0 += n * T->po; break; }
        T->t0 += do_kraja * T->po;
        T->c = 0;
        if (d[0] >> 5 & 3) T->smer ^= 1;
        if (T->rep) { T->rep--; continue; }
        tim_dogodilo_se(i, T->t0, slusa);
        if (!(d[0] & 1)) break;
        // Нико не слуша: преостале целе периоде само прескачем.
        if (!slusa && !(d[3] & 0x1F1F) && T->psc == (d[10] & 0xFFFF) && T->arr == d[11] && !(d[12] & 0xFFFF)) {
            const u64 cela = (u64)T->po * (per ? tim_periodu(i) : 1ull << 32), m = cela ? (cik - T->t0) / cela : 0;
            if (m) { T->t0 += m * cela; for (int k = 0; k < kan; k++) if (tim_poredi(i, k) <= T->arr) d[4] |= 2u << k; if ((d[0] >> 5 & 3) && (m & 1)) T->smer ^= 1; }
        }
    }
    if (d[4] != sr) tim_irq(i);
}
static void tim_zakazi(int i) {
    const u32* d = reg(tim_baza[i]);
    const Tim* T = &tim[i];
    if (!(d[0] & 1)) { zakazi(D_TIM + i, NIKAD); return; }
    const int slusa = tim_slusa(i);
    u64 t = NIKAD;
    const u32 per = tim_periodu(i);
    const u64 P = per ? per : 1ull << 32, do_kraja = T->c < P ? P - T->c : (u64)TIM_NAJVISE(i) + 1 - T->c;
    if ((d[3] & 0x101) || slusa || (d[0] & 8)) {
        u64 k = do_kraja;
        if (slusa == 1 && !(d[3] & 0x101) && !(d[0] & 8)) { const u32 m = dac_paket(dac_izvor(i)); if (m > 1) k += (m - 1) * P; }
        t = T->t0 + k * T->po;
    }
    if (d[3] & 0x1E1E) {
        for (int k = 0; k < tim_kanala(i); k++) {
            if (!(d[3] >> (1 + k) & 1) && !(d[3] >> (9 + k) & 1)) continue;
            const u32 v = tim_poredi(i, k);
            if (v == ~0u || v >= P) continue;
            const u64 u = T->t0 + (v > T->c ? v - T->c : do_kraja + v) * T->po;
            if (u < t) t = u;
        }
    }
    zakazi(D_TIM + i, t);
}
static void tim_uskladi_sve(void) { for (int i = 0; i < 10; i++) tim_uskladi(i); }
static void tim_zakazi_sve(void) { for (int i = 0; i < 10; i++) if (REG(tim_baza[i]) & 1) tim_zakazi(i); }
static void tim_novi_takt(void) { for (int i = 0; i < 10; i++) tim_po(i); tim_zakazi_sve(); }
static u32 tim_cnt(int i) { return tim[i].smer ? tim[i].arr - tim[i].c : tim[i].c; }
// Најранији тренутак у ком може да се промени неки бит статуса, пошто је тајмер усклађен.
static u64 tim_sledece(int i) {
    const Tim* T = &tim[i];
    if (!(REG(tim_baza[i]) & 1)) return NIKAD;
    const u32 per = tim_periodu(i);
    if (per <= T->c) return cik;
    u32 d = per - T->c;
    for (int k = 0; k < tim_kanala(i); k++) { const u32 v = tim_poredi(i, k); if (v != ~0u && v > T->c && v - T->c < d) d = v - T->c; }
    return T->t0 + (u64)d * T->po;
}
static u32 tim_citaj(int i, u32 r) {
    tim_uskladi(i);
    if (r == 0x24) return tim_cnt(i);
    return REG(tim_baza[i] + r);
}
static void tim_pisi(int i, u32 r, u32 x) {
    u32* d = reg(tim_baza[i]);
    Tim* T = &tim[i];
    tim_uskladi(i);
    switch (r) {
        case 0x00: {
            const u32 pre = d[0];
            d[0] = x;
            if (!(x >> 5 & 3)) { const u32 s = x >> 4 & 1; if (s != T->smer) { T->c = T->arr - T->c; T->smer = s; } }
            if ((x & 1) && !(pre & 1)) T->t0 = cik;
            break;
        }
        case 0x10: d[4] &= x | ~0x3FFFFu; tim_irq(i); break;
        case 0x14:
            if (x & 1) {
                T->psc = d[10] & 0xFFFF; T->arr = d[11]; tim_po(i); T->c = 0; T->t0 = cik; T->rep = d[12] & 0xFFFF;
                if (!(d[0] & 4)) { d[4] |= 1; if (d[3] & 1u << 8 && tim_dma_up[i] != 255) dma_zahtev(tim_dma_up[i]); }
                const int s = tim_slusa(i);
                if (s & 1) dac_okini(dac_izvor(i), cik);
                if (s & 2) adc_okini(tim_adc[i], cik);
            }
            d[4] |= x & 0x5E; tim_irq(i); break;
        case 0x24: T->c = T->smer ? T->arr - x : x; T->t0 = cik; break;
        case 0x28: d[10] = x & 0xFFFF; break;
        case 0x2C: d[11] = x & TIM_NAJVISE(i); if (!(d[0] & 0x80)) { if (T->smer) T->c = tim_cnt(i) <= d[11] ? d[11] - tim_cnt(i) : 0; T->arr = d[11]; } break;
        default: d[r / 4] = x; if (r == 0x0C) tim_irq(i);
    }
    tim_zakazi(i);
}

// ---- серијска веза ----

static const u32 uart_baza[7] = {0x40013800, 0x40004400, 0x40004800, 0x40004C00, 0x40005000, 0x40006400, 0x44002400};  // 1 2 3 4 5 6 LP1
static const u8 uart_irqovi[7] = {58, 59, 60, 61, 62, 85, 63}, uart_dma[7] = {21, 23, 25, 27, 29, 31, 45};
typedef struct { u64 t, tr; u32 n, zauzet; } Uart;
static Uart uart[7];
#define SERIJSKIH 65536u
static u8 ser_izlaz[SERIJSKIH], ser_koji[SERIJSKIH], ser_ulaz[4096];
static u32 ser_n, ser_ul_n, ser_ul_p;

static u32 uart_slovo(int i) {
    const u32* d = reg(uart_baza[i]);
    const u32 p = i == 0 ? ppre[1] : i == 6 ? ppre[2] : ppre[0];
    static const u16 ps[16] = {1, 2, 4, 6, 8, 10, 12, 16, 32, 64, 128, 256, 256, 256, 256, 256};
    u32 brr = d[3] & 0xFFFFF;
    if (i == 6) brr /= 256;
    else if (d[0] & 1u << 15) brr = ((brr & 0xFFF0) | (brr & 7) << 1) / 2;
    if (!brr) brr = 1;
    return brr * p * ps[d[11] & 15] * 10;
}
static void uart_stanje(int i) {
    u32* d = reg(uart_baza[i]);
    const u32 dub = (d[0] & 1u << 29) ? 8 : 1;
    u32 s = d[7] & ~(1u << 7 | 1u << 6 | 1u << 21 | 1u << 22 | 1u << 23);
    if (uart[i].n < dub) s |= 1u << 7;
    if (!uart[i].zauzet && !uart[i].n) s |= 1u << 6 | 1u << 23;
    if ((d[0] & 9) == 9) s |= 1u << 21; if ((d[0] & 5) == 5) s |= 1u << 22;
    d[7] = s;
    const u32 c1 = d[0];
    irq(uart_irqovi[i], ((s >> 7 & 1) && (c1 >> 7 & 1)) || ((s >> 6 & 1) && (c1 >> 6 & 1)) || ((s & 0x28) && (c1 >> 5 & 1)) || ((s >> 4 & 1) && (c1 >> 4 & 1))
        || ((s >> 23 & 1) && (c1 >> 30 & 1)) || (dub > 1 && (d[2] >> 23 & 1) && uart[i].n <= 4) || ((s >> 5 & 1) && (d[2] >> 28 & 1)));
    u64 t = uart[i].zauzet ? uart[i].t : NIKAD;
    if (i == 1 && ser_ul_p != ser_ul_n && (d[0] & 5) == 5 && !(s >> 5 & 1) && uart[i].tr < t) t = uart[i].tr;
    if (i == 1 && uart[i].zauzet == 0 && t == NIKAD && uart[i].tr != NIKAD && ser_ul_p == ser_ul_n && !(s & 16) && uart[i].tr > cik) t = uart[i].tr;
    zakazi(D_UART + i, t);
}
static void uart_posalji(int i, u32 x) {
    u32* d = reg(uart_baza[i]);
    if ((d[0] & 9) != 9) return;
    const u32 k = ser_n++ & (SERIJSKIH - 1);
    ser_izlaz[k] = (u8)x; ser_koji[k] = (u8)i;
    if (!uart[i].zauzet) { uart[i].zauzet = 1; uart[i].t = cik + uart_slovo(i); }
    else uart[i].n++;
}
static void uart_dma_pumpaj(int i) {
    const u32* d = reg(uart_baza[i]);
    for (int g = 0; g < 16 && (d[2] & 0x80) && (d[0] & 9) == 9; g++) {
        uart_stanje(i);
        if (!(d[7] >> 7 & 1) || !dma_zahtev(uart_dma[i] + 1u)) break;
    }
}
static void uart_dma_sve(void) { for (int i = 0; i < 7; i++) if (REG(uart_baza[i] + 8) & 0x80) { uart_dma_pumpaj(i); uart_stanje(i); } }
static void uart_dogadjaj(int i) {
    u32* d = reg(uart_baza[i]);
    Uart* u = &uart[i];
    if (u->zauzet && u->t <= cik) {
        if (u->n) { u->n--; u->t += uart_slovo(i); } else u->zauzet = 0;
        uart_dma_pumpaj(i);
    }
    if (i == 1 && u->tr <= cik && !(d[7] >> 5 & 1) && (d[0] & 5) == 5) {
        if (ser_ul_p != ser_ul_n) {
            d[9] = ser_ulaz[ser_ul_p++ & 4095]; d[7] |= 1u << 5;
            u->tr = cik + uart_slovo(i);
            if ((d[2] & 0x40) && dma_zahtev(uart_dma[i])) d[7] &= ~(1u << 5);
        } else { d[7] |= 1u << 4; u->tr = NIKAD; }
    }
    uart_stanje(i);
}
static void uart_pisi(int i, u32 r, u32 x) {
    u32* d = reg(uart_baza[i]);
    switch (r) {
        case 0x18: if (x & 8) d[7] &= ~(1u << 5); if (x & 16) uart[i].n = 0; break;
        case 0x1C: case 0x24: return;
        case 0x20: d[7] &= ~(x & 0x121BDFu); break;
        case 0x28: uart_posalji(i, x & 0x1FF); break;
        default: d[r / 4] = x;
    }
    if (r == 8 || r == 0) uart_dma_pumpaj(i);
    uart_stanje(i);
}

// ---- I2C и SPI: на плочу није везан ниједан уређај ----

static const u32 i2c_baza[3] = {0x40005400, 0x40005800, 0x44002800};
static const u8 i2c_irqovi[3] = {51, 53, 80};
static void i2c_irq(int i) {
    const u32* d = reg(i2c_baza[i]);
    irq(i2c_irqovi[i], ((d[6] >> 4 & 1) && (d[0] >> 4 & 1)) || ((d[6] >> 5 & 1) && (d[0] >> 5 & 1)));
}
static void i2c_dogadjaj(int i) {
    u32* d = reg(i2c_baza[i]);
    d[1] &= ~(1u << 13);
    d[6] = (d[6] & ~(1u << 15)) | 1u << 4 | 1u << 5 | 1;
    zakazi(D_I2C + i, NIKAD);
    i2c_irq(i);
}
static void i2c_pisi(int i, u32 r, u32 x) {
    u32* d = reg(i2c_baza[i]);
    if (r == 0x18 || r == 0x24) return;
    if (r == 0x1C) { d[6] &= ~(x & 0x3F38); i2c_irq(i); return; }
    d[r / 4] = x;
    if (r == 0 && !(x & 1)) d[6] = 1;
    if (r == 4 && (x & 1u << 13) && (d[0] & 1)) { d[6] |= 1u << 15; upozori(U_I2C, (x & 0x3FF) >> 1); zakazi(D_I2C + i, cik + (u64)(mhz * 95)); }
    i2c_irq(i);
}

static const u32 spi_baza[4] = {0x40013000, 0x40003800, 0x40003C00, 0x40014C00};
static const u8 spi_irqovi[4] = {55, 56, 57, 82}, spi_dma[4] = {6, 8, 10, 47};
static u32 spi_ostalo[4], spi_primljeno[4], spi_n[4];
static void spi_stanje(int i) {
    u32* d = reg(spi_baza[i]);
    const int radi = (d[0] & 1) && (d[0] >> 9 & 1);
    u32 s = d[5] & ~3u;
    if ((d[0] & 1) && (!radi || !(d[1] & 0xFFFF) || spi_n[i] < (d[1] & 0xFFFF))) s |= 2;
    if (spi_primljeno[i]) s |= 1 | 1u << 13;
    d[5] = s | 1u << 12;
    irq(spi_irqovi[i], (d[5] & d[4] & 0x3FF) != 0);
}
static void spi_pumpaj(int i) {
    u32* d = reg(spi_baza[i]);
    for (int g = 0; g < 70000; g++) {
        spi_stanje(i);
        int bilo = 0;
        if ((d[2] >> 14 & 1) && (d[5] & 1) && dma_zahtev(spi_dma[i])) bilo = 1;
        if ((d[2] >> 15 & 1) && (d[5] & 2) && (d[0] >> 9 & 1) && dma_zahtev(spi_dma[i] + 1u)) bilo = 1;
        if (!bilo) break;
    }
}
static void spi_pisi(int i, u32 r, u32 x, int v) {
    u32* d = reg(spi_baza[i]);
    if (r == 0x14 || r == 0x30) return;
    if (r == 0x18) { d[5] &= ~(x & 0xFF8); if (x & 8) spi_n[i] = 0; spi_stanje(i); return; }
    if (r == 0x20) {
        const u32 b = ((d[2] & 31) + 8) / 8, n = (u32)v / b ? (u32)v / b : 1;
        spi_n[i] += n; spi_primljeno[i] += n;
        if (spi_primljeno[i] > 16) spi_primljeno[i] = 16;
        upozori(U_SPI, (u32)i + 1);
        if ((d[1] & 0xFFFF) && spi_n[i] >= (d[1] & 0xFFFF)) { d[5] |= 1u << 3 | 1u << 4; d[0] &= ~(1u << 9); }
        spi_stanje(i);
        return;
    }
    d[r / 4] = x;
    if (r == 0) { if (!(x & 1)) { spi_n[i] = spi_primljeno[i] = 0; d[5] = 1u << 12; } }
    spi_pumpaj(i);
}

// ---- остало ----

static u32 slucajno = 0x2545F491;
static u32 sledeci_slucajan(void) { slucajno ^= slucajno << 13; slucajno ^= slucajno >> 17; slucajno ^= slucajno << 5; return slucajno; }
static u32 flash_kljuc, flash_mem[4], flash_puno;
static u32 crc_rezultat;

/** Да ли периферија има укључен такт; ако нема, уписи не важе и то се јавља једном. */
static u32 takt_nekad[9];               // које су периферије икад имале такт
static int ima_takt(u32 a, int upis) {
    u32 r, b;
    const u32 k = a >> 10 & 63;
    switch (a >> 16) {
        case 0x4000: {
            static const u8 t[64] = {1, 2, 3, 4, 5, 6, 7, 0, 0, 0, 0, 12, 0, 0, 15, 16, 0, 18, 19, 20, 21, 22, 23, 24, 25, 26, 0, 0, 29};
            r = 0x9C; b = t[k];
            if (k == 0x94 >> 2) { r = 0xA0; b = 6; }
            if (k == 41 || k == 42 || k == 43) { r = 0xA0; b = 10; }
            break;
        }
        case 0x4001: { static const u8 t[32] = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 12, 13, 14, 15, 0, 17, 0, 0, 20, 0, 0, 0, 0, 25, 25}; r = 0xA4; b = k < 32 ? t[k] : 0; break; }
        case 0x4002: r = 0x88; b = k < 4 ? 1 : k < 8 ? 2 : k == 12 ? 13 : 0; break;
        case 0x4202: r = 0x8C; b = k < 8 ? k + 1 : (a & 0xFFFF) >= 0x8400 && (a & 0xFFFF) < 0x8800 ? 12 : (a & 0xFFFF) >= 0x8000 && (a & 0xFFFF) < 0x8400 ? 11 : 0; break;
        case 0x420C: r = 0x8C; b = k == 2 ? 19 : k == 1 ? 18 : k == 0 ? 17 : 0; break;
        case 0x4400: { static const u8 t[32] = {0, 2, 0, 0, 0, 0, 0, 0, 0, 7, 8, 0, 10, 0, 0, 0, 0, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 21, 22}; r = 0xA8; b = k < 32 ? t[k] : 0; break; }
        default: return 1;
    }
    if (!b || (REG(RCC + r) >> (b - 1) & 1)) return 1;
    if (!upis || (takt_nekad[(r - 0x88) / 4] >> (b - 1) & 1)) return 0;
    upozori(U_NEMA_TAKT, a >> 16 == 0x4202 && (a & 0xFFFF) >= 0x8000 && (a & 0xFFFF) < 0x8400 ? 0x42028000 : a & ~((a >> 16 == 0x4002 && k < 8) ? 0xFFFu : 0x3FFu));
    return 0;
}
static int uart_od(u32 a) { for (int i = 0; i < 7; i++) if (uart_baza[i] == (a & ~0x3FFu)) return i; return -1; }
static int tim_od(u32 a) { for (int i = 0; i < 10; i++) if (tim_baza[i] == (a & ~0x3FFu)) return i; return -1; }

static u32 reg_citaj(u32 a) {
    const u32 r = a & 0x3FF;
    u32* p = reg(a);
    switch (a >> 16) {
        case 0x4000: case 0x4001: case 0x4400: {
            int i = tim_od(a);
            if (i >= 0) { if (r == 0x24) citano_vreme |= 1; const u32 x = tim_citaj(i, r); if (r == 0x10) { citano_vreme |= 2; const u64 t = tim_sledece(i); if (t < citano_do) citano_do = t; } return x; }
            if ((i = uart_od(a)) >= 0) {
                if (r == 0x24) { const u32 x = *p; REG(uart_baza[i] + 0x1C) &= ~(1u << 5); uart_stanje(i); return x; }
                return *p;
            }
            for (i = 0; i < 4; i++) if (spi_baza[i] == (a & ~0x3FFu)) {
                if (r == 0x30) { if (spi_primljeno[i]) spi_primljeno[i]--; spi_stanje(i); return 0; }
                return *p;
            }
            if ((a & ~0x3FFu) == 0x40003000 && r == 0xC) return 0;                      // IWDG је увек спреман
            if ((a & ~0x3FFu) == 0x44007800 && r == 0xC) return (*p & ~0x74u) | 0x27 | (*p >> 1 & 0x40);  // RTC
            if ((a & ~0x3FFu) == 0x40006000 && r == 0x8) return 1;                       // CRS SYNCOK
            return *p;
        }
        case 0x4002:
            if (a < 0x40022000) { citano_vreme |= 1; const u32 o = a & 0xFFF; if (o == 0xC) { u32 m = 0; const int g = (a >> 12 & 1) * 8; for (int k = 0; k < 8; k++) { const u32* c = reg(kanal_adresa(g + k)); if (c[4] & c[5] & 0x7F00) m |= 1u << k; } return m; } return *p; }
            if ((a & ~0x3FFu) == 0x40023000 && r == 0) return crc_rezultat ^ REG(0x40023014);
            return *p;
        case 0x4003: if ((a & ~0x3FFu) == 0x40030400 && r == 4) return 2; if ((a & ~0x3FFu) == 0x40031400 && r == 4) return 0; return *p;
        case 0x4202:
            if ((a & 0xFFFF) < 0x2000 && r == 0x10) return idr[a >> 10 & 7];
            if ((a & ~0x3FFu) == 0x42028000) { const int i = r >> 8; if (i < 2) { adc_radi_do(i); if ((r & 0xFF) == 0x40) { const u32 x = *p; REG(ADC(i)) &= ~4u; adc_irq(i); return x; } } return *p; }
            return *p;
        case 0x420C: if ((a & ~0x3FFu) == 0x420C0800) { if (r == 4) return 1; if (r == 8) return sledeci_slucajan(); } return *p;
        case 0x4402: if (a == 0x44024000) return 0x10010478; return *p;
    }
    return *p;
}

static void reg_pisi(u32 a, u32 x, int v) {
    const u32 r = a & 0x3FC;
    u32* p = reg(a);
    if (v < 4 && (a & 0xFFFFFC00u) != DAC) {
        // Упис мањи од речи: код обичних регистара остатак остаје исти.
        const u32 pom = (a & 3) * 8, m = (v == 1 ? 0xFFu : 0xFFFFu) << pom;
        const int samo_upis = (a >> 16 == 0x4202 && (a & 0xFFFF) < 0x2000 && (r == 0x18 || r == 0x28)) || (a >> 16 == 0x4002 && r == 0xC);
        x = (samo_upis ? 0 : *p & ~m) | (x << pom & m);
    } else if (v < 4) x = (x & (v == 1 ? 0xFFu : 0xFFFFu)) << (a & 3) * 8;
    switch (a >> 16) {
        case 0x4000: case 0x4001: case 0x4400: {
            int i = tim_od(a);
            if (i >= 0) { tim_pisi(i, r, x); return; }
            if ((i = uart_od(a)) >= 0) { uart_pisi(i, r, x); return; }
            for (i = 0; i < 3; i++) if (i2c_baza[i] == (a & ~0x3FFu)) { i2c_pisi(i, r, x); return; }
            for (i = 0; i < 4; i++) if (spi_baza[i] == (a & ~0x3FFu)) { spi_pisi(i, r, x, v); return; }
            const u32 b = a & ~0x3FFu;
            if (b != 0x40003000 && b != 0x40002C00 && b != 0x40006000 && b != 0x44000400 && b != 0x44007400 && b != 0x44007C00 && b != 0x44007800) upozori(U_NE_RADI, b);
            *p = x; return;
        }
        case 0x4002:
            if (a < 0x40022000) {
                const u32 o = a & 0xFFF;
                if (o >= 0x50 && o < 0x450) dma_pisi((int)((a >> 12 & 1) * 8 + (o - 0x50) / 0x80), (o - 0x50) & 0x7C, x);
                return;
            }
            if ((a & ~0x3FFu) == FLASHR) {
                if (r == 4) { if (x == 0x45670123) flash_kljuc = 1; else { if (flash_kljuc && x == 0xCDEF89AB) REG(FLASHR + 0x28) &= ~1u; flash_kljuc = 0; } return; }
                if (r == 0x28) {
                    if (*p & 1) { *p |= x & 1; return; }
                    *p = x & ~0x20u;
                    if (x & 0x20) {
                        if (x & 4) { const u32 s = ((x >> 6 & 31) + (x >> 31 ? 32 : 0)) * 8192; if (s < FLASHV) memset(flash + s, 0xFF, 8192); }
                        REG(FLASHR + 0x20) |= 1u << 16; prljavo = 1; cik += (u64)(mhz * 2000);
                    }
                    return;
                }
                if (r == 0x30) { REG(FLASHR + 0x20) &= ~x; return; }
                if (r == 0x20) return;
                *p = x; return;
            }
            if ((a & ~0x3FFu) == 0x40023000) {
                if (r == 8) { if (x & 1) crc_rezultat = REG(0x40023010); *p = x & ~1u; return; }
                if (r == 0) { u32 c = crc_rezultat; for (int b = v * 8 - 1; b >= 0; b--) c = c << 1 ^ (((c >> 31) ^ (x >> b & 1)) ? 0x04C11DB7u : 0); crc_rezultat = c; return; }
                *p = x; return;
            }
            *p = x; return;
        case 0x4202:
            if ((a & 0xFFFF) < 0x2000) { gpio_pisi((int)(a >> 10 & 7), r, x); return; }
            if ((a & ~0x3FFu) == 0x42028000) { adc_pisi((int)(r >> 8), r & 0xFF, x); return; }
            if ((a & ~0x3FFu) == DAC) { dac_pisi(r, x); return; }
            upozori(U_NE_RADI, a & ~0x3FFu); *p = x; return;
        case 0x420C: if ((a & ~0x3FFu) != 0x420C0800) upozori(U_NE_RADI, a & ~0x3FFu); *p = x; return;
        case 0x4402:
            if ((a & ~0x3FFu) == RCC) {
                switch (r) {
                    case 0x00: x &= ~(1u << 1 | 1u << 9 | 1u << 13 | 1u << 17 | 1u << 25 | 1u << 27 | 1u << 29 | 1u << 5); *p = x | (x & 1) << 1 | (x >> 8 & 1) << 9 | (x >> 12 & 1) << 13 | (x >> 16 & 1) << 17 | (x >> 24 & 0x15) << 25 | 1u << 5; preracunaj_takt(); return;
                    case 0x1C: *p = (x & ~0x38u) | (x & 7) << 3; preracunaj_takt(); return;
                    case 0x20: case 0x28: case 0x34: case 0x38: *p = x; preracunaj_takt(); return;
                    case 0xF0: *p = (x & ~(1u << 1 | 1u << 27)) | (x & 1) << 1 | (x >> 26 & 1) << 27; return;
                    case 0xF4: if (x & 1u << 23) *p = 0; return;
                }
                if (r >= 0x88 && r <= 0xA8) takt_nekad[(r - 0x88) / 4] |= x;
                *p = x; return;
            }
            if ((a & ~0x3FFu) == PWR) {
                if (r == 0x10) REG(PWR + 0x14) = 1u << 3 | 1u << 13 | (x >> 4 & 3) << 14;
                if (r == 4 || r == 0x14 || r == 0x3C) return;
                *p = x; return;
            }
            if ((a & ~0x3FFu) == EXTI) {
                if (r == 8) { REG(EXTI + 12) |= x & REG(EXTI) & 0xFFFF; REG(EXTI + 12) |= x & 0xFFFF & ~REG(EXTI); exti_irq(); return; }
                if (r == 12 || r == 16) { *p &= ~x; exti_irq(); return; }
                *p = x; if (r == 0x80) exti_irq(); return;
            }
            *p = x; return;
        case 0x4600: case 0x4700: upozori(U_NE_RADI, a & ~0x3FFu); *p = x; return;
    }
    *p = x;
}

// ---- регистри језгра: NVIC, SysTick, SCB, DWT ----

static u32 jezgro_citaj(u32 a) {
    const u32 r = a & 0xFFF;
    if (a >= 0xE0001000 && a < 0xE0002000) {
        if (r == 0) return dwt_ctrl | 0x40000000u;
        if (r == 4) { citano_vreme |= 1; return (dwt_ctrl & 1) ? (u32)cik - dwt_nula : dwt_nula; }
        return 0;
    }
    if (a < 0xE000E000 || a >= 0xE000F000) return 0;
    if (r >= 0x100 && r < 0x400) {
        const u32 i = (r & 0x7F) / 4;
        if (i >= 5) return 0;
        return r < 0x200 ? ukljuceni[i] : r < 0x300 ? ceka[i] : aktivan[i];
    }
    if (r >= 0x400 && r < 0x4A0) return *(u32*)(prioritet + (r - 0x400));
    switch (r) {
        case 0x004: return 4;
        case 0x010: { citano_vreme |= 1; const u32 x = st_ctrl; st_ctrl &= ~(1u << 16); return x; }
        case 0x014: return st_load;
        case 0x018: citano_vreme |= 1; return st_vrednost();
        case 0x01C: return 0x40000000u | 31249;
        case 0xD00: return 0x410FD214;
        case 0xD04: { u32 p, x = ipsr | (stek_n ? 0 : 1u << 11); const int k = kandidat(&p); x |= (u32)k << 12 | (k >= 16 ? 1u << 22 : 0) | pendsv_ceka << 28 | systick_ceka << 26; return x; }
        case 0xD0C: return 0xFA050000u | (scs[r / 4] & 0x700);
        case 0xD90: return 8 << 8;
    }
    return scs[r / 4];
}
static void jezgro_pisi(u32 a, u32 x, int v) {
    const u32 r = a & 0xFFC;
    if (a >= 0xE0001000 && a < 0xE0002000) {
        if (r == 0) { const u32 sad = (dwt_ctrl & 1) ? (u32)cik - dwt_nula : dwt_nula; dwt_ctrl = x & 1; dwt_nula = (x & 1) ? (u32)cik - sad : sad; }
        if (r == 4) dwt_nula = (dwt_ctrl & 1) ? (u32)cik - x : x;
        return;
    }
    if (a < 0xE000E000 || a >= 0xE000F000) return;
    if (r >= 0x400 && r < 0x4A0) {
        u8* p = prioritet + (a - 0xE000E400);
        for (int i = 0; i < v && p + i < prioritet + 160; i++) p[i] = (u8)(x >> i * 8) & 0xF0;
        hitno = 1; return;
    }
    if (r >= 0xD18 && r < 0xD24) { u8* p = (u8*)scs + (a & 0xFFF); for (int i = 0; i < v; i++) p[i] = (u8)(x >> i * 8) & 0xF0; hitno = 1; return; }
    if (v < 4) { const u32 pom = (a & 3) * 8, m = (v == 1 ? 0xFFu : 0xFFFFu) << pom; x = (scs[r / 4] & ~m) | (x << pom & m); }
    if (r >= 0x100 && r < 0x400) {
        const u32 i = (r & 0x7F) / 4;
        if (i >= 5) return;
        switch (r >> 7) {
            case 2: ukljuceni[i] |= x; break;
            case 3: ukljuceni[i] &= ~x; break;
            case 4: ceka[i] |= x; break;
            case 5: ceka[i] &= ~x | (linija[i] & ~aktivan[i]); break;
        }
        hitno = 1; return;
    }
    switch (r) {
        case 0x010: {
            const u32 v0 = st_vrednost();
            const int bio = st_ctrl & 1;
            st_ctrl = (st_ctrl & 1u << 16) | (x & 7);
            if (!(x & 1)) { st_pun = v0; zakazi(D_SYSTICK, NIKAD); }
            else { const u32 od = bio ? v0 : st_pun; st_kraj = cik + (u64)(od ? od : st_load + 1) * st_korak(); zakazi(D_SYSTICK, st_load ? st_kraj : NIKAD); }
            return;
        }
        case 0x014: st_load = x & 0xFFFFFF; if ((st_ctrl & 1) && kad[D_SYSTICK] == NIKAD && st_load) { st_kraj = cik + (u64)(st_load + 1) * st_korak(); zakazi(D_SYSTICK, st_kraj); } return;
        case 0x018: st_pun = 0; st_ctrl &= ~(1u << 16); if ((st_ctrl & 1) && st_load) { st_kraj = cik + (u64)(st_load + 1) * st_korak(); zakazi(D_SYSTICK, st_kraj); } return;
        case 0xD04:
            if (x & 1u << 28) pendsv_ceka = 1; if (x & 1u << 27) pendsv_ceka = 0;
            if (x & 1u << 26) systick_ceka = 1; if (x & 1u << 25) systick_ceka = 0;
            hitno = 1; return;
        case 0xD0C:
            if (x >> 16 != 0x5FA) return;
            if (x & 4) { trazi_reset = 1; hitno = 1; }
            scs[r / 4] = x & 0x700; grupa_maska = (0xFFu << ((x >> 8 & 7) + 1)) & 0xFF; return;
        case 0xD00: return;
        case 0xD08: scs[r / 4] = x & ~0x7Fu; return;
        case 0xD28: case 0xD2C: case 0xD30: scs[r / 4] &= ~x; return;
        case 0xF00: { const u32 n = x & 0x1FF; if (n < IRQOVA) { ceka[n >> 5] |= 1u << (n & 31); hitno = 1; } return; }
    }
    scs[r / 4] = x;
}

// ---- улаз из процесора ----

static u32 spor_citaj(u32 a, int v) {
    if (a >= 0xE0000000u) { const u32 x = jezgro_citaj(a & ~3u); return x >> (a & 3) * 8; }
    if (reg(a)) {
        if (!ima_takt(a, 0)) return 0;
        // Тајмер који окида DAC преноси и податке преко DMA, па их пре читања треба довести до садашњег тренутка.
        if (a - 0x40020000u < 0x2000 || (a & ~0x3FFu) == DAC) for (int i = 0; i < 10; i++) if (tim_slusa(i)) { tim_uskladi(i); tim_zakazi(i); }
        const u32 x = reg_citaj(a & ~3u);
        return x >> (a & 3) * 8;
    }
    if (a >= 0x08FFF800u && a < 0x08FFF820u) { static const u32 id[8] = {0x00420033, 0x33335112, 0x20363432, 0x00000200, 0, 0, 0, 0}; return id[(a & 31) >> 2] >> (a & 3) * 8; }
    if (a - 0x09000000u < 0x18000 || a - 0x0BF80000u < 0x80000) return ~0u;
    if (a - 0x40036400u < 0x800) return 0;
    greska = 1; greska_adresa = a; (void)v;
    return 0;
}
static void spor_pisi(u32 a, u32 x, int v) {
    if (a >= 0xE0000000u) { jezgro_pisi(a, x, v); return; }
    if (reg(a)) {
        if (!ima_takt(a, 1)) return;
        if (a - 0x40020000u < 0x2000 || (a & ~0x3FFu) == DAC) {
            for (int i = 0; i < 10; i++) if (tim_slusa(i)) tim_uskladi(i);
            reg_pisi(a, x, v);
            tim_zakazi_sve();
            return;
        }
        reg_pisi(a, x, v);
        return;
    }
    if (a - FLASH0 < FLASHV) {  // уписивање у флеш: по 16 бајтова, и само кад је дозвољено
        if ((REG(FLASHR + 0x28) & 3) == 2) {
            u8* p = flash + (a - FLASH0);
            for (int i = 0; i < v; i++) p[i] &= (u8)(x >> i * 8);
            if ((a & 15) + (u32)v >= 16) { REG(FLASHR + 0x20) |= 1u << 16; cik += (u64)(mhz * 50); }
            return;
        }
    }
    greska = 1; greska_adresa = a;
}

static void obradi_dogadjaje(void) {
    while (cik >= sledeci || preracunaj) {
        for (int d = 0; d < D_BROJ; d++) {
            if (kad[d] > cik) continue;
            if (d == D_SYSTICK) systick_dogadjaj();
            else if (d < D_ADC) { tim_uskladi(d - D_TIM); tim_zakazi(d - D_TIM); }
            else if (d < D_UART) adc_radi_do(d - D_ADC);
            else if (d < D_I2C) uart_dogadjaj(d - D_UART);
            else i2c_dogadjaj(d - D_I2C);
        }
        preracunaj = 0;
        sledeci = NIKAD;
        for (int i = 0; i < D_BROJ; i++) if (kad[i] < sledeci) sledeci = kad[i];
    }
}

static void periferije_reset(void) {
    memset(reg_prostor, 0, sizeof reg_prostor);
    memset(scs, 0, sizeof scs); memset(takt_nekad, 0, sizeof takt_nekad);
    memset(ceka, 0, sizeof ceka); memset(ukljuceni, 0, sizeof ukljuceni); memset(linija, 0, sizeof linija); memset(aktivan, 0, sizeof aktivan);
    memset(prioritet, 0, sizeof prioritet);
    memset(kanali_zahteva, 0, sizeof kanali_zahteva);
    memset(tim, 0, sizeof tim); memset(uart, 0, sizeof uart); memset(adc, 0, sizeof adc);
    memset(spi_n, 0, sizeof spi_n); memset(spi_primljeno, 0, sizeof spi_primljeno);
    systick_ceka = pendsv_ceka = 0; stek_n = 0; grupa_maska = 0xFF; hitno = 0; dma_otvoren = 0;
    st_ctrl = st_load = st_pun = 0; dwt_ctrl = dwt_nula = 0; dac_zahtev_ceka = 0; dor[0] = dor[1] = 0;
    trougao[0] = trougao[1] = 0; flash_kljuc = 0;
    adc_vidjeno = 0; memset(adc_citano, 0, sizeof adc_citano);
    for (int i = 0; i < D_BROJ; i++) kad[i] = NIKAD;
    sledeci = NIKAD; preracunaj = 0;
    us0 = vreme_od(cik); cik0 = cik; mhz = 32; ppre[0] = ppre[1] = ppre[2] = 1;
    REG(RCC) = 0x2B; REG(RCC + 0x28) = 0; REG(RCC + 0x34) = 0x01010280; REG(RCC + 0x88) = 0xD0000100u; REG(RCC + 0x8C) = 0xC0000000u; REG(RCC + 0xF4) = 0x0C000000u;
    REG(PWR + 0x14) = 1u << 3 | 1u << 13; REG(PWR + 0x30) = 1u << 8;
    REG(FLASHR) = 0x13; REG(FLASHR + 0x28) = 1; REG(FLASHR + 0x50) = 0xC0000000u; REG(FLASHR + 0x70) = 0xC3000000u;
    for (int p = 0; p < 8; p++) REG(GPIO(p)) = 0xFFFFFFFFu;
    REG(GPIO(0)) = 0xABFFFFFFu; REG(GPIO(0) + 12) = 0x64000000u; REG(GPIO(1)) = 0xFFFFFEBFu; REG(GPIO(1) + 12) = 0x100u;
    for (int i = 0; i < 10; i++) { REG(tim_baza[i] + 0x2C) = tim[i].arr = TIM_NAJVISE(i); tim_po(i); }
    for (int i = 0; i < 7; i++) { REG(uart_baza[i] + 0x1C) = 0x8000C0u; uart[i].tr = 0; }
    for (int i = 0; i < 3; i++) REG(i2c_baza[i] + 0x18) = 1;
    for (int i = 0; i < 4; i++) REG(spi_baza[i] + 0x14) = 1u << 12;
    for (int i = 0; i < 2; i++) { REG(ADC(i) + 8) = 0x20000000u; REG(ADC(i) + 0xC) = 0x80000000u; }
    for (int k = 0; k < 16; k++) REG(kanal_adresa(k) + 0x10) = 1;
    REG(0x40023010) = ~0u; crc_rezultat = ~0u;
    scs[0xD08 / 4] = FLASH0; scs[0xD14 / 4] = 0x201; scs[0xD88 / 4] = 0;
    for (int p = 0; p < 8; p++) idr[p] = (u16)ulaz_porta(p);
    led_stanje = 0; led_od = us0;
    izlaz(cik);
}
